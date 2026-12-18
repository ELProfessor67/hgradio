import mongoose from "mongoose";
import { REQUEST_TYPES, SUBMISSION_METHODS, SUBMISSION_STATUSES, keysOf } from "../../utils/rights/constants.js";

/*
  One package to one organization, and everything that happened to it.

  Sending is recorded, never assumed: an admin (or the artist, for "I will send
  it myself") says how, when and to whom it went, and attaches the receipt.
  Each response is a separate event. Only "approved" means a written approval,
  and that is the only status that can back a clearance.

  An organization that takes only its own portal, form or mail is an admin task
  (status "ready"), never an email sent anyway.
*/
const eventSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  status: { type: String, enum: keysOf(SUBMISSION_STATUSES), required: true },
  note: { type: String, default: "", maxlength: 4000 },
  documentId: { type: mongoose.Schema.Types.ObjectId, default: null },
  byType: { type: String, enum: ["artist", "admin", "system"], default: "admin" },
  byName: { type: String, default: "" },
});

const agencySubmissionSchema = new mongoose.Schema(
  {
    application: { type: mongoose.Schema.Types.ObjectId, ref: "RightsApplication", required: true, index: true },
    agency: { type: mongoose.Schema.Types.ObjectId, ref: "RightsAgency", required: true },
    agencyName: { type: String, default: "" },
    requestType: { type: String, enum: keysOf(REQUEST_TYPES), default: "notice" },
    sentBy: { type: String, enum: ["artist", "hgc"], default: "hgc" },
    version: { type: Number, default: 0 }, // agreement version the package carries
    letterDocument: { type: mongoose.Schema.Types.ObjectId, default: null },
    packageDocument: { type: mongoose.Schema.Types.ObjectId, default: null },

    method: { type: String, enum: keysOf(SUBMISSION_METHODS), default: "unknown" },
    recipient: { type: String, default: "", maxlength: 500 }, // address, portal, department
    sentAt: { type: Date, default: null },
    sentByName: { type: String, default: "" },
    copiedTo: { type: String, default: "", maxlength: 500 },
    reference: { type: String, default: "", maxlength: 200 }, // agency case or ticket number

    status: { type: String, enum: keysOf(SUBMISSION_STATUSES), default: "ready", index: true },
    followUpAt: { type: Date, default: null },
    events: { type: [eventSchema], default: [] },
  },
  { timestamps: true }
);

agencySubmissionSchema.index({ application: 1, agency: 1, version: 1 }, { unique: true });

const AgencySubmission = mongoose.model("AgencySubmission", agencySubmissionSchema);
export default AgencySubmission;
