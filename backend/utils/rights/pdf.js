import PDFDocument from "pdfkit";
import { PDFDocument as PdfLibDocument } from "pdf-lib";
import crypto from "crypto";
import { HGC, HOLDER_ROLES, REQUEST_TYPES, RIGHTS_TYPES, USES } from "./constants.js";
import {
  AGREEMENT_TERMS,
  AGREEMENT_TITLE,
  LETTER_BODY,
  LETTER_CLOSING,
  NOT_GUARANTEED,
  agreementIntro,
  forwardingLine,
} from "./terms.js";
import { trackPassportNo } from "../../models/rights/rightsApplication.model.js";

/*
  The documents, as PDFs. Built on the server so the hash is taken of the exact
  bytes that are stored, signed and sent.
*/

export const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

const INK = "#1B2333";
const MUTED = "#4A5468";
const RULE = "#C5CBD6";

const fmtDateTime = (d) =>
  d
    ? new Date(d).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }) + " UTC"
    : "";
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" }) : "");

const roleList = (roles = []) => roles.map((r) => HOLDER_ROLES[r] || r).join(", ");
const addressLine = (a = {}) => [a.line1, a.line2, a.city, a.state, a.zip, a.country].filter(Boolean).join(", ");

// Collects a pdfkit document into one Buffer
const render = (build, info = {}) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 56, bottom: 64, left: 60, right: 60 },
      bufferPages: true,
      info: { Producer: HGC.shortName, Creator: HGC.shortName, ...info },
    });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try {
      build(doc);
      footer(doc, info.Footer || "");
      doc.end();
    } catch (e) {
      reject(e);
    }
  });

// "Page 2 of 4" + the record number at the foot of every page
const footer = (doc, left) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing in the margin must not open a new page
    const y = doc.page.height - 40;
    doc.font("Helvetica").fontSize(8).fillColor(MUTED);
    doc.text(left, 60, y, { width: 300, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, doc.page.width - 260, y, {
      width: 200,
      align: "right",
      lineBreak: false,
    });
    doc.page.margins.bottom = bottom;
  }
};

const ensureSpace = (doc, needed) => {
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
};

const contentWidth = (doc) => doc.page.width - doc.page.margins.left - doc.page.margins.right;

const h1 = (doc, text) => {
  doc.font("Helvetica-Bold").fontSize(16).fillColor(INK).text(text, { characterSpacing: 0.6 });
};

const h2 = (doc, text) => {
  ensureSpace(doc, 60);
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(10.5).fillColor(INK).text(text.toUpperCase(), { characterSpacing: 0.8 });
  const y = doc.y + 2;
  doc.moveTo(doc.page.margins.left, y).lineTo(doc.page.width - doc.page.margins.right, y).lineWidth(0.5).strokeColor(RULE).stroke();
  doc.moveDown(0.5);
};

const para = (doc, text, opts = {}) => {
  doc.font(opts.font || "Times-Roman").fontSize(opts.size || 10.5).fillColor(opts.color || INK);
  doc.text(text, { align: "left", lineGap: 1.5, ...opts });
  doc.moveDown(0.35);
};

// "Label:  value" rows with a fixed label column
const kv = (doc, rows, labelWidth = 150) => {
  const left = doc.page.margins.left;
  const valueWidth = contentWidth(doc) - labelWidth;
  for (const [label, value] of rows) {
    if (value === undefined || value === null || value === "") continue;
    // the row is as tall as the taller of its label and its value
    doc.font("Helvetica-Bold").fontSize(9);
    const labelH = doc.heightOfString(label, { width: labelWidth - 8 }) + 1;
    doc.font("Times-Roman").fontSize(10.5);
    const h = Math.max(doc.heightOfString(String(value), { width: valueWidth }), labelH, 12);
    ensureSpace(doc, h + 4);
    const y = doc.y;
    doc.font("Helvetica-Bold").fontSize(9).fillColor(MUTED).text(label, left, y + 1, { width: labelWidth - 8 });
    doc.font("Times-Roman").fontSize(10.5).fillColor(INK).text(String(value), left + labelWidth, y, { width: valueWidth });
    doc.x = left;
    doc.y = Math.max(doc.y, y + h) + 3;
  }
};

const holderById = (app) => {
  const map = new Map();
  for (const h of app.holders || []) map.set(String(h._id), h);
  return map;
};

const usesRows = (app) =>
  Object.entries(USES).map(([key, label]) => [label, app.uses?.[key] ? "Granted" : "Not granted"]);

// Song schedule: every track, its number, ISRC, and who holds what
const songSchedule = (doc, app, { onlyTypes = null } = {}) => {
  const holders = holderById(app);
  for (const t of app.tracks || []) {
    ensureSpace(doc, 70);
    doc.font("Helvetica-Bold").fontSize(10).fillColor(INK)
      .text(`${String(t.trackNo).padStart(2, "0")} · ${t.title}`, { continued: false });
    const meta = [trackPassportNo(app.passportNo, t.trackNo), t.isrc ? `ISRC ${t.isrc}` : "ISRC not provided"];
    if (t.producers?.length) meta.push(`Producer(s): ${t.producers.join(", ")}`);
    if (t.musicians?.length) meta.push(`Musician(s): ${t.musicians.join(", ")}`);
    doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(meta.join("   ·   "));
    const rights = (t.rights || []).filter((r) => !onlyTypes || onlyTypes.includes(r.rightsType));
    if (!rights.length) {
      doc.font("Times-Italic").fontSize(10).fillColor(INK).text(onlyTypes ? "No rights of this kind listed." : "No rights holders listed.", { indent: 14 });
    }
    for (const r of rights) {
      const h = holders.get(String(r.holderId));
      doc.font("Times-Roman").fontSize(10).fillColor(INK)
        .text(`${RIGHTS_TYPES[r.rightsType] || r.rightsType}: ${h?.legalName || "Unknown"} — ${Number(r.share ?? 0)}%${h?.pro ? ` (${h.pro}${h.memberNumber ? ` #${h.memberNumber}` : ""})` : ""}`, { indent: 14 });
    }
    doc.moveDown(0.5);
  }
};

const holderList = (doc, app) => {
  for (const h of app.holders || []) {
    ensureSpace(doc, 50);
    doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(`${h.legalName}${h.isApplicant ? " (applicant)" : ""}`);
    const lines = [
      roleList(h.roles),
      h.entityType === "company" ? "Company" : "",
      h.email,
      h.pro ? `Organization: ${h.pro}${h.memberNumber ? `, member #${h.memberNumber}` : ""}` : "",
      h.publisherAccount ? `Publisher account: ${h.publisherAccount}` : "",
      h.authorityNote ? `Authority: ${h.authorityNote}` : "",
    ].filter(Boolean);
    doc.font("Times-Roman").fontSize(10).fillColor(INK).text(lines.join("\n"), { indent: 14, lineGap: 1 });
    doc.moveDown(0.4);
  }
};

const signatureBlock = (doc, sig, executed) => {
  ensureSpace(doc, 120);
  const left = doc.page.margins.left;
  const top = doc.y;
  const width = contentWidth(doc);
  doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(sig.name, left + 12, top + 10, { width: width - 24 });
  doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(sig.scope || "", { width: width - 24 });
  doc.moveDown(0.4);
  if (executed && sig.status === "signed") {
    if (sig.signatureType === "drawn" && sig.signatureImage?.startsWith("data:image/png;base64,")) {
      try {
        const img = Buffer.from(sig.signatureImage.split(",")[1], "base64");
        doc.image(img, left + 12, doc.y, { fit: [200, 48] });
        doc.y += 50;
      } catch {
        doc.font("Times-Italic").fontSize(20).fillColor(INK).text(sig.signedName, left + 12);
      }
    } else {
      doc.font("Times-Italic").fontSize(20).fillColor(INK).text(sig.signedName, left + 12);
    }
    doc.font("Times-Roman").fontSize(9.5).fillColor(INK)
      .text(`Signed electronically by ${sig.signedName} on ${fmtDateTime(sig.signedAt)} · ${sig.email}`, left + 12, doc.y + 2, { width: width - 24 });
  } else {
    doc.moveDown(1.6);
    doc.moveTo(left + 12, doc.y).lineTo(left + 252, doc.y).lineWidth(0.5).strokeColor(INK).stroke();
    doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text("Signature (collected electronically)", left + 12, doc.y + 3);
  }
  const bottom = doc.y + 10;
  doc.rect(left, top, width, bottom - top).lineWidth(0.5).strokeColor(RULE).stroke();
  doc.x = left;
  doc.y = bottom + 8;
};

const certificatePage = (doc, app, signatures, agreementHash) => {
  doc.addPage();
  h1(doc, "SIGNATURE CERTIFICATE");
  doc.moveDown(0.3);
  para(doc, `Record ${app.passportNo} · Agreement version ${app.version}`, { font: "Helvetica", size: 9, color: MUTED });
  kv(doc, [
    ["Agreement fingerprint", `SHA-256 ${agreementHash}`],
    ["Executed", fmtDateTime(app.executedAt || new Date())],
    ["Recipient of permission", `${HGC.legalName}, operating as ${HGC.operatingName}. HGC Radio did not sign on any rights holder's behalf.`],
  ]);
  for (const s of signatures) {
    h2(doc, s.name);
    kv(doc, [
      ["Signed for", s.scope],
      ["Email", s.email],
      ["How", s.isApplicant ? "In the artist's own logged-in HGC Radio account" : "Through a single-use link emailed to the signer"],
      ["Email confirmed", s.emailVerifiedAt ? `One-time code confirmed ${fmtDateTime(s.emailVerifiedAt)}` : "Not recorded"],
      ["Consent to e-records", fmtDateTime(s.consentAt)],
      ["Signature", s.signatureType === "drawn" ? `Drawn; name given: ${s.signedName}` : `Typed: ${s.signedName}`],
      ["Signed at", fmtDateTime(s.signedAt)],
      ["IP address", s.ip || "Not recorded"],
      ["Device", s.userAgent || "Not recorded"],
      ["Document signed", `Version ${s.version}, SHA-256 ${s.documentHash}`],
    ]);
  }
  doc.moveDown(0.5);
  para(doc, "Any change to the agreement after signing changes its fingerprint, so a later alteration is detectable. This certificate is part of the executed agreement.", { font: "Helvetica", size: 8.5, color: MUTED });
};

/*
  The agreement with its song schedule. Without `signatures` it is the version
  sent out for signature; with them (and `agreementHash`) it is the executed
  copy, ending in the signature certificate.
*/
export const renderAgreement = (app, { signatures = null, agreementHash = "", generatedAt = new Date() } = {}) => {
  const executed = Array.isArray(signatures);
  return render(
    (doc) => {
      h1(doc, AGREEMENT_TITLE);
      para(doc, `${HGC.operatingName} · ${HGC.website}`, { font: "Helvetica", size: 9, color: MUTED });
      kv(doc, [
        ["Rights Passport", app.passportNo],
        ["Version", `${app.version}${executed ? " (executed)" : ""}`],
        ["Prepared", fmtDate(generatedAt)],
      ]);
      doc.moveDown(0.3);
      para(doc, agreementIntro(app.applicant?.legalName));

      h2(doc, "Applicant");
      const a = app.applicant || {};
      kv(doc, [
        ["Legal name", a.legalName],
        ["Artist / stage name", a.stageName],
        ["Company or label", a.company],
        ["Email", a.email],
        ["Phone", a.phone],
        ["Mailing address", addressLine(a.address)],
        ["Roles", roleList(a.roles)],
        ["Organization", a.pro ? `${a.pro}${a.memberNumber ? `, member #${a.memberNumber}` : ""}` : "Not affiliated / not given"],
        ["Authorized representative", a.repName ? `${a.repName}${a.repTitle ? `, ${a.repTitle}` : ""}${a.repEmail ? ` (${a.repEmail})` : ""}` : ""],
      ]);

      h2(doc, "Music covered (song schedule)");
      kv(doc, [
        ["Album", `${app.albumTitle}${app.releaseYear ? ` (${app.releaseYear})` : ""}`],
        ["Artist as credited", app.albumArtist],
        ["Genre / language", [app.genre, app.primaryLanguage].filter(Boolean).join(" · ")],
      ]);
      doc.moveDown(0.3);
      songSchedule(doc, app);

      h2(doc, "Rights holders");
      holderList(doc, app);

      h2(doc, "Permissions");
      kv(doc, [...usesRows(app), ["Territory", app.territory], ["Term", app.term], ["Exclusivity", "Non-exclusive"], ["Limitations", app.limitations]], 260);

      for (const section of AGREEMENT_TERMS) {
        h2(doc, section.heading);
        for (const p of section.paragraphs) para(doc, p);
      }
      para(doc, NOT_GUARANTEED, { font: "Times-Italic" });

      h2(doc, "Signatures");
      para(doc, "Each person below signs only for the rights shown against their name.", { font: "Helvetica", size: 9, color: MUTED });
      const sigs = executed ? signatures : requiredSigners(app).map((s) => ({ ...s, status: "pending" }));
      for (const s of sigs) signatureBlock(doc, s, executed);

      if (executed) certificatePage(doc, app, signatures, agreementHash);
    },
    { Title: `${AGREEMENT_TITLE} ${app.passportNo}`, Footer: `${HGC.shortName} · ${app.passportNo} · v${app.version}${executed ? " · executed" : ""}` }
  );
};

/*
  Who must sign: everyone who holds a right on at least one track, plus the
  applicant (whose signature also covers the accuracy of the application).
  A credit alone (producer, musician) does not put someone here.
*/
export const requiredSigners = (app) => {
  const out = [];
  for (const h of app.holders || []) {
    const held = [];
    for (const t of app.tracks || []) {
      for (const r of t.rights || []) {
        if (String(r.holderId) === String(h._id)) held.push(`${RIGHTS_TYPES[r.rightsType]} ${r.share}% of "${t.title}"`);
      }
    }
    if (!held.length && !h.isApplicant) continue;
    const scope = held.length
      ? `Signs for: ${held.join("; ")}`
      : "Signs as the applicant, for the accuracy of this application; holds no rights listed";
    out.push({ holderId: h._id, name: h.legalName, email: h.email, isApplicant: !!h.isApplicant, scope });
  }
  return out;
};

// Which kinds of right an organization deals with, for its letter's schedule
const typesForAgency = (agency) => {
  if (!agency) return null;
  if (agency.category === "sound_recording") return ["master"];
  if (agency.category === "composition_performance" || agency.category === "mechanical") return ["composition", "publishing"];
  return null;
};

/*
  One organization's letter, in the artist's voice. When HGC Radio is the one
  sending it, the first line says so: it is forwarded, never sent as if from
  the artist's own mailbox.
*/
export const renderAgencyLetter = (app, selection, agency, { executedHash = "", sentBy = "artist", contactEmail = "", forwardedBy = "", generatedAt = new Date() } = {}) =>
  render(
    (doc) => {
      const a = app.applicant || {};
      const agencyName = agency?.name || selection.agencyName || "the organization";
      doc.font("Helvetica-Bold").fontSize(12).fillColor(INK).text(a.legalName || "");
      const contact = [a.stageName ? `Professional name: ${a.stageName}` : "", a.company, a.email, a.phone, addressLine(a.address)].filter(Boolean);
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(contact.join("\n"));
      doc.moveDown(1);

      if (sentBy === "hgc") {
        doc.rect(doc.page.margins.left, doc.y, contentWidth(doc), 34).fillColor("#F2F5FA").fill();
        doc.font("Helvetica-Bold").fontSize(9.5).fillColor(INK)
          .text(forwardingLine(a.legalName), doc.page.margins.left + 10, doc.y + 8, { width: contentWidth(doc) - 20 });
        doc.x = doc.page.margins.left;
        doc.moveDown(1.2);
      }

      kv(doc, [
        ["Date", fmtDate(generatedAt)],
        ["To", [agencyName, agency?.department, agency?.mailingAddress].filter(Boolean).join("\n")],
        ["Subject", `${REQUEST_TYPES[selection.requestType] || "Notice"}: "${app.albumTitle}" (${app.passportNo})`],
      ], 90);
      doc.moveDown(0.5);

      para(doc, `To ${agencyName}:`);
      para(doc, LETTER_BODY[selection.requestType]?.(agencyName) || LETTER_BODY.notice(agencyName));
      para(doc, "This authorization applies only to the rights I own, control or am legally authorized to grant. It does not transfer ownership of any composition, publishing right or sound recording to HGC Radio.");

      h2(doc, "Membership");
      kv(doc, [
        ["Member name", selection.memberName || a.legalName],
        ["Member number", selection.memberNumber || "Not provided"],
        ["Publisher account", selection.publisherAccount],
        ["Titles administered", selection.titlesAdministered],
        ["Authority", selection.authorityNote],
      ]);

      h2(doc, "Music identified");
      kv(doc, [
        ["Album", `${app.albumTitle}${app.releaseYear ? ` (${app.releaseYear})` : ""}`],
        ["Artist as credited", app.albumArtist],
      ]);
      doc.moveDown(0.3);
      songSchedule(doc, app, { onlyTypes: typesForAgency(agency) });

      h2(doc, "Permission granted to HGC Radio");
      kv(doc, [...usesRows(app).filter(([, v]) => v === "Granted"), ["Territory", app.territory], ["Term", app.term], ["Exclusivity", "Non-exclusive"], ["Limitations", app.limitations]], 260);

      h2(doc, "Enclosed");
      para(doc, `The executed ${AGREEMENT_TITLE.toLowerCase()}, ${app.passportNo} version ${app.version}${executedHash ? `, SHA-256 ${executedHash}` : ""}, with its signature certificate.`);

      h2(doc, "HGC Radio");
      kv(doc, [
        ["Legal entity", HGC.legalName],
        ["Operating name", HGC.operatingName],
        ["Website", HGC.website],
        ["Records contact", contactEmail],
        ...(sentBy === "hgc" ? [["Forwarded by", forwardedBy]] : []),
      ]);

      doc.moveDown(0.6);
      para(doc, LETTER_CLOSING);
      doc.moveDown(0.6);
      para(doc, "Sincerely,");
      doc.font("Times-Italic").fontSize(16).fillColor(INK).text(a.legalName || "");
      para(doc, "Signed electronically; see the enclosed agreement and signature certificate.", { font: "Helvetica", size: 8.5, color: MUTED });
    },
    { Title: `Letter to ${agency?.name || selection.agencyName} ${app.passportNo}`, Footer: `${app.passportNo} · ${agency?.name || selection.agencyName}` }
  );

// Joins PDFs into one, in order (letter first, then the executed agreement)
export const mergePdfs = async (buffers) => {
  const out = await PdfLibDocument.create();
  for (const buf of buffers) {
    const src = await PdfLibDocument.load(buf);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return Buffer.from(await out.save());
};
