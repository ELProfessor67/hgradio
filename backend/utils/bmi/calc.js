import ListenerMinute from "../../models/bmi/listenerMinute.model.js";
import MusicPlay from "../../models/bmi/musicPlay.model.js";
import MusicWork from "../../models/bmi/musicWork.model.js";
import SpokenProgram from "../../models/bmi/spokenProgram.model.js";
import RevenueEntry from "../../models/bmi/revenueEntry.model.js";
import { getBmiConfig } from "../../models/bmi/bmiConfig.model.js";
import { notifyAdmin } from "../notify.js";
import { sendEmail } from "../util.js";

/* ───────────────────────── Period ───────────────────────── */

// The window the license limits apply to
export const resolvePeriod = (cfg, now = new Date()) => {
  if (cfg.periodMode === "licenseYear" && cfg.licenseStart) {
    const start = new Date(cfg.licenseStart);
    // Roll forward whole years until the next anniversary is in the future
    while (true) {
      const next = new Date(start);
      next.setUTCFullYear(next.getUTCFullYear() + 1);
      if (next > now) break;
      start.setUTCFullYear(start.getUTCFullYear() + 1);
    }
    const end = new Date(start);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    return { from: start, to: now, periodEnd: end, label: "License year", key: start.toISOString().slice(0, 10) };
  }
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { from, to: now, periodEnd: null, label: "Last 12 months", key: "rolling12" };
};

/* ───────────────────────── Spoken-word windows ───────────────────────── */

/*
  Every [start, end) window inside [from, to) when spoken word was on air:
  one-off programmes, weekly slots expanded day by day, and plays of tracks
  whose rights file is marked spoken_word.
*/
export const spokenWindows = async (from, to) => {
  const windows = [];

  const progs = await SpokenProgram.find({
    $or: [
      { weekly: false, startAt: { $lt: to }, endAt: { $gt: from } },
      { weekly: true },
    ],
  }).lean();

  for (const p of progs) {
    if (!p.weekly) {
      if (p.startAt && p.endAt) windows.push([new Date(p.startAt), new Date(p.endAt)]);
      continue;
    }
    const m = /^(\d{1,2}):(\d{2})$/.exec(p.startTimeUtc || "");
    if (!m || !p.durationMin || !p.daysOfWeek?.length) continue;
    const lo = new Date(Math.max(from.getTime(), p.activeFrom ? new Date(p.activeFrom).getTime() : 0));
    const hi = new Date(Math.min(to.getTime(), p.activeUntil ? new Date(p.activeUntil).getTime() : Infinity));
    if (lo >= hi) continue;
    // Start a day early so a slot that crosses midnight into `lo` is caught
    const day = new Date(Date.UTC(lo.getUTCFullYear(), lo.getUTCMonth(), lo.getUTCDate() - 1));
    for (; day < hi; day.setUTCDate(day.getUTCDate() + 1)) {
      if (!p.daysOfWeek.includes(day.getUTCDay())) continue;
      const s = new Date(day);
      s.setUTCHours(Number(m[1]), Number(m[2]), 0, 0);
      const e = new Date(s.getTime() + p.durationMin * 60000);
      if (e > lo && s < hi) windows.push([s, e]);
    }
  }

  // Spoken-word tracks played from the library (a sermon uploaded as a "song")
  const spokenKeys = await MusicWork.find({ contentType: "spoken_word" }).distinct("key");
  if (spokenKeys.length) {
    const plays = await MusicPlay.find({
      workKey: { $in: spokenKeys },
      playedAt: { $gte: new Date(from.getTime() - 3600000), $lt: to },
    })
      .select("playedAt durationSec")
      .lean();
    for (const p of plays) {
      const s = new Date(p.playedAt);
      const e = new Date(s.getTime() + Math.max(60, p.durationSec || 0) * 1000);
      windows.push([s, e]);
    }
  }

  return mergeWindows(windows);
};

const mergeWindows = (ws) => {
  const sorted = ws.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of sorted) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = new Date(Math.max(last[1], e));
    else out.push([s, e]);
  }
  return out;
};

const notInWindows = (windows) =>
  windows.length ? { $nor: windows.map(([s, e]) => ({ minute: { $gte: s, $lt: e } })) } : {};

/* ───────────────────────── Listening ───────────────────────── */

const sumMinutes = async (match) => {
  const [r] = await ListenerMinute.aggregate([
    { $match: match },
    {
      $facet: {
        sums: [
          {
            $group: {
              _id: null,
              total: { $sum: "$total" },
              icecast: { $sum: "$icecast" },
              livekit: { $sum: "$livekit" },
              minutes: { $sum: 1 },
              livekitCovered: { $sum: { $cond: ["$livekitCovered", 1, 0] } },
              icecastDetailed: { $sum: { $cond: ["$icecastDetailed", 1, 0] } },
            },
          },
        ],
        countries: [
          { $project: { bc: { $objectToArray: { $ifNull: ["$byCountry", {}] } } } },
          { $unwind: "$bc" },
          { $group: { _id: "$bc.k", minutes: { $sum: "$bc.v" } } },
          { $sort: { minutes: -1 } },
        ],
      },
    },
  ]);
  const s = r?.sums?.[0] || {};
  const countries = {};
  for (const c of r?.countries || []) countries[c._id] = c.minutes;
  return {
    listenerMinutes: s.total || 0,
    icecastMinutes: s.icecast || 0,
    livekitMinutes: s.livekit || 0,
    sampledMinutes: s.minutes || 0,
    livekitCoveredMinutes: s.livekitCovered || 0,
    icecastDetailedMinutes: s.icecastDetailed || 0,
    countries,
  };
};

const splitCountries = (countries) => {
  let us = 0, intl = 0, unknown = 0;
  for (const [k, v] of Object.entries(countries)) {
    if (k === "US") us += v;
    else if (k === "unknown") unknown += v;
    else intl += v;
  }
  return { us, intl, unknown };
};

const h = (min) => Math.round((min / 60) * 100) / 100;

export const listeningTotals = async (from, to) => {
  const range = { minute: { $gte: from, $lt: to } };
  const windows = await spokenWindows(from, to);
  const all = await sumMinutes(range);
  const music = await sumMinutes({ ...range, ...notInWindows(windows) });
  const m = splitCountries(music.countries);
  const a = splitCountries(all.countries);
  return {
    musicHours: h(music.listenerMinutes),
    musicUsHours: h(m.us),
    musicIntlHours: h(m.intl),
    musicUnknownHours: h(m.unknown),
    spokenHours: h(all.listenerMinutes - music.listenerMinutes),
    allHours: h(all.listenerMinutes),
    allUsHours: h(a.us),
    allIntlHours: h(a.intl),
    allUnknownHours: h(a.unknown),
    icecastHours: h(all.icecastMinutes),
    livekitHours: h(all.livekitMinutes),
    sampledMinutes: all.sampledMinutes,
    livekitCoveredMinutes: all.livekitCoveredMinutes,
    icecastDetailedMinutes: all.icecastDetailedMinutes,
    musicCountries: Object.fromEntries(Object.entries(music.countries).map(([k, v]) => [k, h(v)])),
    spokenWindows: windows.length,
  };
};

// Per-day or per-month listening, split music / spoken
export const listeningSeries = async (from, to, unit = "month") => {
  const fmt = unit === "day" ? "%Y-%m-%d" : "%Y-%m";
  const windows = await spokenWindows(from, to);
  const range = { minute: { $gte: from, $lt: to } };
  const group = (match) =>
    ListenerMinute.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: fmt, date: "$minute", timezone: "UTC" } },
          minutes: { $sum: "$total" },
          us: { $sum: { $ifNull: ["$byCountry.US", 0] } },
          unknown: { $sum: { $ifNull: ["$byCountry.unknown", 0] } },
          peak: { $max: "$total" },
        },
      },
    ]);
  const [all, music] = await Promise.all([group(range), group({ ...range, ...notInWindows(windows) })]);
  const map = new Map();
  for (const r of all) map.set(r._id, { period: r._id, allHours: h(r.minutes), musicHours: 0, musicUsHours: 0, musicIntlHours: 0, musicUnknownHours: 0, peak: r.peak });
  for (const r of music) {
    const row = map.get(r._id) || { period: r._id, allHours: 0, peak: r.peak };
    row.musicHours = h(r.minutes);
    row.musicUsHours = h(r.us);
    row.musicUnknownHours = h(r.unknown);
    row.musicIntlHours = h(r.minutes - r.us - r.unknown);
    map.set(r._id, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, spokenHours: Math.round((r.allHours - r.musicHours) * 100) / 100 }))
    .sort((a, b) => a.period.localeCompare(b.period));
};

/* ───────────────────────── Revenue ───────────────────────── */

export const revenueTotals = async (from, to) => {
  const rows = await RevenueEntry.aggregate([
    { $match: { receivedAt: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: {
          category: "$category",
          counts: { $and: ["$radioConnected", { $not: ["$charitableRemittance"] }] },
        },
        amount: { $sum: "$amount" },
        n: { $sum: 1 },
      },
    },
  ]);
  let gross = 0, excluded = 0, entries = 0;
  const byCategory = {};
  for (const r of rows) {
    entries += r.n;
    if (r._id.counts) {
      gross += r.amount;
      byCategory[r._id.category] = (byCategory[r._id.category] || 0) + r.amount;
    } else excluded += r.amount;
  }
  const round = (n) => Math.round(n * 100) / 100;
  return {
    grossRevenue: round(gross),
    excludedRevenue: round(excluded),
    entries,
    byCategory: Object.fromEntries(Object.entries(byCategory).map(([k, v]) => [k, round(v)])),
  };
};

/* ───────────────────────── Tier status ───────────────────────── */

export const computeStatus = async () => {
  const cfg = await getBmiConfig();
  const period = resolvePeriod(cfg);
  const [listening, revenue] = await Promise.all([
    listeningTotals(period.from, period.to),
    revenueTotals(period.from, period.to),
  ]);

  const tier = cfg.tiers[cfg.currentTier] || cfg.tiers[0];
  const hoursUsed =
    cfg.hoursBasis === "us_and_unknown"
      ? listening.musicUsHours + listening.musicUnknownHours
      : listening.musicHours;

  const pct = (v, max) => (max > 0 ? Math.round((v / max) * 1000) / 10 : 0);
  const status = {
    calculatedAt: new Date(),
    period: { from: period.from, to: period.to, periodEnd: period.periodEnd, label: period.label, key: period.key },
    tier: { index: cfg.currentTier, ...tier.toObject?.() ?? tier },
    tiers: cfg.tiers.map((t) => t.toObject?.() ?? t),
    hoursBasis: cfg.hoursBasis,
    revenue: {
      ...revenue,
      limit: tier.maxRevenue,
      pct: pct(revenue.grossRevenue, tier.maxRevenue),
      remaining: Math.round((tier.maxRevenue - revenue.grossRevenue) * 100) / 100,
    },
    hours: {
      ...listening,
      used: Math.round(hoursUsed * 100) / 100,
      limit: tier.maxHours,
      pct: pct(hoursUsed, tier.maxHours),
      remaining: Math.round((tier.maxHours - hoursUsed) * 100) / 100,
    },
    // The smallest tier that would cover current usage
    suggestedTier: cfg.tiers.findIndex((t) => revenue.grossRevenue <= t.maxRevenue && hoursUsed <= t.maxHours),
    warnAt: cfg.warnAt,
  };

  await checkThresholds(cfg, status);
  cfg.lastCalc = status;
  cfg.lastCalcAt = status.calculatedAt;
  cfg.markModified("lastCalc");
  await cfg.save();
  return status;
};

/*
  Announce each threshold once per period. If usage falls back (old months roll
  off a rolling window), the stored level drops too, so a later rise re-alerts.
*/
const checkThresholds = async (cfg, status) => {
  const levels = [...(cfg.warnAt || [80, 90, 100])].sort((a, b) => a - b);
  const crossed = (p) => levels.filter((l) => p >= l).pop() || 0;

  if (cfg.alertState?.periodKey !== status.period.key) {
    cfg.alertState = { periodKey: status.period.key, revenue: 0, hours: 0 };
  }

  for (const metric of ["revenue", "hours"]) {
    const level = crossed(status[metric].pct);
    const prev = cfg.alertState[metric] || 0;
    if (level > prev) await sendThresholdAlert(cfg, status, metric, level);
    cfg.alertState[metric] = level;
  }
  cfg.markModified("alertState");
};

const sendThresholdAlert = async (cfg, status, metric, level) => {
  const t = status.tier;
  const m = status[metric];
  const what = metric === "revenue" ? "gross revenue" : "aggregate streaming hours";
  const used = metric === "revenue" ? `$${m.grossRevenue.toLocaleString()}` : `${m.used.toLocaleString()} hours`;
  const limit = metric === "revenue" ? `$${m.limit.toLocaleString()}` : `${m.limit.toLocaleString()} hours`;
  const action =
    level >= 100
      ? "The limit has been reached. Upgrade the BMI license now."
      : level >= 90
      ? "Prepare the BMI license upgrade now — do not wait for the limit."
      : "Management notice: usage is approaching the license limit.";
  const title = `BMI ${t.name}: ${what} at ${m.pct}% (${level}% threshold)`;
  const message = `${used} of ${limit} (${status.period.label}). ${action}`;

  await notifyAdmin({ type: "general", title, message, requiresAction: level >= 90 });

  for (const to of cfg.alertEmails || []) {
    await sendEmail({
      to,
      subject: `[HGC Radio] ${title}`,
      html: `<p><strong>${title}</strong></p><p>${message}</p><p>Current tier: ${t.name} ($${t.fee}). Calculated ${new Date(status.calculatedAt).toUTCString()}.</p>`,
    });
  }
  console.log(`[bmi] threshold alert sent: ${title}`);
};
