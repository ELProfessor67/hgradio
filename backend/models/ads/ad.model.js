import mongoose from "mongoose";
import { AD_STATUSES, BUTTON_LABELS, PACKAGES, PLACEMENTS, TEMPLATES } from "../../utils/ads/constants.js";

/*
  One ad, from draft to ended. Also used for the station's own "house ads"
  (isHouse: true), which fill empty spots, are never paid for and have no dates.

  Stored statuses: draft, pending_review, rejected, approved, paused, ended.
  "Running" is never stored: an approved ad is running while now is between
  startAt and endAt (see effectiveStatus in utils/ads/service.js), so nothing
  has to flip a flag at midnight for an ad to start or stop.
*/

const paymentAttemptSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    // pending: being charged right now, or cut off mid-charge (see sweepStuckPayments)
    status: { type: String, enum: ["pending", "paid", "held", "failed"], required: true },
    attemptId: { type: String, default: "" },
    invoice: { type: String, default: "" }, // our reference on the Authorize.Net transaction
    transactionId: { type: String, default: "" },
    error: { type: String, default: "" },
    cardLast4: { type: String, default: "" },
    refunded: { type: Number, default: 0 }, // recorded refunds against this payment
    ip: { type: String, default: "" }, // hashed address it came from (card-testing limit)
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const historySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    byType: { type: String, enum: ["advertiser", "admin", "system"], required: true },
    byName: { type: String, default: "" },
    action: { type: String, required: true },
    note: { type: String, default: "" },
  },
  { _id: false }
);

const adSchema = new mongoose.Schema(
  {
    isHouse: { type: Boolean, default: false, index: true },
    advertiser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    advertiserName: { type: String, default: "" },
    advertiserEmail: { type: String, default: "" },

    name: { type: String, trim: true, maxlength: 80, default: "" }, // the advertiser's own label

    template: { type: String, enum: TEMPLATES, required: true },
    mediaUrl: { type: String, trim: true, maxlength: 600, default: "" },
    mediaType: { type: String, enum: ["image", "video", ""], default: "" },
    headline: { type: String, trim: true, maxlength: 60, default: "" },
    body: { type: String, trim: true, maxlength: 140, default: "" },
    buttonLabel: { type: String, enum: [...BUTTON_LABELS, ""], default: "" },
    link: { type: String, trim: true, maxlength: 600, default: "" },

    // Audience. Empty countries = everywhere. states only narrow US.
    countries: { type: [String], default: [] },
    states: { type: [String], default: [] },

    placements: { type: [{ type: String, enum: PLACEMENTS }], default: [] },

    package: { type: String, enum: [...PACKAGES, ""], default: "" },
    days: { type: Number, min: 0, max: 365, default: 0 },
    startAt: { type: Date, default: null },
    endAt: { type: Date, default: null },
    price: { type: Number, min: 0, default: 0 }, // what was (or will be) charged

    status: { type: String, enum: AD_STATUSES, default: "draft", index: true },
    rejectReason: { type: String, default: "" },
    pausedReason: { type: String, default: "" },
    pausedAt: { type: Date, default: null },

    // Money. paymentStatus says whether the price was captured.
    paymentStatus: { type: String, enum: ["unpaid", "paid", "held", "refunded"], default: "unpaid" },
    payments: { type: [paymentAttemptSchema], default: [] },
    paidAt: { type: Date, default: null },
    payingSince: { type: Date, default: null }, // lock while a card is being charged
    refund: {
      at: { type: Date, default: null },
      amount: { type: Number, default: 0 },
      note: { type: String, default: "" },
      byName: { type: String, default: "" },
    },

    submittedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedByName: { type: String, default: "" },
    endedNotifiedAt: { type: Date, default: null },

    // House ads only: shown when on
    houseActive: { type: Boolean, default: true },
    // A fully refunded draft the advertiser removed: hidden from them, kept
    // for the station's records (money went in and out on it)
    archived: { type: Boolean, default: false },

    history: { type: [historySchema], default: [] },
  },
  { timestamps: true }
);

adSchema.index({ status: 1, startAt: 1, endAt: 1 });
adSchema.index({ advertiser: 1, createdAt: -1 });
// the card-testing limits count recent attempts on every payment
adSchema.index({ "payments.at": 1 });

const Ad = mongoose.model("Ad", adSchema);
export default Ad;
