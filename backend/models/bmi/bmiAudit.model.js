import mongoose from "mongoose";

/*
  Who did what, and when: every edit, report download and tier change in the BMI
  system. Append-only — nothing in the app updates or deletes these.
*/
const bmiAuditSchema = new mongoose.Schema(
  {
    action: { type: String, required: true }, // e.g. "revenue.create", "report.download"
    entity: { type: String, default: "" },
    entityId: { type: String, default: "" },
    summary: { type: String, default: "" },
    byUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    byName: { type: String, default: "system" },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

bmiAuditSchema.index({ createdAt: -1 });

const BmiAudit = mongoose.model("BmiAudit", bmiAuditSchema);
export default BmiAudit;
