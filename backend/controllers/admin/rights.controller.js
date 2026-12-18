import mongoose from "mongoose";
import Album from "../../models/album.model.js";
import User from "../../models/user.model.js";
import Setting from "../../models/setting.model.js";
import RightsApplication from "../../models/rights/rightsApplication.model.js";
import RightsSignature from "../../models/rights/rightsSignature.model.js";
import RightsDocument from "../../models/rights/rightsDocument.model.js";
import RightsAgency, { ensureDefaultAgencies } from "../../models/rights/rightsAgency.model.js";
import AgencySubmission from "../../models/rights/agencySubmission.model.js";
import MusicWork from "../../models/bmi/musicWork.model.js";
import { notifyUser } from "../../utils/notify.js";
import { escapeRegex } from "../../utils/bmi/common.js";
import {
  AGENCY_CATEGORIES,
  REQUEST_TYPES,
  SUBMISSION_METHODS,
  SUBMISSION_STATUSES,
  keysOf,
} from "../../utils/rights/constants.js";
import {
  RightsError,
  addHistory,
  artistStatement,
  issueInvite,
  maybeExecute,
  monthRange,
  prepareAgencyPackages,
  runFollowUps,
  reopenForEditing,
  setClearance,
  signedWorkIdsFor,
  storeDocument,
  cancelAmendment,
} from "../../utils/rights/service.js";
import { fullRecord, handle, readUpload, sendDocument } from "../../utils/rights/http.js";

/*
  Admin side of music rights authorizations: the records, their documents and
  signatures, correspondence with each organization, per-use clearance,
  suspension over disputes, the organization directory, settings, and artist
  statements.
*/

const adminName = async (req) => (await User.findById(req.user?.id).select("name").lean())?.name || "Admin";
const str = (v, max = 500) => String(v ?? "").trim().slice(0, max);

const loadApp = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw new RightsError("Not found", 404);
  const app = await RightsApplication.findById(id);
  if (!app) throw new RightsError("Not found", 404);
  return app;
};

const detail = async (app) => {
  const [record, artist, album] = await Promise.all([
    fullRecord(app, { forAdmin: true }),
    User.findById(app.artistUser).select("name email username").lean(),
    Album.findById(app.album).select("title approvalStatus rightsHold coverImg").lean(),
  ]);
  return { ...record, artist, album };
};

// ─── Records ────────────────────────────────────────────────────────────────

/*
  GET /api/admin/rights?q=&status=&agency=&notice=&from=&to=&page=
  q searches artist, album, song, rights holder and passport number.
*/
export const listRecords = handle(async (req, res) => {
  const { q, status, agency, notice, from, to } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = 25;
  const filter = {};
  if (status && status !== "all") {
    if (status === "missing_signatures") filter.status = "awaiting_signatures";
    else filter.status = status;
  }
  if (mongoose.isValidObjectId(agency)) filter["agencies.agency"] = new mongoose.Types.ObjectId(String(agency));
  if (from || to) {
    filter.submittedAt = {};
    if (from) filter.submittedAt.$gte = new Date(from);
    if (to) filter.submittedAt.$lt = new Date(new Date(to).getTime() + 86400000);
  }
  if (q && String(q).trim()) {
    const rx = new RegExp(escapeRegex(String(q).trim().slice(0, 100)), "i");
    filter.$or = [
      { passportNo: rx }, { albumTitle: rx }, { albumArtist: rx }, { "applicant.legalName": rx },
      { "applicant.stageName": rx }, { "tracks.title": rx }, { "holders.legalName": rx }, { "tracks.isrc": rx },
    ];
  }
  if (notice && notice !== "all") {
    // "hgc_ready" matches the summary card: letters HGC Radio itself still has to send
    const subFilter = notice === "hgc_ready"
      ? { status: "ready", sentBy: "hgc", application: { $nin: await RightsApplication.distinct("_id", { status: "suspended" }) } }
      : { status: notice };
    const ids = await AgencySubmission.distinct("application", subFilter);
    filter._id = { $in: ids };
  }

  const [rows, total] = await Promise.all([
    RightsApplication.find(filter)
      .select("passportNo albumTitle albumArtist coverImg applicant.legalName applicant.stageName status version submittedAt executedAt agencies.agencyName tracks.title tracks.clearance updatedAt open")
      .sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    RightsApplication.countDocuments(filter),
  ]);
  const ids = rows.map((r) => r._id);
  const [sigs, subs] = await Promise.all([
    RightsSignature.find({ application: { $in: ids }, status: { $ne: "cancelled" } }).select("application version status").lean(),
    AgencySubmission.find({ application: { $in: ids } }).select("application agencyName status version").lean(),
  ]);
  res.json({
    success: true,
    total, page, pages: Math.ceil(total / limit),
    records: rows.map((r) => {
      const mySigs = sigs.filter((s) => String(s.application) === String(r._id) && s.version === r.version);
      return {
        ...r,
        tracks: undefined,
        songCount: r.tracks.length,
        songs: r.tracks.slice(0, 3).map((t) => t.title),
        cleared: r.tracks.reduce((n, t) => n + t.clearance.filter((c) => c.status === "cleared").length, 0),
        signatures: { signed: mySigs.filter((s) => s.status === "signed").length, total: mySigs.length },
        submissions: subs.filter((s) => String(s.application) === String(r._id)).map((s) => ({ agencyName: s.agencyName, status: s.status, version: s.version })),
      };
    }),
  });
});

// GET /api/admin/rights/summary — counts for the tabs
export const summary = handle(async (req, res) => {
  // a suspended record's letters wait: they're not to be sent until it's reinstated
  const suspendedIds = await RightsApplication.distinct("_id", { status: "suspended" });
  const [byStatus, openTasks, held] = await Promise.all([
    RightsApplication.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    AgencySubmission.countDocuments({ status: "ready", sentBy: "hgc", application: { $nin: suspendedIds } }),
    Album.countDocuments({ rightsHold: true }),
  ]);
  const counts = Object.fromEntries(byStatus.map((b) => [b._id, b.n]));
  res.json({ success: true, counts, hgcToSend: openTasks, albumsOnHold: held });
});

// GET /api/admin/rights/:id
export const getRecord = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  res.json({ success: true, ...(await detail(app)) });
});

// GET /api/admin/rights/:id/documents/:docId — every download is logged
export const downloadDocument = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  const name = await adminName(req);
  const doc = await sendDocument(res, app._id, req.params.docId);
  await RightsApplication.updateOne(
    { _id: app._id },
    { $push: { history: { at: new Date(), actorType: "admin", actorName: name, action: "Downloaded a document", detail: doc.filename } } }
  );
});

// POST /api/admin/rights/:id/documents { file…, kind, note, submissionId }
export const uploadDocument = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  const name = await adminName(req);
  const { filename, contentType, data } = readUpload(req.body);
  const kind = ["authority", "agency_response", "delivery_evidence", "other"].includes(req.body?.kind) ? req.body.kind : "other";
  let submission = null;
  if (req.body?.submissionId) {
    submission = await AgencySubmission.findOne({ _id: req.body.submissionId, application: app._id }).lean();
    if (!submission) throw new RightsError("Organization record not found", 404);
  }
  const doc = await storeDocument({
    app, kind, filename, contentType, data, note: req.body?.note, byType: "admin", byName: name,
    agency: submission?.agency || null, submission: submission?._id || null,
  });
  addHistory(app, { actorType: "admin", actorName: name, action: "Attached a document", detail: `${filename}${submission ? ` (${submission.agencyName})` : ""}` });
  await app.save();
  res.status(201).json({ success: true, document: { _id: doc._id, filename: doc.filename, kind: doc.kind, sha256: doc.sha256 } });
});

// PATCH /api/admin/rights/:id/note { adminNote }
export const saveNote = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  app.adminNote = str(req.body?.adminNote, 4000);
  await app.save();
  res.json({ success: true, ...(await detail(app)) });
});

// POST /api/admin/rights/:id/return { reason } — back to the artist to fix
export const returnToArtist = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  const reason = str(req.body?.reason, 2000);
  if (!reason) throw new RightsError("Say what the artist needs to fix.");
  if (app.status !== "awaiting_signatures") throw new RightsError("Only an authorization waiting for signatures can be returned. A signed one stays in force; suspend it instead.", 409);
  const name = await adminName(req);
  await reopenForEditing(app, { actorType: "admin", actorName: name, reason });
  notifyUser({
    userId: app.artistUser, type: "rights_update",
    title: "Your authorization needs changes",
    message: `HGC Radio returned "${app.albumTitle}": ${reason}`,
    refId: app._id, refModel: "RightsApplication",
  });
  res.json({ success: true, ...(await detail(app)) });
});

/*
  POST /api/admin/rights/:id/suspend { reason } — a dispute: every use is
  blocked, the album leaves the site and store, and the BMI rights files are
  marked disputed. POST .../reinstate undoes the hold (clearances must be set
  again by hand: a dispute's outcome decides which uses come back).
*/
export const suspend = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  const reason = str(req.body?.reason, 2000);
  if (!reason) throw new RightsError("Give the reason for the suspension.");
  if (["suspended", "withdrawn"].includes(app.status)) throw new RightsError("Already suspended or withdrawn.", 409);
  const name = await adminName(req);
  const now = new Date();
  for (const t of app.tracks) {
    for (const c of t.clearance) {
      if (c.status === "cleared") Object.assign(c, { status: "blocked", note: `Suspended: ${reason}`, updatedAt: now, updatedByName: name });
    }
  }
  // an amendment's saved signed version must not come back with uses still cleared
  if (app.amendmentBase?.tracks) {
    for (const t of app.amendmentBase.tracks) {
      for (const c of t.clearance || []) {
        if (c.status === "cleared") Object.assign(c, { status: "blocked", note: `Suspended: ${reason}`, updatedAt: now, updatedByName: name });
      }
    }
    app.markModified("amendmentBase");
  }
  const before = app.status;
  const album = await Album.findById(app.album).select("rightsHold").lean();
  const workIds = await signedWorkIdsFor(app);
  // remember each song's BMI status so reinstating can put it back
  const works = workIds.length ? await MusicWork.find({ _id: { $in: workIds } }).select("rightsStatus").lean() : [];
  const plain = app.toObject({ depopulate: true });
  // one write, only from the state this page loaded: either the whole
  // suspension lands (status, blocked uses, what to restore) or none of it
  const claim = await RightsApplication.updateOne(
    { _id: app._id, status: before, version: app.version, __v: app.__v },
    {
      $set: {
        status: "suspended",
        suspendedReason: reason,
        suspendedFromStatus: before,
        albumHeldBeforeSuspend: !!album?.rightsHold,
        bmiStatusBeforeSuspend: works.map((w) => ({ work: w._id, status: w.rightsStatus })),
        tracks: plain.tracks,
        ...(app.amendmentBase ? { amendmentBase: plain.amendmentBase } : {}),
      },
      $push: { history: { at: now, actorType: "admin", actorName: name, action: "Suspended", detail: `${reason} (was: ${before})` } },
      $inc: { __v: 1 },
    }
  );
  if (!claim.modifiedCount) throw new RightsError("This record just changed. Refresh it and try again.", 409);
  await RightsSignature.updateMany(
    { application: app._id, status: { $in: ["pending", "viewed"] } },
    { status: "cancelled", $push: { events: { at: now, action: "cancelled: suspended" } } }
  );
  await Album.updateOne({ _id: app.album }, { $set: { rightsHold: true } });
  if (workIds.length) await MusicWork.updateMany({ _id: { $in: workIds } }, { $set: { rightsStatus: "dispute", updatedByName: name } });
  notifyUser({
    userId: app.artistUser, type: "rights_update",
    title: "Your authorization is suspended",
    message: `"${app.albumTitle}" is suspended while a rights question is resolved: ${reason}`,
    refId: app._id, refModel: "RightsApplication",
  });
  res.json({ success: true, ...(await detail(await loadApp(req.params.id))) });
});

export const reinstate = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  if (app.status !== "suspended") throw new RightsError("This authorization is not suspended.", 409);
  const name = await adminName(req);
  // back to where it stood. Only a record that was fully signed goes back to
  // "signed": an amendment in progress returns to the artist, because its
  // answers were never signed (the signed version stays in force meanwhile)
  const from = app.suspendedFromStatus || (app.executedDocument ? "executed" : "needs_changes");
  app.status = from === "executed" && app.executedDocument ? "executed" : from === "draft" ? "draft" : "needs_changes";
  app.suspendedFromStatus = "";
  if (app.status === "needs_changes") {
    app.returnReason = app.executedDocument
      ? `Reinstated after a suspension. Your signed version stays in force; review the changes and submit them again.`
      : "Reinstated after a suspension: please review and submit again.";
  }
  addHistory(app, { actorType: "admin", actorName: name, action: "Reinstated", detail: str(req.body?.note, 1000) });
  // put each song's BMI status back to what it was before the suspension,
  // unless an admin has changed it on the BMI page since ("dispute" means untouched)
  const before = new Map(app.bmiStatusBeforeSuspend.map((b) => [String(b.work), b.status]));
  app.bmiStatusBeforeSuspend = [];
  await app.save();
  // the album goes back to how it was before: a hold from an earlier
  // withdrawal still waits for its own review
  await Album.updateOne({ _id: app.album }, { $set: { rightsHold: !!app.albumHeldBeforeSuspend } });
  const workIds = [...before.keys()];
  for (const id of workIds) {
    const status = before.get(String(id)) || "incomplete";
    await MusicWork.updateOne({ _id: id, rightsStatus: "dispute" }, { $set: { rightsStatus: status === "dispute" ? "incomplete" : status, updatedByName: name } });
  }
  res.json({ success: true, ...(await detail(app)) });
});

// POST /api/admin/rights/:id/cancel-amendment — back to the signed version
export const adminCancelAmendment = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  await cancelAmendment(app, { actorType: "admin", actorName: await adminName(req) });
  res.json({ success: true, ...(await detail(app)) });
});

// POST /api/admin/rights/:id/finish — when everyone has signed but the signed
// copy, the organization letters or the BMI rights files didn't get made
export const finishSigning = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  // a crash between "executed" and its signed PDF: everyone signed this
  // version, but the signed copy is missing or is an older version's
  if (app.status === "executed") {
    const doc = app.executedDocument ? await RightsDocument.findById(app.executedDocument).select("version").lean() : null;
    if (!doc || doc.version !== app.version) {
      const back = await RightsApplication.updateOne({ _id: app._id, status: "executed", version: app.version }, { $set: { status: "awaiting_signatures", executedAt: null } });
      if (back.modifiedCount) app.status = "awaiting_signatures";
    }
  }
  if (app.status === "awaiting_signatures") {
    const { executed } = await maybeExecute(app);
    if (!executed) throw new RightsError("Not everyone has signed this version yet.", 409);
  } else if (app.status === "executed") {
    const ok = await runFollowUps(app);
    if (!ok) throw new RightsError("The follow-up steps failed again: see the record's history.", 502);
  } else {
    throw new RightsError("Nothing to finish for this authorization.", 409);
  }
  const fresh = await loadApp(req.params.id);
  fresh.history.push({ at: new Date(), actorType: "admin", actorName: await adminName(req), action: "Finish signing run" });
  await fresh.save();
  res.json({ success: true, ...(await detail(fresh)) });
});

// POST /api/admin/rights/albums/:albumId/release-hold — after reviewing a withdrawal
export const releaseHold = handle(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.albumId)) throw new RightsError("Album not found", 404);
  const open = await RightsApplication.findOne({ album: req.params.albumId, status: "suspended" }).lean();
  if (open) throw new RightsError("The album's authorization is suspended. Reinstate it instead.", 409);
  const r = await Album.updateOne({ _id: req.params.albumId }, { $set: { rightsHold: false } });
  if (!r.matchedCount) throw new RightsError("Album not found", 404);
  res.json({ success: true });
});

// POST /api/admin/rights/:id/clearance { trackId | "all", use, status, evidence, submissionId, note }
export const clearance = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  await setClearance(app, req.body || {}, await adminName(req));
  res.json({ success: true, ...(await detail(app)) });
});

// POST /api/admin/rights/:id/signers/:sigId/link — a fresh link, emailed and returned
export const adminResendLink = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  if (app.status !== "awaiting_signatures") throw new RightsError("Nobody is being asked to sign right now.", 409);
  const sig = await RightsSignature.findOne({ _id: req.params.sigId, application: app._id, version: app.version, isApplicant: false });
  if (!sig || !["pending", "viewed"].includes(sig.status)) throw new RightsError("That signature request is not open.", 409);
  const { link, delivered } = await issueInvite(app, sig);
  addHistory(app, { actorType: "admin", actorName: await adminName(req), action: "Sent a new signing link", detail: `${sig.name}${delivered ? "" : " (email not delivered)"}` });
  await app.save();
  res.json({ success: true, link, delivered });
});

// ─── Organization correspondence ────────────────────────────────────────────

/*
  POST /api/admin/rights/:id/packages { agencyId?, requestType?, delivery? }
  Prepares (or rebuilds) the letter + package. An organization the artist
  didn't select can be added here, sent by HGC Radio.
*/
export const preparePackages = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  if (app.status !== "executed") throw new RightsError("Packages are made from the signed agreement; this one isn't signed by everyone.", 409);
  const name = await adminName(req);
  const agencyId = req.body?.agencyId;
  if (agencyId) {
    if (!mongoose.isValidObjectId(agencyId)) throw new RightsError("Organization not found", 404);
    const agency = await RightsAgency.findById(agencyId).lean();
    if (!agency) throw new RightsError("Organization not found", 404);
    const sel = app.agencies.find((s) => String(s.agency) === String(agencyId));
    if (!sel) {
      app.agencies.push({
        agency: agency._id, agencyName: agency.name,
        requestType: keysOf(REQUEST_TYPES).includes(req.body?.requestType) ? req.body.requestType : "notice",
        delivery: "hgc",
        memberName: app.applicant.legalName, memberNumber: app.applicant.memberNumber,
      });
      addHistory(app, { actorType: "admin", actorName: name, action: `Added ${agency.name}`, detail: "HGC Radio will send it" });
      await app.save();
    } else if (sel.delivery === "none") {
      throw new RightsError("The artist chose not to notify this organization.", 409);
    }
  }
  const made = await prepareAgencyPackages(app, { onlyAgencyId: agencyId || null, byName: name });
  if (!made.length) throw new RightsError("No organization to prepare a letter for.", 409);
  addHistory(app, { actorType: "admin", actorName: name, action: "Prepared letters", detail: made.map((m) => m.agencyName).join(", ") });
  await app.save();
  res.json({ success: true, ...(await detail(app)) });
});

const loadSub = async (app, subId) => {
  if (!mongoose.isValidObjectId(subId)) throw new RightsError("Not found", 404);
  const sub = await AgencySubmission.findOne({ _id: subId, application: app._id });
  if (!sub) throw new RightsError("Not found", 404);
  return sub;
};

const docOf = async (app, id) => {
  if (!id) return null;
  if (!mongoose.isValidObjectId(id)) throw new RightsError("Attachment not found", 404);
  const d = await RightsDocument.findOne({ _id: id, application: app._id }).select("_id").lean();
  if (!d) throw new RightsError("Attachment not found", 404);
  return d._id;
};

// PATCH /api/admin/rights/:id/submissions/:subId/sent { method, recipient, sentAt, reference, copiedTo, note, documentId }
export const markSent = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  const sub = await loadSub(app, req.params.subId);
  const b = req.body || {};
  if (sub.status === "expired") throw new RightsError("This letter expired: it was replaced or the authorization was withdrawn. Don't send it.", 409);
  if (sub.status !== "ready") throw new RightsError("Already recorded as sent.", 409);
  if (["withdrawn", "suspended"].includes(app.status)) throw new RightsError("This authorization is withdrawn or suspended. Don't send its letters.", 409);
  if (!keysOf(SUBMISSION_METHODS).includes(b.method) || b.method === "unknown") throw new RightsError("Say how it was sent.");
  const recipient = str(b.recipient, 500);
  if (!recipient) throw new RightsError("Say where it was sent: the address, portal or department.");
  const sentAt = b.sentAt ? new Date(b.sentAt) : new Date();
  if (Number.isNaN(sentAt.getTime()) || sentAt > new Date(Date.now() + 86400000)) throw new RightsError("Give the date it was sent.");
  const name = await adminName(req);
  const documentId = await docOf(app, b.documentId);
  Object.assign(sub, { method: b.method, recipient, sentAt, sentByName: name, reference: str(b.reference, 200), copiedTo: str(b.copiedTo, 500), status: "submitted" });
  sub.events.push({ status: "submitted", note: str(b.note, 4000) || `Sent by ${SUBMISSION_METHODS[b.method].toLowerCase()}`, documentId, byType: "admin", byName: name });
  await sub.save();
  addHistory(app, { actorType: "admin", actorName: name, action: `Sent to ${sub.agencyName}`, detail: `${SUBMISSION_METHODS[b.method]} to ${recipient}` });
  await app.save();
  notifyUser({
    userId: app.artistUser, type: "rights_update",
    title: `Your letter was sent to ${sub.agencyName}`,
    message: `HGC Radio sent your authorization for "${app.albumTitle}" to ${sub.agencyName}. Sending is not an approval; we'll record their reply.`,
    refId: app._id, refModel: "RightsApplication",
  });
  res.json({ success: true, ...(await detail(app)) });
});

/*
  POST /api/admin/rights/:id/submissions/:subId/events { status, note, documentId, followUpAt }
  A response or step from the organization. "approved" needs the written
  approval attached: a delivery receipt or an acknowledgment never becomes one.
*/
export const addEvent = handle(async (req, res) => {
  const app = await loadApp(req.params.id);
  const sub = await loadSub(app, req.params.subId);
  const b = req.body || {};
  if (!keysOf(SUBMISSION_STATUSES).includes(b.status) || b.status === "ready") throw new RightsError("Choose what happened.");
  if (sub.status === "expired") throw new RightsError("This letter expired and was never sent, so it can't get replies.", 409);
  if (sub.status === "ready" && b.status !== "submitted") throw new RightsError("Record the send first.", 409);
  const documentId = await docOf(app, b.documentId);
  if (b.status === "approved") {
    // only a file filed as the organization's response can stand as its written approval
    const proof = documentId ? await RightsDocument.findOne({ _id: documentId, kind: "agency_response" }).select("_id").lean() : null;
    if (!proof) throw new RightsError("Attach the organization's written approval or release (filed as an organization response) before marking it approved.");
  }
  const note = str(b.note, 4000);
  if (["disputed", "rejected", "info_requested"].includes(b.status) && !note) throw new RightsError("Add a note saying what they said.");
  const name = await adminName(req);
  sub.status = b.status;
  sub.followUpAt = b.followUpAt ? new Date(b.followUpAt) : sub.followUpAt;
  sub.events.push({ status: b.status, note, documentId, byType: "admin", byName: name });
  await sub.save();
  addHistory(app, { actorType: "admin", actorName: name, action: `${sub.agencyName}: ${SUBMISSION_STATUSES[b.status]}`, detail: note });
  await app.save();
  notifyUser({
    userId: app.artistUser, type: "rights_update",
    title: `${sub.agencyName}: ${SUBMISSION_STATUSES[b.status]}`,
    message: `Update on "${app.albumTitle}"${note ? `: ${note}` : ""}`,
    refId: app._id, refModel: "RightsApplication",
  });
  res.json({ success: true, ...(await detail(app)) });
});

// ─── Organization directory ─────────────────────────────────────────────────

export const listAgencies = handle(async (req, res) => {
  await ensureDefaultAgencies();
  const agencies = await RightsAgency.find().sort({ sortOrder: 1, name: 1 }).lean();
  const usage = await RightsApplication.aggregate([{ $unwind: "$agencies" }, { $group: { _id: "$agencies.agency", n: { $sum: 1 } } }]);
  const used = new Map(usage.map((u) => [String(u._id), u.n]));
  res.json({ success: true, agencies: agencies.map((a) => ({ ...a, usedBy: used.get(String(a._id)) || 0 })) });
});

const agencyBody = (b = {}) => {
  const name = str(b.name, 120);
  if (!name) throw new RightsError("Give the organization's name.");
  const email = str(b.email, 200).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RightsError("That email address is not valid.");
  const url = (v) => {
    const s = str(v, 500);
    if (s && !/^https?:\/\//i.test(s)) throw new RightsError("Web addresses must start with http:// or https://");
    return s;
  };
  return {
    name,
    category: keysOf(AGENCY_CATEGORIES).includes(b.category) ? b.category : "other",
    handles: str(b.handles, 300),
    department: str(b.department, 200),
    email,
    portalUrl: url(b.portalUrl),
    website: url(b.website),
    mailingAddress: str(b.mailingAddress, 500),
    submissionMethod: keysOf(SUBMISSION_METHODS).includes(b.submissionMethod) ? b.submissionMethod : "unknown",
    instructions: str(b.instructions, 4000),
    requirements: str(b.requirements, 4000),
    requiredForms: str(b.requiredForms, 1000),
    showToArtists: b.showToArtists !== false,
    sortOrder: Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 100,
  };
};

// Verified means someone at HGC checked the route; clearing it unverifies
const applyVerified = async (target, b, req) => {
  // only an explicit verified:true verifies (a form echoing the old verifiedAt does not)
  if (b.verified === true) {
    const at = b.verifiedOn ? new Date(b.verifiedOn) : new Date();
    if (Number.isNaN(at.getTime())) throw new RightsError("Give the date the contact was verified.");
    target.verifiedAt = at;
    target.verifiedByName = await adminName(req);
  } else if (b.verified === false) {
    target.verifiedAt = null;
    target.verifiedByName = "";
  }
};

export const createAgency = handle(async (req, res) => {
  const data = agencyBody(req.body);
  const agency = new RightsAgency(data);
  await applyVerified(agency, req.body || {}, req);
  try {
    await agency.save();
  } catch (e) {
    if (e?.code === 11000) throw new RightsError("An organization with that name is already in the directory.", 409);
    throw e;
  }
  res.status(201).json({ success: true, agency });
});

export const updateAgency = handle(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.agencyId)) throw new RightsError("Not found", 404);
  const agency = await RightsAgency.findById(req.params.agencyId);
  if (!agency) throw new RightsError("Not found", 404);
  const data = agencyBody(req.body);
  const routeChanged = ["email", "portalUrl", "mailingAddress", "submissionMethod"].some((k) => String(agency[k] || "") !== String(data[k] || ""));
  Object.assign(agency, data);
  // a changed contact route is unverified until someone checks it again
  if (routeChanged && req.body?.verified !== true) {
    agency.verifiedAt = null;
    agency.verifiedByName = "";
  } else {
    await applyVerified(agency, req.body || {}, req);
  }
  try {
    await agency.save();
  } catch (e) {
    if (e?.code === 11000) throw new RightsError("An organization with that name is already in the directory.", 409);
    throw e;
  }
  res.json({ success: true, agency });
});

// Removing one that records point to would break their history: hide it instead
export const deleteAgency = handle(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.agencyId)) throw new RightsError("Not found", 404);
  const used = await RightsApplication.exists({ "agencies.agency": req.params.agencyId }) || await AgencySubmission.exists({ agency: req.params.agencyId });
  if (used) throw new RightsError("Records refer to this organization. Set \"Shown to artists\" to No instead.", 409);
  const r = await RightsAgency.deleteOne({ _id: req.params.agencyId });
  if (!r.deletedCount) throw new RightsError("Not found", 404);
  res.json({ success: true });
});

// ─── Settings ───────────────────────────────────────────────────────────────

const settingsOut = (s) => ({
  rightsContactEmail: s.rightsContactEmail || "",
  rightsRepName: s.rightsRepName || "",
  rightsRepTitle: s.rightsRepTitle || "",
  requireStoreClearance: !!s.requireStoreClearance,
});

export const getSettings = handle(async (req, res) => {
  res.json({ success: true, settings: settingsOut(await Setting.getGlobal()) });
});

export const saveSettings = handle(async (req, res) => {
  const s = await Setting.getGlobal();
  const b = req.body || {};
  if ("rightsContactEmail" in b) {
    const e = str(b.rightsContactEmail, 200).toLowerCase();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new RightsError("That email address is not valid.");
    s.rightsContactEmail = e;
  }
  if ("rightsRepName" in b) s.rightsRepName = str(b.rightsRepName, 200);
  if ("rightsRepTitle" in b) s.rightsRepTitle = str(b.rightsRepTitle, 200);
  if ("requireStoreClearance" in b) s.requireStoreClearance = !!b.requireStoreClearance;
  s.updatedBy = req.user?.id;
  await s.save();
  res.json({ success: true, settings: settingsOut(s) });
});

// ─── Statements ─────────────────────────────────────────────────────────────

// GET /api/admin/rights/statements/artists — artists to choose from
export const statementArtists = handle(async (req, res) => {
  const artists = await User.find({ accountType: "seller" }).select("name email username").sort({ name: 1 }).lean();
  res.json({ success: true, artists });
});

// GET /api/admin/rights/statements?artistId=&month=2026-12
export const adminStatement = handle(async (req, res) => {
  if (!mongoose.isValidObjectId(req.query.artistId)) throw new RightsError("Choose an artist.");
  const { from, to } = monthRange(req.query.month);
  res.json({ success: true, statement: await artistStatement(req.query.artistId, { from, to }) });
});
