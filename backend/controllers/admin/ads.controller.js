import Ad from "../../models/ads/ad.model.js";
import AdConfig from "../../models/ads/adConfig.model.js";
import AdStat from "../../models/ads/adStat.model.js";
import User from "../../models/user.model.js";
import { notifyUser, resolveAdminNotifications } from "../../utils/notify.js";
import { sendEmail } from "../../utils/util.js";
import { notifyEnded } from "../../utils/ads/endNotices.js";
import {
  escapeHtml,
  AdError,
  addHistory,
  adminView,
  checkComplete,
  cleanContent,
  effectiveStatus,
  fmtDay,
  handle,
  money,
  resultsFor,
  statusQuery,
  totalsFor,
} from "../../utils/ads/service.js";

/*
  Admin "Ads Manager": /api/admin/ads. Open to the super admin and to team
  members holding the "ads" permission.
*/

const DAY_MS = 86400000;

const staffName = async (req) => (await User.findById(req.user.id).select("name").lean())?.name || "Admin";

const findAd = async (id, { house = false } = {}) => {
  const ad = await Ad.findOne({ _id: id, isHouse: house });
  if (!ad) throw new AdError(house ? "House ad not found" : "Ad not found", 404);
  return ad;
};

// Tell the advertiser, in the bell and by email. Never fails the action.
const tellAdvertiser = async (ad, title, message) => {
  await notifyUser({ userId: ad.advertiser, type: "ad_update", title, message, refId: ad._id, refModel: "Ad" });
  if (ad.advertiserEmail) {
    try {
      await sendEmail({
        to: ad.advertiserEmail,
        subject: title,
        html: `Hello ${escapeHtml(ad.advertiserName)},<br><br>${escapeHtml(message).replace(/\n/g, "<br>")}<br><br>You can see your ad in your HGC Radio dashboard under Ads.<br><br>The HG Radio Station Team`,
      });
    } catch (e) {
      console.error("[ads] email failed:", e?.message || e);
    }
  }
};

const label = (ad) => `"${ad.name || ad.headline || "your ad"}"`;

/* ───────────────────────── lists ───────────────────────── */

// GET /api/admin/ads?status=&q=&page=
export const listAds = handle(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 25;
  const filter = { isHouse: false, ...statusQuery(String(req.query.status || "")) };
  const q = String(req.query.q || "").trim().slice(0, 80);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$and = [{ $or: [{ name: rx }, { headline: rx }, { advertiserName: rx }, { advertiserEmail: rx }] }];
  }
  const [ads, total] = await Promise.all([
    Ad.find(filter).sort(req.query.status === "pending_review" ? { submittedAt: 1 } : { updatedAt: -1 }).skip((page - 1) * limit).limit(limit),
    Ad.countDocuments(filter),
  ]);
  const totals = await totalsFor(ads.map((a) => a._id));
  res.json({
    success: true,
    ads: ads.map((a) => ({ ...adminView(a), totals: totals[String(a._id)] || { views: 0, clicks: 0, ctr: 0 } })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// GET /api/admin/ads/summary: counts for the status cards
export const summary = handle(async (req, res) => {
  const keys = ["pending_review", "approved", "running", "paused", "rejected", "ended", "draft"];
  // drafts the advertiser removed (kept for records) don't count as drafts
  const counts = await Promise.all(keys.map((k) => Ad.countDocuments({ isHouse: false, ...(k === "draft" ? { archived: { $ne: true } } : {}), ...statusQuery(k) })));
  // any held payment waiting for a decision, in review or already rejected
  const held = await Ad.countDocuments({ isHouse: false, paymentStatus: "held" });
  res.json({ success: true, counts: Object.fromEntries(keys.map((k, i) => [k, counts[i]])), heldPayments: held });
});

// GET /api/admin/ads/:id
export const getAd = handle(async (req, res) => {
  const ad = await Ad.findById(req.params.id);
  if (!ad) throw new AdError("Ad not found", 404);
  res.json({ success: true, ad: adminView(ad), results: await resultsFor(ad) });
});

/* ───────────────────────── review ───────────────────────── */

/*
  POST /api/admin/ads/:id/approve
  If the start date has passed while the ad waited for review, the run moves to
  start now, so the advertiser still gets every day they paid for.
*/
export const approveAd = handle(async (req, res) => {
  const name = await staffName(req);
  const ad = await findAd(req.params.id);
  if (ad.status !== "pending_review") throw new AdError("Only ads waiting for review can be approved.", 409);
  if (ad.paymentStatus !== "paid")
    throw new AdError("The payment for this ad hasn't been confirmed. Check it in Authorize.Net and mark it paid first.", 409);
  checkComplete(ad);

  const now = new Date();
  let moved = "";
  if (ad.startAt < now) {
    ad.startAt = now;
    ad.endAt = new Date(now.getTime() + ad.days * DAY_MS);
    moved = ` The start date had passed, so it runs ${ad.days} days from today.`;
  }
  const done = await Ad.updateOne(
    { _id: ad._id, status: "pending_review", paymentStatus: "paid" },
    {
      $set: { status: "approved", startAt: ad.startAt, endAt: ad.endAt, reviewedAt: now, reviewedByName: name, rejectReason: "" },
      $push: { history: { at: now, byType: "admin", byName: name, action: "Approved", note: moved.trim() } },
    }
  );
  if (!done.modifiedCount) throw new AdError("Someone else just reviewed this ad. Reload to see it.", 409);
  await resolveAdminNotifications(ad._id, "Ad");

  const fresh = await Ad.findById(ad._id);
  await tellAdvertiser(
    fresh,
    "Your ad was approved",
    `Your ad ${label(fresh)} was approved. It shows from ${fmtDay(fresh.startAt)} until ${fmtDay(new Date(fresh.endAt.getTime() - 1))}.${moved}`
  );
  res.json({ success: true, ad: adminView(fresh) });
});

// POST /api/admin/ads/:id/reject  { reason }
export const rejectAd = handle(async (req, res) => {
  const name = await staffName(req);
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!reason) throw new AdError("Give the reason the advertiser will see.");
  const now = new Date();
  const done = await Ad.findOneAndUpdate(
    { _id: req.params.id, isHouse: false, status: "pending_review" },
    {
      $set: { status: "rejected", rejectReason: reason, reviewedAt: now, reviewedByName: name },
      $push: { history: { at: now, byType: "admin", byName: name, action: "Rejected", note: reason } },
    },
    { new: true }
  );
  if (!done) throw new AdError("Only ads waiting for review can be rejected.", 409);
  await resolveAdminNotifications(done._id, "Ad");
  await tellAdvertiser(
    done,
    "Your ad needs changes",
    `Your ad ${label(done)} wasn't approved: ${reason}
You can edit it and send it again without paying twice.`
  );
  res.json({ success: true, ad: adminView(done) });
});

/* ───────────────────────── running ads ───────────────────────── */

// POST /api/admin/ads/:id/pause  { reason }
export const pauseAd = handle(async (req, res) => {
  const name = await staffName(req);
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  const ad = await findAd(req.params.id);
  const st = effectiveStatus(ad);
  if (!["approved", "running"].includes(st)) throw new AdError("Only approved or running ads can be paused.", 409);
  const now = new Date();
  const done = await Ad.findOneAndUpdate(
    { _id: ad._id, status: "approved", endAt: { $gt: now } },
    {
      $set: { status: "paused", pausedAt: now, pausedReason: reason },
      $push: { history: { at: now, byType: "admin", byName: name, action: "Paused", note: reason } },
    },
    { new: true }
  );
  if (!done) throw new AdError("This ad just changed. Reload to see it.", 409);
  await tellAdvertiser(
    done,
    "Your ad was paused",
    `Your ad ${label(done)} was paused by HGC Radio${reason ? `: ${reason}` : "."} The paused days are added back if it resumes.`
  );
  res.json({ success: true, ad: adminView(done) });
});

/*
  POST /api/admin/ads/:id/resume
  The run is stretched by however much of it the pause swallowed, so the
  advertiser gets all the days they paid for.
*/
export const resumeAd = handle(async (req, res) => {
  const name = await staffName(req);
  const ad = await findAd(req.params.id);
  if (ad.status !== "paused") throw new AdError("Only paused ads can be resumed.", 409);
  const now = new Date();
  /*
    What was left of the run when it was paused (all of it, if it hadn't
    started). Resumed before its start date: the dates stand. Otherwise that
    time runs from now, even if the original end date has already passed.
  */
  const start = ad.startAt.getTime();
  const remaining = Math.max(0, ad.endAt.getTime() - Math.max(ad.pausedAt.getTime(), start));
  const endAt = now.getTime() < start ? ad.endAt : new Date(now.getTime() + remaining);
  const done = await Ad.findOneAndUpdate(
    // the same pause the numbers came from (not one started since)
    { _id: ad._id, status: "paused", pausedAt: ad.pausedAt, endAt: ad.endAt },
    {
      $set: { status: "approved", endAt, pausedAt: null, pausedReason: "" },
      $push: {
        history: { at: now, byType: "admin", byName: name, action: "Resumed", note: endAt.getTime() !== ad.endAt.getTime() ? `End moved to ${fmtDay(endAt)}` : "" },
      },
    },
    { new: true }
  );
  if (!done) throw new AdError("This ad just changed. Reload to see it.", 409);
  await tellAdvertiser(done, "Your ad is showing again", `Your ad ${label(done)} was resumed and now runs until ${fmtDay(new Date(endAt.getTime() - 1))}.`);
  res.json({ success: true, ad: adminView(done) });
});

// POST /api/admin/ads/:id/end  { note }: stop for good before its end date.
// An ad already past its end date has finished on its own: its end notice,
// with the final numbers, goes out as usual.
export const endAd = handle(async (req, res) => {
  const name = await staffName(req);
  const note = String(req.body?.note || "").trim().slice(0, 500);
  const now = new Date();
  const done = await Ad.findOneAndUpdate(
    { _id: req.params.id, isHouse: false, $or: [{ status: "paused" }, { status: "approved", endAt: { $gt: now } }] },
    {
      $set: { status: "ended", endedNotifiedAt: now },
      $push: { history: { at: now, byType: "admin", byName: name, action: "Ended early", note } },
    },
    { new: true }
  );
  if (!done) throw new AdError("Only approved, running or paused ads can be ended (this one may have finished already).", 409);
  await tellAdvertiser(done, "Your ad was stopped", `HGC Radio stopped your ad ${label(done)}${note ? `: ${note}` : "."}`);
  res.json({ success: true, ad: adminView(done) });
});

/* ───────────────────────── money ───────────────────────── */

/*
  POST /api/admin/ads/:id/payment  { status: "paid" | "failed" }
  For a held payment (Authorize.Net's fraud filter, a gateway answer we
  couldn't read, or a charge cut off mid-way): after checking it in
  Authorize.Net, the admin records whether it went through. Paid: the ad
  keeps its status (in review, or rejected). Failed: it goes back to draft so
  the advertiser can pay again.
*/
export const settlePayment = handle(async (req, res) => {
  const name = await staffName(req);
  const status = req.body?.status;
  if (!["paid", "failed"].includes(status)) throw new AdError("Say whether the payment went through.");
  const ad = await findAd(req.params.id);
  if (ad.paymentStatus !== "held") throw new AdError("This ad has no held payment.", 409);

  const now = new Date();
  const statusBefore = ad.status;
  const last = [...ad.payments].reverse().find((p) => p.status === "held");
  if (!last) throw new AdError("This ad has no held payment.", 409);
  if (status === "paid") {
    last.status = "paid";
    ad.paymentStatus = "paid";
    ad.paidAt = now;
    addHistory(ad, "admin", name, "Held payment confirmed");
  } else {
    last.status = "failed";
    ad.paymentStatus = "unpaid";
    ad.status = "draft";
    ad.submittedAt = null;
    addHistory(ad, "admin", name, "Held payment declined; back to draft");
  }
  // nothing changed it meanwhile (e.g. the advertiser resubmitting it)
  ad.$where = { paymentStatus: "held", status: statusBefore };
  await ad.save();
  if (status === "failed") {
    await resolveAdminNotifications(ad._id, "Ad");
    await tellAdvertiser(ad, "Your ad payment didn't go through", `The payment for your ad ${label(ad)} was declined. You can pay again from your dashboard.`);
  }
  res.json({ success: true, ad: adminView(ad) });
});

/*
  POST /api/admin/ads/:id/refund  { amount, note }
  Records a refund the admin made in Authorize.Net (this doesn't move money).
  A refunded rejected ad goes back to draft, so the advertiser can fix it and
  pay again; a refunded paused ad ends.
*/
export const recordRefund = handle(async (req, res) => {
  const name = await staffName(req);
  const ad = await findAd(req.params.id);
  if (ad.paymentStatus === "held")
    throw new AdError("This payment is still held, so nothing was taken. Mark it declined instead of refunding it.", 409);
  if (ad.paymentStatus !== "paid") throw new AdError("This ad has no payment to refund.", 409);
  const st = effectiveStatus(ad);
  if (!["rejected", "paused", "ended"].includes(st))
    throw new AdError("Refunds are recorded for rejected, paused or ended ads. Reject or pause it first.", 409);
  const amount = Math.round(Number(req.body?.amount) * 100) / 100;
  // Refunds add up; together they can't pass the price
  const already = Math.round((ad.refund?.amount || 0) * 100) / 100;
  const left = Math.round((ad.price - already) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > left) throw new AdError(`Enter an amount up to ${money(left)}.`);
  const total = Math.round((already + amount) * 100) / 100;
  const full = total >= ad.price;
  const note = String(req.body?.note || "").trim().slice(0, 500);
  const before = { status: ad.status, paymentStatus: ad.paymentStatus, refunded: ad.refund?.amount || 0 };
  // Ran its full course but the end notice hasn't gone out yet: send it here,
  // since ending it now takes it out of the end-notice job
  const ranOut = full && ad.status === "approved" && ad.endAt && ad.endAt <= new Date() && !ad.endedNotifiedAt;

  ad.refund = { at: new Date(), amount: total, note, byName: name };
  // and on the payment itself, so spend per period nets it out
  const paidEntry = [...ad.payments].reverse().find((p) => p.status === "paid");
  if (paidEntry) paidEntry.refunded = total;
  // Only a full refund undoes the payment. A partial one is a goodwill
  // credit: the ad keeps its paid status and stays where it is.
  if (full) {
    ad.paymentStatus = "refunded";
    if (ad.status === "rejected") {
      ad.status = "draft";
      ad.submittedAt = null;
    } else if (ad.status === "paused" || ad.status === "approved") {
      ad.status = "ended";
      ad.endedNotifiedAt = ad.endedNotifiedAt || new Date();
    }
  }
  addHistory(ad, "admin", name, `${full ? "Refund" : "Partial refund"} recorded: ${money(amount)}`, note);
  // the status and payment it was checked against, unchanged meanwhile
  // (the refund tally too, so two admins recording at once can't lose one)
  ad.$where = {
    status: before.status,
    paymentStatus: before.paymentStatus,
    "refund.amount": before.refunded ? before.refunded : { $in: [0, null] }, // null: an ad stored before refunds existed
  };
  await ad.save();
  if (ranOut) await notifyEnded(ad).catch((e) => console.error("[ads] end notice failed:", e?.message || e));
  await tellAdvertiser(ad, "Your ad was refunded", `HGC Radio refunded ${money(amount)} for your ad ${label(ad)}.${note ? ` ${note}` : ""}`);
  res.json({ success: true, ad: adminView(ad) });
});

/* ───────────────────────── house ads ───────────────────────── */

// GET /api/admin/ads/house
export const listHouse = handle(async (req, res) => {
  const ads = await Ad.find({ isHouse: true }).sort({ createdAt: -1 });
  const totals = await totalsFor(ads.map((a) => a._id));
  res.json({ success: true, ads: ads.map((a) => ({ ...adminView(a), totals: totals[String(a._id)] || { views: 0, clicks: 0, ctr: 0 } })) });
});

const houseFields = (body) => {
  const fields = cleanContent(body, { house: true });
  if ("houseActive" in body) fields.houseActive = Boolean(body.houseActive);
  return fields;
};

// POST /api/admin/ads/house
export const createHouse = handle(async (req, res) => {
  const name = await staffName(req);
  const ad = new Ad({ ...houseFields(req.body || {}), isHouse: true, status: "approved", advertiserName: "HGC Radio" });
  checkComplete(ad, { house: true });
  addHistory(ad, "admin", name, "House ad created");
  await ad.save();
  res.status(201).json({ success: true, ad: adminView(ad) });
});

// PUT /api/admin/ads/house/:id
export const updateHouse = handle(async (req, res) => {
  const name = await staffName(req);
  const ad = await findAd(req.params.id, { house: true });
  Object.assign(ad, houseFields(req.body || {}));
  checkComplete(ad, { house: true });
  addHistory(ad, "admin", name, "House ad changed");
  await ad.save();
  res.json({ success: true, ad: adminView(ad) });
});

// DELETE /api/admin/ads/house/:id (its counts go with it; it never took money)
export const deleteHouse = handle(async (req, res) => {
  const ad = await findAd(req.params.id, { house: true });
  await AdStat.deleteMany({ ad: ad._id });
  await ad.deleteOne();
  res.json({ success: true });
});

/* ───────────────────────── prices and rules ───────────────────────── */

// GET /api/admin/ads/config
export const getConfig = handle(async (req, res) => {
  res.json({ success: true, config: await AdConfig.getGlobal() });
});

const priceField = (v, label) => {
  if (v === null || v === "" || v === undefined) return null;
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new AdError(`${label} must be a price between $0 and $100,000.`);
  return n;
};

// PUT /api/admin/ads/config
export const saveConfig = handle(async (req, res) => {
  const name = await staffName(req);
  const b = req.body || {};
  const config = await AdConfig.getGlobal();
  if ("starterPrice" in b) config.starterPrice = priceField(b.starterPrice, "Starter");
  if ("standardPrice" in b) config.standardPrice = priceField(b.standardPrice, "Standard");
  if ("customPerDay" in b) config.customPerDay = priceField(b.customPerDay, "Custom per day");
  if ("whoCanAdvertise" in b) {
    if (!["anyone", "approved_sellers"].includes(b.whoCanAdvertise)) throw new AdError("Unknown choice for who may advertise.");
    config.whoCanAdvertise = b.whoCanAdvertise;
  }
  if ("contentRules" in b) {
    const list = Array.isArray(b.contentRules) ? b.contentRules : [];
    config.contentRules = list.map((r) => String(r).trim().slice(0, 200)).filter(Boolean).slice(0, 30);
  }
  if ("open" in b) config.open = Boolean(b.open);
  if (config.open && (config.starterPrice == null || config.standardPrice == null || config.customPerDay == null))
    throw new AdError("Set all three prices before opening ads to advertisers.");
  config.updatedByName = name;
  await config.save();
  res.json({ success: true, config });
});

/* ───────────────────────── results ───────────────────────── */

// GET /api/admin/ads/results?from=YYYY-MM-DD&to=YYYY-MM-DD: per ad and per advertiser
export const results = handle(async (req, res) => {
  const match = {};
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (day.test(String(req.query.from || ""))) match.day = { ...(match.day || {}), $gte: req.query.from };
  if (day.test(String(req.query.to || ""))) match.day = { ...(match.day || {}), $lte: req.query.to };

  const byAd = await AdStat.aggregate([
    { $match: match },
    { $group: { _id: "$ad", views: { $sum: "$views" }, clicks: { $sum: "$clicks" } } },
    { $sort: { views: -1 } },
    { $limit: 500 },
  ]);
  const ads = await Ad.find({ _id: { $in: byAd.map((r) => r._id) } })
    .select("name headline advertiser advertiserName isHouse status startAt endAt price paymentStatus houseActive pausedAt")
    .lean();
  const adMap = new Map(ads.map((a) => [String(a._id), a]));
  const rate = (c, v) => (v ? Math.round((c / v) * 10000) / 100 : 0);

  const adRows = byAd
    .filter((r) => adMap.has(String(r._id)))
    .map((r) => {
      const a = adMap.get(String(r._id));
      return {
        _id: r._id,
        name: a.name || a.headline || "(no name)",
        advertiserName: a.isHouse ? "HGC Radio (house ad)" : a.advertiserName,
        isHouse: a.isHouse,
        status: effectiveStatus(a),
        views: r.views,
        clicks: r.clicks,
        ctr: rate(r.clicks, r.views),
      };
    });

  const adv = new Map();
  for (const r of adRows) {
    if (r.isHouse) continue;
    const a = adMap.get(String(r._id));
    const key = String(a.advertiser);
    const t = adv.get(key) || { advertiser: a.advertiser, advertiserName: a.advertiserName, ads: 0, views: 0, clicks: 0, spent: 0 };
    adv.set(key, { ...t, ads: t.ads + 1, views: t.views + r.views, clicks: t.clicks + r.clicks });
  }
  // Money per advertiser: card payments taken in the same dates, less what
  // was refunded on them (from the payments, not the view counts)
  const paidAt = {};
  if (match.day?.$gte) paidAt.$gte = new Date(`${match.day.$gte}T00:00:00.000Z`);
  if (match.day?.$lte) paidAt.$lt = new Date(Date.parse(`${match.day.$lte}T00:00:00.000Z`) + 86400000);
  // Everyone who paid in the dates is listed, with or without views in them
  const spend = await Ad.aggregate([
    { $match: { isHouse: false, "payments.status": "paid" } },
    { $unwind: "$payments" },
    { $match: { "payments.status": "paid", ...(Object.keys(paidAt).length ? { "payments.at": paidAt } : {}) } },
    {
      $group: {
        _id: "$advertiser",
        advertiserName: { $first: "$advertiserName" },
        spent: { $sum: { $subtract: ["$payments.amount", { $ifNull: ["$payments.refunded", 0] }] } },
      },
    },
  ]);
  for (const s of spend) {
    const key = String(s._id);
    const t = adv.get(key) || { advertiser: s._id, advertiserName: s.advertiserName, ads: 0, views: 0, clicks: 0, spent: 0 };
    t.spent = Math.round(s.spent * 100) / 100;
    adv.set(key, t);
  }

  res.json({
    success: true,
    ads: adRows,
    advertisers: [...adv.values()].map((t) => ({ ...t, ctr: rate(t.clicks, t.views) })).sort((a, b) => b.views - a.views),
  });
});
