import mongoose from "mongoose";
import Album from "../../models/album.model.js";
import User from "../../models/user.model.js";
import { notifyUser } from "../../utils/notify.js";

/*
  Put music that was uploaded through the DJ panel onto an artist's website
  account as albums listeners can buy.

  The panel is only READ (GET /api/v1/noauth/artist-uploads). Imported albums
  are marked source "panel", so hgdjSync never pushes them back — the panel's
  own copies stay exactly as they are.
*/

const PANEL_URL = () => (process.env.HGDJ_PANEL_URL || "https://hgdjlive.com").replace(/\/$/, "");
const DEFAULT_PRICE = 5;
const norm = (s = "") => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const fetchPanelUploads = async (artist) => {
  const url = `${PANEL_URL()}/api/v1/noauth/artist-uploads?artist=${encodeURIComponent(artist)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const data = await res.json().catch(() => null);
  if (res.status === 404 && !data?.message) {
    throw Object.assign(new Error("The DJ panel does not have the artist-uploads update yet — deploy the panel first."), { status: 502 });
  }
  if (!res.ok || !data?.success) throw Object.assign(new Error(data?.message || `DJ panel returned ${res.status}`), { status: 502 });
  return data;
};

// The panel's own placeholder art, on the same host that serves the audio
const panelDefaultCover = (audioUrl) => {
  try {
    return `${new URL(audioUrl).origin}/upload/cover/default.jpg`;
  } catch {
    return `${PANEL_URL()}/upload/cover/default.jpg`;
  }
};

const loadArtist = async (userId) => {
  if (!mongoose.isValidObjectId(userId)) return null;
  return User.findById(userId).select("name email username accountType").lean();
};

// GET /api/admin/panel-import/preview?artist=Gary%20Wyatt&userId=<website user>
export const previewPanelImport = async (req, res) => {
  try {
    const artistQuery = String(req.query.artist || "").trim();
    const user = await loadArtist(req.query.userId);
    if (!user) return res.status(400).json({ success: false, message: "Pick the website account the albums go to" });
    if (artistQuery.length < 3) return res.status(400).json({ success: false, message: "Type at least 3 letters of the artist name" });

    const panel = await fetchPanelUploads(artistQuery);
    const existing = await Album.find({ artist: user._id }).select("title panelKey price approvalStatus").lean();
    const importedKeys = new Map(existing.filter((a) => a.panelKey).map((a) => [a.panelKey, a]));
    const byTitle = new Map(existing.filter((a) => !a.panelKey).map((a) => [norm(a.title), a]));

    const decorate = (g) => ({
      ...g,
      songCount: g.songs.length,
      minutes: Math.round(g.songs.reduce((s, x) => s + (x.duration || 0), 0) / 60),
      imported: importedKeys.has(g.key) ? { albumId: importedKeys.get(g.key)._id, price: importedKeys.get(g.key).price } : null,
      // A website album with the same title — probably the same music already
      sameTitle: byTitle.get(norm(g.title)) ? { albumId: byTitle.get(norm(g.title))._id, title: byTitle.get(norm(g.title)).title } : null,
      songs: g.songs.map(({ _id, title, duration }) => ({ _id, title, duration })),
    });

    res.json({
      success: true,
      user,
      artist: artistQuery,
      songCount: panel.songCount,
      looseSongs: panel.looseSongs,
      albums: panel.albums.map(decorate),
      playlists: panel.playlists.map(decorate),
    });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};

// POST /api/admin/panel-import  { userId, artist, keys: [...], price, confirmRights: true }
export const runPanelImport = async (req, res) => {
  try {
    const { userId, artist, keys, confirmRights } = req.body || {};
    const price = req.body?.price === undefined || req.body?.price === "" ? DEFAULT_PRICE : Number(req.body.price);

    const user = await loadArtist(userId);
    if (!user) return res.status(400).json({ success: false, message: "Pick the website account the albums go to" });
    if (!Array.isArray(keys) || !keys.length) return res.status(400).json({ success: false, message: "Pick at least one album" });
    if (!(price >= 0) || price > 1000) return res.status(400).json({ success: false, message: "Enter a valid price" });
    if (confirmRights !== true) {
      return res.status(400).json({ success: false, message: "Confirm that HGC Radio has the artist's permission to sell this music" });
    }

    const admin = await User.findById(req.user.id).select("name email").lean();
    const adminName = admin?.name || admin?.email || "HGC admin";

    // Re-read the panel: never trust song URLs sent from the browser
    const panel = await fetchPanelUploads(String(artist || "").trim());
    const groups = new Map([...panel.albums, ...panel.playlists].map((g) => [g.key, g]));

    const created = [];
    const skipped = [];
    for (const key of [...new Set(keys)]) {
      const g = groups.get(key);
      if (!g) { skipped.push({ key, reason: "no longer in the DJ panel" }); continue; }
      if (!g.songs.length) { skipped.push({ key, title: g.title, reason: "no songs" }); continue; }
      if (await Album.exists({ artist: user._id, panelKey: key })) { skipped.push({ key, title: g.title, reason: "already imported" }); continue; }

      const now = new Date();
      try {
        const album = await Album.create({
          title: g.title,
          artist: user._id,
          releaseYear: new Date(g.createdAt || now).getFullYear(),
          price,
          description: `${g.title} by ${g.artist || user.name}.`,
          coverImg: g.cover || g.songs.find((s) => s.cover)?.cover || panelDefaultCover(g.songs[0]?.audio),
          songs: g.songs.map((s) => ({ name: s.title, duration: Math.round(s.duration || 0), url: s.audio })),
          genre: "",
          // The admin attests for the station; recorded truthfully as such
          ownershipConfirmation: "obtained_permission",
          rightsAuthorizationDescription: `Added by HGC admin ${adminName} on ${now.toISOString().slice(0, 10)} from music uploaded through the HGC DJ panel. The admin confirmed HGC Radio has the artist's permission to sell it.`,
          confirmRights: true,
          confirmNoInfringement: true,
          confirmContributorsApproved: true,
          grantLicense: true,
          acceptResponsibility: true,
          understandRemovalPolicy: true,
          indemnifyHGC: true,
          agreeGoverningLaw: true,
          agreeLegalCosts: true,
          confirmReadUnderstood: true,
          signatureFullName: `${adminName} (HGC admin, on behalf of ${user.name})`,
          signatureTyped: adminName,
          signatureDate: now,
          approvalStatus: "approved",
          approvalReason: "Imported from the DJ panel by an admin",
          approvedAt: now,
          source: "panel",
          panelKey: key,
        });
        created.push({ albumId: album._id, title: album.title, songs: album.songs.length });
      } catch (err) {
        skipped.push({ key, title: g.title, reason: err.code === 11000 ? "already imported" : err.message });
      }
    }

    if (created.length) {
      await notifyUser({
        userId: user._id,
        type: "general",
        title: `${created.length} album${created.length === 1 ? "" : "s"} added to your account`,
        message: `HGC Radio added ${created.map((c) => `"${c.title}"`).join(", ")} from your DJ panel uploads, priced at $${price}.`,
      });
    }
    console.log(`[panel-import] ${adminName} imported ${created.length} album(s) for ${user.name} (${user._id}); skipped ${skipped.length}`);
    res.json({ success: true, created, skipped });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
};
