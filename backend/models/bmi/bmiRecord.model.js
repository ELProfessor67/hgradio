import mongoose from "mongoose";

/*
  Kept documents: BMI agreements, correspondence, streaming-provider reports and
  every report submitted to BMI — with who added it and when.
*/
export const RECORD_TYPES = [
  "agreement",
  "correspondence",
  "provider_report",
  "submitted_report",
  "other",
];

const bmiRecordSchema = new mongoose.Schema(
  {
    type: { type: String, enum: RECORD_TYPES, required: true },
    title: { type: String, required: true, trim: true },
    date: { type: Date, required: true },
    url: { type: String, default: "", trim: true },
    notes: { type: String, default: "" },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true, versionKey: false }
);

bmiRecordSchema.index({ date: -1 });

const BmiRecord = mongoose.model("BmiRecord", bmiRecordSchema);
export default BmiRecord;
