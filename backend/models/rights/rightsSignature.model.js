import mongoose from "mongoose";
import { SIGNATURE_STATUSES } from "../../utils/rights/constants.js";

/*
  One request for one person to sign one version of the agreement.

  The artist signs inside their own account; everyone else signs through a
  single-use link. Either way the signer confirms a code sent to their email,
  and the record keeps what makes an electronic signature hold up: name, email,
  time, IP, browser, consent to electronic records, and the fingerprint of the
  exact document signed. Only the hash of the link token is stored.

  A new version of the agreement cancels the open requests of the old one:
  people always sign what is current.
*/
const eventSchema = new mongoose.Schema(
  { at: { type: Date, default: Date.now }, action: String, ip: String },
  { _id: false }
);

const rightsSignatureSchema = new mongoose.Schema(
  {
    application: { type: mongoose.Schema.Types.ObjectId, ref: "RightsApplication", required: true, index: true },
    version: { type: Number, required: true },
    document: { type: mongoose.Schema.Types.ObjectId, required: true }, // the agreement version
    documentHash: { type: String, required: true },
    holderId: { type: mongoose.Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    email: { type: String, default: "" },
    isApplicant: { type: Boolean, default: false },
    // what this person signs for, in words, for the signing page and certificate
    scope: { type: String, default: "" },

    // no default: a sparse unique index skips a missing field but not a null
    tokenHash: { type: String, index: { unique: true, sparse: true } },
    expiresAt: { type: Date, default: null },
    status: { type: String, enum: SIGNATURE_STATUSES, default: "pending", index: true },

    otpHash: { type: String, default: null },
    otpExpiresAt: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    // wrong codes over the life of this request; a new code does not reset it
    otpFailsTotal: { type: Number, default: 0 },
    otpSentAt: { type: Date, default: null },
    emailVerifiedAt: { type: Date, default: null },

    signatureType: { type: String, enum: ["typed", "drawn", null], default: null },
    signedName: { type: String, default: "" },
    signatureImage: { type: String, default: "", select: false }, // PNG data URL when drawn
    consentAt: { type: Date, default: null },
    signedAt: { type: Date, default: null },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },

    declinedAt: { type: Date, default: null },
    declineReason: { type: String, default: "", maxlength: 2000 },

    inviteSentAt: { type: Date, default: null },
    inviteCount: { type: Number, default: 0 },
    inviteDelivered: { type: Boolean, default: null }, // what the mail relay answered
    viewedAt: { type: Date, default: null },

    events: { type: [eventSchema], default: [] },
  },
  { timestamps: true }
);

rightsSignatureSchema.index({ application: 1, version: 1, holderId: 1 }, { unique: true });

const RightsSignature = mongoose.model("RightsSignature", rightsSignatureSchema);
export default RightsSignature;
