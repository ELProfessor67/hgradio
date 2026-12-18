import Ad from "../../models/ads/ad.model.js";
import { notifyAdmin, notifyUser } from "../notify.js";
import { sendEmail } from "../util.js";
import { stuckPaymentMs } from "./constants.js";
import { escapeHtml, money, totalsFor } from "./service.js";

/*
  Two jobs that run every few minutes.

  sendEndNotices tells advertisers when an ad's run is over, with its final
  numbers. An ad ends by its date with nothing changing in the database, so
  this looks for approved ads past their end date not yet announced. Claiming
  each one with endedNotifiedAt first means two backend processes never send
  the same notice twice.

  sweepStuckPayments finds card payments that were cut off mid-charge (the
  server stopped, or the result couldn't be saved) and hands each to an admin
  as a held payment to check in Authorize.Net by its invoice number.
*/

const EVERY_MS = 10 * 60 * 1000;

export const notifyEnded = async (ad) => {
  const t = (await totalsFor([ad._id]))[String(ad._id)] || { views: 0, clicks: 0, ctr: 0 };
  const name = `"${ad.name || ad.headline || "your ad"}"`;
  const message = `Your ad ${name} has finished its run. It was seen ${t.views} times and clicked ${t.clicks} times (${t.ctr}% click rate).`;
  await notifyUser({ userId: ad.advertiser, type: "ad_update", title: "Your ad has ended", message, refId: ad._id, refModel: "Ad" });
  if (ad.advertiserEmail) {
    await sendEmail({
      to: ad.advertiserEmail,
      subject: "Your ad has ended",
      html: `Hello ${escapeHtml(ad.advertiserName)},<br><br>${escapeHtml(message)}<br><br>Thank you for advertising with HGC Radio.<br><br>The HG Radio Station Team`,
    });
  }
};

export const sendEndNotices = async (now = new Date()) => {
  let sent = 0;
  for (let i = 0; i < 100; i++) {
    const ad = await Ad.findOneAndUpdate(
      { isHouse: false, status: "approved", endAt: { $lte: now }, endedNotifiedAt: null },
      { $set: { endedNotifiedAt: now }, $push: { history: { at: now, byType: "system", byName: "", action: "Ended" } } },
      { new: true }
    );
    if (!ad) break;
    // One failed notice must not stop the others
    try {
      await notifyEnded(ad);
      sent++;
    } catch (e) {
      console.error(`[ads] end notice for ${ad._id} failed:`, e?.message || e);
    }
  }
  return sent;
};

export const sweepStuckPayments = async (now = new Date()) => {
  const cutoff = new Date(now.getTime() - stuckPaymentMs());
  let moved = 0;
  for (let i = 0; i < 100; i++) {
    // "$" below is the stuck entry matched here
    const ad = await Ad.findOneAndUpdate(
      { isHouse: false, status: "draft", payments: { $elemMatch: { status: "pending", at: { $lt: cutoff } } } },
      {
        $set: {
          "payments.$.status": "held",
          "payments.$.error": "The server stopped before the card result was saved. Check Authorize.Net for this invoice before approving.",
          paymentStatus: "held",
          paidAt: null,
          status: "pending_review",
          submittedAt: now,
          payingSince: null,
          rejectReason: "",
        },
        $push: { history: { at: now, byType: "system", byName: "", action: "Payment needs checking", note: "The card result wasn't saved" } },
      },
      { new: true }
    );
    if (!ad) break;
    moved++;
    const p = ad.payments.find((x) => x.status === "held" && x.error.startsWith("The server stopped"));
    try {
      await notifyAdmin({
        type: "ad_submitted",
        title: "Ad payment needs checking",
        message: `A ${money(ad.price)} card payment for "${ad.name || ad.headline || "an ad"}" by ${ad.advertiserName || "an advertiser"} was cut off before its result was saved. Look up invoice ${p?.invoice || "(none)"} in Authorize.Net, then mark the payment paid or declined.`,
        refId: ad._id,
        refModel: "Ad",
        requiresAction: true,
      });
    } catch (e) {
      console.error(`[ads] stuck payment notice for ${ad._id} failed:`, e?.message || e);
    }
  }
  return moved;
};

let timer = null;
export const startEndNotices = () => {
  if (timer || process.env.ADS_END_NOTICES === "off") return;
  const run = () => {
    sendEndNotices().catch((e) => console.error("[ads] end notices:", e?.message || e));
    sweepStuckPayments().catch((e) => console.error("[ads] stuck payments:", e?.message || e));
  };
  run(); // once at start: a restart is exactly when a charge may have been cut off
  timer = setInterval(run, EVERY_MS);
  timer.unref?.();
};
