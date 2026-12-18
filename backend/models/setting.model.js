import mongoose from "mongoose";

/*
  Station-wide settings the admin can change from the panel.

  A single document, found by `key: "global"`. Kept as a collection rather than
  env vars because the admin must be able to change these without a redeploy.
*/
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "global" },


    serviceFeePercent: { type: Number, default: 20, min: 0, max: 100 },

    // Music rights authorizations
    rightsContactEmail: { type: String, default: "", trim: true, maxlength: 200 }, // printed on agency letters
    rightsRepName: { type: String, default: "", trim: true, maxlength: 200 },      // HGC's authorized representative
    rightsRepTitle: { type: String, default: "", trim: true, maxlength: 200 },
    // When on, an album with a rights record can be approved for the store only
    // once every track is cleared for store use. Off by default: turning it on
    // is the station's decision, and albums without a record are not affected.
    requireStoreClearance: { type: Boolean, default: false },

    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);


settingSchema.statics.getGlobal = function () {
  return this.findOneAndUpdate(
    { key: "global" },
    { $setOnInsert: { key: "global" } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

const Setting = mongoose.model("Setting", settingSchema);
export default Setting;
