import crypto from "crypto";
import Ad from "../../models/ads/ad.model.js";
import AdStat, { AdSeen } from "../../models/ads/adStat.model.js";
import {
  BUTTON_LABELS,
  CUSTOM_MAX_DAYS,
  CUSTOM_MIN_DAYS,
  DEDUPE_MINUTES,
  MEDIA_URL_PREFIX,
  PACKAGES,
  PACKAGE_DAYS,
  PLACEMENTS,
  PLACEMENT_CHANNEL,
  PLACEMENT_MAX_SLOTS,
  PLACEMENT_TEMPLATES,
  TEMPLATES,
  US_STATES,
} from "./constants.js";

/*
  Ads Manager rules, kept out of the controllers so the advertiser side, the
  admin side and the public serving endpoint all apply the same ones.
*/

const DAY_MS = 24 * 60 * 60 * 1000;

export class AdError extends Error {
  // extra: more fields for the JSON reply (e.g. the new price after a change)
  constructor(message, status = 400, extra = null) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Wraps a handler: AdError → its status; Mongoose validation/cast → 400
export const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof AdError)
      return res.status(err.status).json({ ...(err.extra || {}), success: false, message: err.message });
    if (err?.name === "ValidationError") {
      const first = Object.values(err.errors || {})[0];
      return res.status(400).json({ success: false, message: `"${first?.path || "field"}" is not valid` });
    }
    if (err?.name === "CastError") return res.status(400).json({ success: false, message: "Invalid id" });
    // a save guarded by doc.$where found the ad already changed by someone else
    if (err?.name === "DocumentNotFoundError" || err?.name === "VersionError")
      return res.status(409).json({ success: false, message: "This ad just changed. Reload to see it." });
    console.error("[ads]", err);
    return res.status(500).json({ success: false, message: "Something went wrong" });
  }
};

// For text put into email HTML (ad names, reasons typed by people)
export const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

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
export const limiterSize = () => hits.size;

/* ───────────────────────── status ───────────────────────── */

/*
  What the ad is now. "running" and the date-driven "ended" are worked out from
  the dates rather than stored, so an ad starts and stops on time without a job.
  A paused ad's clock is stopped (resume adds the paused time back), so it stays
  "paused" even past its end date until an admin resumes or ends it.
*/
export const effectiveStatus = (ad, now = new Date()) => {
  if (ad.isHouse) return ad.houseActive ? "running" : "paused";
  if (ad.status === "approved") {
    if (ad.endAt && now >= new Date(ad.endAt)) return "ended";
    if (ad.startAt && now >= new Date(ad.startAt)) return "running";
    return "approved";
  }
  return ad.status;
};

// Mongo filter for an effective status (used by admin lists)
export const statusQuery = (status, now = new Date()) => {
  switch (status) {
    case "running":
      return { status: "approved", startAt: { $lte: now }, endAt: { $gt: now } };
    case "approved":
      return { status: "approved", startAt: { $gt: now } };
    case "ended":
      return { $or: [{ status: "ended" }, { status: "approved", endAt: { $lte: now } }] };
    case "draft":
    case "pending_review":
    case "rejected":
    case "paused":
      return { status };
    default:
      return {};
  }
};

/* ───────────────────────── input cleaning ───────────────────────── */

const str = (v, max) => String(v ?? "").trim().slice(0, max);

const isHttpUrl = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};

/*
  Ad media must be a file uploaded to the station's own Cloudinary account, so
  nobody can swap it after approval. The check runs on the address as a
  browser would resolve it: "/dclbdddu7/../other-account/..." or "%2e%2e"
  would otherwise pass a plain prefix test and load from another account.
  Cloudinary's "fetch" delivery (which proxies any outside URL) is refused.
*/
const CLOUD_PATH = new URL(MEDIA_URL_PREFIX).pathname; // "/dclbdddu7/"
const cloudinaryOk = (url) => {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return (
    u.href === url && // nothing the browser would rewrite (dot segments, case, encoding)
    u.protocol === "https:" &&
    u.host === "res.cloudinary.com" &&
    !u.username && !u.password && !u.search && !u.hash &&
    !/%(2e|2f|5c)/i.test(url) && // encoded "." "/" "\" a server might decode later
    // The version straight after "upload/", as every upload's secure_url has
    // it: no transformation can sit there (l_fetch:... would lay an image from
    // another site over the approved one), and anything after it is the file's
    // own name, which may keep spaces, brackets or accents from the original.
    new RegExp(`^${CLOUD_PATH}(image|video)/upload/v\\d+/[^/]`).test(u.pathname)
  );
};
const mediaOk = (url, { house = false } = {}) =>
  cloudinaryOk(url) ||
  (house && !url.includes("..") && /^\/(?!\/)[\w\-./]+\.(mp4|webm|jpg|jpeg|png|webp|gif)$/i.test(url)); // the site's own files, not //other.site

// "2026-12-20" → that day 00:00 UTC, or null
const parseDay = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};
export const todayUtc = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
export const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

/*
  Takes what the advertiser (or admin, for house ads) posted and returns only
  the fields they may set, each checked for format. Completeness is checked
  separately at submit time, so a half-made draft can still be saved.
*/
export const cleanContent = (body = {}, { house = false } = {}) => {
  const out = {};
  if ("name" in body) out.name = str(body.name, 80);
  if ("template" in body) {
    if (!TEMPLATES.includes(body.template)) throw new AdError("Pick a template.");
    out.template = body.template;
  }
  if ("mediaUrl" in body) {
    const url = str(body.mediaUrl, 600);
    if (url && !mediaOk(url, { house })) throw new AdError("Upload the image or video here; links to other sites aren't accepted.");
    out.mediaUrl = url;
  }
  if ("mediaType" in body) {
    if (!["image", "video", ""].includes(body.mediaType)) throw new AdError("Unknown media type.");
    out.mediaType = body.mediaType;
  }
  if ("headline" in body) out.headline = str(body.headline, 60);
  if ("body" in body) out.body = str(body.body, 140);
  if ("buttonLabel" in body) {
    if (body.buttonLabel && !BUTTON_LABELS.includes(body.buttonLabel)) throw new AdError("Pick a button label.");
    out.buttonLabel = body.buttonLabel || "";
  }
  if ("link" in body) {
    const link = str(body.link, 600);
    if (link && !isHttpUrl(link)) throw new AdError("The link must be a full web address starting with https://");
    out.link = link;
  }
  if ("countries" in body) {
    const list = Array.isArray(body.countries) ? body.countries : [];
    const codes = Array.from(new Set(list.map((c) => String(c).toUpperCase())));
    if (codes.some((c) => !/^[A-Z]{2}$/.test(c))) throw new AdError("Unknown country.");
    if (codes.length > 60) throw new AdError("Pick at most 60 countries, or Everywhere.");
    out.countries = codes;
  }
  if ("states" in body) {
    const list = Array.isArray(body.states) ? body.states : [];
    const codes = Array.from(new Set(list.map((s) => String(s).toUpperCase())));
    if (codes.some((c) => !US_STATES.includes(c))) throw new AdError("Unknown US state.");
    out.states = codes;
  }
  if ("placements" in body) {
    const list = Array.isArray(body.placements) ? body.placements : [];
    const p = Array.from(new Set(list.map(String)));
    if (p.some((x) => !PLACEMENTS.includes(x))) throw new AdError("Unknown ad spot.");
    out.placements = p;
  }
  return out;
};

/* ───────────────────────── pricing ───────────────────────── */

export const pricesSet = (config) =>
  config.starterPrice != null && config.standardPrice != null && config.customPerDay != null;

/*
  Days, dates and price for a package. Dates are whole UTC days: an ad bought
  for 7 days from the 20th runs from the 20th 00:00 UTC to the 27th 00:00 UTC.
  For Custom, endDate is the last day the ad shows (inclusive).
*/
export const quote = (config, { package: pkg, startDate, endDate }, now = new Date()) => {
  if (!PACKAGES.includes(pkg)) throw new AdError("Pick a package.");
  let startAt = parseDay(startDate);
  if (!startAt) throw new AdError("Pick a start date.");
  // Dates are UTC days. Someone west of UTC picking their own "today" in the
  // evening sends yesterday's UTC date: start them today instead of refusing.
  const today = todayUtc(now);
  if (startAt < today && today - startAt <= DAY_MS) startAt = today;
  if (startAt < today) throw new AdError("The start date can't be in the past.");
  if (startAt.getTime() > now.getTime() + 180 * DAY_MS) throw new AdError("The start date must be within the next 6 months.");

  let days;
  if (pkg === "custom") {
    const last = parseDay(endDate);
    if (!last) throw new AdError("Pick an end date.");
    days = Math.round((last - startAt) / DAY_MS) + 1;
    if (days < CUSTOM_MIN_DAYS) throw new AdError("The end date must be on or after the start date.");
    if (days > CUSTOM_MAX_DAYS) throw new AdError(`A custom run can be at most ${CUSTOM_MAX_DAYS} days.`);
  } else {
    days = PACKAGE_DAYS[pkg];
  }

  if (!pricesSet(config)) throw new AdError("Ad prices haven't been set yet. Please check back soon.", 409);
  const raw = pkg === "starter" ? config.starterPrice : pkg === "standard" ? config.standardPrice : config.customPerDay * days;
  const price = Math.round(raw * 100) / 100;

  return { package: pkg, days, startAt, endAt: new Date(startAt.getTime() + days * DAY_MS), price };
};

/* ───────────────────────── completeness ───────────────────────── */

// Everything an ad needs before it can be paid for or sent for review
// What a media address really is: Cloudinary says so in its path, the site's own files by extension
const mediaKind = (url = "") => {
  const m = /\/(image|video)\/upload\//.exec(url);
  if (m) return m[1];
  if (/\.(mp4|webm)$/i.test(url)) return "video";
  if (/\.(jpe?g|png|webp|gif)$/i.test(url)) return "image";
  return "";
};

export const checkComplete = (ad, { house = false } = {}) => {
  const problems = [];
  if (!TEMPLATES.includes(ad.template)) problems.push("Pick a template.");
  if (!ad.mediaUrl) problems.push(ad.template === "video" ? "Upload the video." : "Upload the image.");
  else if (ad.template === "video" && ad.mediaType !== "video") problems.push("The Video template needs a video file.");
  else if (ad.template !== "video" && ad.mediaType !== "image") problems.push("This template needs an image.");
  else if (mediaKind(ad.mediaUrl) && mediaKind(ad.mediaUrl) !== ad.mediaType) problems.push("The uploaded file isn't the right kind for this template. Upload it again.");
  if (ad.template !== "video" && !ad.headline) problems.push("Add a headline.");
  if (ad.template === "spotlight" && !ad.body) problems.push("Add the 2 lines of text.");
  const needsButton = ad.template !== "video";
  if (needsButton && !ad.buttonLabel) problems.push("Pick a button label.");
  // A video may have a link with no button: then the whole video is the link
  if ((needsButton || ad.buttonLabel) && !ad.link) problems.push("Add the link the button opens.");
  if (!ad.placements?.length) problems.push("Pick at least one place for the ad to show.");
  const wrong = (ad.placements || []).filter((p) => !PLACEMENT_TEMPLATES[p]?.includes(ad.template));
  if (wrong.length) problems.push("Some of the spots you picked don't fit this template. Pick spots that match it.");
  if (ad.states?.length && ad.countries?.length && !ad.countries.includes("US"))
    problems.push("US states only apply when the United States is one of the countries.");
  if (!house) {
    if (!ad.package) problems.push("Pick a package and dates.");
  }
  if (problems.length) throw new AdError(problems.join(" "));
};

/* ───────────────────────── views for each audience ───────────────────────── */

export const advertiserView = (ad) => {
  const o = typeof ad.toObject === "function" ? ad.toObject() : { ...ad };
  delete o.payingSince;
  delete o.__v;
  // Who on the team reviewed it is internal; the decision and reason are not
  o.history = (o.history || []).map((h) => ({ ...h, byName: h.byType === "admin" ? "HGC Radio" : h.byName }));
  delete o.reviewedByName;
  if (o.refund) delete o.refund.byName;
  o.effectiveStatus = effectiveStatus(ad);
  // A payment whose result isn't settled yet: the page says so and offers no Pay button
  o.paymentPending = (o.payments || []).some((p) => p.status === "pending");
  // The error on a failed payment is the card's reason, for the advertiser.
  // On any other payment it's a note for the team (check Authorize.Net...).
  o.payments = (o.payments || []).map(({ attemptId, error, ...p }) => (p.status === "failed" ? { ...p, error } : p)); // eslint-disable-line no-unused-vars
  return o;
};

export const adminView = (ad) => {
  const o = typeof ad.toObject === "function" ? ad.toObject() : { ...ad };
  delete o.__v;
  o.effectiveStatus = effectiveStatus(ad);
  return o;
};

const publicView = (ad) => ({
  id: String(ad._id),
  template: ad.template,
  mediaUrl: ad.mediaUrl,
  mediaType: ad.mediaType,
  headline: ad.headline,
  body: ad.body,
  buttonLabel: ad.buttonLabel,
  link: ad.link,
  sponsored: !ad.isHouse,
});

/* ───────────────────────── listener location ───────────────────────── */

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
// backend starts (see the public ads controller), not on a listener's request
export const loadGeo = async () => {
  if (geo === undefined) {
    try {
      geo = (await import("geoip-lite")).default;
    } catch (e) {
      // Every listener would show as "unknown" and targeted ads get no views: say so
      console.error("[ads] location data didn't load; targeted ads won't match anyone:", e?.message || e);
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

/* ───────────────────────── serving ───────────────────────── */

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Does this ad's audience include a listener at (country, region)?
export const audienceMatches = (ad, { country, region }) => {
  if (!ad.countries?.length && !ad.states?.length) return true; // everywhere
  if (country === "US" && ad.states?.length) return Boolean(region) && ad.states.includes(region);
  if (!ad.countries?.length) return false; // states only, listener not in the US
  return ad.countries.includes(country);
};

/*
  Picks the ads for one spot: paid ads running now whose audience includes the
  listener first, in random order so each advertiser gets a fair share, then
  the station's house ads to fill what's left. Never the same ad twice.
*/
export const pickAds = async ({ placement, count, where, now = new Date() }) => {
  if (!PLACEMENTS.includes(placement)) throw new AdError("Unknown ad spot.");
  const slots = Math.max(1, Math.min(Number(count) || 1, PLACEMENT_MAX_SLOTS[placement]));
  const fits = PLACEMENT_TEMPLATES[placement];

  const paid = await Ad.find({
    isHouse: false,
    status: "approved",
    startAt: { $lte: now },
    endAt: { $gt: now },
    placements: placement,
    template: { $in: fits },
  })
    .select("template mediaUrl mediaType headline body buttonLabel link countries states isHouse")
    .lean();

  const picked = shuffle(paid.filter((a) => audienceMatches(a, where))).slice(0, slots);

  if (picked.length < slots) {
    const house = await Ad.find({ isHouse: true, houseActive: true, placements: placement, template: { $in: fits } })
      .select("template mediaUrl mediaType headline body buttonLabel link isHouse")
      .lean();
    picked.push(...shuffle(house).slice(0, slots - picked.length));
  }
  return picked.map(publicView);
};

/* ───────────────────────── tracking ───────────────────────── */

const hashed = (s) => crypto.createHash("sha256").update(`${process.env.JWT_SECRET || "hgc"}|ads|${s}`).digest("hex").slice(0, 32);
const visitorId = (ip, ua) => hashed(`${ip}|${ua}`);
// An address (IPv6 by /64) as stored on a payment attempt: hashed, never the address itself
export const ipHash = (ip) => hashed(`pay|${ipGroup(ip)}`);

// One internet address counts at most this many times per ad per window,
// however many browsers it claims to be (stops a script inflating an ad)
const PER_IP_CAP = 5;

/*
  Counts a visitor (hashed address + browser) once per thing inside the dedupe
  window, and one address at most `cap` times however many browsers it claims
  to be. Someone signed in (`user`) is counted by account instead, so people
  sharing one connection each count. Shared by ad events and album views and
  plays.
*/
export const countOnce = async ({ kind, id, ip, ua, user = null, cap, now = new Date() }) => {
  const visitor = user ? hashed(`user|${user}`) : visitorId(ip, ua);
  const address = hashed(ipGroup(ip));
  const expiresAt = new Date(now.getTime() + DEDUPE_MINUTES * 60 * 1000);
  try {
    await AdSeen.create({ key: `${kind}:${visitor}:${id}`, expiresAt });
  } catch (err) {
    if (err?.code === 11000) return { counted: false, visitor, address }; // already counted in this window
    throw err;
  }
  if (user) return { counted: true, visitor, address };
  const key = `${kind}:ip:${address}:${id}`;
  let seen;
  try {
    seen = await AdSeen.findOneAndUpdate({ key }, { $inc: { n: 1 }, $setOnInsert: { expiresAt } }, { upsert: true, new: true });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    seen = await AdSeen.findOneAndUpdate({ key }, { $inc: { n: 1 } }, { new: true });
  }
  return { counted: (seen?.n || 0) <= cap, visitor, address };
};

const bump = async (filter, inc, advertiser) => {
  const update = { $inc: inc, $setOnInsert: { advertiser } };
  try {
    await AdStat.updateOne(filter, update, { upsert: true });
  } catch (e) {
    // two first-hits of the day racing on the unique index: the other one made it
    if (e?.code === 11000) await AdStat.updateOne(filter, update);
    else throw e;
  }
};

/*
  Records views and clicks sent by a page. A visitor (hashed IP + browser) is
  counted once per ad per kind inside the dedupe window, so refreshing a page
  doesn't inflate an advertiser's numbers. Events for ads that aren't showing
  now are dropped.
*/
export const recordEvents = async ({ events, ip, ua, now = new Date() }) => {
  const list = (Array.isArray(events) ? events : []).slice(0, 20).filter(
    (e) => e && ["view", "click"].includes(e.type) && PLACEMENTS.includes(e.placement) && /^[a-f0-9]{24}$/i.test(String(e.adId))
  );
  if (!list.length) return 0;

  const ids = Array.from(new Set(list.map((e) => String(e.adId))));
  const ads = await Ad.find({ _id: { $in: ids } }).select("isHouse houseActive status startAt endAt advertiser placements").lean();
  const showing = new Map(ads.filter((a) => effectiveStatus(a, now) === "running").map((a) => [String(a._id), a]));

  const where = await locate(ip);
  const day = dayKey(now);
  let counted = 0;

  for (const e of list) {
    const ad = showing.get(String(e.adId));
    if (!ad || !ad.placements.includes(e.placement)) continue;
    if (!(await countOnce({ kind: e.type, id: ad._id, ip, ua, cap: PER_IP_CAP, now })).counted) continue;
    await bump(
      { ad: ad._id, day, country: where.country, channel: PLACEMENT_CHANNEL[e.placement] },
      e.type === "view" ? { views: 1 } : { clicks: 1 },
      ad.advertiser || null
    );
    counted++;
  }
  return counted;
};

/* ───────────────────────── results ───────────────────────── */

const rate = (clicks, views) => (views ? Math.round((clicks / views) * 10000) / 100 : 0);

// Totals per ad id: { [id]: { views, clicks, ctr } }
export const totalsFor = async (adIds) => {
  if (!adIds.length) return {};
  const rows = await AdStat.aggregate([
    { $match: { ad: { $in: adIds } } },
    { $group: { _id: "$ad", views: { $sum: "$views" }, clicks: { $sum: "$clicks" } } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), { views: r.views, clicks: r.clicks, ctr: rate(r.clicks, r.views) }]));
};

// One ad's numbers: totals, a row per day of its run, by country, web vs app
export const resultsFor = async (ad, now = new Date()) => {
  const rows = await AdStat.find({ ad: ad._id }).lean();
  const sum = (list) => list.reduce((t, r) => ({ views: t.views + r.views, clicks: t.clicks + r.clicks }), { views: 0, clicks: 0 });
  const group = (key) => {
    const m = new Map();
    for (const r of rows) {
      const k = r[key];
      const t = m.get(k) || { views: 0, clicks: 0 };
      m.set(k, { views: t.views + r.views, clicks: t.clicks + r.clicks });
    }
    return m;
  };

  const total = sum(rows);
  const byDay = group("day");
  const daily = [];
  if (ad.startAt) {
    const last = new Date(Math.min(new Date(ad.endAt || now).getTime() - 1, now.getTime()));
    for (let d = todayUtc(new Date(ad.startAt)); d <= last && daily.length < 400; d = new Date(d.getTime() + DAY_MS)) {
      const k = dayKey(d);
      daily.push({ day: k, ...(byDay.get(k) || { views: 0, clicks: 0 }) });
    }
  }
  const byCountry = [...group("country").entries()]
    .map(([country, t]) => ({ country, ...t }))
    .sort((a, b) => b.views - a.views);
  const byChannel = [...group("channel").entries()].map(([channel, t]) => ({ channel, ...t }));

  const status = effectiveStatus(ad, now);
  const daysLeft =
    ad.endAt && ["approved", "running"].includes(status)
      ? Math.max(0, Math.ceil((new Date(ad.endAt) - Math.max(now, new Date(ad.startAt || now))) / DAY_MS))
      : status === "paused" && ad.endAt
        ? Math.max(0, Math.ceil((new Date(ad.endAt) - Math.max(new Date(ad.pausedAt || now), new Date(ad.startAt || now))) / DAY_MS))
        : 0;

  return { ...total, ctr: rate(total.clicks, total.views), daysLeft, daily, byCountry, byChannel };
};

/* ───────────────────────── small helpers ───────────────────────── */

export const addHistory = (ad, byType, byName, action, note = "") => {
  ad.history.push({ at: new Date(), byType, byName, action, note: String(note || "").slice(0, 500) });
};

export const money = (n) => `$${Number(n || 0).toFixed(2)}`;
export const fmtDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
