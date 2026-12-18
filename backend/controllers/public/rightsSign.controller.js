import RightsApplication, { trackPassportNo } from "../../models/rights/rightsApplication.model.js";
import RightsDocument from "../../models/rights/rightsDocument.model.js";
import RightsSignature from "../../models/rights/rightsSignature.model.js";
import { USES } from "../../utils/rights/constants.js";
import {
  RightsError,
  addHistory,
  clientIp,
  declineSignature,
  findSignatureByToken,
  recordSignature,
  sendSigningCode,
  signatureIsOpen,
} from "../../utils/rights/service.js";
import { handle } from "../../utils/rights/http.js";

/*
  The co-signer's page, reached by the single-use link in their email. The
  link alone shows the document; signing also needs the code sent to that
  email. Nothing here reveals other signers' contact details.
*/

const load = async (req) => {
  const sig = await findSignatureByToken(req.params.token);
  if (!sig) throw new RightsError("This signing link is not valid. It may have been replaced by a newer one, or already used.", 404);
  const app = await RightsApplication.findById(sig.application);
  if (!app) throw new RightsError("Not found", 404);
  return { sig, app };
};

// GET /api/rights/sign/:token
export const signView = handle(async (req, res) => {
  const { sig, app } = await load(req);
  const open = signatureIsOpen(sig);
  if (open && !sig.viewedAt) {
    // only a request still pending: one cancelled at this moment stays cancelled
    const now = new Date();
    const took = await RightsSignature.updateOne(
      { _id: sig._id, status: "pending" },
      { $set: { viewedAt: now, status: "viewed" }, $push: { events: { at: now, action: "viewed", ip: clientIp(req) } } }
    );
    if (took.modifiedCount) {
      sig.viewedAt = now;
      sig.status = "viewed";
      await RightsApplication.updateOne(
        { _id: app._id },
        { $push: { history: { at: now, actorType: "signer", actorName: sig.name, action: "Opened the signing link", ip: clientIp(req) } } }
      );
    } else {
      const fresh = await RightsSignature.findById(sig._id);
      if (fresh) sig.set(fresh.toObject());
    }
  }
  const expired = !open && ["pending", "viewed"].includes(sig.status);
  // a replaced or expired link, or one from an earlier version, shows only
  // what it was: the current songs and shares belong to the people signing now
  // and while the record is being edited, its songs and shares are unsigned work in progress
  const limited = expired || sig.status === "cancelled" || sig.version !== app.version || !["awaiting_signatures", "executed"].includes(app.status);
  const status = expired ? "expired" : sig.status;
  if (limited) {
    return res.json({
      success: true,
      limited: true,
      request: { name: sig.name, email: "", scope: "", status, version: sig.version, documentHash: "", current: false },
      application: {
        passportNo: app.passportNo, albumTitle: app.albumTitle, albumArtist: app.albumArtist, releaseYear: app.releaseYear,
        coverImg: app.coverImg, applicantName: app.applicant.legalName, territory: "", term: "", uses: [], tracks: [],
      },
    });
  }
  const holders = new Map(app.holders.map((h) => [String(h._id), h]));
  res.json({
    success: true,
    request: {
      name: sig.name,
      email: sig.email.replace(/^(.).*(@.*)$/, "$1•••$2"),
      scope: sig.scope,
      status,
      expiresAt: sig.expiresAt,
      version: sig.version,
      documentHash: sig.documentHash,
      current: app.version === sig.version && app.status === "awaiting_signatures",
    },
    application: {
      passportNo: app.passportNo,
      albumTitle: app.albumTitle,
      albumArtist: app.albumArtist,
      releaseYear: app.releaseYear,
      coverImg: app.coverImg,
      applicantName: app.applicant.legalName,
      territory: app.territory,
      term: app.term,
      uses: Object.entries(USES).map(([key, label]) => ({ key, label, granted: !!app.uses[key] })),
      tracks: app.tracks.map((t) => ({
        passportNo: trackPassportNo(app.passportNo, t.trackNo),
        trackNo: t.trackNo,
        title: t.title,
        isrc: t.isrc,
        rights: t.rights.map((r) => ({ name: holders.get(String(r.holderId))?.legalName || "", rightsType: r.rightsType, share: r.share, mine: String(r.holderId) === String(sig.holderId) })),
      })),
    },
  });
});

// GET /api/rights/sign/:token/document — the exact PDF being signed
export const signDocument = handle(async (req, res) => {
  const { sig, app } = await load(req);
  const stale = sig.status === "cancelled" || sig.version !== app.version || (!signatureIsOpen(sig) && ["pending", "viewed"].includes(sig.status));
  if (stale) throw new RightsError("This signing request is closed, so its document is no longer shown here.", 410);
  const doc = await RightsDocument.findById(sig.document).select("+data");
  if (!doc) throw new RightsError("Document not found", 404);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${doc.filename.replace(/["\r\n]/g, "")}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(Buffer.from(doc.data));
});

// POST /api/rights/sign/:token/code
export const signCode = handle(async (req, res) => {
  const { sig } = await load(req);
  await sendSigningCode(sig);
  res.json({ success: true, message: "Code sent" });
});

// POST /api/rights/sign/:token { code, consent, signatureType, signedName, signatureImage }
export const signSubmit = handle(async (req, res) => {
  const { sig } = await load(req);
  const result = await recordSignature(sig, req.body || {}, { ip: clientIp(req), userAgent: req.headers["user-agent"] });
  res.json({ success: true, executed: !!result.executed });
});

// POST /api/rights/sign/:token/decline { reason, code }: the email code proves who is declining
export const signDecline = handle(async (req, res) => {
  const { sig } = await load(req);
  await declineSignature(sig, req.body?.reason, { ip: clientIp(req) }, req.body?.code);
  res.json({ success: true });
});
