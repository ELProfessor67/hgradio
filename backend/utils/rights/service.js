import crypto from "crypto";
import mongoose from "mongoose";
import Album from "../../models/album.model.js";
import User from "../../models/user.model.js";
import Setting from "../../models/setting.model.js";
import MusicWork from "../../models/bmi/musicWork.model.js";
import RightsApplication, { nextPassportNo } from "../../models/rights/rightsApplication.model.js";
import RightsDocument from "../../models/rights/rightsDocument.model.js";
import RightsSignature from "../../models/rights/rightsSignature.model.js";
import RightsAgency from "../../models/rights/rightsAgency.model.js";
import AgencySubmission from "../../models/rights/agencySubmission.model.js";
import ArtistPayout from "../../models/artistPayout.model.js";
import WithdrawRequest from "../../models/withdrawRequest.model.js";
import RewardCampaign from "../../models/rewardCampaign.model.js";
import { notifyAdmin, notifyUser } from "../notify.js";
import { cleanTitle, sameArtist, workKeyOf } from "../bmi/common.js";
import { RIGHTS_TYPES, SIGN_LINK_DAYS, USES, keysOf } from "./constants.js";
import { mergePdfs, renderAgencyLetter, renderAgreement, requiredSigners, sha256 } from "./pdf.js";
import { codeMessage, inviteMessage, sendRightsMail, siteUrl } from "./mail.js";

/*
  The rights workflow, independent of HTTP: draft → submit (agreement version,
  signature requests) → every required signature → executed (locked PDF with
  certificate, agency packages, BMI rights files updated) → clearance per use.

  Controllers call these and only translate errors into responses.
*/

export class RightsError extends Error {
  constructor(message, status = 400, details = undefined) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const EDITABLE = ["draft", "needs_changes"];
const isId = (v) => mongoose.isValidObjectId(v);
const str = (v, max = 500) => String(v ?? "").trim().slice(0, max);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ""));

export const addHistory = (app, entry) => {
  app.history.push({ at: new Date(), ...entry });
};

export const clientIp = (req) =>
  String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "";

const hashToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
const hashOtp = (sigId, code) =>
  crypto.createHash("sha256").update(`${sigId}:${String(code).trim()}:${process.env.JWT_SECRET || "rights"}`).digest("hex");

// ─── Draft ──────────────────────────────────────────────────────────────────

/*
  Songs for the album: its own song list first; when the website album has no
  songs (most of them keep their songs in the DJ panel), the tracks the station
  has played on air from this album, from the BMI rights files.
*/
// Every name this artist's songs can be played under, used wherever an airplay
// file is matched to them (draft songs, BMI sync): one list, so the places agree.
// Only names on the account (albumArtist is copied from the account when the
// draft is made): names typed into the authorization form prove nothing.
// The airplay collector matches on a subset (account name, stage name).
export const artistNamesOf = (user, app = null) =>
  [user?.name, user?.digitalDistributionStageName, user?.digitalDistributionArtistName, user?.copyrightOwnerName, app?.albumArtist].filter(Boolean);

const tracksForAlbum = async (album, user) => {
  if (album.songs?.length) {
    return album.songs.map((s, i) => ({ trackNo: i + 1, songId: s._id, title: cleanTitle(s.name) || s.name, source: "album" }));
  }
  // airplay files tied to this album: only ones whose played artist name is
  // this artist's (older files were tied by title alone and may be someone else's)
  const names = artistNamesOf(user);
  const works = (await MusicWork.find({ album: album._id, contentType: "music" }).sort({ firstPlayedAt: 1 }).lean())
    .filter((w) => !w.artist || names.some((n) => sameArtist(n, w.artist)));
  return works.map((w, i) => ({ trackNo: i + 1, title: w.title, source: "airplay", musicWork: w._id }));
};

export const createDraft = async (user, albumId) => {
  if (!isId(albumId)) throw new RightsError("Album not found", 404);
  const album = await Album.findById(albumId);
  if (!album) throw new RightsError("Album not found", 404);
  if (String(album.artist) !== String(user._id)) throw new RightsError("This album belongs to another account", 403);

  const existing = await RightsApplication.findOne({ album: album._id, open: true });
  if (existing) return existing;

  const legalName = str(user.copyrightOwnerName || user.digitalDistributionArtistName || user.name, 200);
  const tracks = await tracksForAlbum(album, user);
  const holderId = new mongoose.Types.ObjectId();

  const app = new RightsApplication({
    passportNo: await nextPassportNo(),
    album: album._id,
    artistUser: user._id,
    albumTitle: album.title,
    albumArtist: str(user.digitalDistributionStageName || user.name, 200),
    releaseYear: album.releaseYear || null,
    coverImg: album.coverImg || "",
    genre: album.genre || "",
    primaryLanguage: album.primaryLanguage || "",
    applicant: {
      legalName,
      stageName: str(user.digitalDistributionStageName, 200),
      company: "",
      email: user.email,
      address: { city: user.city || "", state: user.state || "", zip: user.zipCode || "", country: user.country || "" },
      biography: str(user.description, 5000),
    },
    holders: [{ _id: holderId, legalName: legalName || user.name, email: user.email, isApplicant: true, roles: [] }],
    tracks,
    history: [{ at: new Date(), actorType: "artist", actorName: user.name, action: "Started", detail: `From album "${album.title}"` }],
  });
  try {
    await app.save();
  } catch (e) {
    // two tabs starting at once: the unique index lets only one through
    if (e?.code === 11000) return RightsApplication.findOne({ album: album._id, open: true });
    throw e;
  }
  return app;
};

// What the artist declared on the album upload: shown on the rights step
export const albumDeclaration = async (app) => {
  const album = await Album.findById(app.album).select("ownershipConfirmation rightsAuthorizationDescription signatureFullName").lean();
  if (!album) return null;
  return {
    ownership: album.ownershipConfirmation || "",
    note: album.rightsAuthorizationDescription || "",
    signedName: album.signatureFullName || "",
  };
};

// ─── Editing ────────────────────────────────────────────────────────────────

const cleanList = (v, max = 30) =>
  (Array.isArray(v) ? v : String(v || "").split(","))
    .map((x) => str(x, 200))
    .filter(Boolean)
    .slice(0, max);

/*
  Applies the artist's form to the draft. Holders keep their ids across saves
  (tracks reference them); a holder sent without an id gets a new one. Only
  the applicant's own holder email is fixed to the account email.
*/
export const applyArtistEdits = async (app, body = {}, user) => {
  if (!EDITABLE.includes(app.status)) {
    throw new RightsError("This authorization is out for signature or signed. Stop the signing or start an amendment to change it.", 409);
  }

  if (body.applicant) {
    const a = body.applicant;
    const addr = a.address || {};
    app.applicant = {
      legalName: str(a.legalName, 200),
      stageName: str(a.stageName, 200),
      company: str(a.company, 200),
      email: user.email, // always the verified account email
      phone: str(a.phone, 50),
      address: {
        line1: str(addr.line1, 200), line2: str(addr.line2, 200), city: str(addr.city, 100),
        state: str(addr.state, 100), zip: str(addr.zip, 30), country: str(addr.country, 100),
      },
      roles: (a.roles || []).filter((r) => typeof r === "string").slice(0, 10),
      pro: str(a.pro, 120),
      memberNumber: str(a.memberNumber, 100),
      biography: str(a.biography, 5000),
      repName: str(a.repName, 200),
      repTitle: str(a.repTitle, 200),
      repEmail: str(a.repEmail, 200),
    };
  }

  if (Array.isArray(body.holders)) {
    if (body.holders.length > 60) throw new RightsError("At most 60 rights holders per album");
    const holders = body.holders.map((h) => {
      const isApplicant = !!h.isApplicant;
      return {
        _id: isId(h._id) ? new mongoose.Types.ObjectId(String(h._id)) : new mongoose.Types.ObjectId(),
        legalName: str(h.legalName, 200),
        email: isApplicant ? user.email : str(h.email, 200).toLowerCase(),
        phone: str(h.phone, 50),
        entityType: h.entityType === "company" ? "company" : "person",
        roles: (h.roles || []).filter((r) => typeof r === "string").slice(0, 10),
        pro: str(h.pro, 120),
        memberNumber: str(h.memberNumber, 100),
        publisherAccount: str(h.publisherAccount, 200),
        authorityNote: str(h.authorityNote, 2000),
        authorityDocumentIds: (h.authorityDocumentIds || []).filter(isId),
        isApplicant,
      };
    });
    if (holders.filter((h) => h.isApplicant).length !== 1) throw new RightsError("The applicant must be listed once among the rights holders");
    // the applicant's name follows the applicant section
    const me = holders.find((h) => h.isApplicant);
    me.legalName = app.applicant.legalName || me.legalName || user.name;
    app.holders = holders;
  }

  if (Array.isArray(body.tracks)) {
    if (body.tracks.length > 100) throw new RightsError("At most 100 songs per authorization");
    const holderIds = new Set(app.holders.map((h) => String(h._id)));
    app.tracks = body.tracks.map((t, i) => {
      const prev = app.tracks.find((x) => isId(t._id) && String(x._id) === String(t._id));
      return {
        _id: prev?._id,
        trackNo: Number.isInteger(Number(t.trackNo)) && Number(t.trackNo) > 0 ? Number(t.trackNo) : i + 1,
        songId: prev?.songId || null,
        title: str(t.title, 300),
        isrc: str(t.isrc, 20).toUpperCase().replace(/[^A-Z0-9-]/g, ""),
        source: prev?.source || "manual",
        musicWork: prev?.musicWork || null,
        producers: cleanList(t.producers),
        musicians: cleanList(t.musicians),
        rights: (t.rights || [])
          .filter((r) => holderIds.has(String(r.holderId)) && keysOf(RIGHTS_TYPES).includes(r.rightsType))
          .map((r) => ({ holderId: r.holderId, rightsType: r.rightsType, share: Math.max(0, Math.min(100, Number(r.share) || 0)) })),
        clearance: prev?.clearance || [],
      };
    });
  }

  if (body.uses) {
    for (const k of keysOf(USES)) if (k in body.uses) app.uses[k] = !!body.uses[k];
  }
  if ("territory" in body) app.territory = str(body.territory, 200) || "Worldwide";
  if ("term" in body) app.term = str(body.term, 200) || "Until withdrawn in writing";
  if ("limitations" in body) app.limitations = str(body.limitations, 2000);

  if (Array.isArray(body.agencies)) {
    const ids = body.agencies.map((s) => s.agency).filter(isId);
    const agencies = await RightsAgency.find({ _id: { $in: ids } }).lean();
    const byId = new Map(agencies.map((a) => [String(a._id), a]));
    const seen = new Set();
    app.agencies = body.agencies
      .filter((s) => byId.has(String(s.agency)) && !seen.has(String(s.agency)) && seen.add(String(s.agency)))
      .map((s) => ({
        agency: s.agency,
        agencyName: byId.get(String(s.agency)).name,
        requestType: ["notice", "acknowledgment", "consent", "direct_license", "release"].includes(s.requestType) ? s.requestType : "notice",
        delivery: ["none", "self", "hgc"].includes(s.delivery) ? s.delivery : "self",
        memberName: str(s.memberName, 200),
        memberNumber: str(s.memberNumber, 100),
        publisherAccount: str(s.publisherAccount, 200),
        titlesAdministered: str(s.titlesAdministered, 2000),
        authorityNote: str(s.authorityNote, 2000),
      }));
  }

  const applicantHolder = app.holders.find((h) => h.isApplicant);
  if (applicantHolder && app.applicant.legalName) applicantHolder.legalName = app.applicant.legalName;

  if ("explanationAccepted" in body) app.explanationAcceptedAt = body.explanationAccepted ? app.explanationAcceptedAt || new Date() : null;
  if ("accuracyConfirmed" in body) app.accuracyConfirmedAt = body.accuracyConfirmed ? app.accuracyConfirmedAt || new Date() : null;

  return app;
};

// ─── Validation ─────────────────────────────────────────────────────────────

/*
  Everything the blueprint's validation engine checks before anything goes out.
  errors block submission; warnings are shown but don't.
*/
export const validateApplication = async (app) => {
  const errors = [];
  const warnings = [];
  const a = app.applicant || {};

  if (!a.legalName) errors.push("Add your legal name.");
  if (!emailOk(a.email)) errors.push("Your account email is missing or invalid.");
  if (!app.tracks.length) errors.push("Add at least one song.");

  const holders = new Map(app.holders.map((h) => [String(h._id), h]));
  const emails = new Map();
  for (const h of app.holders) {
    if (!h.legalName) errors.push("Every rights holder needs a legal name.");
    if (h.email) {
      if (!emailOk(h.email)) errors.push(`${h.legalName || "A rights holder"}: the email address is not valid.`);
      const other = emails.get(h.email);
      if (other) errors.push(`${other} and ${h.legalName} share the email ${h.email}. Each signer needs their own email, or list them once.`);
      emails.set(h.email, h.legalName);
    }
  }

  for (const t of app.tracks) {
    const label = `"${t.title || `Song ${t.trackNo}`}"`;
    if (!t.title) errors.push(`Song ${t.trackNo} needs a title.`);
    const sums = {};
    for (const r of t.rights) sums[r.rightsType] = (sums[r.rightsType] || 0) + Number(r.share || 0);
    if (!sums.composition) errors.push(`${label}: say who owns the song itself (composition).`);
    if (!sums.master) errors.push(`${label}: say who owns the recording (master).`);
    for (const [type, total] of Object.entries(sums)) {
      if (Math.abs(total - 100) > 0.01) {
        errors.push(`${label}: ${RIGHTS_TYPES[type].toLowerCase()} shares add up to ${Math.round(total * 100) / 100}%, not 100%.`);
      }
    }
    if (t.rights.some((r) => !holders.has(String(r.holderId)))) {
      errors.push(`${label}: a share belongs to someone no longer listed as a rights holder. Open the song and choose who holds it.`);
    }
    const typesPerHolder = new Set();
    for (const r of t.rights) {
      const k = `${r.holderId}:${r.rightsType}`;
      if (typesPerHolder.has(k)) errors.push(`${label}: ${holders.get(String(r.holderId))?.legalName} is listed twice for ${RIGHTS_TYPES[r.rightsType].toLowerCase()}.`);
      typesPerHolder.add(k);
    }
    if (!t.isrc) warnings.push(`${label}: no ISRC. Add it if the recording has one.`);
    else if (!/^[A-Z]{2}-?[A-Z0-9]{3}-?\d{2}-?\d{5}$/.test(t.isrc)) warnings.push(`${label}: "${t.isrc}" doesn't look like an ISRC (e.g. USABC2500001).`);
  }

  // everyone who must sign needs a way to be reached
  for (const s of requiredSigners(app)) {
    if (!s.isApplicant && !emailOk(s.email)) errors.push(`${s.name} holds rights and must sign: add their email.`);
  }

  if (!keysOf(USES).some((k) => app.uses?.[k])) errors.push("Grant at least one use.");
  if ((app.uses?.download) && !app.uses?.store) warnings.push("Paid downloads are granted but store listing is not; downloads are sold through the store.");

  if (app.agencies.length) {
    const agencies = await RightsAgency.find({ _id: { $in: app.agencies.map((s) => s.agency) } }).lean();
    const byId = new Map(agencies.map((x) => [String(x._id), x]));
    for (const s of app.agencies) {
      const ag = byId.get(String(s.agency));
      if (!ag) errors.push(`${s.agencyName}: this organization is no longer in the directory.`);
      else if (s.delivery === "hgc" && !ag.verifiedAt) warnings.push(`${ag.name} isn't verified in HGC Radio's directory yet; HGC Radio will send it once its contact is verified.`);
      if (s.delivery !== "none" && !s.memberNumber) warnings.push(`${s.agencyName}: no membership number given.`);
    }
  }

  for (const h of app.holders) {
    if (h.pro && !h.memberNumber && requiredSigners(app).some((s) => String(s.holderId) === String(h._id))) {
      warnings.push(`${h.legalName} belongs to ${h.pro}: add the membership number if you have it.`);
    }
  }

  if (!app.explanationAcceptedAt) errors.push("Read and accept the explanation.");
  if (!app.accuracyConfirmedAt) errors.push("Confirm that the information is accurate and that you have authority to grant it.");

  return { ok: errors.length === 0, errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
};

// ─── Documents ──────────────────────────────────────────────────────────────

/*
  An artist can attach evidence, but not without limit: every file is kept in
  the database. Checked before each artist upload.
*/
export const MAX_ARTIST_FILES = 30;
export const MAX_ARTIST_BYTES = 80 * 1024 * 1024;
export const checkArtistUploadRoom = async (app, incomingBytes) => {
  const [row] = await RightsDocument.aggregate([
    { $match: { application: app._id, createdByType: "artist" } },
    { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: "$size" } } },
  ]);
  if ((row?.n || 0) >= MAX_ARTIST_FILES) throw new RightsError(`This authorization already has ${MAX_ARTIST_FILES} attached files, the most allowed. Ask HGC Radio if you need to add more.`, 413);
  if ((row?.bytes || 0) + incomingBytes > MAX_ARTIST_BYTES) throw new RightsError(`Attached files would pass ${Math.round(MAX_ARTIST_BYTES / 1048576)} MB in total for this authorization. Ask HGC Radio if you need to add more.`, 413);
};

export const storeDocument = async ({ app, kind, filename, data, contentType = "application/pdf", agency = null, submission = null, note = "", byType = "system", byName = "", version }) => {
  const doc = await RightsDocument.create({
    application: app._id,
    kind,
    version: version ?? app.version,
    agency,
    submission,
    filename: str(filename, 200) || "document",
    contentType,
    size: data.length,
    sha256: sha256(data),
    data,
    note: str(note, 1000),
    createdByType: byType,
    createdByName: byName,
  });
  return doc;
};

const safeName = (s) => String(s || "").replace(/[^A-Za-z0-9 _.-]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "album";

// ─── Submit and sign ────────────────────────────────────────────────────────

/*
  Locks the current answers into a new agreement version and asks every
  required person to sign it. Requests for an older version are cancelled, so
  nobody signs something that has since changed.
*/
export const submitForSignature = async (app, user) => {
  if (!EDITABLE.includes(app.status)) throw new RightsError("This authorization has already been submitted.", 409);
  const check = await validateApplication(app);
  if (!check.ok) throw new RightsError("Some things still need your attention.", 422, check);

  // claim the submit, so two at once (a double click, two tabs) can't both make a version
  const stale = new Date(Date.now() - 2 * 60000);
  const lock = await RightsApplication.updateOne(
    { _id: app._id, version: app.version, status: { $in: EDITABLE }, $or: [{ submittingAt: null }, { submittingAt: { $lt: stale } }] },
    { $set: { submittingAt: new Date() } }
  );
  if (!lock.modifiedCount) throw new RightsError("This authorization is already being submitted.", 409);
  try {
    return await submitLocked(app, user, check);
  } finally {
    await RightsApplication.updateOne({ _id: app._id }, { $set: { submittingAt: null } });
  }
};

const submitLocked = async (app, user, check) => {
  app.version = Math.max(app.version, app.highestVersion || 0) + 1;
  app.highestVersion = app.version;
  app.returnReason = "";
  const pdf = await renderAgreement(app);
  const doc = await storeDocument({
    app, kind: "agreement", filename: `${app.passportNo}-agreement-v${app.version}.pdf`, data: pdf,
    byType: "artist", byName: user.name,
  });
  await RightsDocument.updateMany({ application: app._id, kind: "agreement", _id: { $ne: doc._id } }, { superseded: true });
  await RightsSignature.updateMany(
    { application: app._id, status: { $in: ["pending", "viewed"] } },
    { status: "cancelled", $push: { events: { at: new Date(), action: "cancelled: new version" } } }
  );

  app.agreementDocument = doc._id;
  app.status = "awaiting_signatures";
  app.submittedAt = new Date();
  addHistory(app, { actorType: "artist", actorName: user.name, action: `Submitted version ${app.version} for signature`, detail: `Agreement SHA-256 ${doc.sha256}` });
  await app.save();

  const signers = requiredSigners(app);
  // every signature request exists before any invite goes out, so an early
  // signer can never look like "everyone"
  const created = await RightsSignature.insertMany(signers.map((s) => ({
    application: app._id, version: app.version, document: doc._id, documentHash: doc.sha256,
    holderId: s.holderId, name: s.name, email: s.email, isApplicant: s.isApplicant, scope: s.scope,
  })));
  const invited = [];
  for (const sig of created) {
    if (sig.isApplicant) continue;
    try {
      const { delivered } = await issueInvite(app, sig);
      invited.push(`${sig.name}${delivered ? "" : " (email not delivered: copy the link instead)"}`);
    } catch (e) {
      invited.push(`${sig.name} (invite failed: send a new link)`);
    }
  }
  if (invited.length) {
    addHistory(app, { actorType: "system", action: "Invited to sign", detail: invited.join(", ") });
    await app.save();
  }

  notifyAdmin({
    type: "rights_submitted",
    title: `Rights authorization submitted: ${app.albumTitle}`,
    message: `${app.applicant.legalName} submitted ${app.passportNo} (version ${app.version}) with ${signers.length} signer(s).`,
    refId: app._id,
    refModel: "RightsApplication",
    actorName: user.name,
    actorEmail: user.email,
  });

  return { app, warnings: check.warnings };
};

// A fresh single-use link; the old one stops working
export const issueInvite = async (app, sig) => {
  const token = crypto.randomBytes(32).toString("base64url");
  sig.tokenHash = hashToken(token);
  sig.expiresAt = new Date(Date.now() + SIGN_LINK_DAYS * 86400000);
  const link = `${siteUrl()}/rights/sign/${token}`;
  const delivered = await sendRightsMail({
    to: sig.email,
    subject: `Please sign: HGC Radio music authorization for "${app.albumTitle}"`,
    message: inviteMessage({
      signerName: sig.name, applicantName: app.applicant.legalName, albumTitle: app.albumTitle,
      scope: sig.scope, link, expiresAt: sig.expiresAt,
    }),
  });
  sig.inviteSentAt = new Date();
  sig.inviteCount += 1;
  sig.inviteDelivered = delivered;
  sig.events.push({ at: new Date(), action: delivered ? "invite emailed" : "invite email failed" });
  await sig.save();
  return { link, delivered };
};

export const findSignatureByToken = async (token) => {
  if (!token || String(token).length < 20) return null;
  return RightsSignature.findOne({ tokenHash: hashToken(token) });
};

export const signatureIsOpen = (sig) =>
  sig && ["pending", "viewed"].includes(sig.status) && (sig.isApplicant || (sig.expiresAt && sig.expiresAt > new Date()));

// Sends a 6-digit code to the signer's email
export const sendSigningCode = async (sig) => {
  if (!signatureIsOpen(sig)) throw new RightsError("This signature request is no longer open.", 410);
  if (sig.otpSentAt && Date.now() - sig.otpSentAt.getTime() < 60000) {
    throw new RightsError("A code was just sent. Wait a minute before asking for another.", 429);
  }
  const code = String(crypto.randomInt(100000, 1000000));
  sig.otpHash = hashOtp(sig._id, code);
  sig.otpExpiresAt = new Date(Date.now() + 10 * 60000);
  sig.otpAttempts = 0;
  sig.otpSentAt = new Date();
  const delivered = await sendRightsMail({ to: sig.email, subject: "Your HGC Radio signing code", message: codeMessage(code) });
  sig.events.push({ at: new Date(), action: delivered ? "code emailed" : "code email failed" });
  await sig.save();
  if (!delivered) throw new RightsError("The code email could not be sent. Try again in a minute.", 502);
};

/*
  Checks the emailed code. Each try first takes one of the code's 5 attempts in
  a single atomic update, so tries sent at the same moment can't all slip past
  the limit. Wrong tries also count toward a limit for the whole request
  (a new code does not reset it): after that, signing needs a new request.
*/
export const MAX_CODE_TRIES = 5;
export const MAX_CODE_FAILS_TOTAL = 20;
export const checkSigningCode = async (sig, code) => {
  if (!sig.otpHash || !sig.otpExpiresAt || sig.otpExpiresAt < new Date()) throw new RightsError("Ask for a code first, or ask for a new one: it expired.");
  if ((sig.otpFailsTotal || 0) >= MAX_CODE_FAILS_TOTAL) {
    throw new RightsError("Too many wrong codes on this signing link. Ask the artist to send a new request, or contact HGC Radio.", 429);
  }
  const slot = await RightsSignature.findOneAndUpdate(
    { _id: sig._id, otpHash: sig.otpHash, otpAttempts: { $lt: MAX_CODE_TRIES }, otpFailsTotal: { $not: { $gte: MAX_CODE_FAILS_TOTAL } } },
    { $inc: { otpAttempts: 1 } },
    { new: true }
  );
  if (!slot) throw new RightsError("Too many wrong codes. Ask for a new one.", 429);
  if (hashOtp(sig._id, code) !== sig.otpHash) {
    await RightsSignature.updateOne({ _id: sig._id }, { $inc: { otpFailsTotal: 1 } });
    throw new RightsError("That code is not right.");
  }
  const used = await RightsSignature.updateOne({ _id: sig._id, otpHash: sig.otpHash }, { $set: { otpHash: null } });
  if (!used.modifiedCount) throw new RightsError("That code was just used. Refresh the page.", 409);
};

const PNG_PREFIX = "data:image/png;base64,";

/*
  Records one signature. The code must match, the signer must consent to
  electronic records, and the signature is either their typed name or a drawn
  image (kept as a small PNG). Then, if everyone has signed, the agreement is
  executed.
*/
export const recordSignature = async (sig, { code, consent, signatureType, signedName, signatureImage }, { ip, userAgent }) => {
  if (!signatureIsOpen(sig)) throw new RightsError("This signature request is no longer open.", 410);
  if (!consent) throw new RightsError("Agree to sign electronically to continue.");
  const name = str(signedName, 200);
  if (!name) throw new RightsError("Type your full legal name.");
  if (!["typed", "drawn"].includes(signatureType)) throw new RightsError("Choose how to sign.");
  if (signatureType === "drawn") {
    if (!String(signatureImage || "").startsWith(PNG_PREFIX)) throw new RightsError("Draw your signature first.");
    if (signatureImage.length > 200 * 1024) throw new RightsError("The drawn signature is too large. Clear it and draw again.");
  }

  await checkSigningCode(sig, code);

  const app = await RightsApplication.findById(sig.application);
  if (!app || app.status !== "awaiting_signatures" || app.version !== sig.version) {
    throw new RightsError("This version of the agreement is no longer the one being signed.", 409);
  }

  const now = new Date();
  sig.emailVerifiedAt = now;
  sig.otpHash = null;
  sig.consentAt = now;
  sig.signatureType = signatureType;
  sig.signedName = name;
  sig.signatureImage = signatureType === "drawn" ? signatureImage : "";
  sig.signedAt = now;
  sig.ip = str(ip, 100);
  sig.userAgent = str(userAgent, 400);
  sig.status = "signed";
  // the link keeps working to show the outcome; the status stops a second signature
  sig.events.push({ at: now, action: "signed", ip: sig.ip });
  await sig.save();

  addHistory(app, {
    actorType: sig.isApplicant ? "artist" : "signer",
    actorName: name,
    action: "Signed",
    detail: `Version ${sig.version}; code confirmed by email ${sig.email}`,
    ip: sig.ip,
  });
  await app.save();

  if (!sig.isApplicant) {
    notifyUser({
      userId: app.artistUser, type: "rights_update",
      title: `${sig.name} signed`, message: `${sig.name} signed the authorization for "${app.albumTitle}".`,
      refId: app._id, refModel: "RightsApplication",
    });
  }

  return maybeExecute(app);
};

export const declineSignature = async (sig, reason, { ip }, code) => {
  if (!signatureIsOpen(sig)) throw new RightsError("This signature request is no longer open.", 410);
  // declining stops the whole agreement, so it needs the same email code as signing
  await checkSigningCode(sig, code);
  const declineReason = str(reason, 2000);
  // only a request still open: a suspend, withdraw or reopen at the same moment cancels it first
  const now = new Date();
  const took = await RightsSignature.updateOne(
    { _id: sig._id, status: { $in: ["pending", "viewed"] } },
    { $set: { otpHash: null, emailVerifiedAt: now, status: "declined", declinedAt: now, declineReason }, $push: { events: { at: now, action: "declined", ip } } }
  );
  if (!took.modifiedCount) throw new RightsError("This signature request is no longer open.", 410);
  sig.status = "declined";
  sig.declineReason = declineReason;
  // and the record only from the state the request belongs to
  const returnReason = `${sig.name} declined to sign${declineReason ? `: ${declineReason}` : "."}`;
  const claim = await RightsApplication.updateOne(
    { _id: sig.application, status: "awaiting_signatures", version: sig.version },
    { $set: { status: "needs_changes", returnReason }, $push: { history: { at: now, actorType: "signer", actorName: sig.name, action: "Declined to sign", detail: declineReason, ip } } }
  );
  const app = claim.modifiedCount ? await RightsApplication.findById(sig.application) : null;
  if (app) {
    await RightsSignature.updateMany(
      { application: app._id, version: app.version, status: { $in: ["pending", "viewed"] } },
      { status: "cancelled", $push: { events: { at: new Date(), action: "cancelled: another signer declined" } } }
    );
    notifyUser({
      userId: app.artistUser, type: "rights_update",
      title: `${sig.name} declined to sign`, message: app.returnReason,
      refId: app._id, refModel: "RightsApplication",
    });
  }
};

// ─── Execution ──────────────────────────────────────────────────────────────

/*
  When the last required signature arrives: render the executed agreement
  (signatures + certificate), lock it, prepare each organization's package,
  and write the ownership into the BMI rights files. Runs once per version:
  the status change is conditional, so two last signatures arriving together
  can't execute twice.
*/
/*
  After execution: the organization packages and the BMI rights files. A
  failure here must not undo the signed agreement, but an admin has to know:
  it goes on the record's history and to the admin bell, and "Finish signing"
  runs these again.
*/
export const runFollowUps = async (app) => {
  const failed = [];
  await prepareAgencyPackages(app).catch((e) => failed.push(`Organization letters: ${e?.message || e}`));
  await syncMusicWorks(app).catch((e) => failed.push(`BMI rights files: ${e?.message || e}`));
  if (!failed.length) return true;
  console.error("[rights] follow-ups:", failed.join(" | "));
  await RightsApplication.updateOne({ _id: app._id }, { $push: { history: { at: new Date(), actorType: "system", action: "Follow-up step failed", detail: failed.join(" | ").slice(0, 1000) } } });
  notifyAdmin({
    type: "rights_update",
    title: `Rights follow-up failed: ${app.albumTitle}`,
    message: `${app.passportNo} is signed, but: ${failed.join("; ").slice(0, 300)}. Open the record and use "Finish signing" to try again.`,
    refId: app._id, refModel: "RightsApplication",
  });
  return false;
};

export const maybeExecute = async (app) => {
  const sigs = await RightsSignature.find({ application: app._id, version: app.version, status: { $ne: "cancelled" } }).select("+signatureImage").lean();
  if (!sigs.length || sigs.some((s) => s.status !== "signed")) return { app, executed: false };
  const signedBy = new Set(sigs.map((s) => String(s.holderId)));
  const needed = requiredSigners(app).map((s) => String(s.holderId));
  if (!needed.length || needed.some((h) => !signedBy.has(h))) return { app, executed: false };

  const claimed = await RightsApplication.findOneAndUpdate(
    { _id: app._id, status: "awaiting_signatures", version: app.version },
    { $set: { status: "executed", executedAt: new Date() } },
    { new: true }
  );
  if (!claimed) return { app: await RightsApplication.findById(app._id), executed: false };

  let executedDoc;
  try {
    const agreement = await RightsDocument.findById(claimed.agreementDocument).lean();
    const order = requiredSigners(claimed).map((s) => String(s.holderId));
    sigs.sort((a, b) => order.indexOf(String(a.holderId)) - order.indexOf(String(b.holderId)));
    const pdf = await renderAgreement(claimed, { signatures: sigs, agreementHash: agreement?.sha256 || "" });
    executedDoc = await storeDocument({
      app: claimed, kind: "executed", filename: `${claimed.passportNo}-executed-v${claimed.version}.pdf`, data: pdf,
    });
  } catch (e) {
    // every signature is kept; the record goes back to waiting so an admin can finish it ("Finish signing")
    console.error("[rights] executed PDF:", e?.message || e);
    await RightsApplication.updateOne(
      { _id: claimed._id, status: "executed", version: claimed.version },
      { $set: { status: "awaiting_signatures", executedAt: null }, $push: { history: { at: new Date(), actorType: "system", action: "Signed copy could not be made", detail: String(e?.message || e).slice(0, 500) } } }
    );
    notifyAdmin({
      type: "rights_update",
      title: `Signed copy failed: ${claimed.albumTitle}`,
      message: `Everyone signed ${claimed.passportNo} version ${claimed.version}, but the signed PDF could not be made. Open the record and use "Finish signing".`,
      refId: claimed._id, refModel: "RightsApplication",
    });
    throw new RightsError("Your signature is saved, but the signed copy could not be made yet. HGC Radio has been told and will finish it.", 503);
  }
  await RightsDocument.updateMany({ application: claimed._id, kind: "executed", _id: { $ne: executedDoc._id } }, { superseded: true });
  await expireUnsentLetters(claimed._id, `Replaced by version ${claimed.version}`, { olderThan: claimed.version });

  claimed.executedDocument = executedDoc._id;
  if (claimed.amendmentBase?.tracks) {
    // a clearance belongs to the song as signed: one the amendment renamed,
    // re-owned or added starts again from pending
    const sig = (t) => JSON.stringify([cleanTitle(t.title || ""), t.isrc || "", (t.rights || []).map((r) => `${r.holderId}:${r.rightsType}:${r.share}`).sort()]);
    const before = new Map(claimed.amendmentBase.tracks.map((t) => [String(t._id), sig(t)]));
    for (const t of claimed.tracks) {
      if (before.get(String(t._id)) === sig(t)) continue;
      for (const c of t.clearance) {
        if (c.status === "cleared") Object.assign(c, { status: "pending", note: `Song changed in version ${claimed.version}: clear it again`, updatedAt: new Date(), updatedByName: "System" });
      }
    }
  }
  claimed.amendmentBase = null;
  // uses no longer granted after an amendment can't stay cleared
  for (const t of claimed.tracks) {
    for (const c of t.clearance) {
      if (!claimed.uses[c.use] && c.status === "cleared") {
        c.status = "blocked";
        c.note = `Not granted in version ${claimed.version}`;
        c.updatedAt = new Date();
        c.updatedByName = "System";
      }
    }
  }
  addHistory(claimed, { actorType: "system", action: `Version ${claimed.version} executed`, detail: `Executed SHA-256 ${executedDoc.sha256}` });
  await claimed.save();

  await runFollowUps(claimed);

  notifyUser({
    userId: claimed.artistUser, type: "rights_update",
    title: "Your authorization is signed",
    message: `Everyone has signed the authorization for "${claimed.albumTitle}" (${claimed.passportNo}). Your signed copy is ready to download.`,
    refId: claimed._id, refModel: "RightsApplication",
  });
  notifyAdmin({
    type: "rights_update",
    title: `Rights authorization executed: ${claimed.albumTitle}`,
    message: `${claimed.passportNo} version ${claimed.version} is signed by all parties.`,
    refId: claimed._id, refModel: "RightsApplication",
  });
  return { app: claimed, executed: true };
};

const letterSettings = async () => {
  const s = await Setting.getGlobal();
  return {
    contactEmail: s?.rightsContactEmail || "",
    forwardedBy: [s?.rightsRepName, s?.rightsRepTitle].filter(Boolean).join(", "),
  };
};

/*
  One letter + package per organization the artist chose to notify. "self":
  the artist downloads and sends it. "hgc": an admin sends it through the
  organization's accepted channel and records the send. Either way it starts
  as "ready"; nothing is marked sent until someone says so.
*/
export const prepareAgencyPackages = async (app, { onlyAgencyId = null, byName = "" } = {}) => {
  // hydrated, not lean: lean gives the raw BSON binary instead of a Buffer
  const executed = await RightsDocument.findById(app.executedDocument).select("+data");
  if (!executed) throw new RightsError("Not signed by everyone yet", 409);
  const { contactEmail, forwardedBy } = await letterSettings();
  const made = [];
  for (const sel of app.agencies) {
    if (sel.delivery === "none") continue;
    if (onlyAgencyId && String(sel.agency) !== String(onlyAgencyId)) continue;
    // once a package has gone out, its documents are the record of what was sent
    const existing = await AgencySubmission.findOne({ application: app._id, agency: sel.agency, version: app.version }).select("status").lean();
    if (existing && existing.status !== "ready") continue;
    const agency = await RightsAgency.findById(sel.agency).lean();
    const sentBy = sel.delivery === "hgc" ? "hgc" : "artist";
    const letter = await renderAgencyLetter(app, sel, agency, { executedHash: executed.sha256, sentBy, contactEmail, forwardedBy });
    const pack = await mergePdfs([letter, Buffer.from(executed.data)]);

    let sub = await AgencySubmission.findOne({ application: app._id, agency: sel.agency, version: app.version });
    if (!sub) {
      sub = new AgencySubmission({
        application: app._id, agency: sel.agency, agencyName: agency?.name || sel.agencyName,
        requestType: sel.requestType, sentBy, version: app.version,
        method: agency?.submissionMethod || "unknown",
        recipient: agency?.email || agency?.portalUrl || agency?.mailingAddress || "",
        status: "ready",
        events: [{ status: "ready", note: sentBy === "hgc" ? "Package prepared for HGC Radio to send" : "Package prepared for the artist to send", byType: "system" }],
      });
      await sub.save();
    }
    const base = `${app.passportNo}-${safeName(agency?.name || sel.agencyName)}`;
    const letterDoc = await storeDocument({ app, kind: "agency_letter", filename: `${base}-letter.pdf`, data: letter, agency: sel.agency, submission: sub._id, byType: "system", byName });
    const packDoc = await storeDocument({ app, kind: "agency_package", filename: `${base}-package.pdf`, data: pack, agency: sel.agency, submission: sub._id, byType: "system", byName });
    if (sub.letterDocument) await RightsDocument.updateMany({ _id: { $in: [sub.letterDocument, sub.packageDocument] } }, { superseded: true });
    sub.letterDocument = letterDoc._id;
    sub.packageDocument = packDoc._id;
    await sub.save();
    made.push(sub);
  }
  return made;
};

/*
  The BMI page's rights file per track gets what was signed: songwriters,
  publishers, owners, organization, and that an agreement is signed. Its
  rightsStatus is left alone: whether HGC Radio is licensed for a track is an
  admin decision, not something an artist's signature settles.
*/
// A BMI rights file this authorization may write to: this artist's own, or an
// unowned one already tied to this album. The station's airplay files carry
// only a played title and artist name, which anyone can copy, so they're never
// claimed by name.
const isOursToUse = (w, app, names = artistNamesOf(null, app)) => {
  // the airplay collector used to tie a played song to an album by title
  // alone: a file whose played artist name isn't this artist's stays the station's
  if (w.artist && !String(w.key || "").includes("|album:") && !names.some((n) => sameArtist(n, w.artist))) return false;
  if (w.artistUser) return String(w.artistUser) === String(app.artistUser);
  return !!w.album && String(w.album) === String(app.album);
};

export const syncMusicWorks = async (app) => {
  const note = [];
  const owner = await User.findById(app.artistUser).select("name digitalDistributionStageName digitalDistributionArtistName copyrightOwnerName").lean();
  // an album HGC Radio hasn't approved gets no file the station's airplay can land on
  const approved = (await Album.findById(app.album).select("approvalStatus").lean())?.approvalStatus === "approved";
  const ownNames = artistNamesOf(owner, app);
  const ours = (w) => isOursToUse(w, app, ownNames);
  const holders = new Map(app.holders.map((h) => [String(h._id), h]));
  const names = (t, type) => t.rights.filter((r) => r.rightsType === type).map((r) => holders.get(String(r.holderId))?.legalName).filter(Boolean);
  const proOf = (t) => {
    const comp = t.rights.find((r) => r.rightsType === "composition");
    const pro = holders.get(String(comp?.holderId))?.pro || "";
    const known = { BMI: "BMI", ASCAP: "ASCAP", SESAC: "SESAC", "Global Music Rights (GMR)": "GMR", GMR: "GMR" };
    if (!pro) return { pro: "None", proOther: "" };
    return known[pro] ? { pro: known[pro], proOther: "" } : { pro: "Other", proOther: pro };
  };

  for (const t of app.tracks) {
    let work = t.musicWork ? await MusicWork.findById(t.musicWork) : null;
    // a linked file is still checked: it may have been tied to this album by title alone
    if (work && !ours(work)) work = null;
    if (!work) {
      const title = cleanTitle(t.title);
      work = await MusicWork.findOne({ album: app.album, title: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
      if (work && !ours(work)) work = null;
    }
    if (!work) {
      const artistName = app.albumArtist || owner?.digitalDistributionStageName || owner?.name || app.applicant.legalName;
      const key = workKeyOf(t.title, artistName);
      // not approved yet: a file only this album can reach, so no future play is claimed by name
      const found = approved ? await MusicWork.findOne({ key }) : null;
      if (!approved) {
        const ownKey = `${key}|album:${app.album}`;
        work = (await MusicWork.findOne({ key: ownKey })) || new MusicWork({ key: ownKey, title: cleanTitle(t.title), artist: artistName });
      } else
      // a file found by title + artist name is only ours if nobody else owns it:
      // a stage name is typed by the artist and proves nothing
      if (!found) work = new MusicWork({ key, title: cleanTitle(t.title), artist: artistName });
      else if (ours(found)) work = found;
      else {
        const ownKey = `${key}|album:${app.album}`;
        work = (await MusicWork.findOne({ key: ownKey })) || new MusicWork({ key: ownKey, title: cleanTitle(t.title), artist: artistName });
        note.push(found.artistUser
          ? `"${t.title}": a rights file with this title and artist name belongs to another artist, so a separate file was made. Check it on the BMI page.`
          : `"${t.title}": the station already has a rights file with this title and artist name from airplay. A separate file was made; if it's the same song, check the artist and combine them on the BMI page.`);
      }
    }
    // approved now: an album-only file made while waiting moves to the plain
    // title + artist key, so the station's plays of this song land on it
    if (approved && String(work.key || "").endsWith(`|album:${app.album}`)) {
      const plain = String(work.key).slice(0, -`|album:${app.album}`.length);
      const taken = await MusicWork.exists({ key: plain, _id: { $ne: work._id } });
      if (!taken) work.key = plain;
    }
    const master = names(t, "master");
    const comp = names(t, "composition");
    Object.assign(work, {
      artistLegalName: app.applicant.legalName,
      artistContact: app.applicant.email,
      songwriters: comp,
      publishers: names(t, "publishing"),
      masterOwner: master.join(", "),
      compositionOwner: comp.join(", "),
      ...proOf(t),
      agreementSigned: true,
      agreementDate: app.executedAt,
      ownershipWarranty: true,
      directLicenseGranted: !!app.uses.broadcast,
      album: app.album,
      artistUser: app.artistUser,
      updatedByName: `Rights authorization ${app.passportNo}`,
    });
    const ref = `Rights authorization ${app.passportNo} v${app.version}`;
    if (!work.documents.some((d) => d.name === ref)) work.documents.push({ name: ref, url: "", note: "Executed agreement kept in Music authorizations" });
    await work.save();
    if (String(t.musicWork || "") !== String(work._id)) t.musicWork = work._id;
  }
  // songs dropped by an amendment no longer have a signed agreement behind them
  const current = app.tracks.map((t) => t.musicWork).filter(Boolean);
  const dropped = await MusicWork.find({ _id: { $nin: current }, album: app.album, artistUser: app.artistUser, agreementSigned: true }).select("_id").lean();
  const droppedIds = await notCoveredElsewhere(dropped.map((w) => w._id), app._id);
  if (droppedIds.length) {
    await MusicWork.updateMany(
      { _id: { $in: droppedIds } },
      { $set: { agreementSigned: false, directLicenseGranted: false, updatedByName: `Rights authorization ${app.passportNo} v${app.version}` },
        $push: { documents: { name: `Not in ${app.passportNo} version ${app.version}`, url: "", note: "Song removed by an amendment", addedAt: new Date() } } }
    );
  }
  if (note.length) addHistory(app, { actorType: "system", action: "BMI rights files need a look", detail: note.join(" ").slice(0, 2000) });
  await app.save();
};

// Every BMI rights file this record's signed agreements touched: its current
// songs, plus any song an unsigned amendment has since taken off the list
export const signedWorkIdsFor = async (app) => {
  const ids = new Map(app.tracks.map((t) => t.musicWork).filter(Boolean).map((id) => [String(id), id]));
  const flagged = await MusicWork.find({ album: app.album, artistUser: app.artistUser, agreementSigned: true }).select("_id").lean();
  for (const w of flagged) ids.set(String(w._id), w._id);
  return [...ids.values()];
};

// Of these BMI rights files, the ones no other signed authorization still covers
export const notCoveredElsewhere = async (workIds, exceptAppId) => {
  if (!workIds.length) return [];
  const others = await RightsApplication.find({ _id: { $ne: exceptAppId }, open: true, status: "executed", "tracks.musicWork": { $in: workIds } }).select("tracks.musicWork").lean();
  const covered = new Set(others.flatMap((o) => o.tracks.map((t) => String(t.musicWork))));
  return workIds.filter((id) => !covered.has(String(id)));
};

// ─── Changes after submission ───────────────────────────────────────────────

// Stops an unfinished signing round so the artist can edit
export const reopenForEditing = async (app, { actorType, actorName, reason = "" }) => {
  if (!["awaiting_signatures", "executed"].includes(app.status)) throw new RightsError("Nothing to reopen", 409);
  if (app.status === "awaiting_signatures") {
    await RightsSignature.updateMany(
      { application: app._id, version: app.version, status: { $in: ["pending", "viewed"] } },
      { status: "cancelled", $push: { events: { at: new Date(), action: "cancelled: reopened for editing" } } }
    );
  }
  const wasExecuted = app.status === "executed";
  // only from the state this page loaded: a last signature landing at the same moment can't be overwritten
  const claim = await RightsApplication.updateOne({ _id: app._id, status: app.status, version: app.version }, { $set: { status: "needs_changes" } });
  if (!claim.modifiedCount) throw new RightsError("This record just changed. Refresh it and try again.", 409);
  if (wasExecuted && !app.amendmentBase) {
    // the signed answers, so the amendment can be cancelled back to exactly them
    const o = app.toObject();
    app.amendmentBase = Object.fromEntries(AMENDMENT_FIELDS.map((k) => [k, o[k]]));
  }
  app.status = "needs_changes";
  if (reason) app.returnReason = str(reason, 2000);
  else if (wasExecuted) app.returnReason = `Amendment in progress. Your signed version ${app.version} stays in force until the changes are signed; you can cancel the amendment to go back to it.`;
  addHistory(app, {
    actorType, actorName,
    action: wasExecuted ? "Amendment started" : actorType === "admin" ? "Returned to the artist" : "Signing stopped to make changes",
    detail: reason || (wasExecuted ? `Version ${app.version} stays in force until the amendment is signed` : ""),
  });
  await app.save();
  return app;
};

const AMENDMENT_FIELDS = ["applicant", "holders", "tracks", "uses", "territory", "term", "limitations", "agencies",
  "explanationAcceptedAt", "accuracyConfirmedAt", "version", "agreementDocument", "submittedAt", "executedAt"];

/*
  Cancelling an amendment puts back exactly the signed version: its answers,
  its agreement and its status. Any request to sign the amendment is cancelled.
*/
export const cancelAmendment = async (app, { actorType, actorName }) => {
  const base = app.amendmentBase;
  if (!base) throw new RightsError("There is no amendment to cancel.", 409);
  if (!["needs_changes", "awaiting_signatures"].includes(app.status)) throw new RightsError("The amendment can't be cancelled while the record is " + app.status + ".", 409);
  const amended = app.version;
  const entry = { at: new Date(), actorType, actorName, action: "Amendment cancelled", detail: `Back to signed version ${base.version}${amended !== base.version ? ` (version ${amended} dropped)` : ""}` };
  // one write: the record is never "signed" while still holding the draft
  const restored = Object.fromEntries(AMENDMENT_FIELDS.map((k) => [k, base[k]]));
  const claim = await RightsApplication.updateOne(
    { _id: app._id, status: app.status, version: app.version },
    { $set: { ...restored, status: "executed", returnReason: "", amendmentBase: null }, $push: { history: entry } }
  );
  if (!claim.modifiedCount) throw new RightsError("This record just changed. Refresh it and try again.", 409);
  await RightsSignature.updateMany(
    { application: app._id, status: { $in: ["pending", "viewed"] } },
    { status: "cancelled", $push: { events: { at: new Date(), action: "cancelled: amendment cancelled" } } }
  );
  if (String(app.agreementDocument || "") !== String(base.agreementDocument || "")) {
    if (app.agreementDocument) await RightsDocument.updateOne({ _id: app.agreementDocument }, { superseded: true });
    if (base.agreementDocument) await RightsDocument.updateOne({ _id: base.agreementDocument }, { superseded: false });
  }
  // the response shows what was written
  const fresh = await RightsApplication.findById(app._id);
  app.set(fresh.toObject());
  return app;
};

/*
  Withdrawal: the authorization stops, every cleared use is blocked, and the
  album is held off the site and store until an admin reviews it. A withdrawal
  is a new event on the record; nothing signed is deleted.
*/
export const withdrawApplication = async (app, { actorName, reason }) => {
  if (app.status === "withdrawn") throw new RightsError("Already withdrawn", 409);
  if (app.status === "suspended") throw new RightsError("This authorization is suspended while HGC Radio resolves a rights question, so it can't be withdrawn now. Contact HGC Radio.", 409);
  // only from the state this page loaded: a last signature or a suspension
  // landing at the same moment can't be overwritten
  const claim = await RightsApplication.updateOne({ _id: app._id, status: app.status, version: app.version }, { $set: { status: "withdrawn", open: false } });
  if (!claim.modifiedCount) throw new RightsError("This record just changed. Refresh it and try again.", 409);
  await RightsSignature.updateMany(
    { application: app._id, status: { $in: ["pending", "viewed"] } },
    { status: "cancelled", $push: { events: { at: new Date(), action: "cancelled: withdrawn" } } }
  );
  const now = new Date();
  // withdrawn mid-amendment: the record keeps what was signed, not the unsigned draft
  const base = app.amendmentBase;
  if (base) {
    if (String(app.agreementDocument || "") !== String(base.agreementDocument || "")) {
      if (app.agreementDocument) await RightsDocument.updateOne({ _id: app.agreementDocument }, { superseded: true });
      if (base.agreementDocument) await RightsDocument.updateOne({ _id: base.agreementDocument }, { superseded: false });
    }
    for (const k of AMENDMENT_FIELDS) app[k] = base[k];
  }
  for (const t of app.tracks) {
    for (const c of t.clearance) {
      if (c.status === "cleared") Object.assign(c, { status: "blocked", note: "Authorization withdrawn", updatedAt: now, updatedByName: actorName });
    }
  }
  const hadExecuted = !!app.executedDocument;
  app.status = "withdrawn";
  app.open = false;
  app.amendmentBase = null;
  app.withdrawnAt = now;
  app.withdrawReason = str(reason, 2000);
  addHistory(app, { actorType: "artist", actorName, action: "Withdrawn", detail: app.withdrawReason });
  await app.save();
  await expireUnsentLetters(app._id, "Authorization withdrawn");
  if (hadExecuted) {
    await Album.updateOne({ _id: app.album }, { $set: { rightsHold: true } });
    // the BMI rights files must stop saying an agreement is in force
    const workIds = await notCoveredElsewhere(await signedWorkIdsFor(app), app._id);
    if (workIds.length) {
      await MusicWork.updateMany(
        { _id: { $in: workIds } },
        {
          $set: { agreementSigned: false, directLicenseGranted: false, updatedByName: `Rights authorization ${app.passportNo} withdrawn` },
          $push: { documents: { name: `Rights authorization ${app.passportNo} withdrawn ${now.toISOString().slice(0, 10)}`, url: "", note: app.withdrawReason || "Withdrawn by the artist", addedAt: now } },
        }
      );
    }
  }
  notifyAdmin({
    type: "rights_update",
    title: `Authorization withdrawn: ${app.albumTitle}`,
    message: `${app.applicant.legalName} withdrew ${app.passportNo}.${hadExecuted ? " The album is held off the site and store; stop on-air use in the DJ panel." : ""}${app.withdrawReason ? ` Reason: ${app.withdrawReason}` : ""}`,
    refId: app._id, refModel: "RightsApplication",
  });
  return app;
};

// Letters not yet sent that must not go out any more
export const expireUnsentLetters = async (appId, why, { olderThan = null } = {}) => {
  const q = { application: appId, status: "ready", ...(olderThan ? { version: { $lt: olderThan } } : {}) };
  await AgencySubmission.updateMany(q, { $set: { status: "expired" }, $push: { events: { status: "expired", note: why, byType: "system", at: new Date() } } });
};

// ─── Clearance ──────────────────────────────────────────────────────────────

/*
  A use becomes "cleared" for a track only when the agreement is executed and
  grants that use, and the admin names what the clearance rests on: the
  executed agreement, or an organization's written approval.
*/
export const setClearance = async (app, { trackId, use, status, evidence = "executed", submissionId = null, note = "", territory = "", term = "" }, adminName) => {
  if (!keysOf(USES).includes(use)) throw new RightsError("Unknown use");
  if (!["pending", "cleared", "blocked"].includes(status)) throw new RightsError("Unknown status");
  // during an amendment, clearances belong to the signed version still in force
  const base = app.amendmentBase;
  const inForce = base || app;
  const tracks = trackId === "all" ? inForce.tracks : inForce.tracks.filter((t) => String(t._id) === String(trackId));
  if (!tracks.length) throw new RightsError("Song not found", 404);

  const entry = { use, status, note: str(note, 2000), territory: str(territory, 200) || inForce.territory, term: str(term, 200) || inForce.term, updatedAt: new Date(), updatedByName: adminName, evidenceDocumentId: null, evidenceSubmissionId: null };
  if (status === "cleared") {
    const signedInForce = app.status === "executed" || (!!base && ["needs_changes", "awaiting_signatures"].includes(app.status));
    if (!signedInForce) throw new RightsError("Only a signed authorization can clear a use.", 409);
    if (!inForce.uses?.[use]) throw new RightsError(`The signed agreement does not grant "${USES[use]}".`, 409);
    if (evidence === "submission") {
      const sub = isId(submissionId) ? await AgencySubmission.findOne({ _id: submissionId, application: app._id }).lean() : null;
      if (!sub || sub.status !== "approved") throw new RightsError("Choose an organization response marked approved in writing.", 409);
      if (sub.version !== inForce.version) throw new RightsError("That approval is for another version of the agreement. It needs an approval of the version now signed.", 409);
      entry.evidenceSubmissionId = sub._id;
    } else {
      entry.evidenceDocumentId = app.executedDocument;
    }
  }
  const put = (t) => {
    t.clearance = t.clearance || [];
    const i = t.clearance.findIndex((c) => c.use === use);
    if (i >= 0) t.clearance[i] = entry;
    else t.clearance.push(entry);
  };
  for (const t of tracks) put(t);
  if (base) {
    app.markModified("amendmentBase");
    // the draft carries the same decision, so signing the amendment keeps it
    // (a song the amendment changes starts again from pending when it's signed)
    const ids = new Set(tracks.map((t) => String(t._id)));
    for (const t of app.tracks) if (ids.has(String(t._id))) put(t);
  }
  addHistory(app, {
    actorType: "admin", actorName: adminName,
    action: `${USES[use]}: ${status}`,
    detail: `${trackId === "all" ? "All songs" : `"${tracks[0].title}"`}${base ? ` (signed version ${base.version})` : ""}${entry.note ? ` — ${entry.note}` : ""}`,
  });
  // only onto the state this was read from: an amendment signed meanwhile must not get its old snapshot back
  app.$where = { status: app.status, version: app.version, amendmentBase: base ? { $ne: null } : null };
  try {
    await app.save();
  } catch (e) {
    if (["DocumentNotFoundError", "VersionError"].includes(e?.name)) throw new RightsError("This record just changed. Refresh it and try again.", 409);
    throw e;
  } finally {
    app.$where = undefined;
  }
  return app;
};

// Is every track of the album cleared for the store? (store gate)
export const storeClearanceFor = async (albumId) => {
  const app = await RightsApplication.findOne({ album: albumId, open: true }).lean();
  if (!app) return { hasRecord: false, cleared: false };
  // during an amendment the signed version (and its clearances) stays in force
  const inForce = app.status === "executed" || (!!app.executedDocument && ["needs_changes", "awaiting_signatures"].includes(app.status));
  // during an amendment, the signed version's songs and clearances, never the draft's
  const tracks = app.amendmentBase?.tracks || app.tracks;
  const cleared = inForce && tracks.length > 0 &&
    tracks.every((t) => (t.clearance || []).some((c) => c.use === "store" && c.status === "cleared"));
  return { hasRecord: true, cleared, signed: !!app.executedDocument, passportNo: app.passportNo, status: app.status };
};

// ─── Statements (accounting) ────────────────────────────────────────────────

/*
  An artist's money, month by month, computed from what already happened:
  album sales (what the buyer paid and the artist was credited), love-gift
  payouts (gross, service fee, net paid), completed withdrawals, and cash
  rewards delivered. Nothing is stored twice: these are the same records the
  rest of the site uses, so a statement can never disagree with a balance.
*/
export const artistStatement = async (artistId, { from, to }) => {
  const id = new mongoose.Types.ObjectId(String(artistId));
  const [albums, user] = await Promise.all([
    Album.find({ artist: id }).select("_id title").lean(),
    User.findById(id).select("name email balance totalEarnings totalWithdrawn").lean(),
  ]);
  if (!user) throw new RightsError("Artist not found", 404);
  const albumTitle = new Map(albums.map((a) => [String(a._id), a.title]));
  const range = { $gte: from, $lt: to };

  const sales = albums.length
    ? await User.aggregate([
        { $match: { "purchasedAlbums.album": { $in: albums.map((a) => a._id) } } },
        { $unwind: "$purchasedAlbums" },
        { $match: { "purchasedAlbums.album": { $in: albums.map((a) => a._id) }, "purchasedAlbums.purchasedAt": range } },
        { $project: { _id: 0, at: "$purchasedAlbums.purchasedAt", album: "$purchasedAlbums.album", amount: "$purchasedAlbums.amount", transactionId: "$purchasedAlbums.transactionId", buyerName: "$name" } },
        { $sort: { at: 1 } },
      ])
    : [];

  const [payouts, withdrawals, campaigns] = await Promise.all([
    ArtistPayout.find({ artist: id, status: "paid", paidAt: range }).select("grossAmount serviceFeePercent serviceFeeAmount amount paidAt note").lean(),
    WithdrawRequest.find({ user: id, status: "completed", completedAt: range }).select("amount completedAt").lean(),
    RewardCampaign.find({ "winners.user": id }).select("title winners").lean(),
  ]);
  const rewards = [];
  for (const c of campaigns) {
    for (const w of c.winners || []) {
      if (String(w.user) !== String(id) || w.status !== "delivered" || w.reward?.type !== "cash") continue;
      if (!w.deliveredAt || w.deliveredAt < from || w.deliveredAt >= to) continue;
      rewards.push({ at: w.deliveredAt, campaign: c.title, amount: Number(w.reward.amount || 0) });
    }
  }

  const lines = [
    ...sales.map((s) => ({ at: s.at, type: "sale", description: `Album sale: ${albumTitle.get(String(s.album)) || "album"}${s.buyerName ? ` (${s.buyerName})` : ""}`, gross: Number(s.amount || 0), fees: 0, net: Number(s.amount || 0), reference: s.transactionId || "" })),
    ...payouts.map((p) => ({ at: p.paidAt, type: "payout", description: `Love-gift payout${p.note ? `: ${p.note}` : ""}`, gross: Number(p.grossAmount || p.amount || 0), fees: Number(p.serviceFeeAmount || 0), net: Number(p.amount || 0), reference: String(p._id) })),
    ...rewards.map((r) => ({ at: r.at, type: "reward", description: `Reward: ${r.campaign}`, gross: r.amount, fees: 0, net: r.amount, reference: "" })),
    ...withdrawals.map((w) => ({ at: w.completedAt, type: "withdrawal", description: "Withdrawal paid out", gross: -Number(w.amount || 0), fees: 0, net: -Number(w.amount || 0), reference: String(w._id) })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));

  const sum = (type, k = "net") => lines.filter((l) => l.type === type).reduce((s, l) => s + l[k], 0);
  const round = (n) => Math.round(n * 100) / 100;
  return {
    artist: { _id: user._id, name: user.name, email: user.email },
    from, to,
    lines,
    totals: {
      salesGross: round(sum("sale", "gross")),
      salesCount: lines.filter((l) => l.type === "sale").length,
      payoutsGross: round(sum("payout", "gross")),
      payoutFees: round(sum("payout", "fees")),
      payoutsNet: round(sum("payout")),
      rewards: round(sum("reward")),
      withdrawn: round(-sum("withdrawal")),
    },
    // the running figures the rest of the site shows, for reconciliation
    account: { balance: round(user.balance || 0), totalEarnings: round(user.totalEarnings || 0), totalWithdrawn: round(user.totalWithdrawn || 0) },
  };
};

export const monthRange = (ym) => {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  const now = new Date();
  const y = m ? Number(m[1]) : now.getUTCFullYear();
  const mo = m ? Number(m[2]) - 1 : now.getUTCMonth();
  if (mo < 0 || mo > 11) throw new RightsError("Month must look like 2026-12");
  return { from: new Date(Date.UTC(y, mo, 1)), to: new Date(Date.UTC(y, mo + 1, 1)) };
};
