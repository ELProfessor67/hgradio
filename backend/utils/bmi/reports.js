import MusicPlay from "../../models/bmi/musicPlay.model.js";
import MusicWork from "../../models/bmi/musicWork.model.js";
import RevenueEntry from "../../models/bmi/revenueEntry.model.js";
import ListenerSession from "../../models/bmi/listenerSession.model.js";
import SpokenProgram from "../../models/bmi/spokenProgram.model.js";
import BmiAudit from "../../models/bmi/bmiAudit.model.js";
import BmiRecord from "../../models/bmi/bmiRecord.model.js";
import { listeningSeries, listeningTotals, revenueTotals } from "./calc.js";

/* ───────────────────────── CSV ───────────────────────── */

const cell = (v) => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  const s = Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (headers, rows) =>
  [headers.map((h) => cell(h.label)).join(","), ...rows.map((r) => headers.map((h) => cell(typeof h.get === "function" ? h.get(r) : r[h.key])).join(","))].join("\r\n");

const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : "");
const t = (x) => (x ? new Date(x).toISOString().slice(11, 19) : "");

// The seven music categories BMI reporting is grouped by
export const musicCategory = (w) => {
  if (!w) return "Rights being verified";
  if (w.contentType === "spoken_word") return "Spoken word";
  if (w.rightsStatus === "verified_independent" || w.rightsStatus === "direct_license") return "Independent / directly licensed";
  if (w.rightsStatus === "dispute") return "Rights dispute or restriction";
  switch (w.pro) {
    case "BMI": return "BMI-affiliated";
    case "ASCAP": return "ASCAP-affiliated";
    case "SESAC": return "SESAC-affiliated";
    case "GMR": return "GMR-affiliated";
    case "Other": return "Other PRO";
    default: return "Rights being verified";
  }
};

const countriesText = (m) =>
  Object.entries(m instanceof Map ? Object.fromEntries(m) : m || {})
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${k}:${v}`)
    .join(" ");

/* ───────────────────────── reports ───────────────────────── */

export const REPORTS = {
  "financial-summary": "Basic annual financial summary",
  revenue: "Gross revenue report",
  "streaming-hours": "Aggregate streaming hours (monthly)",
  "streaming-hours-daily": "Aggregate streaming hours (daily)",
  "music-by-song": "Music use by song (performances per track)",
  "music-by-artist": "Music use by artist",
  "music-plays": "Every music play (full log)",
  "rights-documentation": "Independent artist rights documentation",
  sessions: "Listening sessions",
  "spoken-word": "Spoken-word programmes",
  "bmi-records": "BMI agreements, correspondence and submitted reports",
  audit: "Change and report history",
};

export const buildReport = async (type, from, to) => {
  const range = { $gte: from, $lt: to };

  switch (type) {
    case "financial-summary": {
      const [rev, lis] = await Promise.all([revenueTotals(from, to), listeningTotals(from, to)]);
      const rows = [
        ["Period from", d(from)],
        ["Period to", d(to)],
        ["Gross revenue counted for BMI (USD)", rev.grossRevenue],
        ["Excluded: charitable remittance / not radio-connected (USD)", rev.excludedRevenue],
        ...Object.entries(rev.byCategory).map(([k, v]) => [`  Revenue — ${k}`, v]),
        ["Revenue entries", rev.entries],
        ["Music listening hours (all)", lis.musicHours],
        ["  U.S.", lis.musicUsHours],
        ["  International", lis.musicIntlHours],
        ["  Country unknown", lis.musicUnknownHours],
        ["Spoken-word listening hours (excluded)", lis.spokenHours],
        ["Total listening hours", lis.allHours],
      ];
      return toCsv([{ label: "Item", get: (r) => r[0] }, { label: "Value", get: (r) => r[1] }], rows);
    }

    case "revenue": {
      const rows = await RevenueEntry.find({ receivedAt: range }).sort({ receivedAt: 1 }).lean();
      return toCsv(
        [
          { label: "Date received", get: (r) => d(r.receivedAt) },
          { label: "Amount (USD)", key: "amount" },
          { label: "Category", key: "category" },
          { label: "Payer / source", key: "payer" },
          { label: "Description", key: "description" },
          { label: "Connected to radio service", get: (r) => (r.radioConnected ? "yes" : "no") },
          { label: "Charitable remittance", get: (r) => (r.charitableRemittance ? "yes" : "no") },
          { label: "Charity", key: "charityName" },
          { label: "Counted for BMI", get: (r) => (r.radioConnected && !r.charitableRemittance ? "yes" : "no") },
          { label: "Non-cash valuation", key: "noncashValuation" },
          { label: "Origin", key: "sourceModel" },
          { label: "Transaction ID", key: "transactionId" },
          { label: "Supporting document", key: "supportingDoc" },
          { label: "Entered by", key: "createdByName" },
          { label: "Last edited by", key: "updatedByName" },
        ],
        rows
      );
    }

    case "streaming-hours":
    case "streaming-hours-daily": {
      const rows = await listeningSeries(from, to, type === "streaming-hours-daily" ? "day" : "month");
      return toCsv(
        [
          { label: type === "streaming-hours" ? "Month" : "Day", key: "period" },
          { label: "Music hours", key: "musicHours" },
          { label: "Music hours U.S.", key: "musicUsHours" },
          { label: "Music hours international", key: "musicIntlHours" },
          { label: "Music hours country unknown", key: "musicUnknownHours" },
          { label: "Spoken-word hours (excluded)", key: "spokenHours" },
          { label: "All listening hours", key: "allHours" },
          { label: "Peak concurrent listeners", key: "peak" },
        ],
        rows
      );
    }

    case "music-by-song": {
      const rows = await MusicPlay.aggregate([
        { $match: { playedAt: range } },
        { $group: { _id: "$workKey", title: { $first: "$title" }, artist: { $first: "$artist" }, plays: { $sum: 1 }, seconds: { $sum: "$durationSec" }, audience: { $sum: "$listenersAtPlay" }, first: { $min: "$playedAt" }, last: { $max: "$playedAt" } } },
        { $lookup: { from: MusicWork.collection.name, localField: "_id", foreignField: "key", as: "w" } },
        { $sort: { plays: -1 } },
      ]);
      return toCsv(
        [
          { label: "Song title", key: "title" },
          { label: "Featured artist", key: "artist" },
          { label: "Performances", key: "plays" },
          { label: "Total airtime (min)", get: (r) => Math.round(r.seconds / 60) },
          { label: "Listener-plays", key: "audience" },
          { label: "Songwriters / composers", get: (r) => r.w[0]?.songwriters },
          { label: "Publishers", get: (r) => r.w[0]?.publishers },
          { label: "PRO", get: (r) => (r.w[0]?.pro === "Other" ? r.w[0]?.proOther || "Other" : r.w[0]?.pro) },
          { label: "Music category", get: (r) => musicCategory(r.w[0]) },
          { label: "Rights status", get: (r) => r.w[0]?.rightsStatus },
          { label: "First played", get: (r) => d(r.first) },
          { label: "Last played", get: (r) => d(r.last) },
        ],
        rows
      );
    }

    case "music-by-artist": {
      const rows = await MusicPlay.aggregate([
        { $match: { playedAt: range } },
        { $group: { _id: "$artist", plays: { $sum: 1 }, tracks: { $addToSet: "$workKey" }, seconds: { $sum: "$durationSec" } } },
        { $sort: { plays: -1 } },
      ]);
      return toCsv(
        [
          { label: "Featured artist", get: (r) => r._id || "(unknown)" },
          { label: "Performances", key: "plays" },
          { label: "Distinct tracks", get: (r) => r.tracks.length },
          { label: "Total airtime (min)", get: (r) => Math.round(r.seconds / 60) },
        ],
        rows
      );
    }

    case "music-plays": {
      const plays = await MusicPlay.find({ playedAt: range }).sort({ playedAt: 1 }).populate("work").lean();
      return toCsv(
        [
          { label: "Date played (UTC)", get: (r) => d(r.playedAt) },
          { label: "Time played (UTC)", get: (r) => t(r.playedAt) },
          { label: "Song title", key: "title" },
          { label: "Featured artist", key: "artist" },
          { label: "Album", key: "album" },
          { label: "Duration (sec)", key: "durationSec" },
          { label: "Duration source", key: "durationSource" },
          { label: "Songwriters / composers", get: (r) => r.work?.songwriters },
          { label: "Publishers", get: (r) => r.work?.publishers },
          { label: "PRO", get: (r) => r.work?.pro },
          { label: "Music category", get: (r) => musicCategory(r.work) },
          { label: "Listeners at play", key: "listenersAtPlay" },
          { label: "Listener countries", get: (r) => countriesText(r.byCountry) },
        ],
        plays
      );
    }

    case "rights-documentation": {
      const works = await MusicWork.find({}).sort({ artist: 1, title: 1 }).lean();
      return toCsv(
        [
          { label: "Song title", key: "title" },
          { label: "Featured artist", key: "artist" },
          { label: "Content type", key: "contentType" },
          { label: "Artist legal name", key: "artistLegalName" },
          { label: "Artist contact", key: "artistContact" },
          { label: "Songwriters / composers", key: "songwriters" },
          { label: "Publishers", key: "publishers" },
          { label: "Sound recording (master) owner", key: "masterOwner" },
          { label: "Composition owner", key: "compositionOwner" },
          { label: "PRO", get: (r) => (r.pro === "Other" ? r.proOther || "Other" : r.pro) },
          { label: "Signed HGC artist agreement", get: (r) => (r.agreementSigned ? "yes" : "no") },
          { label: "Agreement date", get: (r) => d(r.agreementDate) },
          { label: "Ownership warranty", get: (r) => (r.ownershipWarranty ? "yes" : "no") },
          { label: "Direct license granted to HGC", get: (r) => (r.directLicenseGranted ? "yes" : "no") },
          { label: "License expires", get: (r) => d(r.licenseExpiresAt) },
          { label: "BMI direct-license notice evidence", key: "bmiDirectLicenseNotice" },
          { label: "Supporting documents", get: (r) => (r.documents || []).map((x) => `${x.name}${x.url ? ` <${x.url}>` : ""}`) },
          { label: "Declared on album upload", key: "declaredOwnership" },
          { label: "Upload signature", get: (r) => [r.declaredSignatureName, d(r.declaredSignatureDate)].filter(Boolean).join(" ") },
          { label: "Rights status", key: "rightsStatus" },
          { label: "Music category", get: (r) => musicCategory(r) },
          { label: "Notes", key: "notes" },
          { label: "Last updated by", key: "updatedByName" },
          { label: "Last updated", get: (r) => d(r.updatedAt) },
        ],
        works
      );
    }

    case "sessions": {
      const rows = await ListenerSession.find({ startedAt: range }).sort({ startedAt: 1 }).lean();
      return toCsv(
        [
          { label: "Source", key: "source" },
          { label: "Date", get: (r) => d(r.startedAt) },
          { label: "Start (UTC)", get: (r) => r.startedAt },
          { label: "End (UTC)", get: (r) => r.endedAt || "(still listening)" },
          { label: "Duration (min)", get: (r) => Math.round(((r.endedAt ? r.durationSec : (Date.now() - new Date(r.startedAt)) / 1000) || 0) / 60) },
          { label: "Country", key: "country" },
          { label: "Device", key: "userAgent" },
          { label: "Address group (hashed)", key: "ipHash" },
        ],
        rows
      );
    }

    case "spoken-word": {
      const rows = await SpokenProgram.find({}).sort({ startAt: 1, createdAt: 1 }).lean();
      return toCsv(
        [
          { label: "Programme", key: "title" },
          { label: "Host", key: "host" },
          { label: "Category", key: "category" },
          { label: "Schedule", get: (r) => (r.weekly ? `Weekly ${r.daysOfWeek.map((x) => "SuMoTuWeThFrSa".slice(x * 2, x * 2 + 2)).join("/")} ${r.startTimeUtc} UTC` : "One-off") },
          { label: "Start (UTC)", get: (r) => r.startAt || "" },
          { label: "End (UTC)", get: (r) => r.endAt || "" },
          { label: "Duration (min)", get: (r) => (r.weekly ? r.durationMin : r.startAt && r.endAt ? Math.round((new Date(r.endAt) - new Date(r.startAt)) / 60000) : "") },
          { label: "Active from", get: (r) => d(r.activeFrom) },
          { label: "Active until", get: (r) => d(r.activeUntil) },
          { label: "Notes", key: "notes" },
          { label: "Entered by", key: "createdByName" },
        ],
        rows
      );
    }

    case "bmi-records": {
      const rows = await BmiRecord.find({}).sort({ date: -1 }).lean();
      return toCsv(
        [
          { label: "Date", get: (r) => d(r.date) },
          { label: "Type", key: "type" },
          { label: "Title", key: "title" },
          { label: "Link", key: "url" },
          { label: "Notes", key: "notes" },
          { label: "Added by", key: "createdByName" },
          { label: "Added at", get: (r) => r.createdAt },
        ],
        rows
      );
    }

    case "audit": {
      const rows = await BmiAudit.find({ createdAt: range }).sort({ createdAt: -1 }).lean();
      return toCsv(
        [
          { label: "When (UTC)", get: (r) => r.createdAt },
          { label: "Who", key: "byName" },
          { label: "Action", key: "action" },
          { label: "What", key: "summary" },
          { label: "Record", get: (r) => [r.entity, r.entityId].filter(Boolean).join(" ") },
        ],
        rows
      );
    }

    default:
      return null;
  }
};
