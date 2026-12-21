import User from "../models/user.model.js";
import LoveGift from "../models/loveGift.model.js";
import MusicPlay from "../models/bmi/musicPlay.model.js";
import MusicWork from "../models/bmi/musicWork.model.js";
import Album from "../models/album.model.js";
import AlbumEvent from "../models/albumEvent.model.js";
import { REWARD_METRICS } from "./rewardMetrics.js";
import { sameArtist } from "./bmi/common.js";

/*
  Live standings for a reward campaign, worked out from records the site already
  keeps — nothing extra is stored while a campaign runs:

    album purchases / spend / sales / revenue  ->  User.purchasedAlbums (purchasedAt, amount)
    love gifts                                 ->  LoveGift, paid only, by donor email
    album views / song plays                   ->  AlbumEvent, one row per counted view or play
    airplay / listeners reached                ->  BMI play log; artist account via the
                                                   track's rights file, else by exact name

  Only what happened between the campaign's start and min(end, now) counts.
  Admin accounts never appear: their purchases are tests.

  Each source yields events { key, at, value }. Totals are summed per key, and
  the time a total was reached is kept so ties and "first N to reach the
  target" are decided by who got there first.
*/

const norm = (s = "") => String(s).toLowerCase().replace(/\s+/g, " ").trim();

const adminIds = async () =>
  new Set((await User.find({ role: "Admin" }).select("_id").lean()).map((u) => String(u._id)));

// One unwound row per purchase inside the window, with the album's artist
export const purchasesInWindow = (from, to) =>
  User.aggregate([
    { $match: { role: { $ne: "Admin" }, "purchasedAlbums.purchasedAt": { $gte: from, $lte: to } } },
    { $project: { purchasedAlbums: 1 } },
    { $unwind: "$purchasedAlbums" },
    { $match: { "purchasedAlbums.purchasedAt": { $gte: from, $lte: to } } },
    { $lookup: { from: Album.collection.name, localField: "purchasedAlbums.album", foreignField: "_id", as: "album" } },
    { $unwind: { path: "$album", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        buyer: "$_id",
        album: "$purchasedAlbums.album",
        at: "$purchasedAlbums.purchasedAt",
        amount: { $ifNull: ["$purchasedAlbums.amount", { $ifNull: ["$album.price", 0] }] },
        artist: "$album.artist",
      },
    },
  ]).then((rows) =>
    /*
      Only real, paid purchases, and never an artist buying their own album:
      the artist is credited the full price, so a self-purchase costs them
      nothing and would buy them a place on either leaderboard.
    */
    rows.filter((p) => Number(p.amount) > 0 && String(p.buyer) !== String(p.artist))
  );

/*
  Album views and song plays. Bots, admins and artists' own visits were dropped
  when these were written. A prize hangs on this count, so it is stricter than
  analytics: a visitor counts once a day per album or song, and one internet
  address at most PER_ADDRESS_A_DAY times, whatever browsers it claims to be.

  A listener contest credits the account that played, so there it is once a day
  per account: a family or a church on one connection must not lose plays.
*/
const PER_ADDRESS_A_DAY = 5;
const albumEvents = async (kind, who, from, to) => {
  const rows = await AlbumEvent.find({ kind, at: { $gte: from, $lte: to }, [who]: { $ne: null } })
    .select(`${who} album song visitor address at`)
    .sort({ at: 1 })
    .lean();
  const visitors = new Set();
  const addresses = new Map();
  const out = [];
  for (const e of rows) {
    const item = `${e.at.toISOString().slice(0, 10)}|${e.song || e.album}`;
    const visitor = `${item}|${who === "user" ? e.user : e.visitor}`;
    const address = `${item}|${e.address}`;
    const used = addresses.get(address) || 0;
    if (visitors.has(visitor) || (who !== "user" && used >= PER_ADDRESS_A_DAY)) continue;
    visitors.add(visitor);
    addresses.set(address, used + 1);
    out.push({ key: `user:${e[who]}`, at: e.at, value: 1 });
  }
  return out;
};

const SOURCES = {
  listener: {
    songs_played: (from, to) => albumEvents("play", "user", from, to),

    albums_purchased: async (from, to) =>
      (await purchasesInWindow(from, to)).map((p) => ({ key: `user:${p.buyer}`, at: p.at, value: 1 })),

    amount_spent: async (from, to) =>
      (await purchasesInWindow(from, to)).map((p) => ({ key: `user:${p.buyer}`, at: p.at, value: Number(p.amount) || 0 })),

    love_gifts: async (from, to) => {
      const gifts = await LoveGift.find({
        paymentStatus: "paid",
        $or: [
          { paidAt: { $gte: from, $lte: to } },
          { paidAt: null, createdAt: { $gte: from, $lte: to } },
        ],
      })
        .select("email firstName lastName amount paidAt createdAt artistEmail")
        .lean();
      return gifts
        // A gift an artist designates to themselves comes back to them as a payout
        .filter((g) => !(g.artistEmail && norm(g.artistEmail) === norm(g.email)))
        .map((g) => ({
        key: `email:${norm(g.email)}`,
        at: g.paidAt || g.createdAt,
        value: Number(g.amount) || 0,
        name: `${g.firstName || ""} ${g.lastName || ""}`.trim(),
        email: g.email,
      }));
    },
  },

  artist: {
    album_views: (from, to) => albumEvents("view", "artist", from, to),
    song_plays: (from, to) => albumEvents("play", "artist", from, to),

    album_sales: async (from, to) =>
      (await purchasesInWindow(from, to))
        .filter((p) => p.artist)
        .map((p) => ({ key: `user:${p.artist}`, at: p.at, value: 1 })),

    // The artist is credited the full album price (user.controller purchase flow)
    album_revenue: async (from, to) =>
      (await purchasesInWindow(from, to))
        .filter((p) => p.artist)
        .map((p) => ({ key: `user:${p.artist}`, at: p.at, value: Number(p.amount) || 0 })),

    airplay: (from, to) => playEvents(from, to, () => 1),
    listeners_reached: (from, to) => playEvents(from, to, (p) => Number(p.listenersAtPlay) || 0),
  },
};

// Station jingles play between songs and are not an artist; they must never
// rank (e.g. "hallelujah gospel jingle" sat 2nd on real airplay).
const JINGLE = /jingle/i;

// Radio plays, attributed to a website artist account where one can be found
const playEvents = async (from, to, valueOf) => {
  const plays = await MusicPlay.aggregate([
    { $match: { playedAt: { $gte: from, $lte: to }, artist: { $not: JINGLE }, title: { $not: JINGLE } } },
    { $lookup: { from: MusicWork.collection.name, localField: "work", foreignField: "_id", as: "w" } },
    {
      $project: {
        playedAt: 1,
        artist: 1,
        listenersAtPlay: 1,
        artistUser: { $arrayElemAt: ["$w.artistUser", 0] },
      },
    },
  ]);

  // A rights file's owner only gets a play the station logged under one of the
  // owner's own account names: older files were tied to an album by song title
  // alone, so another artist's song could carry this account
  const owners = [...new Set(plays.filter((p) => p.artistUser).map((p) => String(p.artistUser)))];
  if (owners.length) {
    const users = await User.find({ _id: { $in: owners } }).select("name username digitalDistributionStageName digitalDistributionArtistName copyrightOwnerName").lean();
    const namesOf = new Map(users.map((u) => [String(u._id), [u.name, u.username, u.digitalDistributionStageName, u.digitalDistributionArtistName, u.copyrightOwnerName].filter(Boolean)]));
    for (const p of plays) {
      if (!p.artistUser || !p.artist) continue;
      if (!(namesOf.get(String(p.artistUser)) || []).some((n) => sameArtist(n, p.artist))) p.artistUser = null;
    }
  }

  // Name fallback only when exactly one artist account has that name — two
  // artists sharing a name must never have their plays merged.
  const names = [...new Set(plays.filter((p) => !p.artistUser && p.artist).map((p) => norm(p.artist)))];
  const byName = new Map();
  if (names.length) {
    const sellers = await User.find({ role: "User", accountType: "seller" }).select("name username").lean();
    const counts = new Map();
    for (const s of sellers) {
      for (const n of new Set([norm(s.name), norm(s.username)])) {
        if (!n) continue;
        counts.set(n, (counts.get(n) || 0) + 1);
        byName.set(n, s._id);
      }
    }
    for (const [n, c] of counts) if (c > 1) byName.delete(n);
  }

  return plays
    .filter((p) => p.artistUser || p.artist)
    .map((p) => {
      const linked = p.artistUser || byName.get(norm(p.artist));
      return {
        key: linked ? `user:${linked}` : `name:${norm(p.artist)}`,
        at: p.playedAt,
        value: valueOf(p),
        name: p.artist,
        matchedBy: p.artistUser ? "rights file" : linked ? "name" : "",
      };
    });
};

export const isTracked = (campaign) =>
  Boolean(REWARD_METRICS[campaign.audience]?.[campaign.metric]?.tracked && SOURCES[campaign.audience]?.[campaign.metric]);

/*
  Returns { tracked, windowStart, windowEnd, summary, rows }.
  rows are ranked: highest total first, ties to whoever reached it first.
  For a target campaign, rows that reached it carry reachedAt and qualifies.
*/
export const computeStandings = async (campaign, now = new Date()) => {
  const windowStart = new Date(campaign.startAt);
  const windowEnd = new Date(Math.min(new Date(campaign.endAt).getTime(), now.getTime()));
  const base = { tracked: isTracked(campaign), windowStart, windowEnd };

  if (!base.tracked || windowEnd < windowStart) {
    return { ...base, summary: { participants: 0, total: 0, qualified: 0 }, rows: [] };
  }

  const events = await SOURCES[campaign.audience][campaign.metric](windowStart, windowEnd);
  events.sort((a, b) => new Date(a.at) - new Date(b.at));

  const target = campaign.winnerRule === "threshold" ? Number(campaign.targetValue) : null;
  const byKey = new Map();
  for (const e of events) {
    if (!e.value) continue;
    const row = byKey.get(e.key) || { key: e.key, value: 0, events: 0, name: e.name || "", email: e.email || "", matchedBy: e.matchedBy || "" };
    row.value += e.value;
    row.events += 1;
    row.lastAt = e.at; // when the current total was reached
    if (target != null && !row.reachedAt && row.value >= target) row.reachedAt = e.at;
    // A rights-file link is firmer than a name match; show the firmer one
    if (e.matchedBy && row.matchedBy !== "rights file") row.matchedBy = e.matchedBy;
    byKey.set(e.key, row);
  }

  // Attach accounts. Love-gift donors are matched to an account by email.
  const admins = await adminIds();
  const rowsAll = [...byKey.values()];
  const userIds = rowsAll.filter((r) => r.key.startsWith("user:")).map((r) => r.key.slice(5));
  const emails = rowsAll.filter((r) => r.key.startsWith("email:")).map((r) => r.key.slice(6));
  // Older accounts may hold their email in mixed case; donors are keyed lowercase
  const users = await User.find({ $or: [{ _id: { $in: userIds } }, { email: { $in: emails } }] })
    .collation({ locale: "en", strength: 2 })
    .select("name email username role accountType")
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const byEmail = new Map(users.map((u) => [norm(u.email), u]));

  const rows = [];
  for (const r of rowsAll) {
    const u = r.key.startsWith("user:") ? byId.get(r.key.slice(5)) : r.key.startsWith("email:") ? byEmail.get(r.key.slice(6)) : null;
    if (u && admins.has(String(u._id))) continue;
    rows.push({
      key: r.key,
      userId: u ? String(u._id) : null,
      name: u?.name || r.name || r.key.replace(/^\w+:/, ""),
      email: u?.email || r.email || "",
      username: u?.username || "",
      value: Math.round(r.value * 100) / 100,
      events: r.events,
      lastAt: r.lastAt,
      reachedAt: r.reachedAt || null,
      qualifies: target != null ? Boolean(r.reachedAt) : undefined,
      matchedBy: r.matchedBy || "",
    });
  }

  rows.sort((a, b) => b.value - a.value || new Date(a.lastAt) - new Date(b.lastAt));
  rows.forEach((r, i) => (r.rank = i + 1));

  return {
    ...base,
    summary: {
      participants: rows.length,
      total: Math.round(rows.reduce((s, r) => s + r.value, 0) * 100) / 100,
      qualified: target != null ? rows.filter((r) => r.qualifies).length : 0,
    },
    rows,
  };
};

/*
  The winners the standings produce, before the admin confirms them.
  top: the first N ranked (N = reward places), value above 0.
  threshold: everyone who reached the target, first to reach it first,
  capped at maxWinners when set.
*/
export const winnersFromStandings = (campaign, rows) => {
  if (campaign.winnerRule === "top") {
    return rows
      .filter((r) => r.value > 0)
      .slice(0, campaign.rewards.length)
      .map((r, i) => ({ row: r, place: i + 1, reward: campaign.rewards[i] }));
  }
  let q = rows.filter((r) => r.qualifies).sort((a, b) => new Date(a.reachedAt) - new Date(b.reachedAt));
  if (campaign.maxWinners > 0) q = q.slice(0, campaign.maxWinners);
  return q.map((r, i) => ({ row: r, place: i + 1, reward: campaign.rewards[0] }));
};
