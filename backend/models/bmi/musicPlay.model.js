import mongoose from "mongoose";

/*
  One performance of one track on air.

  Imported from the DJ panel's song history (backend.hgdjlive.com), which records
  every song that plays on Auto DJ and live shows. historyId is that record's id,
  so importing the same history twice never creates duplicates.
*/
const musicPlaySchema = new mongoose.Schema(
  {
    historyId: { type: String, required: true, unique: true },
    playedAt: { type: Date, required: true },

    title: { type: String, default: "" },
    artist: { type: String, default: "" },
    album: { type: String, default: "" },
    audio: { type: String, default: "" },

    // Seconds. From the matching album song when known, otherwise the gap until
    // the next play (capped), otherwise 0.
    durationSec: { type: Number, default: 0 },
    durationSource: { type: String, enum: ["album", "gap", "unknown"], default: "unknown" },

    // Link to the rights file for this track
    workKey: { type: String, required: true, index: true },
    work: { type: mongoose.Schema.Types.ObjectId, ref: "BmiMusicWork", default: null },

    // Audience at the moment it played, when known
    listenersAtPlay: { type: Number, default: 0 },
    byCountry: { type: Map, of: Number, default: {} },
  },
  { timestamps: true, versionKey: false }
);

musicPlaySchema.index({ playedAt: -1 });

const MusicPlay = mongoose.model("BmiMusicPlay", musicPlaySchema);
export default MusicPlay;
