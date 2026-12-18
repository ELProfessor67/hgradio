import RightsDocument from "../../models/rights/rightsDocument.model.js";
import RightsSignature from "../../models/rights/rightsSignature.model.js";
import AgencySubmission from "../../models/rights/agencySubmission.model.js";
import RightsAgency from "../../models/rights/rightsAgency.model.js";
import { trackPassportNo } from "../../models/rights/rightsApplication.model.js";
import { MAX_UPLOAD_BYTES } from "./constants.js";
import { RightsError, validateApplication } from "./service.js";
import { requiredSigners } from "./pdf.js";

/*
  Glue between the rights service and Express: error translation, uploads,
  downloads, and the one shape a full record is returned in.
*/

// Wraps a handler: RightsError → its status; Mongoose validation → 400
export const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof RightsError) {
      return res.status(err.status).json({ success: false, message: err.message, ...(err.details ? { details: err.details } : {}) });
    }
    if (err?.name === "ValidationError") {
      const first = Object.values(err.errors || {})[0];
      const field = String(first?.path || "").split(".").pop();
      return res.status(400).json({ success: false, message: first?.kind === "maxlength" ? `"${field}" is too long` : `"${field}" is not valid` });
    }
    if (err?.name === "CastError") return res.status(400).json({ success: false, message: "Invalid id" });
    if (err?.name === "VersionError") return res.status(409).json({ success: false, message: "This record was just changed somewhere else. Reload and try again." });
    console.error("[rights]", err);
    return res.status(500).json({ success: false, message: "Something went wrong" });
  }
};

const ALLOWED_TYPES = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "text/plain": "txt",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

// { filename, contentType, dataBase64 } → { filename, contentType, data }
export const readUpload = (body = {}) => {
  const contentType = String(body.contentType || "");
  if (!ALLOWED_TYPES[contentType]) throw new RightsError("Attach a PDF, image, Word or text file.");
  const b64 = String(body.dataBase64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!b64) throw new RightsError("The file is empty.");
  const data = Buffer.from(b64, "base64");
  if (!data.length) throw new RightsError("The file is empty.");
  if (data.length > MAX_UPLOAD_BYTES) throw new RightsError(`The file is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.`, 413);
  // a PDF must actually be one
  if (contentType === "application/pdf" && data.subarray(0, 5).toString() !== "%PDF-") throw new RightsError("That file is not a valid PDF.");
  const filename = String(body.filename || `upload.${ALLOWED_TYPES[contentType]}`).replace(/[\\/\r\n"]/g, "_").slice(0, 150);
  return { filename, contentType, data };
};

export const sendDocument = async (res, applicationId, docId, { forArtist = false } = {}) => {
  // files HGC Radio attached (dispute evidence, internal notes) stay with HGC Radio
  const q = { _id: docId, application: applicationId, ...(forArtist ? { createdByType: { $ne: "admin" } } : {}) };
  const doc = await RightsDocument.findOne(q).select("+data");
  if (!doc) throw new RightsError("Document not found", 404);
  res.setHeader("Content-Type", doc.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${doc.filename.replace(/["\r\n]/g, "")}"`);
  res.setHeader("X-Content-SHA256", doc.sha256);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(Buffer.from(doc.data));
  return doc;
};

const docMeta = (d) => ({
  _id: d._id, kind: d.kind, version: d.version, agency: d.agency, submission: d.submission,
  filename: d.filename, contentType: d.contentType, size: d.size, sha256: d.sha256,
  note: d.note, createdByType: d.createdByType, createdByName: d.createdByName,
  superseded: d.superseded, createdAt: d.createdAt,
});

const sigMeta = (s) => ({
  _id: s._id, version: s.version, holderId: s.holderId, name: s.name, email: s.email,
  isApplicant: s.isApplicant, scope: s.scope, status: s.status, expiresAt: s.expiresAt,
  inviteSentAt: s.inviteSentAt, inviteCount: s.inviteCount, inviteDelivered: s.inviteDelivered,
  viewedAt: s.viewedAt, signedAt: s.signedAt, signedName: s.signedName, signatureType: s.signatureType,
  emailVerifiedAt: s.emailVerifiedAt, declinedAt: s.declinedAt, declineReason: s.declineReason,
  ip: s.ip, userAgent: s.userAgent, documentHash: s.documentHash,
});

/*
  A record with everything around it. Artists and admins get the same shape;
  the artist's view leaves out the admin note.
*/
export const fullRecord = async (app, { forAdmin = false } = {}) => {
  const [docs, sigs, subs, validation] = await Promise.all([
    RightsDocument.find({ application: app._id }).sort({ createdAt: -1 }).lean(),
    RightsSignature.find({ application: app._id }).sort({ version: -1, createdAt: 1 }).lean(),
    AgencySubmission.find({ application: app._id }).sort({ version: -1, createdAt: 1 }).lean(),
    validateApplication(app),
  ]);
  const agencies = await RightsAgency.find({ _id: { $in: [...app.agencies.map((a) => a.agency), ...subs.map((s) => s.agency)] } }).lean();
  const obj = app.toObject ? app.toObject() : app;
  if (!forAdmin) {
    delete obj.adminNote;
    // the history also records the IP of whoever opened a link or signed: audit evidence for HGC Radio only
    obj.history = (obj.history || [])
      // HGC Radio's own files are internal, so are the entries naming them
      .filter((h) => !(h.actorType === "admin" && /^(Attached|Downloaded) a document/.test(h.action || "")))
      .map(({ ip, userAgent, ...h }) => h);
    delete obj.suspendedFromStatus;
    delete obj.bmiStatusBeforeSuspend;
  }
  // the saved signed version is only needed by the server; the page needs to know it exists
  obj.amendmentOf = obj.amendmentBase ? obj.amendmentBase.version : null;
  // the signed version's songs and clearances, still in force during the amendment
  obj.inForce = obj.amendmentBase
    ? {
        version: obj.amendmentBase.version,
        uses: obj.amendmentBase.uses || {},
        tracks: (obj.amendmentBase.tracks || []).map((t) => ({ _id: t._id, trackNo: t.trackNo, title: t.title, clearance: t.clearance || [] })),
      }
    : null;
  delete obj.amendmentBase;
  obj.tracks = obj.tracks.map((t) => ({ ...t, passportNo: trackPassportNo(obj.passportNo, t.trackNo) }));
  return {
    application: obj,
    requiredSigners: requiredSigners(obj).map((s) => ({ ...s, holderId: String(s.holderId) })),
    // a co-signer's IP address and device are audit evidence for HGC Radio, not for the artist
    signatures: sigs.map((s) => {
      const m = sigMeta(s);
      if (!forAdmin) {
        delete m.ip;
        delete m.userAgent;
      }
      return m;
    }),
    documents: forAdmin ? docs.map(docMeta) : docs.filter((d) => d.createdByType !== "admin").map((d) => ({ ...docMeta(d), note: "" })),
    submissions: subs,
    agencies: agencies.map((a) => ({
      _id: a._id, name: a.name, category: a.category, handles: a.handles, department: a.department,
      email: a.verifiedAt ? a.email : "", portalUrl: a.portalUrl, mailingAddress: a.mailingAddress,
      website: a.website, submissionMethod: a.submissionMethod, instructions: a.instructions,
      requirements: a.requirements, requiredForms: a.requiredForms, verified: !!a.verifiedAt, verifiedAt: a.verifiedAt,
    })),
    validation,
  };
};
