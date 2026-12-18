import mongoose from "mongoose";

/*
  Every file the rights system keeps: generated PDFs (the agreement out for
  signature, the executed copy, agency letters and packages) and uploads
  (authority evidence, agency responses, delivery receipts).

  Stored in the database, not on Cloudinary: these hold names, addresses and
  membership numbers, and the site's Cloudinary uploads are public links. The
  bytes live in this collection on their own so lists never load them.

  A document is never edited. A change makes a new version; sha256 is taken of
  the exact bytes stored, so any later change is detectable.
*/
export const DOCUMENT_KINDS = [
  "agreement",        // unsigned agreement + song schedule, the version people sign
  "executed",         // the same with every signature and the signature certificate
  "agency_letter",    // one organization's letter
  "agency_package",   // letter + executed agreement, ready to send
  "authority",        // evidence someone may grant a right (split sheet, license…)
  "agency_response",  // what an organization sent back
  "delivery_evidence",// receipt, portal confirmation, mail tracking
  "other",
];

const rightsDocumentSchema = new mongoose.Schema(
  {
    application: { type: mongoose.Schema.Types.ObjectId, ref: "RightsApplication", required: true, index: true },
    kind: { type: String, enum: DOCUMENT_KINDS, required: true },
    version: { type: Number, default: 0 },
    agency: { type: mongoose.Schema.Types.ObjectId, ref: "RightsAgency", default: null },
    submission: { type: mongoose.Schema.Types.ObjectId, default: null },
    filename: { type: String, required: true, maxlength: 200 },
    contentType: { type: String, default: "application/pdf" },
    size: { type: Number, default: 0 },
    sha256: { type: String, required: true },
    data: { type: Buffer, required: true, select: false },
    note: { type: String, default: "", maxlength: 1000 },
    createdByType: { type: String, enum: ["artist", "admin", "signer", "system"], default: "system" },
    createdByName: { type: String, default: "" },
    superseded: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const RightsDocument = mongoose.model("RightsDocument", rightsDocumentSchema);
export default RightsDocument;
