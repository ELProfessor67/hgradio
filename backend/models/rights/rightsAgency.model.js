import mongoose from "mongoose";
import { AGENCY_CATEGORIES, SUBMISSION_METHODS, keysOf } from "../../utils/rights/constants.js";

/*
  The organization directory (BMI, ASCAP, SoundExchange…). Editable by admins,
  because contact routes change: nothing here is hard-coded as a permanent fact.

  A letter can only go to an organization in this directory, and HGC Radio
  sends one itself only when the row is verified. An unverified row still shows
  to artists (so they can name their organization), but with a warning and no
  sending.
*/
const rightsAgencySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, enum: keysOf(AGENCY_CATEGORIES), default: "composition_performance" },
    handles: { type: String, default: "", maxlength: 300 }, // what it handles, in plain words
    department: { type: String, default: "", maxlength: 200 },
    email: { type: String, default: "", trim: true, lowercase: true, maxlength: 200 },
    portalUrl: { type: String, default: "", trim: true, maxlength: 500 },
    mailingAddress: { type: String, default: "", maxlength: 500 },
    website: { type: String, default: "", trim: true, maxlength: 300 },
    submissionMethod: { type: String, enum: keysOf(SUBMISSION_METHODS), default: "unknown" },
    instructions: { type: String, default: "", maxlength: 4000 }, // shown to artists
    requirements: { type: String, default: "", maxlength: 4000 }, // organization-specific rules
    requiredForms: { type: String, default: "", maxlength: 1000 },
    verifiedAt: { type: Date, default: null },
    verifiedByName: { type: String, default: "" },
    showToArtists: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 100 },
  },
  { timestamps: true }
);

rightsAgencySchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

const RightsAgency = mongoose.model("RightsAgency", rightsAgencySchema);
export default RightsAgency;

// Starting points from the blueprint. No email addresses: those are entered
// only once someone at HGC has verified them.
export const DEFAULT_AGENCIES = [
  { name: "BMI", category: "composition_performance", website: "https://www.bmi.com/contact-us", handles: "Performing rights in songs (compositions)", sortOrder: 1 },
  { name: "ASCAP", category: "composition_performance", website: "https://www.ascap.com", handles: "Performing rights in songs (compositions)", sortOrder: 2 },
  { name: "SESAC", category: "composition_performance", website: "https://www.sesac.com", handles: "Performing rights in songs (compositions)", sortOrder: 3 },
  { name: "Global Music Rights (GMR)", category: "composition_performance", website: "https://globalmusicrights.com", handles: "Performing rights in songs; confirm repertoire and licensing route", sortOrder: 4 },
  { name: "SoundExchange", category: "sound_recording", website: "https://www.soundexchange.com", handles: "Digital radio performance of sound recordings (masters)", sortOrder: 5 },
  { name: "AllTrack", category: "composition_performance", website: "https://alltrack.com", handles: "Performing rights in songs; verify repertoire and current process", sortOrder: 6 },
  { name: "Pro Music Rights", category: "composition_performance", website: "https://promusicrights.com", handles: "Performing rights in songs; verify current status and repertoire", sortOrder: 7 },
  { name: "SOCAN", category: "composition_performance", website: "https://www.socan.com", handles: "Canada: performing rights in songs", sortOrder: 8 },
];

let seeded = false;
// Fills an empty directory once. Never overwrites what an admin has edited.
export const ensureDefaultAgencies = async () => {
  if (seeded) return;
  const count = await RightsAgency.estimatedDocumentCount();
  if (count === 0) {
    try {
      await RightsAgency.insertMany(DEFAULT_AGENCIES, { ordered: false });
    } catch (e) {
      // a second instance seeding at the same moment hits the unique index; fine
      if (e?.code !== 11000 && !String(e?.message || "").includes("E11000")) throw e;
    }
  }
  seeded = true;
};
