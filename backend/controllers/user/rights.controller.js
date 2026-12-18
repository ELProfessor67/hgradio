import mongoose from "mongoose";
import Album from "../../models/album.model.js";
import User from "../../models/user.model.js";
import RightsApplication from "../../models/rights/rightsApplication.model.js";
import RightsSignature from "../../models/rights/rightsSignature.model.js";
import RightsAgency, { ensureDefaultAgencies } from "../../models/rights/rightsAgency.model.js";
import AgencySubmission from "../../models/rights/agencySubmission.model.js";
import { SUBMISSION_METHODS, keysOf } from "../../utils/rights/constants.js";
import {
  RightsError,
  cancelAmendment,
  addHistory,
  albumDeclaration,
  checkArtistUploadRoom,
  applyArtistEdits,
  artistStatement,
  clientIp,
  createDraft,
  issueInvite,
  monthRange,
  recordSignature,
  reopenForEditing,
  sendSigningCode,
  storeDocument,
  submitForSignature,
  validateApplication,
  withdrawApplication,
} from "../../utils/rights/service.js";
import { fullRecord, handle, readUpload, sendDocument } from "../../utils/rights/http.js";

/*
  The artist's side of music rights authorizations: one per album, filled in
  step by step, signed in their own account, then co-signed by the other
  rights holders through emailed links. Every route acts only on the caller's
  own records.
*/

const me = async (req) => {
  const user = await User.findById(req.user?.id).select("name email accountType copyrightOwnerName digitalDistributionArtistName digitalDistributionStageName city state zipCode country description");
  if (!user) throw new RightsError("Unauthorized", 401);
  return user;
};

const mine = async (req, id) => {
  if (!mongoose.isValidObjectId(id)) throw new RightsError("Not found", 404);
  const app = await RightsApplication.findOne({ _id: id, artistUser: req.user.id });
  if (!app) throw new RightsError("Not found", 404);
  return app;
};

const recordFor = async (app) => ({ ...(await fullRecord(app)), declaration: await albumDeclaration(app) });

// GET /api/user/rights — my albums and where each one's authorization stands
export const listMine = handle(async (req, res) => {
  const [albums, apps] = await Promise.all([
    Album.find({ artist: req.user.id }).select("title coverImg releaseYear approvalStatus songs rightsHold createdAt").sort({ createdAt: -1 }).lean(),
    RightsApplication.find({ artistUser: req.user.id }).select("album passportNo status version open submittedAt executedAt withdrawnAt returnReason tracks.clearance updatedAt").sort({ createdAt: -1 }).lean(),
  ]);
  const sigCounts = await RightsSignature.aggregate([
    { $match: { application: { $in: apps.filter((a) => a.open).map((a) => a._id) } } },
    { $group: { _id: { app: "$application", version: "$version", status: "$status" }, n: { $sum: 1 } } },
  ]);
  const rows = albums.map((al) => {
    const current = apps.find((a) => String(a.album) === String(al._id) && a.open);
    const past = apps.filter((a) => String(a.album) === String(al._id) && !a.open);
    let signatures = null;
    if (current) {
      const forVersion = sigCounts.filter((c) => String(c._id.app) === String(current._id) && c._id.version === current.version && c._id.status !== "cancelled");
      signatures = { signed: forVersion.filter((c) => c._id.status === "signed").reduce((s, c) => s + c.n, 0), total: forVersion.reduce((s, c) => s + c.n, 0) };
    }
    return {
      album: { _id: al._id, title: al.title, coverImg: al.coverImg, releaseYear: al.releaseYear, approvalStatus: al.approvalStatus, songCount: al.songs?.length || 0, rightsHold: !!al.rightsHold },
      application: current ? { _id: current._id, passportNo: current.passportNo, status: current.status, version: current.version, submittedAt: current.submittedAt, executedAt: current.executedAt, returnReason: current.returnReason, signatures } : null,
      withdrawn: past.map((p) => ({ _id: p._id, passportNo: p.passportNo, withdrawnAt: p.withdrawnAt })),
    };
  });
  res.json({ success: true, albums: rows });
});

// GET /api/user/rights/agencies — the directory as artists see it
export const listAgenciesForArtist = handle(async (req, res) => {
  await ensureDefaultAgencies();
  const agencies = await RightsAgency.find({ showToArtists: true }).sort({ sortOrder: 1, name: 1 }).lean();
  res.json({
    success: true,
    agencies: agencies.map((a) => ({
      _id: a._id, name: a.name, category: a.category, handles: a.handles, website: a.website,
      portalUrl: a.portalUrl, submissionMethod: a.submissionMethod, instructions: a.instructions,
      requirements: a.requirements, verified: !!a.verifiedAt,
      // HGC Radio can send on the artist's behalf only through a verified route
      hgcCanSend: !!a.verifiedAt && a.submissionMethod !== "unknown",
    })),
  });
});

// POST /api/user/rights/albums/:albumId — start (or reopen) the album's authorization
export const startForAlbum = handle(async (req, res) => {
  const user = await me(req);
  const app = await createDraft(user, req.params.albumId);
  res.status(201).json({ success: true, ...(await recordFor(app)) });
});

// GET /api/user/rights/:id
export const getMine = handle(async (req, res) => {
  const app = await mine(req, req.params.id);
  res.json({ success: true, ...(await recordFor(app)) });
});

// PUT /api/user/rights/:id — save answers (any subset of the sections)
export const saveMine = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  await applyArtistEdits(app, req.body || {}, user);
  await app.save();
  res.json({ success: true, ...(await recordFor(app)) });
});

// POST /api/user/rights/:id/validate — what still blocks submission
export const validateMine = handle(async (req, res) => {
  const app = await mine(req, req.params.id);
  res.json({ success: true, validation: await validateApplication(app) });
});

// POST /api/user/rights/:id/submit — lock answers into a version and ask for signatures
export const submitMine = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  const { warnings } = await submitForSignature(app, user);
  res.json({ success: true, warnings, ...(await recordFor(app)) });
});

const myOpenSignature = async (app) => {
  const sig = await RightsSignature.findOne({ application: app._id, version: app.version, isApplicant: true, status: { $in: ["pending", "viewed"] } });
  if (!sig) throw new RightsError("There is nothing for you to sign right now.", 409);
  return sig;
};

// POST /api/user/rights/:id/sign/code — email a code to the account address
export const sendMyCode = handle(async (req, res) => {
  const app = await mine(req, req.params.id);
  if (app.status !== "awaiting_signatures") throw new RightsError("There is nothing for you to sign right now.", 409);
  const sig = await myOpenSignature(app);
  await sendSigningCode(sig);
  res.json({ success: true, message: `Code sent to ${sig.email}` });
});

// POST /api/user/rights/:id/sign — the artist's own signature
export const signMine = handle(async (req, res) => {
  const app = await mine(req, req.params.id);
  if (app.status !== "awaiting_signatures") throw new RightsError("There is nothing for you to sign right now.", 409);
  const sig = await myOpenSignature(app);
  await recordSignature(sig, req.body || {}, { ip: clientIp(req), userAgent: req.headers["user-agent"] });
  const fresh = await RightsApplication.findById(app._id);
  res.json({ success: true, ...(await recordFor(fresh)) });
});

/*
  POST /api/user/rights/:id/signers/:sigId/link — a fresh signing link for a
  co-signer, emailed again and returned so the artist can also send it by
  text or message. The previous link stops working.
*/
export const resendLink = handle(async (req, res) => {
  const app = await mine(req, req.params.id);
  if (app.status !== "awaiting_signatures") throw new RightsError("Nobody is being asked to sign right now.", 409);
  const sig = await RightsSignature.findOne({ _id: req.params.sigId, application: app._id, version: app.version, isApplicant: false });
  if (!sig || !["pending", "viewed"].includes(sig.status)) throw new RightsError("That signature request is not open.", 409);
  if (sig.inviteSentAt && Date.now() - sig.inviteSentAt.getTime() < 60000) throw new RightsError("A link was just sent. Wait a minute.", 429);
  const { link, delivered } = await issueInvite(app, sig);
  addHistory(app, { actorType: "artist", actorName: app.applicant.legalName, action: "Sent a new signing link", detail: `${sig.name}${delivered ? "" : " (email not delivered)"}` });
  await app.save();
  res.json({ success: true, link, delivered });
});

// POST /api/user/rights/:id/reopen — stop signing, or start an amendment
export const reopenMine = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  await reopenForEditing(app, { actorType: "artist", actorName: user.name });
  res.json({ success: true, ...(await recordFor(app)) });
});

// POST /api/user/rights/:id/cancel-amendment — back to the signed version
export const cancelAmendmentMine = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  await cancelAmendment(app, { actorType: "artist", actorName: user.name });
  res.json({ success: true, ...(await recordFor(app)) });
});

// POST /api/user/rights/:id/withdraw { reason }
export const withdrawMine = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  await withdrawApplication(app, { actorName: user.name, reason: req.body?.reason });
  res.json({ success: true, ...(await recordFor(app)) });
});

// POST /api/user/rights/:id/documents — authority evidence (split sheet, license…)
export const uploadMine = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  if (["withdrawn", "suspended"].includes(app.status)) throw new RightsError("This authorization is closed, so files can't be added.", 409);
  const { filename, contentType, data } = readUpload(req.body);
  await checkArtistUploadRoom(app, data.length);
  const kind = req.body?.kind === "delivery_evidence" ? "delivery_evidence" : "authority";
  const doc = await storeDocument({ app, kind, filename, contentType, data, note: req.body?.note, byType: "artist", byName: user.name });
  addHistory(app, { actorType: "artist", actorName: user.name, action: "Attached a document", detail: filename });
  await app.save();
  res.status(201).json({ success: true, document: { _id: doc._id, filename: doc.filename, kind: doc.kind, sha256: doc.sha256, size: doc.size } });
});

// GET /api/user/rights/:id/documents/:docId
export const downloadMine = handle(async (req, res) => {
  const app = await mine(req, req.params.id);
  await sendDocument(res, app._id, req.params.docId, { forArtist: true });
});

/*
  POST /api/user/rights/:id/submissions/:subId/sent — the artist says they sent
  their letter themselves: how, to whom, when, with an optional receipt.
*/
export const markSelfSent = handle(async (req, res) => {
  const user = await me(req);
  const app = await mine(req, req.params.id);
  const sub = await AgencySubmission.findOne({ _id: req.params.subId, application: app._id });
  if (!sub) throw new RightsError("Not found", 404);
  if (["withdrawn", "suspended"].includes(app.status)) throw new RightsError("This authorization is closed. Don't send its letters.", 409);
  // during an amendment the signed version is still in force, so its letters still count
  const current = sub.version === app.version || (app.amendmentBase && sub.version === app.amendmentBase.version);
  if (!current) throw new RightsError("This letter is for an older version. Send the current one.", 409);
  if (sub.sentBy !== "artist") throw new RightsError("HGC Radio is sending this one.", 409);
  if (sub.status !== "ready") throw new RightsError("This letter is already marked as sent.", 409);
  const b = req.body || {};
  const method = keysOf(SUBMISSION_METHODS).includes(b.method) ? b.method : "unknown";
  const sentAt = b.sentAt ? new Date(b.sentAt) : new Date();
  if (Number.isNaN(sentAt.getTime()) || sentAt > new Date(Date.now() + 86400000)) throw new RightsError("Give the date you sent it.");
  let documentId = null;
  if (b.file) {
    const up = readUpload(b.file);
    await checkArtistUploadRoom(app, up.data.length);
    const doc = await storeDocument({ app, kind: "delivery_evidence", ...up, agency: sub.agency, submission: sub._id, byType: "artist", byName: user.name, version: sub.version });
    documentId = doc._id;
  }
  Object.assign(sub, {
    method, recipient: String(b.recipient || "").slice(0, 500), sentAt, sentByName: user.name,
    reference: String(b.reference || "").slice(0, 200), status: "submitted",
  });
  sub.events.push({ status: "submitted", note: String(b.note || "Sent by the artist").slice(0, 4000), documentId, byType: "artist", byName: user.name });
  await sub.save();
  addHistory(app, { actorType: "artist", actorName: user.name, action: `Sent the letter to ${sub.agencyName}`, detail: `${SUBMISSION_METHODS[method]}${sub.recipient ? ` to ${sub.recipient}` : ""}` });
  await app.save();
  res.json({ success: true, ...(await recordFor(app)) });
});

// GET /api/user/rights/statement?month=2026-12
export const myStatement = handle(async (req, res) => {
  const { from, to } = monthRange(req.query.month);
  res.json({ success: true, statement: await artistStatement(req.user.id, { from, to }) });
});
