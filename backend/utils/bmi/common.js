import User from "../../models/user.model.js";
import BmiAudit from "../../models/bmi/bmiAudit.model.js";

// A function, not a constant: read after dotenv.config() has run
export const stationId = () => process.env.STATION_ID || "655347b59c00a7409d9181c3";

export const floorMinute = (d = new Date()) => {
  const t = new Date(d);
  t.setUTCSeconds(0, 0);
  return t;
};

// "Same God - Different Pews.mp3" -> "Same God - Different Pews"
export const cleanTitle = (title = "") =>
  String(title).replace(/\.(mp3|m4a|aac|wav|ogg|flac|webm)$/i, "").replace(/\s+/g, " ").trim();

const norm = (s = "") =>
  String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// One rights file per title + artist
export const workKeyOf = (title, artist) => `${norm(cleanTitle(title))}|${norm(artist)}`;

// Two artist names that are the same once case, accents and punctuation are ignored
export const sameArtist = (a, b) => !!norm(a) && norm(a) === norm(b);

export const escapeRegex = (s = "") => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const nameCache = new Map();
export const adminName = async (req) => {
  const id = req?.user?.id;
  if (!id) return "unknown";
  if (nameCache.has(id)) return nameCache.get(id);
  const u = await User.findById(id).select("name email").lean();
  const name = u?.name || u?.email || String(id);
  nameCache.set(id, name);
  return name;
};

// Never throws: a failed audit line must not fail the action itself
export const audit = async (req, action, { entity = "", entityId = "", summary = "" } = {}) => {
  try {
    await BmiAudit.create({
      action,
      entity,
      entityId: entityId ? String(entityId) : "",
      summary,
      byUser: req?.user?.id || null,
      byName: req ? await adminName(req) : "system",
    });
  } catch (err) {
    console.error("[bmi] audit write failed:", err?.message || err);
  }
};
