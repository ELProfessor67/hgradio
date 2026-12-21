import mongoose from "mongoose";

// Define the sub-schema for songs
const audioSchema = new mongoose.Schema({
  name: { type: String, required: true },
  duration: { type: Number, required: true },
  url: { type: String, required: true },
  views: { type: Number, default: 0 },
});

const albumSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    artist: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User" },
    // name: { type: String, required: true },
    releaseYear: { type: Number, required: true },
    price: { type: Number, required: true },
    description: { type: String, required: true },
    coverImg: { type: String, required: true },
    songs: { type: [audioSchema], default: [] },
    // Agreement Form Fields
    genre: { type: String, default: "" },
    primaryLanguage: { type: String, default: "" },
    ownershipConfirmation: { type: String, enum: ["sole_owner", "obtained_permission"], required: true },
    rightsAuthorizationDescription: { type: String, default: "" },
    confirmRights: { type: Boolean, required: true },
    confirmNoInfringement: { type: Boolean, required: true },
    confirmContributorsApproved: { type: Boolean, required: true },
    grantLicense: { type: Boolean, required: true },
    acceptResponsibility: { type: Boolean, required: true },
    understandRemovalPolicy: { type: Boolean, required: true },
    indemnifyHGC: { type: Boolean, required: true },
    agreeGoverningLaw: { type: Boolean, required: true },
    agreeLegalCosts: { type: Boolean, required: true },
    confirmReadUnderstood: { type: Boolean, required: true },
    signatureFullName: { type: String, required: true },
    signatureTyped: { type: String, required: true },
    signatureDate: { type: Date, required: true },
    
    // Approval
    approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    approvalReason: { type: String, default: "" },
    approvedAt: { type: Date },
    /*
      "panel" = added by an admin from music already uploaded through the DJ
      panel. Those songs already live in the panel, so hgdjSync must never
      push these albums back (it would duplicate or take over the originals).
      panelKey identifies the panel album/playlist, so it is imported once.
    */
    source: { type: String, enum: ["upload", "panel"], default: "upload" },
    panelKey: { type: String, default: undefined },

    /*
      Set when the album's rights authorization is withdrawn or suspended over
      a dispute: the album leaves the public site and the store until an admin
      clears it, whatever its approval status.
    */
    rightsHold: { type: Boolean, default: false },

    // Times the album page was opened (repeats within 30 minutes count once)
    views: { type: Number, default: 0 },

    // Sales metrics (updated on successful purchase)
    salesCount: { type: Number, default: 0 },
    totalRevenue: { type: Number, default: 0 },
    lastSaleAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

// One website album per panel album/playlist per artist
albumSchema.index(
  { artist: 1, panelKey: 1 },
  { unique: true, partialFilterExpression: { panelKey: { $type: "string" } } }
);

const Album = mongoose.model("Album", albumSchema);

export default Album;
