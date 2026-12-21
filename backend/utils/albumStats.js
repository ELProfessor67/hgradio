import jwt from "jsonwebtoken";
import Album from "../models/album.model.js";
import AlbumEvent from "../models/albumEvent.model.js";
import User from "../models/user.model.js";
import { purchasesInWindow } from "./rewardStandings.js";
import { clientIp, countOnce, ipGroup, locate, withinLimit } from "./ads/service.js";

/*
  Album page views and song plays: what counts, and the analytics built on it.

  Not counted: the same visitor on the same album or song again within 30
  minutes, crawlers, admins, and an artist opening or playing their own album.
  A visitor is an account when signed in, otherwise a browser at an address.
*/

/*
  The one thing every public album query has to carry.

  None of them filtered on approval before, so the Albums Approval screen was
  decorative as far as the storefront went: an album went on sale the moment
  it was uploaded, an admin pressing Reject did not take it down, and a
  rejected record ("Born to Worship", $14) was on sale for a year after being
  turned down. Approval has to mean the album is not public until a person
  says so, and stops being public when they say otherwise.

  Explicitly "approved" rather than `{ $ne: "rejected" }`: the model defaults
  new albums to "pending", and pending must mean "nobody has looked at this
  yet", never "show it".
*/
// rightsHold: a withdrawn or disputed rights authorization keeps it off the site
export const PUBLIC_FILTER = { approvalStatus: "approved", rightsHold: { $ne: true } };

// One internet address counts at most this many times per album or song in the
// window, not counting people who are signed in. Higher than for ads: a church or a mobile carrier shares one address.
const PER_IP_CAP = 10;
const REQUESTS_PER_MINUTE = 60;

// "cubot" is a make of phone, not a crawler
const BOT = /(?<!cu)bot\b|crawl|spider|slurp|preview|facebookexternalhit|headless|curl\/|wget|python-requests/i;
const APP = /okhttp|CFNetwork|Darwin\/|Expo/i;
const ID = /^[a-f0-9]{24}$/i;

// The signed-in account, if any. A missing or old token is just a visitor.
const signedIn = async (req) => {
  const [scheme, token] = String(req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) return null;
  try {
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    return await User.findById(id).select("role").lean();
  } catch {
    return null;
  }
};

/*
  Counts one view (no songId) or play. Returns null when there is no such
  public album or song, otherwise { counted, views } with the running total.
*/
export const recordAlbumEvent = async ({ req, albumId, songId = null, now = new Date() }) => {
  if (!ID.test(albumId) || (songId && !ID.test(songId))) return null;
  const album = await Album.findOne({ _id: albumId, ...PUBLIC_FILTER, ...(songId ? { "songs._id": songId } : {}) })
    .select("artist views songs._id songs.views")
    .lean();
  if (!album) return null;

  const total = songId ? album.songs.find((s) => String(s._id) === String(songId))?.views || 0 : album.views || 0;
  const skip = { counted: false, views: total };

  const ip = clientIp(req);
  const ua = String(req.headers["user-agent"] || "").slice(0, 300);
  if (!ua || BOT.test(ua)) return skip;
  if (!withinLimit(`album:${ipGroup(ip)}`, REQUESTS_PER_MINUTE, 60 * 1000)) return skip;

  const user = await signedIn(req);
  if (user && (user.role === "Admin" || String(user._id) === String(album.artist))) return skip;

  const kind = songId ? "play" : "view";
  const { counted, visitor, address } = await countOnce({ kind: `album-${kind}`, id: songId || albumId, ip, ua, user: user?._id, cap: PER_IP_CAP, now });
  if (!counted) return skip;

  const { country } = await locate(ip);
  await AlbumEvent.create({
    kind,
    album: album._id,
    song: songId,
    artist: album.artist,
    user: user?._id || null,
    visitor,
    address,
    country,
    channel: APP.test(ua) ? "app" : "web",
    at: now,
  });
  // An atomic $inc, not album.save(): older albums fail today's validation, and
  // two plays at once must both count. A view is not an edit: leave updatedAt.
  await Album.updateOne(
    songId ? { _id: album._id, "songs._id": songId } : { _id: album._id },
    { $inc: songId ? { "songs.$.views": 1 } : { views: 1 } },
    { timestamps: false }
  );
  return { counted: true, views: total + 1 };
};

/* ───────────────────────── analytics ───────────────────────── */

const DAY_MS = 86400000;
const MAX_DAYS = 366;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

// Whole UTC days; the last 30 when the dates are missing or make no sense
const windowOf = ({ from, to }, now) => {
  const parse = (s) => (DAY.test(String(s || "")) ? Date.parse(`${s}T00:00:00Z`) : NaN);
  const today = Date.parse(`${dayKey(now)}T00:00:00Z`);
  let end = parse(to);
  if (!Number.isFinite(end) || end > today) end = today;
  let start = parse(from);
  if (!Number.isFinite(start) || start > end) start = end - 29 * DAY_MS;
  start = Math.max(start, end - (MAX_DAYS - 1) * DAY_MS);
  return { start: new Date(start), end: new Date(end + DAY_MS - 1) };
};

const count = (kind) => ({ $sum: { $cond: [{ $eq: ["$kind", kind] }, 1, 0] } });

/*
  Everything the analytics page shows for a range of days. `artist` limits it
  to one artist's albums (their own dashboard); without it, the whole site.
*/
export const albumAnalytics = async ({ from, to, artist = null, now = new Date() }) => {
  const { start, end } = windowOf({ from, to }, now);
  const match = { at: { $gte: start, $lte: end }, ...(artist ? { artist } : {}) };
  const group = (_id) => AlbumEvent.aggregate([{ $match: match }, { $group: { _id, views: count("view"), plays: count("play") } }]);

  const [byDay, byAlbum, bySong, byCountry, byChannel, visitors, first, bought] = await Promise.all([
    group({ $dateToString: { format: "%Y-%m-%d", date: "$at" } }),
    group("$album"),
    AlbumEvent.aggregate([
      { $match: { ...match, kind: "play" } },
      { $group: { _id: { song: "$song", album: "$album" }, plays: { $sum: 1 } } },
      { $sort: { plays: -1, "_id.song": 1 } },
      { $limit: 10 },
    ]),
    group("$country"),
    group("$channel"),
    AlbumEvent.aggregate([{ $match: match }, { $group: { _id: "$visitor" } }, { $count: "n" }]),
    AlbumEvent.findOne(artist ? { artist } : {}).sort({ at: 1 }).select("at").lean(),
    purchasesInWindow(start, end),
  ]);

  const purchases = artist ? bought.filter((p) => String(p.artist) === String(artist)) : bought;

  const albums = new Map(byAlbum.map((r) => [String(r._id), { views: r.views, plays: r.plays, sales: 0, revenue: 0 }]));
  const salesByDay = new Map();
  for (const p of purchases) {
    const id = String(p.album || "");
    const row = albums.get(id) || { views: 0, plays: 0, sales: 0, revenue: 0 };
    row.sales += 1;
    row.revenue += Number(p.amount) || 0;
    albums.set(id, row);
    salesByDay.set(dayKey(p.at), (salesByDay.get(dayKey(p.at)) || 0) + 1);
  }

  const ids = new Set([...albums.keys(), ...bySong.map((s) => String(s._id.album))].filter((id) => ID.test(id)));
  const docs = await Album.find({ _id: { $in: [...ids] } }).select("title artist coverImg songs._id songs.name").populate("artist", "name").lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  const days = new Map(byDay.map((r) => [r._id, r]));
  const daily = [];
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const day = dayKey(t);
    daily.push({ day, views: days.get(day)?.views || 0, plays: days.get(day)?.plays || 0, sales: salesByDay.get(day) || 0 });
  }

  const sum = (k) => [...albums.values()].reduce((s, r) => s + r[k], 0);
  const cents = (n) => Math.round(n * 100) / 100;
  const byViews = (a, b) => b.views - a.views || b.plays - a.plays;

  return {
    from: dayKey(start),
    to: dayKey(end),
    // Dated counting starts with the first event; older totals have no dates
    countingSince: first?.at || null,
    totals: { views: sum("views"), plays: sum("plays"), visitors: visitors[0]?.n || 0, sales: sum("sales"), revenue: cents(sum("revenue")) },
    daily,
    albums: [...albums]
      .map(([id, r]) => ({ id, title: byId.get(id)?.title || "Removed album", artist: byId.get(id)?.artist?.name || "", ...r, revenue: cents(r.revenue) }))
      .sort((a, b) => byViews(a, b) || b.sales - a.sales)
      .slice(0, 25),
    songs: bySong.map((s) => {
      const d = byId.get(String(s._id.album));
      return {
        id: String(s._id.song),
        name: d?.songs?.find((x) => String(x._id) === String(s._id.song))?.name || "Removed song",
        album: d?.title || "",
        artist: d?.artist?.name || "",
        plays: s.plays,
      };
    }),
    countries: byCountry.map(({ _id, views, plays }) => ({ country: _id, views, plays })).sort(byViews).slice(0, 15),
    channels: byChannel.map(({ _id, views, plays }) => ({ channel: _id, views, plays })).sort(byViews),
  };
};
