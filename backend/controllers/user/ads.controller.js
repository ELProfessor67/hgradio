import Ad from "../../models/ads/ad.model.js";
import AdConfig from "../../models/ads/adConfig.model.js";
import User from "../../models/user.model.js";
import { chargeCard } from "../public/loveGift.controller.js";
import { notifyAdmin } from "../../utils/notify.js";
import crypto from "crypto";
import {
  EDITABLE_STATUSES,
  MAX_DECLINES_PER_AD,
  MAX_DECLINES_PER_HOUR,
  MAX_DECLINES_PER_IP_HOUR,
  MAX_DECLINES_SITE_HOUR,
  PAY_LOCK_MS,
  gatewayTimeoutMs,
} from "../../utils/ads/constants.js";
import {
  AdError,
  addHistory,
  advertiserView,
  checkComplete,
  cleanContent,
  clientIp,
  fmtDay,
  handle,
  ipHash,
  money,
  pricesSet,
  quote,
  resultsFor,
  todayUtc,
  totalsFor,
} from "../../utils/ads/service.js";

/*
  The advertiser's side: /api/user/ads. Any signed-in account may advertise
  unless the admin limited ads to approved artists (Prices screen).
*/

/*
  Paying. Before the card is charged, a "pending" payment entry is written
  together with the lock. Until that entry is settled the ad can't be paid
  again, however long it takes: if the server stops mid-charge, the entry
  stays, and sweepStuckPayments (utils/ads/endNotices.js) later hands it to an
  admin as a held payment to check in Authorize.Net, found by its invoice
  number. The gateway gets gatewayTimeoutMs() to answer (Authorize.Net's SDK
  never calls back on a network error, so a request could otherwise hang).
*/

const noPendingPayment = { payments: { $not: { $elemMatch: { status: "pending" } } } };
const hasPendingPayment = (ad) => ad.payments.some((p) => p.status === "pending");

// Resolves like chargeCard, or { unknown: true } if the gateway is silent
const chargeWithTimeout = (card) => {
  let timer;
  return Promise.race([
    chargeCard(card).catch((err) => ({ unknown: true, error: String(err?.message || err) })),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve({ unknown: true }), gatewayTimeoutMs());
    }),
  ]).finally(() => clearTimeout(timer));
};

/*
  Writes a payment's outcome in one step onto its own pending entry ("$" in
  the update is that entry). Tries 3 times, since the card has been charged
  by now. Returns the updated ad, or null if it couldn't be written; the
  pending entry then stays, which keeps the ad from being paid twice.
*/
const recordPayment = async (id, attemptId, update) => {
  for (let i = 0; i < 3; i++) {
    try {
      const ad = await Ad.findOneAndUpdate(
        { _id: id, payments: { $elemMatch: { attemptId, status: "pending" } } },
        update,
        { new: true, runValidators: true }
      );
      if (ad) return ad;
      return null; // the entry was already settled (by an admin): leave it
    } catch (err) {
      console.error(`[ads] recording payment for ${id} failed (try ${i + 1})`, err);
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  return null;
};

const loadAdvertiser = async (req) => {
  const user = await User.findById(req.user?.id).select("name email role accountType sellerApprovalStatus").lean();
  if (!user) throw new AdError("Please sign in again.", 401);
  return user;
};

const canAdvertise = (user, config) => {
  if (user.role !== "User") return false; // staff use house ads in the admin panel
  if (config.whoCanAdvertise === "approved_sellers")
    return user.accountType === "seller" && user.sellerApprovalStatus === "approved";
  return true;
};

const requireAdvertiser = async (req) => {
  const [user, config] = await Promise.all([loadAdvertiser(req), AdConfig.getGlobal()]);
  if (!canAdvertise(user, config)) {
    throw new AdError(
      config.whoCanAdvertise === "approved_sellers"
        ? "Advertising is open to approved artists only."
        : "This account can't create ads.",
      403
    );
  }
  return { user, config };
};

const findMine = async (req) => {
  const ad = await Ad.findOne({ _id: req.params.id, advertiser: req.user.id, isHouse: false, archived: { $ne: true } });
  if (!ad) throw new AdError("Ad not found", 404);
  return ad;
};

// GET /api/user/ads/config: what the create form needs to know
export const getConfig = handle(async (req, res) => {
  const [user, config] = await Promise.all([loadAdvertiser(req), AdConfig.getGlobal()]);
  res.json({
    success: true,
    config: {
      open: Boolean(config.open && pricesSet(config)),
      starterPrice: config.starterPrice,
      standardPrice: config.standardPrice,
      customPerDay: config.customPerDay,
      whoCanAdvertise: config.whoCanAdvertise,
      contentRules: config.contentRules,
    },
    eligible: canAdvertise(user, config),
  });
});

// GET /api/user/ads
export const listMine = handle(async (req, res) => {
  const ads = await Ad.find({ advertiser: req.user.id, isHouse: false, archived: { $ne: true } }).sort({ createdAt: -1 }).limit(200);
  const totals = await totalsFor(ads.map((a) => a._id));
  res.json({
    success: true,
    ads: ads.map((a) => ({ ...advertiserView(a), totals: totals[String(a._id)] || { views: 0, clicks: 0, ctr: 0 } })),
  });
});

// POST /api/user/ads: a new draft
export const createMine = handle(async (req, res) => {
  const { user, config } = await requireAdvertiser(req);
  const drafts = await Ad.countDocuments({ advertiser: user._id, status: "draft", archived: { $ne: true } });
  if (drafts >= 20) throw new AdError("You have 20 drafts already. Finish or delete some first.", 429);
  const fields = cleanContent(req.body);
  if (!fields.template) throw new AdError("Pick a template.");
  // Banners and spotlights need a button; start them on "Visit" (videos may have none)
  if (fields.template !== "video" && !fields.buttonLabel) fields.buttonLabel = "Visit";
  const ad = new Ad({ ...fields, advertiser: user._id, advertiserName: user.name || "", advertiserEmail: user.email || "" });
  applySchedule(ad, req.body, config);
  addHistory(ad, "advertiser", user.name, "Created");
  await ad.save();
  res.status(201).json({ success: true, ad: advertiserView(ad) });
});

// GET /api/user/ads/:id
export const getMine = handle(async (req, res) => {
  const ad = await findMine(req);
  res.json({ success: true, ad: advertiserView(ad), results: await resultsFor(ad) });
});

/*
  Package and dates, from what was posted. A rejected ad was already paid for,
  so its package and number of days are fixed; only its start date can move.
*/
const applySchedule = (ad, body = {}, config) => {
  const { package: pkg, endDate } = body;
  let { startDate } = body;
  if (startDate !== undefined && startDate !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(startDate)))
    throw new AdError("Pick a start date.");
  if (ad.status === "rejected") {
    // Its old start day may have passed while it waited; it can start today
    const today = fmtDay(todayUtc());
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(String(startDate)) && startDate < today) startDate = today;
    // The zero price list is only there to let quote() check the dates
    if (startDate) {
      const q = quote(
        { starterPrice: 0, standardPrice: 0, customPerDay: 0 },
        {
          package: ad.package,
          startDate,
          endDate: ad.package === "custom" ? fmtDay(new Date(Date.parse(`${startDate}T00:00:00Z`) + (ad.days - 1) * 86400000)) : undefined,
        }
      );
      ad.startAt = q.startAt;
      ad.endAt = q.endAt;
    }
  } else if (pkg && startDate) {
    const q = quote(config, { package: pkg, startDate, endDate });
    Object.assign(ad, { package: q.package, days: q.days, startAt: q.startAt, endAt: q.endAt, price: q.price });
  } else if (pkg) {
    if (!["starter", "standard", "custom"].includes(pkg)) throw new AdError("Pick a package.");
    ad.package = pkg; // dates still to come
  }
};

/*
  PUT /api/user/ads/:id: save content, audience, spots and dates.
  Only drafts and rejected ads can change.
*/
export const saveMine = handle(async (req, res) => {
  const { config } = await requireAdvertiser(req);
  const ad = await findMine(req);
  if (!EDITABLE_STATUSES.includes(ad.status)) throw new AdError("This ad can't be changed now.", 409);
  if (hasPendingPayment(ad)) throw new AdError("A payment for this ad is being checked. Please wait for our team.", 409);
  if (ad.payingSince && Date.now() - ad.payingSince.getTime() < PAY_LOCK_MS)
    throw new AdError("A payment for this ad is in progress.", 409);

  // Paid for as one kind of ad: a web banner can't turn into an app spotlight
  const paidFor = ad.payments.some((p) => ["paid", "held"].includes(p.status) && !((p.refunded || 0) >= p.amount));
  if (paidFor && req.body?.template !== undefined && req.body.template !== ad.template)
    throw new AdError("The template can't change after payment. Start a new ad for a different one.", 409);

  Object.assign(ad, cleanContent(req.body));

  applySchedule(ad, req.body, config);

  // Only if nothing moved it on (a payment, a review) since it was loaded
  ad.$where = {
    status: { $in: EDITABLE_STATUSES },
    ...noPendingPayment,
    $or: [{ payingSince: null }, { payingSince: { $lt: new Date(Date.now() - PAY_LOCK_MS) } }],
  };
  await ad.save();
  res.json({ success: true, ad: advertiserView(ad) });
});

/*
  DELETE /api/user/ads/:id: a draft with no card attempts at all is deleted.
  One with attempts (declined ones, or payments refunded in full) is hidden
  from the advertiser but kept: money moved on it, and declined attempts are
  what the card-testing limits count, so deleting them would reset those.
*/
export const deleteMine = handle(async (req, res) => {
  const ad = await findMine(req);
  const settled = ad.payments.every((p) => p.status === "failed" || (p.status === "paid" && (p.refunded || 0) >= p.amount));
  if (ad.status !== "draft" || !settled) throw new AdError("Only unpaid or fully refunded drafts can be deleted.", 409);
  const lockFree = { $or: [{ payingSince: null }, { payingSince: { $lt: new Date(Date.now() - PAY_LOCK_MS) } }] };
  if (ad.payments.length) {
    const done = await Ad.updateOne(
      { _id: ad._id, status: "draft", archived: { $ne: true }, updatedAt: ad.updatedAt, ...lockFree },
      {
        $set: { archived: true },
        $push: { history: { at: new Date(), byType: "advertiser", byName: ad.advertiserName || "", action: "Removed by the advertiser (kept for records)" } },
      }
    );
    if (!done.modifiedCount) throw new AdError("This ad just changed. Reload to see it.", 409);
    return res.json({ success: true });
  }
  const done = await Ad.deleteOne({ _id: ad._id, status: "draft", payments: { $size: 0 }, ...lockFree });
  if (!done.deletedCount) throw new AdError("This ad just changed. Reload to see it.", 409);
  res.json({ success: true });
});

/*
  POST /api/user/ads/:id/pay  { cardNumber, expiryMonth, expiryYear, cvv }
  Re-prices the ad from the current prices, charges the card, and sends the ad
  for review. A lock stops a double click from charging twice.
*/
/*
  Card attempts. Each one is a real charge on the station's merchant account,
  so an account gets MAX_DECLINES_PER_HOUR declines an hour (across all its
  ads) and one charge at a time; an ad gets MAX_DECLINES_PER_AD in all. This
  stops anyone using the form to test stolen card numbers. The one-at-a-time
  check is per backend process; the decline counts are in the database.
*/
const charging = new Set();

/*
  Declined card attempts in the last hour: for one account, one internet
  address (accounts are free, so a script could make many), or the whole
  station (many addresses at once).
*/
const chargingIps = new Set();
let lastPauseAlert = 0;

const declinesLastHour = async (match = {}, payment = {}) => {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const [r] = await Ad.aggregate([
    { $match: { ...match, "payments.at": { $gte: since } } },
    { $unwind: "$payments" },
    // in progress counts too: many charges started at once can't all slip under
    { $match: { "payments.status": { $in: ["failed", "pending"] }, "payments.at": { $gte: since }, ...payment } },
    { $count: "n" },
  ]);
  return r?.n || 0;
};

export const payMine = handle(async (req, res) => {
  const { user, config } = await requireAdvertiser(req);
  const key = String(user._id);
  if (charging.has(key)) throw new AdError("Another payment from your account is in progress. Please wait for it to finish.", 409);
  charging.add(key);
  try {
    await payOnce(req, res, user, config);
  } finally {
    charging.delete(key);
  }
});

const payOnce = async (req, res, user, config) => {
  if (!config.open || !pricesSet(config)) throw new AdError("Ads aren't open for new orders right now.", 409);

  const draft = await findMine(req);
  if (draft.status !== "draft") throw new AdError("This ad has already been paid for.", 409);
  if (hasPendingPayment(draft))
    throw new AdError("A payment for this ad is being checked. Please don't pay again; our team will be in touch.", 409);
  if (draft.payments.filter((p) => p.status === "failed").length >= MAX_DECLINES_PER_AD)
    throw new AdError("This ad has had too many declined payments. Please contact us to go ahead.", 429);
  const ip = ipHash(clientIp(req));
  // one charge at a time from one address too (many free accounts at once)
  if (chargingIps.has(ip)) throw new AdError("Another payment from your connection is in progress. Please wait a moment and try again.", 409);
  chargingIps.add(ip);
  try {
    return await payChecked(req, res, user, config, draft, ip);
  } finally {
    chargingIps.delete(ip);
  }
};

const payChecked = async (req, res, user, config, draft, ip) => {
  const [mine, fromHere, everywhere] = await Promise.all([
    declinesLastHour({ advertiser: user._id }),
    declinesLastHour({}, { "payments.ip": ip }),
    declinesLastHour(),
  ]);
  if (mine >= MAX_DECLINES_PER_HOUR || fromHere >= MAX_DECLINES_PER_IP_HOUR)
    throw new AdError("Too many declined card attempts. Please check your card details and try again in an hour.", 429);
  if (everywhere >= MAX_DECLINES_SITE_HOUR) {
    console.error(`[ads] card payments paused: ${everywhere} declines in the last hour`);
    // tell the team, once an hour at most
    if (Date.now() - lastPauseAlert > 60 * 60 * 1000) {
      lastPauseAlert = Date.now();
      notifyAdmin({
        type: "ad_submitted",
        title: "Ad card payments paused",
        message: `${everywhere} declined or unfinished card attempts in the last hour, so new ad payments are paused for now (they resume on their own). This usually means someone is testing stolen cards. Check Authorize.Net.`,
        requiresAction: true,
      }).catch(() => {});
    }
    throw new AdError("Card payments are paused for a short while. Please try again in an hour.", 503);
  }
  checkComplete(draft);
  if (!draft.startAt) throw new AdError("Pick a package and dates.");
  // Price and dates from the current price list, not the browser's copy
  const q = quote(config, {
    package: draft.package,
    startDate: fmtDay(draft.startAt),
    endDate: draft.package === "custom" ? fmtDay(new Date(draft.endAt.getTime() - 86400000)) : undefined,
  });

  // The total the advertiser was shown. If the admin changed prices since,
  // charge nothing and show them the new total first.
  const expected = Math.round(Number(req.body?.expectedPrice) * 100);
  if (!Number.isFinite(expected) || expected !== Math.round(q.price * 100))
    throw new AdError(`The price is now ${money(q.price)}. Check the new total and pay again.`, 409, {
      priceChanged: true,
      price: q.price,
    });

  // Card as Authorize.Net wants it: digits only, month as two digits
  const cardNumber = String(req.body?.cardNumber || "").replace(/[\s-]/g, "");
  const expiryMonth = String(req.body?.expiryMonth || "").trim().padStart(2, "0");
  let expiryYear = String(req.body?.expiryYear || "").trim();
  if (/^\d{2}$/.test(expiryYear)) expiryYear = `20${expiryYear}`; // "30" → "2030"
  const cvv = String(req.body?.cvv || "").trim();
  if (q.price > 0 && (!/^\d{12,19}$/.test(cardNumber) || !/^(0[1-9]|1[0-2])$/.test(expiryMonth) || !/^\d{4}$/.test(expiryYear) || !/^\d{3,4}$/.test(cvv)))
    throw new AdError("Check the card details: number, month (1-12), year and security code.");

  /*
    The lock: only a draft nothing has changed since it was read (updatedAt),
    with no payment in progress or awaiting a check. Taking it writes the
    pending payment entry in the same step.
  */
  const now = new Date();
  const attemptId = crypto.randomBytes(8).toString("hex");
  const invoice = `AD-${attemptId}`; // 19 characters; Authorize.Net allows 20
  const last4 = cardNumber.slice(-4);
  const ad = await Ad.findOneAndUpdate(
    {
      _id: draft._id,
      advertiser: user._id,
      status: "draft",
      updatedAt: draft.updatedAt,
      ...noPendingPayment,
      $or: [{ payingSince: null }, { payingSince: { $lt: new Date(now.getTime() - PAY_LOCK_MS) } }],
    },
    {
      $set: { payingSince: now, days: q.days, startAt: q.startAt, endAt: q.endAt, price: q.price },
      $push: { payments: { amount: q.price, status: "pending", attemptId, invoice, cardLast4: last4, ip, at: now } },
    },
    { new: true }
  );
  if (!ad) throw new AdError("This ad just changed, or a payment for it is already in progress. Reload and try again.", 409);

  const result = q.price > 0
    ? await chargeWithTimeout({ cardNumber, expiryMonth, expiryYear, cvv, amount: q.price, invoiceNumber: invoice })
    : { success: true, transactionId: "no-charge" };

  if (!result.success && !result.held && !result.unknown) {
    await recordPayment(ad._id, attemptId, {
      $set: { "payments.$.status": "failed", "payments.$.error": result.error || "Payment failed", payingSince: null },
    });
    throw new AdError(result.error || "Payment failed", 402);
  }

  /*
    Paid, held by Authorize.Net's fraud filter, or no answer from the gateway.
    "No answer" is treated as held: the money may or may not have been taken,
    so a person checks Authorize.Net before the ad goes any further, and the
    advertiser can't pay a second time (the ad has left draft).
  */
  const held = Boolean(result.held || result.unknown);
  const note = result.unknown
    ? `The card gateway didn't answer clearly. Check Authorize.Net for invoice ${invoice} before approving.`
    : result.held ? result.error || "Held for review by Authorize.Net" : "";
  const saved = await recordPayment(ad._id, attemptId, {
    $push: {
      history: {
        at: new Date(),
        byType: "advertiser",
        byName: user.name || "",
        action: held ? "Paid (payment held for review)" : "Paid and sent for review",
        note: money(q.price),
      },
    },
    $set: {
      "payments.$.status": held ? "held" : "paid",
      "payments.$.transactionId": result.transactionId || "",
      "payments.$.error": note,
      paymentStatus: held ? "held" : "paid",
      paidAt: held ? null : new Date(),
      status: "pending_review",
      submittedAt: new Date(),
      payingSince: null,
      rejectReason: "",
      // a new payment starts a new refund tally (an earlier refund stays in the history)
      refund: { at: null, amount: 0, note: "", byName: "" },
    },
  });
  if (!saved) {
    // The card may have been charged and the result isn't on file. The
    // pending entry stays, so the ad can't be paid again until an admin
    // settles it; the log line and the notice carry the references.
    console.error(`[ads] PAYMENT NOT RECORDED ad=${ad._id} amount=${q.price} invoice=${invoice} txn=${result.transactionId || "?"} held=${held}`);
    await notifyAdmin({
      type: "ad_submitted",
      title: "Ad payment needs checking",
      message: `A ${money(q.price)} card payment for "${ad.name || ad.headline || "an ad"}" by ${user.name || "an advertiser"} may have gone through but couldn't be saved (invoice ${invoice}, transaction ${result.transactionId || "unknown"}). Check Authorize.Net; the ad will appear with a held payment to settle.`,
      refId: ad._id,
      refModel: "Ad",
      requiresAction: true,
    }).catch(() => {});
    throw new AdError("Your payment may have gone through, but we couldn't save it. Please don't pay again; our team has been alerted.", 500);
  }
  result.held = held;

  await notifyAdmin({
    type: "ad_submitted",
    title: result.held ? `Ad waiting for review (payment held)` : `New ad to review`,
    message: `${user.name || "An advertiser"} paid ${money(q.price)} for "${ad.name || ad.headline || "an ad"}", ${q.days} days from ${fmtDay(q.startAt)}.${result.held ? ` ${note}` : ""}`,
    refId: ad._id,
    refModel: "Ad",
    actorName: user.name || "",
    actorEmail: user.email || "",
    requiresAction: true,
  });

  res.json({ success: true, ad: advertiserView(saved), held: Boolean(result.held) });
};

// POST /api/user/ads/:id/resubmit: a rejected ad, edited, back to review without paying again
export const resubmitMine = handle(async (req, res) => {
  const { user } = await requireAdvertiser(req);
  const ad = await findMine(req);
  if (ad.status !== "rejected" || !["paid", "held"].includes(ad.paymentStatus))
    throw new AdError("Only a rejected, paid ad can be sent again.", 409);
  checkComplete(ad);
  const checkedVersion = ad.updatedAt;
  ad.status = "pending_review";
  ad.submittedAt = new Date();
  addHistory(ad, "advertiser", user.name, "Edited and sent for review again");
  // Only the version just checked as complete (not one a save changed
  // meanwhile), and not if a refund was recorded (then it must be paid again)
  ad.$where = { status: "rejected", paymentStatus: { $in: ["paid", "held"] }, updatedAt: checkedVersion };
  await ad.save();

  await notifyAdmin({
    type: "ad_submitted",
    title: "Ad sent for review again",
    message: `${user.name || "An advertiser"} edited "${ad.name || ad.headline || "an ad"}" after it was rejected.`,
    refId: ad._id,
    refModel: "Ad",
    actorName: user.name || "",
    actorEmail: user.email || "",
    requiresAction: true,
  });
  res.json({ success: true, ad: advertiserView(ad) });
});
