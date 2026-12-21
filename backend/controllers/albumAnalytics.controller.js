import mongoose from "mongoose";
import { albumAnalytics } from "../utils/albumStats.js";

const send = (scope) => async (req, res) => {
  try {
    const data = await albumAnalytics({ from: req.query.from, to: req.query.to, ...scope(req) });
    res.json({ success: true, ...data });
  } catch (err) {
    console.error("album analytics error:", err);
    res.status(500).json({ success: false, message: "Server error while loading analytics." });
  }
};

// GET /api/admin/analytics/albums?from&to: every album
export const allAlbumAnalytics = send(() => ({}));
// GET /api/user/album-analytics?from&to: the signed-in artist's albums only
export const myAlbumAnalytics = send((req) => ({ artist: new mongoose.Types.ObjectId(String(req.user.id)) }));
