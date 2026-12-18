import mongoose from "mongoose";

/*
  Daily counts per ad, split by listener country and website vs app.
  One document per (ad, day, country, channel), incremented in place.
  `day` is a UTC date string, YYYY-MM-DD.
*/
const adStatSchema = new mongoose.Schema(
  {
    ad: { type: mongoose.Schema.Types.ObjectId, ref: "Ad", required: true },
    advertiser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    day: { type: String, required: true },
    country: { type: String, default: "unknown" },
    channel: { type: String, enum: ["web", "app"], required: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
  },
  { timestamps: false }
);

adStatSchema.index({ ad: 1, day: 1, country: 1, channel: 1 }, { unique: true });
adStatSchema.index({ advertiser: 1, day: 1 });

const AdStat = mongoose.model("AdStat", adStatSchema);
export default AdStat;

/*
  "Have we counted this visitor on this ad recently?" One short-lived document
  per (visitor, ad, kind); Mongo's TTL index drops it after the window. The
  unique index makes the check-and-insert a single atomic step.
*/
const adSeenSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  n: { type: Number, default: 0 }, // per-address counter keys only
  expiresAt: { type: Date, required: true },
});
adSeenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AdSeen = mongoose.model("AdSeen", adSeenSchema);
