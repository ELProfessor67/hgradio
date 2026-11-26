import mongoose from "mongoose";

/*
  The digital rights file for one track.

  Created automatically the first time a track plays, with rightsStatus
  "incomplete". It is never marked independent automatically — an artist saying
  they own the recording is not enough; an admin has to verify and set it.
*/
export const RIGHTS_STATUSES = [
  "verified_independent", // Verified independent rights
  "direct_license",       // Directly licensed to HGC
  "bmi",                  // BMI affiliated
  "other_pro",            // Other PRO affiliated
  "incomplete",           // Ownership information incomplete
  "dispute",              // Rights dispute or restriction
];

export const PROS = ["unknown", "BMI", "ASCAP", "SESAC", "GMR", "Other", "None"];

const documentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, default: "", trim: true },
    note: { type: String, default: "" },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const musicWorkSchema = new mongoose.Schema(
  {
    // normalised "title|artist" — how plays find their rights file
    key: { type: String, required: true, unique: true },

    title: { type: String, required: true },
    artist: { type: String, default: "" }, // featured artist as shown on air

    // music counts toward BMI streaming hours; spoken_word does not
    contentType: { type: String, enum: ["music", "spoken_word"], default: "music" },

    // Artist identity
    artistLegalName: { type: String, default: "" },
    artistContact: { type: String, default: "" },

    // Ownership
    songwriters: { type: [String], default: [] },
    publishers: { type: [String], default: [] },
    masterOwner: { type: String, default: "" },      // sound recording owner
    compositionOwner: { type: String, default: "" }, // underlying composition owner
    pro: { type: String, enum: PROS, default: "unknown" },
    proOther: { type: String, default: "" },

    // Agreement
    agreementSigned: { type: Boolean, default: false },
    agreementDate: { type: Date, default: null },
    ownershipWarranty: { type: Boolean, default: false },
    directLicenseGranted: { type: Boolean, default: false },
    licenseExpiresAt: { type: Date, default: null },
    bmiDirectLicenseNotice: { type: String, default: "" }, // evidence / reference
    documents: { type: [documentSchema], default: [] },

    rightsStatus: { type: String, enum: RIGHTS_STATUSES, default: "incomplete", index: true },
    notes: { type: String, default: "" },

    // Link to the uploaded album, when the track came through the site
    album: { type: mongoose.Schema.Types.ObjectId, ref: "Album", default: null },
    artistUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // What the artist declared on the album upload form — evidence, not verification
    declaredOwnership: { type: String, default: "" },
    declaredSignatureName: { type: String, default: "" },
    declaredSignatureDate: { type: Date, default: null },
    durationSec: { type: Number, default: 0 },

    firstPlayedAt: { type: Date, default: null },
    lastPlayedAt: { type: Date, default: null },

    updatedByName: { type: String, default: "" },
  },
  { timestamps: true, versionKey: false }
);

musicWorkSchema.index({ title: 1, artist: 1 });

const MusicWork = mongoose.model("BmiMusicWork", musicWorkSchema);
export default MusicWork;
