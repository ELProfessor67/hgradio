import mongoose from "mongoose";
import MusicPlay from "../../models/bmi/musicPlay.model.js";
import ListenerMinute from "../../models/bmi/listenerMinute.model.js";
import MusicWork, { RIGHTS_STATUSES, PROS } from "../../models/bmi/musicWork.model.js";
import ListenerSession from "../../models/bmi/listenerSession.model.js";
import SpokenProgram, { SPOKEN_CATEGORIES } from "../../models/bmi/spokenProgram.model.js";
import RevenueEntry, { REVENUE_CATEGORIES } from "../../models/bmi/revenueEntry.model.js";
import BmiRecord, { RECORD_TYPES } from "../../models/bmi/bmiRecord.model.js";
import BmiAudit from "../../models/bmi/bmiAudit.model.js";
import { getBmiConfig } from "../../models/bmi/bmiConfig.model.js";
import { computeStatus, listeningSeries, listeningTotals } from "../../utils/bmi/calc.js";
import { buildReport, REPORTS, musicCategory } from "../../utils/bmi/reports.js";
import { audit, adminName, escapeRegex } from "../../utils/bmi/common.js";
import {
  collectorCapabilities,
  runListenerTick,
  runSongImport,
  runRevenueImport,
  runRecalc,
} from "../../utils/bmi/collector.js";

/* ───────────────────────── helpers ───────────────────────── */

const fail = (res, err, status = 500) => {
  const message = err?.message || String(err);
  if (status === 500) console.error("[bmi]", message);
  return res.status(status).json({ success: false, message });
};

const isId = (id) => mongoose.isValidObjectId(id);

const pageOf = (req, max = 100) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(max, Math.max(1, parseInt(req.query.limit) || 25));
  return { page, limit, skip: (page - 1) * limit };
};

// ?from=YYYY-MM-DD&to=YYYY-MM-DD, default the last 12 months; `to` is inclusive
const rangeOf = (req) => {
  const to = req.query.to ? new Date(`${req.query.to}T00:00:00Z`) : new Date();
  if (req.query.to) to.setUTCDate(to.getUTCDate() + 1);
  const from = req.query.from ? new Date(`${req.query.from}T00:00:00Z`) : new Date(new Date(to).setUTCFullYear(to.getUTCFullYear() - 1));
  if (isNaN(from) || isNaN(to) || from >= to) throw Object.assign(new Error("Invalid date range"), { status: 400 });
  return { from, to };
};

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/[;,\n]/)).map((s) => String(s).trim()).filter(Boolean);
const dateOrNull = (v) => (v ? new Date(v) : null);

/* ───────────────────────── dashboard ───────────────────────── */

export const getStatus = async (req, res) => {
  try {
    const cfg = await getBmiConfig();
    const fresh = cfg.lastCalcAt && Date.now() - new Date(cfg.lastCalcAt).getTime() < 10 * 60000;
    const status = req.query.refresh === "1" || !fresh ? await computeStatus() : cfg.lastCalc;
    const latest = await ListenerMinute.findOne({}).sort({ minute: -1 }).lean();
    res.json({
      success: true,
      status,
      collector: { ...collectorCapabilities(), jobs: (await getBmiConfig()).collector || {} },
      now: latest ? { minute: latest.minute, total: latest.total, icecast: latest.icecast, livekit: latest.livekit } : null,
    });
  } catch (err) {
    fail(res, err);
  }
};

export const getConfig = async (req, res) => {
  try {
    const cfg = await getBmiConfig();
    res.json({
      success: true,
      config: pick(cfg.toObject(), ["tiers", "currentTier", "periodMode", "licenseStart", "hoursBasis", "warnAt", "alertEmails"]),
    });
  } catch (err) {
    fail(res, err);
  }
};

export const updateConfig = async (req, res) => {
  try {
    const cfg = await getBmiConfig();
    const b = req.body || {};
    const changes = [];

    if (Array.isArray(b.tiers)) {
      const tiers = b.tiers.map((t) => ({
        name: String(t.name || "").trim(),
        fee: Number(t.fee),
        maxRevenue: Number(t.maxRevenue),
        maxHours: Number(t.maxHours),
      }));
      if (!tiers.length || tiers.some((t) => !t.name || !(t.fee >= 0) || !(t.maxRevenue > 0) || !(t.maxHours > 0))) {
        return fail(res, new Error("Every tier needs a name, fee, revenue limit and hours limit"), 400);
      }
      cfg.tiers = tiers;
      changes.push("tiers");
    }
    if (b.currentTier !== undefined) {
      const i = Number(b.currentTier);
      if (!Number.isInteger(i) || i < 0 || i >= cfg.tiers.length) return fail(res, new Error("Unknown tier"), 400);
      if (i !== cfg.currentTier) changes.push(`current tier ${cfg.tiers[cfg.currentTier]?.name} → ${cfg.tiers[i].name}`);
      cfg.currentTier = i;
    }
    if (cfg.currentTier >= cfg.tiers.length) cfg.currentTier = 0;
    if (b.periodMode !== undefined) {
      if (!["rolling12", "licenseYear"].includes(b.periodMode)) return fail(res, new Error("Invalid period"), 400);
      cfg.periodMode = b.periodMode;
      changes.push(`period ${b.periodMode}`);
    }
    if (b.licenseStart !== undefined) {
      cfg.licenseStart = dateOrNull(b.licenseStart);
      changes.push("license start date");
    }
    if (cfg.periodMode === "licenseYear" && !cfg.licenseStart) {
      return fail(res, new Error("A license-year period needs the license start date"), 400);
    }
    if (b.hoursBasis !== undefined) {
      if (!["all", "us_and_unknown"].includes(b.hoursBasis)) return fail(res, new Error("Invalid hours basis"), 400);
      cfg.hoursBasis = b.hoursBasis;
      changes.push(`hours basis ${b.hoursBasis}`);
    }
    if (Array.isArray(b.warnAt)) {
      const w = [...new Set(b.warnAt.map(Number).filter((n) => n > 0 && n <= 200))].sort((x, y) => x - y);
      if (!w.length) return fail(res, new Error("At least one warning level is needed"), 400);
      cfg.warnAt = w;
      changes.push(`warnings ${w.join("/")}%`);
    }
    if (b.alertEmails !== undefined) {
      const emails = list(b.alertEmails);
      if (emails.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) return fail(res, new Error("Invalid alert email"), 400);
      cfg.alertEmails = emails;
      changes.push("alert emails");
    }

    await cfg.save();
    await audit(req, "config.update", { entity: "BmiConfig", summary: changes.join(", ") || "no change" });
    const status = await computeStatus();
    res.json({ success: true, status });
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

export const runJob = async (req, res) => {
  const jobs = { listeners: runListenerTick, songs: runSongImport, revenue: runRevenueImport, recalc: runRecalc };
  const fn = jobs[req.params.job];
  if (!fn) return fail(res, new Error("Unknown job"), 404);
  try {
    await fn();
    await audit(req, "collector.run", { summary: `ran ${req.params.job} now` });
    res.json({ success: true, collector: (await getBmiConfig()).collector || {} });
  } catch (err) {
    fail(res, err);
  }
};

/* ───────────────────────── listening ───────────────────────── */

export const getListening = async (req, res) => {
  try {
    const { from, to } = rangeOf(req);
    const unit = req.query.unit === "day" ? "day" : "month";
    const [series, totals] = await Promise.all([listeningSeries(from, to, unit), listeningTotals(from, to)]);
    res.json({ success: true, from, to, unit, series, totals });
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

export const listSessions = async (req, res) => {
  try {
    const { page, limit, skip } = pageOf(req);
    const q = {};
    if (["icecast", "livekit"].includes(req.query.source)) q.source = req.query.source;
    if (req.query.open === "1") q.endedAt = null;
    const [rows, total] = await Promise.all([
      ListenerSession.find(q).sort({ startedAt: -1 }).skip(skip).limit(limit).lean(),
      ListenerSession.countDocuments(q),
    ]);
    res.json({ success: true, sessions: rows, total, page, totalPages: Math.ceil(total / limit) || 1 });
  } catch (err) {
    fail(res, err);
  }
};

/* ───────────────────────── music plays ───────────────────────── */

export const listPlays = async (req, res) => {
  try {
    const { page, limit, skip } = pageOf(req);
    const q = {};
    if (req.query.from || req.query.to) {
      const { from, to } = rangeOf(req);
      q.playedAt = { $gte: from, $lt: to };
    }
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q), "i");
      q.$or = [{ title: rx }, { artist: rx }, { album: rx }];
    }
    const [rows, total] = await Promise.all([
      MusicPlay.find(q).sort({ playedAt: -1 }).skip(skip).limit(limit).populate("work", "rightsStatus pro contentType").lean(),
      MusicPlay.countDocuments(q),
    ]);
    res.json({
      success: true,
      plays: rows.map((p) => ({ ...p, category: musicCategory(p.work) })),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    });
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

/* ───────────────────────── rights files ───────────────────────── */

export const listWorks = async (req, res) => {
  try {
    const { page, limit, skip } = pageOf(req);
    const q = {};
    if (RIGHTS_STATUSES.includes(req.query.status)) q.rightsStatus = req.query.status;
    if (PROS.includes(req.query.pro)) q.pro = req.query.pro;
    if (["music", "spoken_word"].includes(req.query.contentType)) q.contentType = req.query.contentType;
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q), "i");
      q.$or = [{ title: rx }, { artist: rx }, { artistLegalName: rx }, { songwriters: rx }, { publishers: rx }];
    }
    const [rows, total, statusCounts] = await Promise.all([
      MusicWork.find(q).sort({ lastPlayedAt: -1 }).skip(skip).limit(limit).lean(),
      MusicWork.countDocuments(q),
      MusicWork.aggregate([{ $group: { _id: "$rightsStatus", n: { $sum: 1 } } }]),
    ]);
    const plays = await MusicPlay.aggregate([
      { $match: { workKey: { $in: rows.map((r) => r.key) } } },
      { $group: { _id: "$workKey", n: { $sum: 1 } } },
    ]);
    const playMap = new Map(plays.map((p) => [p._id, p.n]));
    res.json({
      success: true,
      works: rows.map((w) => ({ ...w, plays: playMap.get(w.key) || 0, category: musicCategory(w) })),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
      statusCounts: Object.fromEntries(statusCounts.map((s) => [s._id, s.n])),
    });
  } catch (err) {
    fail(res, err);
  }
};

const WORK_FIELDS = [
  "contentType", "artistLegalName", "artistContact", "masterOwner", "compositionOwner",
  "pro", "proOther", "agreementSigned", "ownershipWarranty", "directLicenseGranted",
  "bmiDirectLicenseNotice", "rightsStatus", "notes",
];

export const updateWork = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, new Error("Not found"), 404);
    const b = req.body || {};
    const set = pick(b, WORK_FIELDS);
    if (b.songwriters !== undefined) set.songwriters = list(b.songwriters);
    if (b.publishers !== undefined) set.publishers = list(b.publishers);
    if (b.agreementDate !== undefined) set.agreementDate = dateOrNull(b.agreementDate);
    if (b.licenseExpiresAt !== undefined) set.licenseExpiresAt = dateOrNull(b.licenseExpiresAt);

    // Independent / direct-license status needs the paperwork behind it
    const before = await MusicWork.findById(req.params.id).lean();
    if (!before) return fail(res, new Error("Not found"), 404);
    const next = { ...before, ...set };
    if (["verified_independent", "direct_license"].includes(next.rightsStatus)) {
      const missing = [];
      if (!next.agreementSigned) missing.push("signed HGC artist agreement");
      if (!next.ownershipWarranty) missing.push("ownership warranty");
      if (!next.masterOwner) missing.push("sound recording owner");
      if (!next.compositionOwner) missing.push("composition owner");
      if (next.rightsStatus === "direct_license" && !next.directLicenseGranted) missing.push("direct license granted");
      if (missing.length) {
        return fail(res, new Error(`Cannot mark as ${next.rightsStatus.replace("_", " ")} without: ${missing.join(", ")}`), 400);
      }
    }

    set.updatedByName = await adminName(req);
    const work = await MusicWork.findByIdAndUpdate(req.params.id, { $set: set }, { new: true, runValidators: true }).lean();
    const changed = Object.keys(set).filter((k) => k !== "updatedByName" && JSON.stringify(before[k]) !== JSON.stringify(work[k]));
    await audit(req, "work.update", {
      entity: "MusicWork",
      entityId: work._id,
      summary: `${work.title} — ${work.artist}: ${changed.join(", ") || "no change"}${changed.includes("rightsStatus") ? ` (${before.rightsStatus} → ${work.rightsStatus})` : ""}`,
    });
    res.json({ success: true, work: { ...work, category: musicCategory(work) } });
  } catch (err) {
    fail(res, err, err.name === "ValidationError" ? 400 : 500);
  }
};

export const addWorkDocument = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, new Error("Not found"), 404);
    const { name, url = "", note = "" } = req.body || {};
    if (!String(name || "").trim()) return fail(res, new Error("Document name is required"), 400);
    const work = await MusicWork.findByIdAndUpdate(
      req.params.id,
      { $push: { documents: { name: String(name).trim(), url: String(url).trim(), note } }, $set: { updatedByName: await adminName(req) } },
      { new: true }
    ).lean();
    if (!work) return fail(res, new Error("Not found"), 404);
    await audit(req, "work.document.add", { entity: "MusicWork", entityId: work._id, summary: `${work.title}: added "${name}"` });
    res.json({ success: true, work });
  } catch (err) {
    fail(res, err);
  }
};

/* ───────────────────────── spoken word ───────────────────────── */

const spokenBody = (b) => {
  const out = pick(b, ["title", "host", "category", "weekly", "startTimeUtc", "durationMin", "notes"]);
  if (out.category && !SPOKEN_CATEGORIES.includes(out.category)) throw Object.assign(new Error("Invalid category"), { status: 400 });
  if (b.daysOfWeek !== undefined) out.daysOfWeek = (Array.isArray(b.daysOfWeek) ? b.daysOfWeek : []).map(Number).filter((n) => n >= 0 && n <= 6);
  for (const k of ["startAt", "endAt", "activeFrom", "activeUntil"]) if (b[k] !== undefined) out[k] = dateOrNull(b[k]);
  if (out.durationMin !== undefined) out.durationMin = Number(out.durationMin) || 0;
  return out;
};

const validateSpoken = (p) => {
  if (!String(p.title || "").trim()) return "Programme title is required";
  if (p.weekly) {
    if (!p.daysOfWeek?.length) return "Pick at least one day";
    if (!/^\d{1,2}:\d{2}$/.test(p.startTimeUtc || "")) return "Start time must be HH:MM (UTC)";
    if (!(p.durationMin > 0)) return "Duration is required";
  } else {
    if (!p.startAt || !p.endAt || isNaN(p.startAt) || isNaN(p.endAt)) return "Start and end are required";
    if (new Date(p.endAt) <= new Date(p.startAt)) return "End must be after start";
  }
  return null;
};

export const listSpoken = async (req, res) => {
  try {
    const rows = await SpokenProgram.find({}).sort({ weekly: -1, startAt: -1, createdAt: -1 }).lean();
    res.json({ success: true, programs: rows, categories: SPOKEN_CATEGORIES });
  } catch (err) {
    fail(res, err);
  }
};

export const createSpoken = async (req, res) => {
  try {
    const body = spokenBody(req.body || {});
    const problem = validateSpoken(body);
    if (problem) return fail(res, new Error(problem), 400);
    const p = await SpokenProgram.create({ ...body, createdByName: await adminName(req) });
    await audit(req, "spoken.create", { entity: "SpokenProgram", entityId: p._id, summary: `${p.title}${p.weekly ? " (weekly)" : ""}` });
    res.status(201).json({ success: true, program: p });
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

export const updateSpoken = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, new Error("Not found"), 404);
    const p = await SpokenProgram.findById(req.params.id);
    if (!p) return fail(res, new Error("Not found"), 404);
    Object.assign(p, spokenBody(req.body || {}));
    const problem = validateSpoken(p);
    if (problem) return fail(res, new Error(problem), 400);
    await p.save();
    await audit(req, "spoken.update", { entity: "SpokenProgram", entityId: p._id, summary: p.title });
    res.json({ success: true, program: p });
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

export const deleteSpoken = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, new Error("Not found"), 404);
    const p = await SpokenProgram.findByIdAndDelete(req.params.id).lean();
    if (!p) return fail(res, new Error("Not found"), 404);
    await audit(req, "spoken.delete", { entity: "SpokenProgram", entityId: p._id, summary: `${p.title} (${JSON.stringify(pick(p, ["weekly", "startAt", "endAt", "daysOfWeek", "startTimeUtc", "durationMin"]))})` });
    res.json({ success: true });
  } catch (err) {
    fail(res, err);
  }
};

/* ───────────────────────── revenue ───────────────────────── */

export const listRevenue = async (req, res) => {
  try {
    const { page, limit, skip } = pageOf(req);
    const q = {};
    if (req.query.from || req.query.to) {
      const { from, to } = rangeOf(req);
      q.receivedAt = { $gte: from, $lt: to };
    }
    if (REVENUE_CATEGORIES.includes(req.query.category)) q.category = req.query.category;
    if (req.query.counted === "1") Object.assign(q, { radioConnected: true, charitableRemittance: false });
    if (req.query.counted === "0") q.$or = [{ radioConnected: false }, { charitableRemittance: true }];
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q), "i");
      q.$and = [{ $or: [{ payer: rx }, { description: rx }, { transactionId: rx }] }];
    }
    const [rows, total] = await Promise.all([
      RevenueEntry.find(q).sort({ receivedAt: -1 }).skip(skip).limit(limit).lean(),
      RevenueEntry.countDocuments(q),
    ]);
    res.json({ success: true, entries: rows, total, page, totalPages: Math.ceil(total / limit) || 1, categories: REVENUE_CATEGORIES });
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

const REVENUE_FLAG_FIELDS = ["radioConnected", "charitableRemittance", "charityName", "supportingDoc", "category", "description"];
const REVENUE_FULL_FIELDS = [...REVENUE_FLAG_FIELDS, "amount", "payer", "noncashValuation", "transactionId"];

const checkRevenue = (e) => {
  if (!(Number(e.amount) >= 0) || e.amount === "" || e.amount === null) return "Amount is required";
  if (!REVENUE_CATEGORIES.includes(e.category)) return "Pick a revenue category";
  if (!e.receivedAt || isNaN(new Date(e.receivedAt))) return "Date received is required";
  if (e.charitableRemittance && !String(e.charityName || "").trim()) return "Name the charity the contribution is remitted to";
  if (e.category === "barter" && !String(e.noncashValuation || "").trim()) return "Explain how the non-cash value was set";
  return null;
};

export const createRevenue = async (req, res) => {
  try {
    const b = req.body || {};
    const doc = { ...pick(b, REVENUE_FULL_FIELDS), receivedAt: dateOrNull(b.receivedAt), sourceModel: "manual" };
    doc.amount = Number(doc.amount);
    const problem = checkRevenue(doc);
    if (problem) return fail(res, new Error(problem), 400);
    doc.createdByName = await adminName(req);
    const e = await RevenueEntry.create(doc);
    await audit(req, "revenue.create", { entity: "RevenueEntry", entityId: e._id, summary: `$${e.amount} ${e.category} — ${e.payer}` });
    res.status(201).json({ success: true, entry: e });
  } catch (err) {
    fail(res, err);
  }
};

export const updateRevenue = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, new Error("Not found"), 404);
    const e = await RevenueEntry.findById(req.params.id);
    if (!e) return fail(res, new Error("Not found"), 404);
    const b = req.body || {};
    // Imported rows mirror a real payment: amount, payer and date stay as received
    const allowed = e.sourceModel === "manual" ? REVENUE_FULL_FIELDS : REVENUE_FLAG_FIELDS;
    const before = e.toObject();
    Object.assign(e, pick(b, allowed));
    if (e.sourceModel === "manual" && b.receivedAt !== undefined) e.receivedAt = dateOrNull(b.receivedAt);
    e.amount = Number(e.amount);
    const problem = checkRevenue(e);
    if (problem) return fail(res, new Error(problem), 400);
    e.updatedByName = await adminName(req);
    await e.save();
    const changed = [...allowed, "receivedAt"].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(e[k]));
    await audit(req, "revenue.update", { entity: "RevenueEntry", entityId: e._id, summary: `$${e.amount} ${e.payer}: ${changed.join(", ") || "no change"}` });
    res.json({ success: true, entry: e });
  } catch (err) {
    fail(res, err);
  }
};

export const deleteRevenue = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, new Error("Not found"), 404);
    const e = await RevenueEntry.findById(req.params.id);
    if (!e) return fail(res, new Error("Not found"), 404);
    if (e.sourceModel !== "manual") {
      return fail(res, new Error("Imported payments cannot be deleted. Mark them not radio-connected or charitable instead."), 400);
    }
    await e.deleteOne();
    await audit(req, "revenue.delete", { entity: "RevenueEntry", entityId: e._id, summary: `$${e.amount} ${e.category} — ${e.payer} (${e.receivedAt?.toISOString().slice(0, 10)})` });
    res.json({ success: true });
  } catch (err) {
    fail(res, err);
  }
};

/* ───────────────────────── records ───────────────────────── */

export const listRecords = async (req, res) => {
  try {
    const rows = await BmiRecord.find({}).sort({ date: -1 }).lean();
    res.json({ success: true, records: rows, types: RECORD_TYPES });
  } catch (err) {
    fail(res, err);
  }
};

export const createRecord = async (req, res) => {
  try {
    const b = req.body || {};
    if (!RECORD_TYPES.includes(b.type)) return fail(res, new Error("Pick a record type"), 400);
    if (!String(b.title || "").trim()) return fail(res, new Error("Title is required"), 400);
    if (!b.date || isNaN(new Date(b.date))) return fail(res, new Error("Date is required"), 400);
    const r = await BmiRecord.create({
      type: b.type,
      title: String(b.title).trim(),
      date: new Date(b.date),
      url: String(b.url || "").trim(),
      notes: String(b.notes || ""),
      createdByName: await adminName(req),
    });
    await audit(req, "record.create", { entity: "BmiRecord", entityId: r._id, summary: `${r.type}: ${r.title}` });
    res.status(201).json({ success: true, record: r });
  } catch (err) {
    fail(res, err);
  }
};

/* ───────────────────────── reports + audit ───────────────────────── */

export const listReports = (req, res) => res.json({ success: true, reports: REPORTS });

export const downloadReport = async (req, res) => {
  try {
    const type = req.params.type;
    if (!REPORTS[type]) return fail(res, new Error("Unknown report"), 404);
    const { from, to } = rangeOf(req);
    const csv = await buildReport(type, from, to);
    const last = new Date(to.getTime() - 1);
    const name = `hgc-bmi-${type}-${from.toISOString().slice(0, 10)}_to_${last.toISOString().slice(0, 10)}.csv`;
    await audit(req, "report.download", { entity: "report", entityId: type, summary: `${REPORTS[type]} ${from.toISOString().slice(0, 10)} → ${last.toISOString().slice(0, 10)}` });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send("﻿" + csv); // BOM so Excel reads UTF-8 names correctly
  } catch (err) {
    fail(res, err, err.status || 500);
  }
};

export const listAudit = async (req, res) => {
  try {
    const { page, limit, skip } = pageOf(req);
    const [rows, total] = await Promise.all([
      BmiAudit.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      BmiAudit.countDocuments({}),
    ]);
    res.json({ success: true, entries: rows, total, page, totalPages: Math.ceil(total / limit) || 1 });
  } catch (err) {
    fail(res, err);
  }
};
