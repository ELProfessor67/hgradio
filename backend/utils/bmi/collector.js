/**
 * BMI data collector
 * ─────────────────────────────────────────────────────────────
 * Runs inside the backend process. Read-only towards the radio: it only polls
 * public/admin status endpoints and the DJ panel's song history. It never
 * touches the stream, the player, LiveKit rooms or payments.
 *
 *   every 1 min   listeners  -> BmiListenerMinute (+ BmiListenerSession)
 *   every 5 min   song plays -> BmiMusicPlay + BmiMusicWork (rights file)
 *   every 15 min  revenue    -> BmiRevenueEntry (from love gifts, sponsors, album sales)
 *   every 60 min  recalculate totals + 80/90/100 % alerts
 *
 * Every write is idempotent (keyed upserts, $max on counts), so two backend
 * instances running at once cannot double-count.
 *
 * Environment (all optional):
 *   BMI_COLLECTOR=off                 disable entirely (e.g. a local dev copy)
 *   STATION_ID                        default 655347b59c00a7409d9181c3
 *   BMI_ICECAST_URL                   default https://icecast.hgdjlive.com
 *   ICECAST_ADMIN_USER / ICECAST_ADMIN_PASSWORD
 *        -> per-listener sessions + country on Auto DJ. Without them only the
 *           listener COUNT is known and country is "unknown".
 *   BMI_PANEL_URL                     default https://hgdjlive.com
 *        -> live-show listeners come from the DJ panel's read-only
 *           /api/v1/noauth/room-listeners, so the LiveKit secret stays in the
 *           panel. Until that route is deployed, live listening is not counted
 *           and the dashboard shows the error.
 *   LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET
 *        -> optional: talk to LiveKit directly instead of via the panel.
 *   BMI_LIVEKIT=off                   skip live-show listeners entirely
 *   BMI_SONG_HISTORY_URL              default backend.hgdjlive.com song-history
 *   BMI_IGNORE_IDENTITIES             extra LiveKit identities to skip (comma list)
 * ─────────────────────────────────────────────────────────────
 */
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

import ListenerMinute from "../../models/bmi/listenerMinute.model.js";
import ListenerSession from "../../models/bmi/listenerSession.model.js";
import MusicPlay from "../../models/bmi/musicPlay.model.js";
import MusicWork from "../../models/bmi/musicWork.model.js";
import RevenueEntry from "../../models/bmi/revenueEntry.model.js";
import BmiConfig, { getBmiConfig } from "../../models/bmi/bmiConfig.model.js";
import LoveGift from "../../models/loveGift.model.js";
import Sponsor from "../../models/sponsor.model.js";
import Album from "../../models/album.model.js";
import User from "../../models/user.model.js";
import { stationId, floorMinute, cleanTitle, workKeyOf, escapeRegex, sameArtist } from "./common.js";
import { computeStatus } from "./calc.js";

/*
  Read on every use, never at import: index.js imports this module before it
  calls dotenv.config(), so values from backend/.env only exist later.
*/
const E = {
  get STATION_ID() { return stationId(); },
  get ICECAST_URL() { return (process.env.BMI_ICECAST_URL || "https://icecast.hgdjlive.com").replace(/\/$/, ""); },
  get ICE_USER() { return process.env.ICECAST_ADMIN_USER || ""; },
  get ICE_PASS() { return process.env.ICECAST_ADMIN_PASSWORD || ""; },
  get LK_URL() { return process.env.LIVEKIT_URL || ""; },
  get LK_KEY() { return process.env.LIVEKIT_API_KEY || ""; },
  get LK_SECRET() { return process.env.LIVEKIT_API_SECRET || ""; },
  get PANEL_URL() { return (process.env.BMI_PANEL_URL || "https://hgdjlive.com").replace(/\/$/, ""); },
  get LIVEKIT_OFF() { return process.env.BMI_LIVEKIT === "off"; },
  get SONG_HISTORY_URL() {
    return process.env.BMI_SONG_HISTORY_URL || `https://backend.hgdjlive.com/api/v1/song-history/${stationId()}`;
  },
  // Not listeners: the DJ, the tone bot, our own monitoring probe
  get IGNORE_IDS() { return (process.env.BMI_IGNORE_IDENTITIES || "").split(",").map((s) => s.trim()).filter(Boolean); },
};

const isNonListenerIdentity = (id = "") =>
  id === "admin" ||
  id.startsWith("admin-") ||
  id === "tone-player-bot" ||
  id.startsWith("synthetic-listener") ||
  E.IGNORE_IDS.includes(id);
// The monitoring probe samples Icecast with Node's fetch
const isProbeAgent = (ua = "") => /undici|node-fetch|synthetic-listener/i.test(ua);

const MAX_GAP_SEC = 15 * 60;

/* ───────────────────────── health, shown on the dashboard ───────────────────────── */

const health = {};
const mark = async (job, ok, info = {}) => {
  health[job] = { ok, at: new Date(), ...info };
  try {
    await BmiConfig.updateOne({ singleton: "bmi" }, { $set: { [`collector.${job}`]: health[job] } }, { upsert: true });
  } catch { /* non-critical */ }
};

export const collectorCapabilities = () => ({
  icecastDetailed: !!(E.ICE_USER && E.ICE_PASS),
  livekit: !E.LIVEKIT_OFF,
  livekitVia: E.LIVEKIT_OFF ? "" : E.LK_URL && E.LK_KEY && E.LK_SECRET ? "LiveKit API" : "DJ panel",
  songHistoryUrl: E.SONG_HISTORY_URL,
  enabled: process.env.BMI_COLLECTOR !== "off",
});

/* ───────────────────────── country lookup (optional) ───────────────────────── */

// Uses geoip-lite when it is installed on the server; otherwise "unknown".
let geo;
const lookupCountry = async (ip) => {
  if (geo === undefined) {
    try {
      geo = (await import("geoip-lite")).default;
    } catch {
      geo = null;
    }
  }
  if (!geo || !ip) return "unknown";
  try {
    return geo.lookup(ip)?.country || "unknown";
  } catch {
    return "unknown";
  }
};

const hashIp = (ip) =>
  ip ? crypto.createHash("sha256").update(`${process.env.JWT_SECRET || "hgc"}:${ip}`).digest("hex").slice(0, 24) : "";

/* ───────────────────────── listener sources ───────────────────────── */

const icecastCount = async () => {
  const res = await fetch(`${E.ICECAST_URL}/status-json.xsl`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Icecast status HTTP ${res.status}`);
  const j = await res.json();
  let sources = j?.icestats?.source ?? [];
  if (!Array.isArray(sources)) sources = [sources];
  const mount = sources.find((m) => (m.listenurl || m.server_name || "").endsWith(E.STATION_ID));
  return Number(mount?.listeners || 0);
};

const icecastClients = async () => {
  const auth = Buffer.from(`${E.ICE_USER}:${E.ICE_PASS}`).toString("base64");
  const res = await fetch(`${E.ICECAST_URL}/admin/listclients?mount=/${E.STATION_ID}`, {
    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Icecast listclients HTTP ${res.status}`);
  const xml = await res.text();
  const tag = (block, name) => (new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "i").exec(block)?.[1] || "").trim();
  const out = [];
  for (const m of xml.matchAll(/<listener\b[^>]*>([\s\S]*?)<\/listener>/gi)) {
    const b = m[1];
    const id = tag(b, "ID") || (/id="([^"]+)"/.exec(m[0])?.[1] ?? "");
    const ua = tag(b, "UserAgent");
    if (!id || isProbeAgent(ua)) continue;
    out.push({ id, ip: tag(b, "IP"), ua, connected: Number(tag(b, "Connected") || 0) });
  }
  return out;
};

/*
  Live-show listeners. Default: ask the DJ panel, which already holds the LiveKit
  secret (GET /api/v1/noauth/room-listeners). Only if LIVEKIT_* are set on this
  backend does it talk to LiveKit directly.
*/
const livekitParticipants = async () => (E.LK_URL && E.LK_KEY && E.LK_SECRET ? livekitDirect() : livekitViaPanel());

const livekitViaPanel = async () => {
  const res = await fetch(`${E.PANEL_URL}/api/v1/noauth/room-listeners?room=${encodeURIComponent(E.STATION_ID)}`, {
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.success) throw new Error(`panel room-listeners HTTP ${res.status}${j?.message ? `: ${j.message}` : ""}`);
  return (j.listeners || []).map((p) => ({ id: p.sid, identity: p.kind || "listener", joinedAt: Number(p.joinedAt || 0) }));
};

const livekitDirect = async () => {
  const base = E.LK_URL.replace(/^wss:\/\//, "https://").replace(/^ws:\/\//, "http://").replace(/\/$/, "");
  const token = jwt.sign({ video: { roomAdmin: true, room: E.STATION_ID } }, E.LK_SECRET, {
    issuer: E.LK_KEY,
    expiresIn: "5m",
    notBefore: 0,
  });
  const res = await fetch(`${base}/twirp/livekit.RoomService/ListParticipants`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ room: E.STATION_ID }),
    signal: AbortSignal.timeout(10000),
  });
  // No room = nobody live right now
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`LiveKit HTTP ${res.status}`);
  const j = await res.json();
  return (j.participants || [])
    // Callers publish a mic but are still listening, so filter on identity only
    .filter((p) => !isNonListenerIdentity(p.identity))
    .map((p) => ({
      id: p.sid,
      identity: p.identity || "",
      joinedAt: Number(p.joinedAt ?? p.joined_at ?? 0),
    }));
};

/* ───────────────────────── listener tick ───────────────────────── */

const upsertSession = (source, clientKey, fields, now) =>
  ListenerSession.updateOne(
    { source, clientKey },
    {
      $setOnInsert: { startedAt: fields.startedAt, country: fields.country, ipHash: fields.ipHash, userAgent: fields.userAgent, identity: fields.identity },
      $set: { lastSeenAt: now, endedAt: null },
    },
    { upsert: true }
  );

// Sessions of `source` that were not seen this tick have ended
const closeMissing = (source, seenKeys) =>
  ListenerSession.updateMany({ source, endedAt: null, clientKey: { $nin: seenKeys } }, [
    {
      $set: {
        endedAt: "$lastSeenAt",
        durationSec: { $round: [{ $divide: [{ $subtract: ["$lastSeenAt", "$startedAt"] }, 1000] }, 0] },
      },
    },
  ]);

export const listenerTick = async () => {
  const now = new Date();
  const minute = floorMinute(now);
  const byCountry = {};
  const add = (c, n = 1) => { byCountry[c] = (byCountry[c] || 0) + n; };

  let icecast = 0, icecastDetailed = false, icecastOk = true, icecastErr = "";
  try {
    if (E.ICE_USER && E.ICE_PASS) {
      const clients = await icecastClients();
      icecast = clients.length;
      icecastDetailed = true;
      for (const c of clients) {
        const country = await lookupCountry(c.ip);
        add(country);
        await upsertSession("icecast", c.id, {
          startedAt: new Date(now.getTime() - c.connected * 1000),
          country,
          ipHash: hashIp(c.ip),
          userAgent: c.ua.slice(0, 300),
          identity: "",
        }, now);
      }
      await closeMissing("icecast", clients.map((c) => c.id));
    } else {
      icecast = await icecastCount();
      add("unknown", icecast);
    }
  } catch (err) {
    icecastOk = false;
    icecastErr = err?.message || String(err);
  }

  let livekit = 0, livekitCovered = false, livekitErr = "";
  if (!E.LIVEKIT_OFF) {
    try {
      const ps = await livekitParticipants();
      livekit = ps.length;
      livekitCovered = true;
      for (const p of ps) {
        add("unknown");
        await upsertSession("livekit", p.id, {
          startedAt: p.joinedAt ? new Date(p.joinedAt * 1000) : now,
          country: "unknown",
          ipHash: "",
          userAgent: "",
          identity: p.identity.slice(0, 120),
        }, now);
      }
      await closeMissing("livekit", ps.map((p) => p.id));
    } catch (err) {
      livekitErr = err?.message || String(err);
    }
  }

  // Nothing could be read at all: leave the minute missing rather than record a false 0
  if (!icecastOk && !livekitCovered) {
    await mark("listeners", false, { error: icecastErr || livekitErr });
    return;
  }

  const $max = { icecast, livekit, total: icecast + livekit };
  for (const [k, v] of Object.entries(byCountry)) $max[`byCountry.${k}`] = v;
  const $set = {};
  if (icecastDetailed) $set.icecastDetailed = true;
  if (livekitCovered) $set.livekitCovered = true;

  await ListenerMinute.updateOne({ minute }, { $max, ...(Object.keys($set).length && { $set }) }, { upsert: true });
  await mark("listeners", true, {
    icecast, livekit, icecastDetailed, livekitCovered,
    ...(icecastErr && { icecastError: icecastErr }),
    ...(livekitErr && { livekitError: livekitErr }),
  });
};

/* ───────────────────────── song plays ───────────────────────── */

// Find the uploaded album song this play is, so the rights file starts with
// what the artist declared on upload, and the play gets a real duration.
const findAlbumSong = async (title, artistName) => {
  const base = cleanTitle(title);
  if (!base) return null;
  const rx = new RegExp(`^\\s*${escapeRegex(base)}\\s*(\\.\\w{2,4})?\\s*$`, "i");
  // only albums HGC Radio approved: an upload waiting for review proves nothing yet
  const albums = await Album.find({ "songs.name": rx, approvalStatus: "approved" }).populate("artist", "name email digitalDistributionStageName").limit(20).lean();
  // a title alone isn't enough: many hymns share one. The played artist name
  // must be the album's artist, or the play would be credited to whoever
  // uploaded a song with the same title
  const album = albums.find((a) => [a.artist?.name, a.artist?.digitalDistributionStageName].some((n) => sameArtist(n, artistName)));
  if (!album) return null;
  const song = album.songs.find((s) => rx.test(s.name));
  return { album, song };
};

export const ensureWork = async (item, playedAt) => {
  const key = workKeyOf(item.title, item.artist);
  let work = await MusicWork.findOneAndUpdate(
    { key },
    {
      $setOnInsert: { key, title: cleanTitle(item.title) || "Untitled", artist: item.artist || "" },
      $min: { firstPlayedAt: playedAt },
      $max: { lastPlayedAt: playedAt },
    },
    { upsert: true, new: true }
  );
  if (!work.album && !work.durationSec) {
    const match = await findAlbumSong(item.title, item.artist);
    if (match) {
      work = await MusicWork.findByIdAndUpdate(
        work._id,
        {
          $set: {
            album: match.album._id,
            artistUser: match.album.artist?._id || null,
            durationSec: Math.round(match.song?.duration || 0),
            declaredOwnership: match.album.ownershipConfirmation || "",
            declaredSignatureName: match.album.signatureFullName || "",
            declaredSignatureDate: match.album.signatureDate || null,
            ...(!work.artistContact && match.album.artist?.email && { artistContact: match.album.artist.email }),
          },
        },
        { new: true }
      );
    }
  }
  return work;
};

export const importSongHistory = async () => {
  const res = await fetch(E.SONG_HISTORY_URL, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`song-history HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error("song-history: unexpected response");

  const items = list
    .filter((x) => x && x._id && (x.createdAt || x.date))
    .map((x) => ({ ...x, playedAt: new Date(x.createdAt || x.date) }))
    .sort((a, b) => a.playedAt - b.playedAt);

  const known = new Set(await MusicPlay.find({ historyId: { $in: items.map((i) => String(i._id)) } }).distinct("historyId"));
  let added = 0;
  for (const item of items) {
    if (known.has(String(item._id))) continue;
    const work = await ensureWork(item, item.playedAt);
    const minuteDoc = await ListenerMinute.findOne({ minute: floorMinute(item.playedAt) }).lean();
    const r = await MusicPlay.updateOne(
      { historyId: String(item._id) },
      {
        $setOnInsert: {
          playedAt: item.playedAt,
          title: cleanTitle(item.title),
          artist: item.artist || "",
          album: item.album || "",
          audio: item.audio || "",
          workKey: work.key,
          work: work._id,
          durationSec: work.durationSec || 0,
          durationSource: work.durationSec ? "album" : "unknown",
          listenersAtPlay: minuteDoc?.total || 0,
          byCountry: minuteDoc?.byCountry || {},
        },
      },
      { upsert: true }
    );
    if (r.upsertedCount) added++;
  }

  // Plays with no known length: use the gap until the next play
  const open = await MusicPlay.find({ durationSource: "unknown", playedAt: { $gte: new Date(Date.now() - 3 * 86400000) } })
    .select("playedAt")
    .lean();
  for (const p of open) {
    const next = await MusicPlay.findOne({ playedAt: { $gt: p.playedAt } }).sort({ playedAt: 1 }).select("playedAt").lean();
    if (!next) continue;
    const gap = Math.round((next.playedAt - p.playedAt) / 1000);
    await MusicPlay.updateOne({ _id: p._id }, { $set: { durationSec: Math.min(gap, MAX_GAP_SEC), durationSource: "gap" } });
  }

  await mark("songs", true, { added, seen: items.length });
  return added;
};

/* ───────────────────────── revenue import ───────────────────────── */

const importOnce = (doc) =>
  RevenueEntry.updateOne(
    { sourceModel: doc.sourceModel, sourceId: doc.sourceId },
    { $setOnInsert: { ...doc, createdByName: "auto-import" } },
    { upsert: true }
  );

export const importRevenue = async () => {
  let n = 0;

  const gifts = await LoveGift.find({ paymentStatus: "paid", amount: { $gt: 0 } }).lean();
  for (const g of gifts) {
    const r = await importOnce({
      sourceModel: "LoveGift",
      sourceId: String(g._id),
      receivedAt: g.paidAt || g.createdAt,
      amount: g.amount,
      category: g.source === "partner" ? "kingdom_partner" : "donation",
      payer: [g.firstName, g.lastName].filter(Boolean).join(" ") + (g.organization ? ` (${g.organization})` : ""),
      description:
        g.recipientType === "artist"
          ? `Love gift designated for artist ${g.artistName || ""}`.trim()
          : g.source === "partner"
          ? `Kingdom Partner gift${g.partnerTarget ? ` — ${g.partnerTarget}` : ""}`
          : "Love gift to the station",
      transactionId: g.transactionId || "",
    });
    n += r.upsertedCount || 0;
  }

  const sponsors = await Sponsor.find({ paymentStatus: "paid", amount: { $gt: 0 } }).lean();
  for (const s of sponsors) {
    const r = await importOnce({
      sourceModel: "Sponsor",
      sourceId: String(s._id),
      receivedAt: s.paidAt || s.createdAt,
      amount: s.amount,
      category: "sponsorship",
      payer: s.name + (s.organization ? ` (${s.organization})` : ""),
      description: `Sponsorship — ${s.sponsorType}: ${s.sponsorTarget}`,
      transactionId: s.transactionId || "",
    });
    n += r.upsertedCount || 0;
  }

  const sales = await User.aggregate([
    { $unwind: "$purchasedAlbums" },
    { $match: { "purchasedAlbums.amount": { $gt: 0 } } },
    { $project: { name: 1, email: 1, p: "$purchasedAlbums" } },
  ]);
  const albumTitles = new Map(
    (await Album.find({ _id: { $in: sales.map((s) => s.p.album) } }).select("title").lean()).map((a) => [String(a._id), a.title])
  );
  for (const s of sales) {
    const r = await importOnce({
      sourceModel: "AlbumSale",
      sourceId: `${s._id}:${s.p.album}`,
      receivedAt: s.p.purchasedAt || new Date(),
      amount: s.p.amount,
      category: "music_sales",
      payer: s.name || s.email || "",
      description: `Album purchase — ${albumTitles.get(String(s.p.album)) || "album removed"}`,
      transactionId: s.p.transactionId || "",
    });
    n += r.upsertedCount || 0;
  }

  await mark("revenue", true, { imported: n });
  return n;
};

/* ───────────────────────── scheduler ───────────────────────── */

const guard = (job, fn) => async () => {
  if (guard.running?.[job]) return; // previous run still going
  guard.running = guard.running || {};
  guard.running[job] = true;
  try {
    await fn();
  } catch (err) {
    console.error(`[bmi] ${job} failed:`, err?.message || err);
    await mark(job, false, { error: err?.message || String(err) });
  } finally {
    guard.running[job] = false;
  }
};

export const runListenerTick = guard("listeners", listenerTick);
export const runSongImport = guard("songs", importSongHistory);
export const runRevenueImport = guard("revenue", importRevenue);
export const runRecalc = guard("recalc", async () => {
  await computeStatus();
  await mark("recalc", true);
});

let started = false;
export const startBmiCollector = () => {
  if (started) return;
  if (process.env.BMI_COLLECTOR === "off") {
    console.log("[bmi] collector disabled (BMI_COLLECTOR=off)");
    return;
  }
  // Serverless (Vercel) has no long-lived process to run timers in
  if (process.env.VERCEL) {
    console.log("[bmi] collector not started on serverless; run it on the long-lived backend");
    return;
  }
  started = true;
  const caps = collectorCapabilities();
  console.log(
    `[bmi] collector started — icecast ${caps.icecastDetailed ? "per-listener" : "count only"}, livekit ${caps.livekit ? `via ${caps.livekitVia}` : "off"}`
  );
  getBmiConfig().catch(() => {});

  // Give the DB connection a moment, then align listener ticks to the minute
  setTimeout(() => {
    runSongImport();
    runRevenueImport();
    const toNextMinute = 60000 - (Date.now() % 60000) + 2000;
    setTimeout(() => {
      runListenerTick();
      setInterval(runListenerTick, 60000);
    }, toNextMinute);
    setInterval(runSongImport, 5 * 60000);
    setInterval(runRevenueImport, 15 * 60000);
    setTimeout(runRecalc, 90000);
    setInterval(runRecalc, 60 * 60000);
  }, 10000);
};
