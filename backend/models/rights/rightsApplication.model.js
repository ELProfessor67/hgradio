import mongoose from "mongoose";
import {
  APPLICATION_STATUSES,
  CLEARANCE_STATUSES,
  DELIVERY,
  HOLDER_ROLES,
  REQUEST_TYPES,
  RIGHTS_TYPES,
  USES,
  keysOf,
} from "../../utils/rights/constants.js";

/*
  One rights authorization for one album: the "Rights Passport".

  Built around each song, not the album: every track lists which person holds
  which right and what share, and each track is cleared use by use. The album
  number is HGC-<year>-<6 digits>; a track is that number + "-T03".

  People are listed once per application (holders) and linked to tracks through
  tracks[].rights, so a songwriter on five songs signs once.
*/

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, default: "", maxlength: 200 },
    line2: { type: String, default: "", maxlength: 200 },
    city: { type: String, default: "", maxlength: 100 },
    state: { type: String, default: "", maxlength: 100 },
    zip: { type: String, default: "", maxlength: 30 },
    country: { type: String, default: "", maxlength: 100 },
  },
  { _id: false }
);

const holderSchema = new mongoose.Schema({
  legalName: { type: String, required: true, trim: true, maxlength: 200 },
  email: { type: String, default: "", trim: true, lowercase: true, maxlength: 200 },
  phone: { type: String, default: "", maxlength: 50 },
  entityType: { type: String, enum: ["person", "company"], default: "person" },
  roles: { type: [{ type: String, enum: keysOf(HOLDER_ROLES) }], default: [] },
  pro: { type: String, default: "", maxlength: 120 }, // organization name as chosen
  memberNumber: { type: String, default: "", maxlength: 100 },
  publisherAccount: { type: String, default: "", maxlength: 200 },
  authorityNote: { type: String, default: "", maxlength: 2000 }, // why they can grant it
  authorityDocumentIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  isApplicant: { type: Boolean, default: false },
});

const trackRightSchema = new mongoose.Schema(
  {
    holderId: { type: mongoose.Schema.Types.ObjectId, required: true },
    rightsType: { type: String, enum: keysOf(RIGHTS_TYPES), required: true },
    share: { type: Number, min: 0, max: 100, default: 100 },
  },
  { _id: false }
);

const clearanceSchema = new mongoose.Schema(
  {
    use: { type: String, enum: keysOf(USES), required: true },
    status: { type: String, enum: CLEARANCE_STATUSES, default: "pending" },
    territory: { type: String, default: "", maxlength: 200 },
    term: { type: String, default: "", maxlength: 200 },
    // what the clearance rests on: the executed agreement, or an agency approval
    evidenceDocumentId: { type: mongoose.Schema.Types.ObjectId, default: null },
    evidenceSubmissionId: { type: mongoose.Schema.Types.ObjectId, default: null },
    note: { type: String, default: "", maxlength: 2000 },
    updatedAt: { type: Date, default: null },
    updatedByName: { type: String, default: "" },
  },
  { _id: false }
);

const trackSchema = new mongoose.Schema({
  trackNo: { type: Number, required: true },
  songId: { type: mongoose.Schema.Types.ObjectId, default: null }, // album.songs[]._id
  title: { type: String, required: true, trim: true, maxlength: 300 },
  isrc: { type: String, default: "", trim: true, uppercase: true, maxlength: 20 },
  source: { type: String, enum: ["album", "airplay", "manual"], default: "manual" },
  musicWork: { type: mongoose.Schema.Types.ObjectId, ref: "BmiMusicWork", default: null },
  producers: { type: [String], default: [] },
  musicians: { type: [String], default: [] },
  rights: { type: [trackRightSchema], default: [] },
  clearance: { type: [clearanceSchema], default: [] },
});

const agencySelectionSchema = new mongoose.Schema({
  agency: { type: mongoose.Schema.Types.ObjectId, ref: "RightsAgency", required: true },
  agencyName: { type: String, default: "" }, // snapshot, for the letter and old records
  requestType: { type: String, enum: keysOf(REQUEST_TYPES), default: "notice" },
  delivery: { type: String, enum: keysOf(DELIVERY), default: "self" },
  memberName: { type: String, default: "", maxlength: 200 },
  memberNumber: { type: String, default: "", maxlength: 100 },
  publisherAccount: { type: String, default: "", maxlength: 200 },
  titlesAdministered: { type: String, default: "", maxlength: 2000 },
  authorityNote: { type: String, default: "", maxlength: 2000 },
});

const historySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    actorType: { type: String, enum: ["artist", "admin", "signer", "system"], default: "system" },
    actorName: { type: String, default: "" },
    action: { type: String, required: true },
    detail: { type: String, default: "" },
    ip: { type: String, default: "" },
  },
  { _id: false }
);

const rightsApplicationSchema = new mongoose.Schema(
  {
    passportNo: { type: String, required: true, unique: true },
    album: { type: mongoose.Schema.Types.ObjectId, ref: "Album", required: true }, // indexed below
    artistUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },

    // album snapshot, so the record reads the same if the album is edited later
    albumTitle: { type: String, default: "" },
    albumArtist: { type: String, default: "" }, // as credited
    releaseYear: { type: Number, default: null },
    coverImg: { type: String, default: "" },
    genre: { type: String, default: "" },
    primaryLanguage: { type: String, default: "" },

    applicant: {
      legalName: { type: String, default: "", maxlength: 200 },
      stageName: { type: String, default: "", maxlength: 200 },
      company: { type: String, default: "", maxlength: 200 },
      email: { type: String, default: "", maxlength: 200 },
      phone: { type: String, default: "", maxlength: 50 },
      address: { type: addressSchema, default: () => ({}) },
      roles: { type: [{ type: String, enum: keysOf(HOLDER_ROLES) }], default: [] },
      pro: { type: String, default: "", maxlength: 120 },
      memberNumber: { type: String, default: "", maxlength: 100 },
      biography: { type: String, default: "", maxlength: 5000 },
      repName: { type: String, default: "", maxlength: 200 },
      repTitle: { type: String, default: "", maxlength: 200 },
      repEmail: { type: String, default: "", maxlength: 200 },
    },

    holders: { type: [holderSchema], default: [] },
    tracks: { type: [trackSchema], default: [] },

    uses: {
      broadcast: { type: Boolean, default: true },
      promotional: { type: Boolean, default: true },
      likeness: { type: Boolean, default: true },
      store: { type: Boolean, default: false },
      download: { type: Boolean, default: false },
      rewards: { type: Boolean, default: false },
    },
    territory: { type: String, default: "Worldwide", maxlength: 200 },
    term: { type: String, default: "Until withdrawn in writing", maxlength: 200 },
    limitations: { type: String, default: "", maxlength: 2000 },

    agencies: { type: [agencySelectionSchema], default: [] },

    explanationAcceptedAt: { type: Date, default: null },
    accuracyConfirmedAt: { type: Date, default: null },

    status: { type: String, enum: keysOf(APPLICATION_STATUSES), default: "draft", index: true },
    // false once withdrawn: lets the album start a fresh application
    open: { type: Boolean, default: true },
    version: { type: Number, default: 0 }, // version of the agreement out for signature
    agreementDocument: { type: mongoose.Schema.Types.ObjectId, default: null }, // current unsigned version
    executedDocument: { type: mongoose.Schema.Types.ObjectId, default: null },
    submittedAt: { type: Date, default: null },
    executedAt: { type: Date, default: null },

    returnReason: { type: String, default: "", maxlength: 2000 }, // why it went back to the artist
    adminNote: { type: String, default: "", maxlength: 4000 },
    suspendedReason: { type: String, default: "", maxlength: 2000 },
    // the status it had when suspended, so reinstating returns it there (an
    // amendment in progress goes back to the artist, never to "signed")
    albumHeldBeforeSuspend: { type: Boolean, default: false },
    // the signed version's answers, kept while an amendment is open so it can be cancelled
    amendmentBase: { type: mongoose.Schema.Types.Mixed, default: null },
    // the highest version number ever used, so a cancelled amendment's number is never reused
    highestVersion: { type: Number, default: 0 },
    suspendedFromStatus: { type: String, default: "" },
    // set while a submit is being processed, so a double click can't make two versions
    submittingAt: { type: Date, default: null },
    // each song's BMI rights status before a suspension set it to "dispute",
    // so reinstating puts back what an admin had decided, not a blank status
    bmiStatusBeforeSuspend: {
      type: [{ _id: false, work: { type: mongoose.Schema.Types.ObjectId }, status: { type: String } }],
      default: [],
    },
    withdrawnAt: { type: Date, default: null },
    withdrawReason: { type: String, default: "", maxlength: 2000 },

    history: { type: [historySchema], default: [] },
  },
  { timestamps: true }
);

// One open application per album; a withdrawn one may be followed by a new one
rightsApplicationSchema.index(
  { album: 1 },
  { unique: true, partialFilterExpression: { open: true } }
);

const RightsApplication = mongoose.model("RightsApplication", rightsApplicationSchema);
export default RightsApplication;

/*
  Sequential passport numbers: HGC-2026-000125. A counter document per year,
  incremented atomically, so two submissions can never take the same number.
*/
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
const RightsCounter = mongoose.model("RightsCounter", counterSchema);

export const nextPassportNo = async (now = new Date()) => {
  const year = now.getUTCFullYear();
  const c = await RightsCounter.findOneAndUpdate(
    { _id: `passport-${year}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `HGC-${year}-${String(c.seq).padStart(6, "0")}`;
};

export const trackPassportNo = (passportNo, trackNo) => `${passportNo}-T${String(trackNo).padStart(2, "0")}`;
