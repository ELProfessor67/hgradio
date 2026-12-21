import mongoose from "mongoose";

/*
  One counted album page view or song play, with when it happened. The running
  totals on the album (album.views, songs.views) have no dates, so they can't
  answer "most played this month"; rewards and analytics read these instead.

  Written only through utils/albumStats.js, which drops repeats and bots first.
  visitor (address + browser) and address are hashes, never the address itself.
*/
const albumEventSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["view", "play"], required: true },
    album: { type: mongoose.Schema.Types.ObjectId, ref: "Album", required: true },
    song: { type: mongoose.Schema.Types.ObjectId, default: null }, // plays only
    artist: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // when signed in
    visitor: { type: String, required: true },
    address: { type: String, required: true },
    country: { type: String, default: "unknown" },
    channel: { type: String, enum: ["web", "app"], default: "web" },
    at: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false }
);

albumEventSchema.index({ kind: 1, at: 1 });
albumEventSchema.index({ artist: 1, at: 1 });

const AlbumEvent = mongoose.model("AlbumEvent", albumEventSchema);
export default AlbumEvent;
