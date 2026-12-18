/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Badge, Card, Field, btn, inputAuto, inputCls } from "@/components/rights/ui";
import {
  ACCEPT_UPLOAD,
  ADMIN_API,
  APPLICATION_STATUSES,
  Agency,
  DELIVERY,
  DOC_KINDS,
  HOLDER_ROLES,
  REQUEST_TYPES,
  RIGHTS_TYPES,
  RightsRecord,
  SUBMISSION_METHODS,
  SUBMISSION_STATUSES,
  Submission,
  USES,
  USE_KEYS,
  USE_SHORT,
  UseKey,
  api,
  downloadDoc,
  fail,
  fileSize,
  fmtDate,
  fmtDay,
  ok,
  readFileForUpload,
} from "@/utils/rights";

type Detail = RightsRecord & {
  artist?: { name: string; email: string; username?: string } | null;
  album?: { title: string; approvalStatus: string; rightsHold?: boolean } | null;
};

export default function RecordDetail({ id, token, onClose }: { id: string; token?: string; onClose: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [busy, setBusy] = useState("");
  const [allAgencies, setAllAgencies] = useState<Agency[]>([]);
  const [reasonFor, setReasonFor] = useState<"" | "return" | "suspend">("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [links, setLinks] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const rec = await api<Detail>(`${ADMIN_API}/${id}`, token);
      setD(rec);
      setNote(rec.application.adminNote || "");
    } catch (e: any) {
      fail(e.message);
    }
  }, [id, token]);

  useEffect(() => {
    load();
    api<{ agencies: Agency[] }>(`${ADMIN_API}/agencies`, token).then((r) => setAllAgencies(r.agencies)).catch(() => {});
  }, [load, token]);

  const run = async (key: string, fn: () => Promise<any>, msg?: string) => {
    setBusy(key);
    try {
      const res = await fn();
      if (res?.application) setD(res);
      if (msg) ok(msg);
      return res;
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy("");
    }
  };

  if (!d) return <p className="text-gray-400 text-sm">Loading…</p>;
  const app = d.application;
  const post = (path: string, body?: any, method = "POST") => api(`${ADMIN_API}/${id}${path}`, token, { method, body });
  const download = (docId: string, filename: string) => run(`doc-${docId}`, () => downloadDoc(`${ADMIN_API}/${id}/documents/${docId}`, token, filename));
  const holderName = (hid: string) => app.holders.find((h) => String(h._id) === String(hid))?.legalName || "?";
  const current = d.signatures.filter((s) => s.version === app.version && s.status !== "cancelled");
  // everyone signed but the signed copy wasn't made, or a follow-up step failed since the last run
  const actions = (app.history || []).map((h) => h.action);
  const followUpFailed = actions.lastIndexOf("Follow-up step failed") > actions.lastIndexOf("Finish signing run");
  const canFinish =
    (app.status === "awaiting_signatures" && current.length > 0 && current.every((s) => s.status === "signed")) ||
    (app.status === "executed" && followUpFailed) ||
    // the signed copy is missing, or is an earlier version's
    (app.status === "executed" && !d.documents.some((x) => x.kind === "executed" && x.version === app.version && !x.superseded));
  // during an amendment the signed version's letters are still current
  const subs = d.submissions.filter((s) => s.version === app.version || s.version === app.amendmentOf);
  const olderSubs = d.submissions.filter((s) => s.version !== app.version && s.version !== app.amendmentOf);
  const agencyById = new Map([...allAgencies, ...d.agencies].map((a) => [String(a._id), a]));

  const confirmReason = () => {
    if (reasonFor === "return") return run("return", () => post("/return", { reason }), "Returned to the artist").then((r) => r && setReasonFor(""));
    if (reasonFor === "suspend") return run("suspend", () => post("/suspend", { reason }), "Suspended; the album is held").then((r) => r && setReasonFor(""));
  };

  return (
    <div className="text-white space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <button className="text-sm text-gray-400 hover:text-white mb-2" onClick={onClose}>← All records</button>
          <h2 className="text-2xl font-semibold">{app.albumTitle}</h2>
          <p className="text-sm text-gray-400">
            {app.passportNo} · version {app.version} · {app.applicant.legalName}
            {d.artist && ` · account ${d.artist.name} (${d.artist.email})`}
          </p>
          <div className="flex gap-2 mt-2 flex-wrap items-center">
            <Badge status={app.status} label={APPLICATION_STATUSES[app.status]} />
            {d.album && <span className="text-xs text-gray-400">Album {d.album.approvalStatus}{d.album.rightsHold ? " · held off the site and store" : ""}</span>}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          {canFinish && <button className={btn.primary} disabled={!!busy} onClick={() => run("finish", () => post("/finish"), "Done")}>Finish signing</button>}
          {app.status === "awaiting_signatures" && <button className={btn.ghost} onClick={() => { setReason(""); setReasonFor("return"); }}>Return to artist</button>}
          {app.amendmentOf && ["needs_changes", "awaiting_signatures"].includes(app.status) && (
            <button className={btn.ghost} disabled={!!busy} onClick={() => window.confirm(`Cancel the amendment and go back to signed version ${app.amendmentOf}? Any signatures on the amendment are dropped.`) && run("cancel-amend", () => post("/cancel-amendment"), "Back to the signed version")}>Cancel amendment</button>
          )}
          {!["suspended", "withdrawn"].includes(app.status) && <button className={btn.danger} onClick={() => { setReason(""); setReasonFor("suspend"); }}>Suspend (dispute)</button>}
          {app.status === "suspended" && <button className={btn.primary} disabled={!!busy} onClick={() => run("reinstate", () => post("/reinstate", {}), "Reinstated; set clearances again as needed")}>Reinstate</button>}
          {app.status === "withdrawn" && d.album?.rightsHold && (
            <button className={btn.ghost} disabled={!!busy} onClick={() => run("hold", () => api(`${ADMIN_API}/albums/${app.album}/release-hold`, token, { method: "POST" }), "Album back on the site").then(load)}>
              Put the album back on the site
            </button>
          )}
        </div>
      </div>

      {reasonFor && (
        <Card className={reasonFor === "suspend" ? "border-red-400/30" : ""}>
          <p className="text-sm font-medium mb-2">{reasonFor === "suspend" ? "Suspend this authorization" : "Return it to the artist"}</p>
          <p className="text-xs text-gray-400 mb-3">
            {reasonFor === "suspend"
              ? "Every cleared use is blocked, the album comes off the site and store, open signing links stop, and the BMI rights files are marked disputed. Stop on-air use in the DJ panel too. The artist is told the reason."
              : "Open signing links stop working. The artist sees your reason, fixes it and submits again; everyone signs the new version."}
          </p>
          <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shown to the artist)" maxLength={2000} />
          <div className="flex gap-2 mt-3">
            <button className={reasonFor === "suspend" ? btn.danger : btn.primary} disabled={!reason.trim() || !!busy} onClick={confirmReason}>
              {reasonFor === "suspend" ? "Suspend" : "Return to artist"}
            </button>
            <button className={btn.ghost} onClick={() => setReasonFor("")}>Cancel</button>
          </div>
        </Card>
      )}

      {app.status === "suspended" && app.suspendedReason && <p className="text-sm text-red-300">Suspended: {app.suspendedReason}</p>}
      {app.status === "withdrawn" && <p className="text-sm text-gray-300">Withdrawn {fmtDay(app.withdrawnAt)}{app.withdrawReason ? `: ${app.withdrawReason}` : ""}.</p>}
      {app.status === "needs_changes" && app.returnReason && <p className="text-sm text-orange-300">With the artist: {app.returnReason}</p>}
      {(app.status === "draft" || app.status === "needs_changes") && d.validation.errors.length > 0 && (
        <p className="text-xs text-gray-400">Still to complete: {d.validation.errors.join(" · ")}</p>
      )}

      {/* signatures */}
      <Card title={`Signatures (version ${app.version})`}>
        {current.length === 0 ? (
          <p className="text-sm text-gray-400">Not submitted for signature yet.</p>
        ) : (
          <div className="divide-y divide-white/10">
            {current.map((s) => {
              const open = s.status === "pending" || s.status === "viewed";
              return (
                <div key={s._id} className="py-3 text-sm">
                  <div className="flex items-center gap-3 flex-wrap">
                    <p className="font-medium flex-1 min-w-[160px]">{s.name}{s.isApplicant ? " (applicant)" : ""} <span className="text-xs text-gray-400 font-normal">{s.email}</span></p>
                    <Badge status={s.status} label={s.status} />
                    {!s.isApplicant && open && app.status === "awaiting_signatures" && (
                      <button
                        className={btn.small}
                        disabled={busy === `link-${s._id}`}
                        onClick={() => run(`link-${s._id}`, async () => {
                          const r = await post(`/signers/${s._id}/link`);
                          setLinks((l) => ({ ...l, [s._id]: r.link }));
                          if (!r.delivered) fail("Email failed: copy the link and send it another way.");
                          else ok("New link emailed");
                          load();
                        })}
                      >
                        New link
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">{s.scope}</p>
                  <p className="text-[11px] text-gray-500 mt-1">
                    {s.inviteSentAt && `Invited ${fmtDate(s.inviteSentAt)}${s.inviteCount && s.inviteCount > 1 ? ` (${s.inviteCount}×)` : ""}${s.inviteDelivered === false ? " — email failed" : ""} · `}
                    {s.viewedAt && `opened ${fmtDate(s.viewedAt)} · `}
                    {s.emailVerifiedAt && `email confirmed ${fmtDate(s.emailVerifiedAt)} · `}
                    {s.signedAt && `signed ${fmtDate(s.signedAt)} (${s.signatureType}: "${s.signedName}") · IP ${s.ip || "—"} · ${s.userAgent?.slice(0, 80) || ""}`}
                    {s.declinedAt && `declined ${fmtDate(s.declinedAt)}: ${s.declineReason || "no reason"}`}
                  </p>
                  {links[s._id] && <input className={`${inputCls} text-xs mt-2`} readOnly value={links[s._id]} onFocus={(e) => e.target.select()} />}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* organizations */}
      <Card
        title="Organizations"
        action={app.status === "executed" ? <AddAgency agencies={allAgencies} existing={app.agencies.map((a) => String(a.agency))} onAdd={(agencyId, requestType) => run("pkg", () => post("/packages", { agencyId, requestType }), "Letter prepared")} busy={busy === "pkg"} /> : null}
      >
        {app.agencies.length === 0 && <p className="text-sm text-gray-400">The artist chose none.</p>}
        {app.agencies.length > 0 && subs.length === 0 && (
          <p className="text-sm text-gray-400 mb-2">
            Chosen: {app.agencies.map((a) => `${a.agencyName} (${DELIVERY[a.delivery]})`).join(", ")}. Letters are made when everyone has signed.
          </p>
        )}
        <div className="space-y-3">
          {subs.map((s) => (
            <AdminSubmission
              key={s._id}
              s={s}
              agency={agencyById.get(String(s.agency))}
              docs={d.documents}
              busy={busy}
              onDownload={download}
              onSent={(body) => run(`sent-${s._id}`, () => post(`/submissions/${s._id}/sent`, body, "PATCH"), "Recorded as sent")}
              onEvent={(body) => run(`ev-${s._id}`, () => post(`/submissions/${s._id}/events`, body), "Recorded")}
              onUpload={async (file, kind) => {
                const up = await readFileForUpload(file);
                const r = await post("/documents", { ...up, kind, submissionId: s._id });
                await load();
                return r.document._id as string;
              }}
              onRebuild={() => run(`pkg-${s._id}`, () => post("/packages", { agencyId: s.agency }), "Letter rebuilt")}
            />
          ))}
        </div>
        {olderSubs.length > 0 && (
          <p className="text-[11px] text-gray-500 mt-3">Earlier versions: {olderSubs.map((s) => `${s.agencyName} v${s.version} — ${SUBMISSION_STATUSES[s.status]}`).join(" · ")}</p>
        )}
      </Card>

      {/* clearance */}
      <Clearance d={d} busy={busy} onSet={(body) => run("clear", () => post("/clearance", body), "Updated")} />

      {/* holders and songs */}
      <Card title="Rights holders and songs">
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-2 text-sm">
            {app.holders.map((h) => (
              <div key={h._id}>
                <p className="text-white">{h.legalName}{h.isApplicant ? " (applicant)" : ""} <span className="text-xs text-gray-400">{h.entityType === "company" ? "company" : ""}</span></p>
                <p className="text-xs text-gray-400">
                  {[h.roles.map((r) => HOLDER_ROLES[r] || r).join(", "), h.email, h.phone, h.pro && `${h.pro}${h.memberNumber ? ` #${h.memberNumber}` : ""}`, h.publisherAccount].filter(Boolean).join(" · ")}
                </p>
                {h.authorityNote && <p className="text-xs text-gray-300">Authority: {h.authorityNote}</p>}
                {!!h.authorityDocumentIds?.length && <p className="text-[11px] text-gray-500">{h.authorityDocumentIds.length} document(s) attached</p>}
              </div>
            ))}
          </div>
          <div className="space-y-2 text-sm">
            {app.tracks.map((t) => (
              <div key={t._id}>
                <p className="text-white">{t.trackNo}. {t.title} <span className="text-[11px] text-gray-500">{t.passportNo}{t.isrc ? ` · ${t.isrc}` : ""}{t.source === "airplay" ? " · from airplay" : ""}</span></p>
                <p className="text-xs text-gray-400">{t.rights.map((r) => `${holderName(r.holderId)}: ${RIGHTS_TYPES[r.rightsType]} ${r.share}%`).join(" · ")}</p>
                {(t.producers.length > 0 || t.musicians.length > 0) && <p className="text-[11px] text-gray-500">Credits: {[...t.producers.map((p) => `${p} (producer)`), ...t.musicians].join(", ")}</p>}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 text-xs text-gray-400 space-y-1">
          <p>Applicant: {[app.applicant.legalName, app.applicant.stageName && `"${app.applicant.stageName}"`, app.applicant.company, app.applicant.email, app.applicant.phone].filter(Boolean).join(" · ")}</p>
          <p>Address: {Object.values(app.applicant.address || {}).filter(Boolean).join(", ") || "—"}</p>
          {app.applicant.repName && <p>Representative: {app.applicant.repName}{app.applicant.repTitle ? `, ${app.applicant.repTitle}` : ""} {app.applicant.repEmail}</p>}
          <p>Grants: {USE_KEYS.filter((k) => app.uses[k]).map((k) => USES[k]).join("; ") || "nothing"} · {app.territory} · {app.term}</p>
          {app.limitations && <p>Limits: {app.limitations}</p>}
        </div>
      </Card>

      {/* documents */}
      <Documents d={d} busy={busy} onDownload={download} onUpload={async (file, kind, docNote) => {
        await run("upload", async () => {
          const up = await readFileForUpload(file);
          await post("/documents", { ...up, kind, note: docNote });
          await load();
        }, "Attached");
      }} />

      <Card title="Internal note" action={<button className={btn.small} disabled={busy === "note" || note === (app.adminNote || "")} onClick={() => run("note", () => post("/note", { adminNote: note }, "PATCH"), "Saved")}>Save</button>}>
        <textarea className={`${inputCls} min-h-[80px]`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Only admins see this." maxLength={4000} />
      </Card>

      <Card title="Audit history">
        <ul className="space-y-1.5 text-xs">
          {[...app.history].reverse().map((h, i) => (
            <li key={i} className="text-gray-300">
              <span className="text-gray-500">{fmtDate(h.at)}</span> · <span className="text-gray-400">{h.actorType}</span> {h.actorName ? `${h.actorName}: ` : ""}{h.action}{h.detail ? ` — ${h.detail}` : ""}{h.ip ? ` · IP ${h.ip}` : ""}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* ───────────── one organization's correspondence ───────────── */

function AdminSubmission({
  s,
  agency,
  docs,
  busy,
  onDownload,
  onSent,
  onEvent,
  onUpload,
  onRebuild,
}: {
  s: Submission;
  agency?: Agency;
  docs: RightsRecord["documents"];
  busy: string;
  onDownload: (id: string, name: string) => void;
  // resolve to the server's answer, or undefined when it refused (the form then stays open)
  onSent: (b: any) => Promise<any>;
  onEvent: (b: any) => Promise<any>;
  onUpload: (file: File, kind: string) => Promise<string>;
  onRebuild: () => void;
}) {
  const [mode, setMode] = useState<"" | "sent" | "event">("");
  const [method, setMethod] = useState(agency?.submissionMethod && agency.submissionMethod !== "unknown" ? agency.submissionMethod : "email");
  const [recipient, setRecipient] = useState(agency?.email || agency?.portalUrl || agency?.mailingAddress || "");
  const [sentAt, setSentAt] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [copiedTo, setCopiedTo] = useState("");
  const [status, setStatus] = useState("acknowledged");
  const [evNote, setEvNote] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [docId, setDocId] = useState("");
  const [uploading, setUploading] = useState(false);
  const subDocs = docs.filter((x) => String(x.submission) === String(s._id) && !["agency_letter", "agency_package"].includes(x.kind));
  const docName = (id?: string | null) => docs.find((x) => String(x._id) === String(id))?.filename;

  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      setDocId(await onUpload(file, status === "delivery_confirmed" ? "delivery_evidence" : "agency_response"));
    } catch (e: any) {
      fail(e.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="border border-white/10 bg-white/[0.03] p-3 text-sm">
      <div className="flex items-center gap-3 flex-wrap">
        <p className="font-medium flex-1 min-w-[160px]">{s.agencyName}</p>
        <span className="text-xs text-gray-400">{REQUEST_TYPES[s.requestType]} · {s.sentBy === "hgc" ? "HGC Radio sends" : "artist sends"}</span>
        <Badge status={s.status} label={SUBMISSION_STATUSES[s.status]} />
      </div>
      <div className="flex gap-2 flex-wrap mt-2">
        {s.letterDocument && <button className={btn.small} onClick={() => onDownload(String(s.letterDocument), docName(s.letterDocument) || "letter.pdf")}>Letter</button>}
        {s.packageDocument && <button className={btn.small} onClick={() => onDownload(String(s.packageDocument), docName(s.packageDocument) || "package.pdf")}>Package (letter + agreement)</button>}
        {s.status === "ready" && <button className={btn.small} disabled={busy === `pkg-${s._id}`} onClick={onRebuild}>Rebuild letter</button>}
        {s.status === "ready" && <button className={btn.small} onClick={() => setMode(mode === "sent" ? "" : "sent")}>Record send</button>}
        {!["ready", "expired"].includes(s.status) && <button className={btn.small} onClick={() => setMode(mode === "event" ? "" : "event")}>Record a reply or step</button>}
      </div>
      {s.status === "ready" && s.sentBy === "hgc" && (
        <p className="text-xs text-amber-200 mt-2">
          HGC Radio sends this one. {agency?.verified ? `Route on file: ${SUBMISSION_METHODS[agency.submissionMethod]}${agency.email ? ` — ${agency.email}` : agency.portalUrl ? ` — ${agency.portalUrl}` : ""}.` : "This organization's contact isn't verified yet: check it under Organizations first."}
          {agency?.submissionMethod === "mail" && " Physical mail: print the package and post it."}
          {" "}Copy the artist and HGC Radio&apos;s records inbox when you send it.
        </p>
      )}
      {s.sentAt && <p className="text-xs text-gray-400 mt-2">Sent {fmtDay(s.sentAt)} by {s.sentByName || "—"} · {SUBMISSION_METHODS[s.method] || s.method} to {s.recipient || "—"}{s.reference ? ` · ref ${s.reference}` : ""}{s.copiedTo ? ` · copied ${s.copiedTo}` : ""}</p>}
      {s.followUpAt && <p className="text-xs text-amber-200 mt-1">Follow up by {fmtDay(s.followUpAt)}</p>}

      {mode === "sent" && (
        <div className="grid md:grid-cols-3 gap-3 mt-3">
          <Field label="How"><select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(SUBMISSION_METHODS).filter(([k]) => k !== "unknown").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="To"><input className={inputCls} value={recipient} onChange={(e) => setRecipient(e.target.value)} /></Field>
          <Field label="Date"><input type="date" className={inputCls} value={sentAt} onChange={(e) => setSentAt(e.target.value)} /></Field>
          <Field label="Reference"><input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label="Copied to"><input className={inputCls} value={copiedTo} onChange={(e) => setCopiedTo(e.target.value)} placeholder="artist, records@" /></Field>
          <div className="flex items-end gap-2">
            <button className={btn.primary} disabled={busy === `sent-${s._id}` || !recipient.trim()} onClick={async () => { if (await onSent({ method, recipient, sentAt: new Date(`${sentAt}T12:00:00`).toISOString(), reference, copiedTo })) setMode(""); }}>Save</button>
            <button className={btn.ghost} onClick={() => setMode("")}>Cancel</button>
          </div>
        </div>
      )}

      {mode === "event" && (
        <div className="grid md:grid-cols-3 gap-3 mt-3">
          <Field label="What happened">
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(SUBMISSION_STATUSES).filter(([k]) => !["ready", "submitted"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Note" className="md:col-span-2" hint={["disputed", "rejected", "info_requested"].includes(status) ? "Required: what they said." : undefined}>
            <input className={inputCls} value={evNote} onChange={(e) => setEvNote(e.target.value)} />
          </Field>
          <Field label="Their reply (document)" hint={status === "approved" ? "Required for an approval: the written approval or release." : "Optional"}>
            <select className={inputCls} value={docId} onChange={(e) => setDocId(e.target.value)}>
              <option value="">None</option>
              {subDocs.map((x) => <option key={x._id} value={x._id}>{x.filename}</option>)}
            </select>
          </Field>
          <Field label="…or upload it">
            <input type="file" accept={ACCEPT_UPLOAD} className="text-xs" disabled={uploading} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
          </Field>
          <Field label="Follow up by (optional)"><input type="date" className={inputCls} value={followUp} onChange={(e) => setFollowUp(e.target.value)} /></Field>
          <div className="md:col-span-3 flex gap-2">
            <button className={btn.primary} disabled={busy === `ev-${s._id}` || uploading || (status === "approved" && !docId)} onClick={async () => { if (await onEvent({ status, note: evNote, documentId: docId || undefined, followUpAt: followUp || undefined })) { setMode(""); setEvNote(""); } }}>Save</button>
            <button className={btn.ghost} onClick={() => setMode("")}>Cancel</button>
          </div>
        </div>
      )}

      {s.events.length > 0 && (
        <ul className="mt-3 space-y-1 text-[11px] text-gray-400 border-t border-white/10 pt-2">
          {s.events.map((e, i) => (
            <li key={e._id || i}>
              {fmtDate(e.at)} · {SUBMISSION_STATUSES[e.status] || e.status}{e.byName ? ` · ${e.byName}` : ""}{e.note ? ` — ${e.note}` : ""}
              {e.documentId && <button className="ml-2 text-second hover:underline" onClick={() => onDownload(String(e.documentId), docName(e.documentId) || "document")}>{docName(e.documentId) || "document"}</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddAgency({ agencies, existing, onAdd, busy }: { agencies: Agency[]; existing: string[]; onAdd: (id: string, requestType: string) => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const [rt, setRt] = useState("notice");
  const choices = agencies.filter((a) => !existing.includes(String(a._id)));
  if (!open) return <button className={btn.small} onClick={() => setOpen(true)} disabled={!choices.length}>+ Add an organization</button>;
  return (
    <div className="flex gap-2 flex-wrap items-center">
      <select className={`${inputAuto}`} value={id} onChange={(e) => setId(e.target.value)}>
        <option value="">Choose…</option>
        {choices.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
      </select>
      <select className={`${inputAuto}`} value={rt} onChange={(e) => setRt(e.target.value)}>
        {Object.entries(REQUEST_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <button className={btn.small} disabled={!id || busy} onClick={() => { onAdd(id, rt); setOpen(false); setId(""); }}>Prepare letter</button>
      <button className={btn.small} onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}

/* ───────────── per-song, per-use clearance ───────────── */

function Clearance({ d, busy, onSet }: { d: Detail; busy: string; onSet: (b: any) => void }) {
  const app = d.application;
  const [target, setTarget] = useState<{ trackId: string; use: UseKey } | null>(null);
  const [status, setStatus] = useState("cleared");
  const [evidence, setEvidence] = useState("executed");
  const [submissionId, setSubmissionId] = useState("");
  const [cnote, setCnote] = useState("");
  // during an amendment the signed version is what's in force: its songs, uses and clearances
  const view = app.inForce ?? { version: app.version, uses: app.uses as Record<string, boolean>, tracks: app.tracks };
  const canClear = app.status === "executed" || (!!app.inForce && ["needs_changes", "awaiting_signatures"].includes(app.status));
  const approved = d.submissions.filter((s) => s.status === "approved" && s.version === view.version);
  const granted = USE_KEYS.filter((k) => view.uses[k]);
  const title = (tid: string) => (tid === "all" ? "every song" : `"${view.tracks.find((t) => String(t._id) === tid)?.title}"`);

  return (
    <Card title="Cleared uses">
      <p className="text-xs text-gray-400 mb-3">
        A use can be cleared only when the agreement is signed by everyone and grants it. Say what it rests on: the signed agreement, or an
        organization&apos;s written approval. An acknowledgment or a delivery receipt is not an approval.
      </p>
      {app.inForce && (
        <p className="text-xs text-orange-200 mb-3">
          An amendment is open. This shows signed version {app.inForce.version}, which stays in force until the amendment is signed. Songs the amendment changes will need clearing again.
        </p>
      )}
      {granted.length === 0 ? (
        <p className="text-sm text-gray-400">The agreement grants no uses.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-400 border-b border-white/10">
                <th className="py-2 pr-3 font-medium">Song</th>
                {granted.map((k) => <th key={k} className="py-2 pr-3 font-medium" title={USES[k]}>{USE_SHORT[k]}</th>)}
              </tr>
            </thead>
            <tbody>
              {view.tracks.map((t) => (
                <tr key={t._id} className="border-b border-white/5">
                  <td className="py-2 pr-3 text-gray-200">{t.trackNo}. {t.title}</td>
                  {granted.map((k) => {
                    const c = t.clearance?.find((x: any) => x.use === k);
                    const st = c?.status || "pending";
                    return (
                      <td key={k} className="py-2 pr-3">
                        <button onClick={() => setTarget({ trackId: String(t._id), use: k })} title={c?.note || ""} disabled={!canClear && st !== "cleared"}>
                          <Badge status={st} label={st === "cleared" ? "Cleared" : st === "blocked" ? "Blocked" : "Pending"} />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {canClear && (
                <tr>
                  <td className="py-2 pr-3 text-gray-400">All songs</td>
                  {granted.map((k) => (
                    <td key={k} className="py-2 pr-3"><button className={btn.small} onClick={() => setTarget({ trackId: "all", use: k })}>Set…</button></td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {target && (
        <div className="mt-4 border border-white/10 p-3 grid md:grid-cols-4 gap-3">
          <p className="md:col-span-4 text-sm">{USES[target.use]} — {title(target.trackId)}</p>
          <Field label="Status">
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="cleared">Cleared</option>
              <option value="pending">Pending</option>
              <option value="blocked">Blocked</option>
            </select>
          </Field>
          {status === "cleared" && (
            <Field label="Rests on">
              <select className={inputCls} value={evidence} onChange={(e) => setEvidence(e.target.value)}>
                <option value="executed">The signed agreement</option>
                <option value="submission" disabled={!approved.length}>An organization&apos;s written approval</option>
              </select>
            </Field>
          )}
          {status === "cleared" && evidence === "submission" && (
            <Field label="Which approval">
              <select className={inputCls} value={submissionId} onChange={(e) => setSubmissionId(e.target.value)}>
                <option value="">Choose…</option>
                {approved.map((s) => <option key={s._id} value={s._id}>{s.agencyName} (v{s.version})</option>)}
              </select>
            </Field>
          )}
          <Field label="Note"><input className={inputCls} value={cnote} onChange={(e) => setCnote(e.target.value)} /></Field>
          <div className="md:col-span-4 flex gap-2">
            <button
              className={btn.primary}
              disabled={busy === "clear" || (status === "cleared" && evidence === "submission" && !submissionId)}
              onClick={() => { onSet({ ...target, status, evidence, submissionId: submissionId || undefined, note: cnote }); setTarget(null); setCnote(""); }}
            >
              Save
            </button>
            <button className={btn.ghost} onClick={() => setTarget(null)}>Cancel</button>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ───────────── documents ───────────── */

function Documents({ d, busy, onDownload, onUpload }: { d: Detail; busy: string; onDownload: (id: string, name: string) => void; onUpload: (f: File, kind: string, note: string) => Promise<void> }) {
  const [kind, setKind] = useState("other");
  const [dnote, setDnote] = useState("");
  const [showOld, setShowOld] = useState(false);
  const docs = d.documents.filter((x) => showOld || !x.superseded);
  return (
    <Card
      title="Documents"
      action={<label className="text-xs text-gray-400 flex items-center gap-1"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} /> Show replaced versions</label>}
    >
      <div className="divide-y divide-white/10">
        {docs.map((x) => (
          <div key={x._id} className="py-2 flex items-center gap-3 flex-wrap text-sm">
            <div className="flex-1 min-w-[220px]">
              <p className={x.superseded ? "text-gray-500 line-through" : "text-white"}>{x.filename}</p>
              <p className="text-[11px] text-gray-500 break-all">
                {DOC_KINDS[x.kind] || x.kind} · v{x.version} · {fileSize(x.size)} · {x.createdByName || x.createdByType} · {fmtDate(x.createdAt)}{x.note ? ` · ${x.note}` : ""} · SHA-256 {x.sha256.slice(0, 16)}…
              </p>
            </div>
            <button className={btn.small} disabled={busy === `doc-${x._id}`} onClick={() => onDownload(x._id, x.filename)}>Download</button>
          </div>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap items-end mt-4 border-t border-white/10 pt-3">
        <Field label="Attach">
          <select className={`${inputAuto}`} value={kind} onChange={(e) => setKind(e.target.value)}>
            {["authority", "agency_response", "delivery_evidence", "other"].map((k) => <option key={k} value={k}>{DOC_KINDS[k]}</option>)}
          </select>
        </Field>
        <Field label="Note"><input className={inputCls} value={dnote} onChange={(e) => setDnote(e.target.value)} /></Field>
        <label className={`${btn.small} cursor-pointer`}>
          {busy === "upload" ? "Uploading…" : "Choose file"}
          <input type="file" className="hidden" accept={ACCEPT_UPLOAD} onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f, kind, dnote).then(() => setDnote("")); e.target.value = ""; }} />
        </label>
      </div>
    </Card>
  );
}
