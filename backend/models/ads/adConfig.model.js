import mongoose from "mongoose";

/*
  Ads Manager settings the admin changes from the Prices screen. One document,
  key "global". Prices start empty and ads are closed until the admin opens
  them, so nobody can be charged a price the station never set.
*/
const adConfigSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "global" },
    open: { type: Boolean, default: false }, // advertisers can pay for new ads
    starterPrice: { type: Number, min: 0, default: null }, // 7 days
    standardPrice: { type: Number, min: 0, default: null }, // 30 days
    customPerDay: { type: Number, min: 0, default: null },
    // "anyone": any signed-in listener or artist; "approved_sellers": approved artists only
    whoCanAdvertise: { type: String, enum: ["anyone", "approved_sellers"], default: "anyone" },
    // Shown to advertisers on the create form, and offered as reject reasons
    contentRules: { type: [String], default: [] },
    updatedByName: { type: String, default: "" },
  },
  { timestamps: true }
);

adConfigSchema.statics.getGlobal = function () {
  return this.findOneAndUpdate(
    { key: "global" },
    { $setOnInsert: { key: "global" } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

const AdConfig = mongoose.model("AdConfig", adConfigSchema);
export default AdConfig;
