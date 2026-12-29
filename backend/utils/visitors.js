import crypto from "crypto";
import VisitorSeen from "../models/visitorSeen.model.js";

/*
  Who a visitor is, where they are, and whether they were already counted.
  Used by album views and plays (utils/albumStats.js).
*/

const DEDUPE_MINUTES = 30;

/*
  A small in-memory limiter: true while key has made fewer than max calls in
  the last windowMs. Per backend process, which is enough to stop one source
  flooding an endpoint; it resets on restart.
*/
const hits = new Map();
const HITS_MAX = 100000;
export const withinLimit = (key, max, windowMs, now = Date.now()) => {
  const h = hits.get(key);
  if (!h || now - h.start >= windowMs) {
    if (h) hits.delete(key); // re-insert at the end, so the oldest keys stay first
    hits.set(key, { start: now, n: 1 });
    // Under a flood of new keys, drop the oldest tenth in one go (Map keeps
    // insertion order) instead of scanning the whole map on every request
    if (hits.size > HITS_MAX) {
      let drop = HITS_MAX / 10;
      for (const k of hits.keys()) {
        if (drop-- <= 0) break;
        hits.delete(k);
      }
    }
    return true;
  }
  h.n += 1;
  return h.n <= max;
};

/*
  The listener's address. nginx appends the address it saw to whatever
  X-Forwarded-For the browser sent, so only the LAST entry can be trusted: a
  client can put anything in the first one to fake a location or a new visitor.
*/
export const clientIp = (req) => {
  const list = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  return list[list.length - 1] || req.socket?.remoteAddress || "";
};

/*
  The address to limit and cap by. One home or phone connection on IPv6 gets
  a whole /64 (billions of addresses), so IPv6 counts by its first four
  groups; IPv4 by the whole address.
*/
export const ipGroup = (ip) => {
  const s = String(ip || "").trim().replace(/^::ffff:(?=\d+\.)/i, "").replace(/%.*$/, "");
  if (!s.includes(":")) return s;
  const [head, tail = ""] = s.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  const b = s.includes("::") && tail ? tail.split(":") : [];
  const groups = s.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":")}::/64`;
};

let geo;
// The location data is large (~150 MB, read in one go): load it when the
// backend starts (see below), not on a listener's request
export const loadGeo = async () => {
  if (geo === undefined) {
    try {
      geo = (await import("geoip-lite")).default;
    } catch (e) {
      // Every visitor would show as "unknown": say so
      console.error("[visitors] location data didn't load; every country shows as unknown:", e?.message || e);
      geo = null;
    }
  }
  return geo;
};

// { country: "US", region: "CA" } or { country: "unknown", region: "" }
export const locate = async (ip) => {
  const g = await loadGeo();
  const clean = String(ip || "").replace(/^::ffff:/, "");
  if (!g || !clean) return { country: "unknown", region: "" };
  try {
    const hit = g.lookup(clean);
    return { country: hit?.country || "unknown", region: hit?.region || "" };
  } catch {
    return { country: "unknown", region: "" };
  }
};

// Read the location data at startup, so no visitor's request waits on it.
// After index.js has loaded .env (it runs after this import), so ADS_GEO there counts.
setImmediate(() => {
  if (process.env.ADS_GEO !== "lazy") loadGeo();
});

// "|ads|" is part of the stored keys: changing it would count everyone again
const hashed = (s) => crypto.createHash("sha256").update(`${process.env.JWT_SECRET || "hgc"}|ads|${s}`).digest("hex").slice(0, 32);
const visitorId = (ip, ua) => hashed(`${ip}|${ua}`);

/*
  Counts a visitor (hashed address + browser) once per thing inside the dedupe
  window, and one address at most `cap` times however many browsers it claims
  to be. Someone signed in (`user`) is counted by account instead, so people
  sharing one connection each count. Used for album views and
  plays.
*/
export const countOnce = async ({ kind, id, ip, ua, user = null, cap, now = new Date() }) => {
  const visitor = user ? hashed(`user|${user}`) : visitorId(ip, ua);
  const address = hashed(ipGroup(ip));
  const expiresAt = new Date(now.getTime() + DEDUPE_MINUTES * 60 * 1000);
  try {
    await VisitorSeen.create({ key: `${kind}:${visitor}:${id}`, expiresAt });
  } catch (err) {
    if (err?.code === 11000) return { counted: false, visitor, address }; // already counted in this window
    throw err;
  }
  if (user) return { counted: true, visitor, address };
  const key = `${kind}:ip:${address}:${id}`;
  let seen;
  try {
    seen = await VisitorSeen.findOneAndUpdate({ key }, { $inc: { n: 1 }, $setOnInsert: { expiresAt } }, { upsert: true, new: true });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    seen = await VisitorSeen.findOneAndUpdate({ key }, { $inc: { n: 1 } }, { new: true });
  }
  return { counted: (seen?.n || 0) <= cap, visitor, address };
};
