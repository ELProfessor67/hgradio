/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState } from "react";
import { Badge, Card, Field, SignForm, SignPayload, btn, inputCls } from "@/components/rights/ui";
import {
  ACCEPT_UPLOAD,
  APPLICATION_STATUSES,
  Agency,
  DOC_KINDS,
  REQUEST_TYPES,
  RightsRecord,
  SUBMISSION_METHODS,
  SUBMISSION_STATUSES,
  Signature,
  Submission,
  USER_API,
  USE_KEYS,
  USE_SHORT,
  api,
  downloadDoc,
  fail,
  fileSize,
  fmtDate,
  fmtDay,
  ok,
  readFileForUpload,
} from "@/utils/rights";

/*
  After submission: the artist signs here, follows the co-signers, downloads
  the signed agreement and each organization's letter, records sending the
  letters they send themselves, and can amend or withdraw.
*/
export default function StatusView({
  record,
  agencies,
  token,
  onChange,
  reload,
}: {
  record: RightsRecord;
  agencies: Agency[];
  token?: string;
  onChange: (r: RightsRecord) => void;
  reload: () => Promise<void>;
}) {
  const app = record.application;
  const [busy, setBusy] = useState("");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState("");
  const [links, setLinks] = useState<Record<string, string>>({});

  const current = record.signatures.filter((s) => s.version === app.version && s.status !== "cancelled");
  const mine = current.find((s) => s.isApplicant && (s.status === "pending" || s.status === "viewed"));
  const signed = current.filter((s) => s.status === "signed").length;
  const docs = record.documents.filter((d) => !d.superseded);
  const agencyById = new Map([...agencies, ...record.agencies].map((a) => [String(a._id), a]));

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy("");
    }
  };

  const sendCode = async () => {
    try {
      const d = await api<{ message: string }>(`${USER_API}/${app._id}/sign/code`, token, { method: "POST" });
      ok(d.message);
    } catch (e: any) {
      fail(e.message);
      throw e;
    }
  };

  const sign = (p: SignPayload) =>
    run("sign", async () => {
      const rec = await api<RightsRecord>(`${USER_API}/${app._id}/sign`, token, { method: "POST", body: p });
      ok(rec.application.status === "executed" ? "Signed. Everyone has signed: your signed copy is ready." : "Signed. Waiting for the others.");
      onChange(rec);
    });

  const newLink = (s: Signature) =>
    run(`link-${s._id}`, async () => {
      const d = await api<{ link: string; delivered: boolean }>(`${USER_API}/${app._id}/signers/${s._id}/link`, token, { method: "POST" });
      setLinks((l) => ({ ...l, [s._id]: d.link }));
      if (d.delivered) ok(`New link emailed to ${s.email}. The old one no longer works.`);
      else fail("The email didn't go out. Copy the link below and send it yourself.");
      await reload();
    });

  const reopen = () =>
    run("reopen", async () => {
      const rec = await api<RightsRecord>(`${USER_API}/${app._id}/reopen`, token, { method: "POST" });
      ok(app.status === "executed" ? "Amendment started. Your signed version stays in force until the new one is signed." : "Signing stopped. Make your changes and submit again.");
      onChange(rec);
    });

  const withdraw = () =>
    run("withdraw", async () => {
      const rec = await api<RightsRecord>(`${USER_API}/${app._id}/withdraw`, token, { method: "POST", body: { reason: withdrawReason } });
      ok("Withdrawn. HGC Radio has been told to stop using this album.");
      setWithdrawOpen(false);
      onChange(rec);
    });

  const download = (docId: string, filename: string) => run(`doc-${docId}`, () => downloadDoc(`${USER_API}/${app._id}/documents/${docId}`, token, filename));

  // the clearances in force: the signed version's during an amendment
  const cleared = app.inForce ?? { version: app.version, uses: app.uses as Record<string, boolean>, tracks: app.tracks };
  return (
    <div className="space-y-5">
      {/* where it stands */}
      <Card>
        <div className="flex items-center gap-3 flex-wrap">
          <Badge status={app.status} label={APPLICATION_STATUSES[app.status]} />
          <span className="text-sm text-gray-300">Version {app.version}</span>
          {app.status === "awaiting_signatures" && <span className="text-sm text-gray-300">{signed} of {current.length} signed</span>}
          {app.executedAt && app.status === "executed" && <span className="text-sm text-gray-300">Signed by everyone {fmtDate(app.executedAt)}</span>}
        </div>
        {app.status === "suspended" && (
          <p className="text-sm text-red-300 mt-3">HGC Radio has suspended this authorization while a rights question is resolved: {app.suspendedReason}. The album is off the site and store meanwhile.</p>
        )}
        {app.status === "withdrawn" && (
          <p className="text-sm text-gray-300 mt-3">You withdrew this authorization {fmtDay(app.withdrawnAt)}{app.withdrawReason ? `: ${app.withdrawReason}` : ""}. Start a new one from your albums list.</p>
        )}
        <div className="flex gap-2 flex-wrap mt-4">
          {app.status === "awaiting_signatures" && <button className={btn.ghost} disabled={!!busy} onClick={reopen}>Stop signing to make changes</button>}
          {app.status === "executed" && <button className={btn.ghost} disabled={!!busy} onClick={reopen}>Start an amendment</button>}
          {(app.status === "executed" || app.status === "awaiting_signatures") && (
            <button className={`${btn.ghost} text-red-300`} disabled={!!busy || withdrawOpen} onClick={() => setWithdrawOpen(true)}>Withdraw authorization</button>
          )}
        </div>
        {withdrawOpen && (
          <div className="mt-4 border border-red-400/30 bg-red-500/10 p-3 space-y-3">
            <p className="text-sm text-white font-medium">Withdraw the authorization for “{app.albumTitle}” ({app.passportNo})?</p>
            <p className="text-sm text-red-200">
              HGC Radio will be told to stop every use you granted, and the album comes off the site and store while they act on it.
              {app.status === "awaiting_signatures" && " Open signing links stop working."} Everything already signed stays on record.
            </p>
            <Field label="Reason (optional, shared with HGC Radio)">
              <input className={inputCls} value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} maxLength={2000} />
            </Field>
            <div className="flex gap-2">
              <button className={btn.danger} disabled={busy === "withdraw"} onClick={withdraw}>{busy === "withdraw" ? "Withdrawing…" : "Yes, withdraw"}</button>
              <button className={btn.ghost} onClick={() => setWithdrawOpen(false)}>Cancel</button>
            </div>
          </div>
        )}
      </Card>

      {/* the artist's own signature */}
      {mine && app.status === "awaiting_signatures" && (
        <Card title="Your signature">
          <p className="text-sm text-gray-300 mb-3">{mine.scope}</p>
          {record.application.agreementDocument && (
            <button className={`${btn.small} mb-4`} onClick={() => download(String(app.agreementDocument), `${app.passportNo}-agreement-v${app.version}.pdf`)}>
              Read the agreement (PDF)
            </button>
          )}
          <SignForm email={mine.email} defaultName={app.applicant.legalName} onSendCode={sendCode} onSign={sign} busy={busy === "sign"} />
        </Card>
      )}

      {/* everyone's signatures */}
      {current.length > 0 && (
        <Card title="Signatures">
          <div className="divide-y divide-white/10">
            {current.map((s) => {
              const open = s.status === "pending" || s.status === "viewed";
              return (
                <div key={s._id} className="py-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <p className="text-white font-medium flex-1 min-w-[160px]">{s.name}{s.isApplicant && " (you)"}</p>
                    <Badge status={s.status} label={s.status === "viewed" ? "Opened" : s.status[0].toUpperCase() + s.status.slice(1)} />
                    {!s.isApplicant && open && app.status === "awaiting_signatures" && (
                      <button className={btn.small} disabled={busy === `link-${s._id}`} onClick={() => newLink(s)}>
                        {busy === `link-${s._id}` ? "Sending…" : "Send a new link"}
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">{s.scope}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    {s.isApplicant ? s.email : `${s.email}${s.inviteSentAt ? ` · link sent ${fmtDate(s.inviteSentAt)}${s.inviteDelivered === false ? " (email failed)" : ""}` : ""}`}
                    {s.viewedAt && ` · opened ${fmtDate(s.viewedAt)}`}
                    {s.signedAt && ` · signed ${fmtDate(s.signedAt)}`}
                    {s.declinedAt && ` · declined ${fmtDate(s.declinedAt)}${s.declineReason ? `: ${s.declineReason}` : ""}`}
                    {open && s.expiresAt && !s.isApplicant && ` · link expires ${fmtDay(s.expiresAt)}`}
                  </p>
                  {links[s._id] && (
                    <div className="flex gap-2 mt-2">
                      <input className={`${inputCls} text-xs`} readOnly value={links[s._id]} onFocus={(e) => e.target.select()} />
                      <button className={btn.small} onClick={() => navigator.clipboard?.writeText(links[s._id]).then(() => ok("Link copied"))}>Copy</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* organizations: during an amendment, the signed version's letters still count */}
      {record.submissions.filter((s) => s.version === app.version || s.version === app.amendmentOf).length > 0 && (
        <Card title="Organization letters">
          {app.amendmentOf ? <p className="text-xs text-gray-400 mb-3">These letters are for signed version {app.amendmentOf}, which stays in force until the amendment is signed.</p> : null}
          <div className="space-y-4">
            {record.submissions.filter((s) => s.version === app.version || s.version === app.amendmentOf).map((sub) => (
              <SubmissionCard key={sub._id} sub={sub} agency={agencyById.get(String(sub.agency))} appId={app._id} token={token} onDownload={download} onChange={onChange} />
            ))}
          </div>
        </Card>
      )}
      {app.status === "awaiting_signatures" && app.agencies.some((a) => a.delivery !== "none") && (
        <p className="text-xs text-gray-400">{app.amendmentOf ? "Letters for the amendment are made once everyone has signed it." : "Organization letters are made once everyone has signed."}</p>
      )}

      {/* clearance, read-only */}
      {(app.status === "executed" || app.inForce) && (
        <Card title={app.inForce ? `Cleared by HGC Radio (signed version ${app.inForce.version})` : "Cleared by HGC Radio"}>
          <p className="text-xs text-gray-400 mb-3">HGC Radio marks each use cleared once it has checked the signed agreement, and any organization reply it needs.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-400 border-b border-white/10">
                  <th className="py-2 pr-3 font-medium">Song</th>
                  {USE_KEYS.filter((k) => cleared.uses[k]).map((k) => <th key={k} className="py-2 pr-3 font-medium">{USE_SHORT[k]}</th>)}
                </tr>
              </thead>
              <tbody>
                {cleared.tracks.map((t) => (
                  <tr key={t._id} className="border-b border-white/5">
                    <td className="py-2 pr-3 text-gray-200">{t.trackNo}. {t.title}</td>
                    {USE_KEYS.filter((k) => cleared.uses[k]).map((k) => {
                      const c = t.clearance?.find((x: any) => x.use === k);
                      return <td key={k} className="py-2 pr-3"><Badge status={c?.status || "pending"} label={c?.status === "cleared" ? "Cleared" : c?.status === "blocked" ? "Blocked" : "Pending"} /></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* documents */}
      <Card title="Documents">
        {docs.length === 0 ? (
          <p className="text-sm text-gray-400">None yet.</p>
        ) : (
          <div className="divide-y divide-white/10">
            {docs.map((d) => (
              <div key={d._id} className="py-2 flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm text-white">{d.filename}</p>
                  <p className="text-[11px] text-gray-500">{DOC_KINDS[d.kind] || d.kind} · v{d.version} · {fileSize(d.size)} · {fmtDate(d.createdAt)}</p>
                </div>
                <button className={btn.small} disabled={busy === `doc-${d._id}`} onClick={() => download(d._id, d.filename)}>Download</button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="History">
        <ul className="space-y-1.5 text-xs">
          {[...app.history].reverse().map((h, i) => (
            <li key={i} className="text-gray-300">
              <span className="text-gray-500">{fmtDate(h.at)}</span> · {h.actorName ? `${h.actorName}: ` : ""}{h.action}{h.detail ? ` — ${h.detail}` : ""}
            </li>
          ))}
        </ul>
      </Card>

    </div>
  );
}

/*
  One organization's letter: downloads, how to send it, and (for letters the
  artist sends) a form to record that it was sent.
*/
function SubmissionCard({
  sub,
  agency,
  appId,
  token,
  onDownload,
  onChange,
}: {
  sub: Submission;
  agency?: Agency;
  appId: string;
  token?: string;
  onDownload: (docId: string, filename: string) => void;
  onChange: (r: RightsRecord) => void;
}) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState(agency?.submissionMethod && agency.submissionMethod !== "unknown" ? agency.submissionMethod : "portal");
  const [recipient, setRecipient] = useState("");
  const [sentAt, setSentAt] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const base = sub.agencyName.replace(/[^A-Za-z0-9]+/g, "-");

  const markSent = async () => {
    setSaving(true);
    try {
      const body: any = { method, recipient, sentAt: new Date(`${sentAt}T12:00:00`).toISOString(), reference };
      if (file) body.file = await readFileForUpload(file);
      const rec = await api<RightsRecord>(`${USER_API}/${appId}/submissions/${sub._id}/sent`, token, { method: "POST", body });
      ok(`Recorded: sent to ${sub.agencyName}`);
      onChange(rec);
      setOpen(false);
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-center gap-3 flex-wrap">
        <p className="text-white font-medium flex-1 min-w-[160px]">{sub.agencyName}</p>
        <span className="text-xs text-gray-400">{REQUEST_TYPES[sub.requestType]}</span>
        <Badge status={sub.status} label={SUBMISSION_STATUSES[sub.status] || sub.status} />
      </div>
      <p className="text-xs text-gray-400 mt-1">{sub.sentBy === "hgc" ? "HGC Radio sends this one and records the reply." : "You send this one."}</p>
      <div className="flex gap-2 flex-wrap mt-2">
        {sub.letterDocument && <button className={btn.small} onClick={() => onDownload(String(sub.letterDocument), `${base}-letter.pdf`)}>Letter (PDF)</button>}
        {sub.packageDocument && <button className={btn.small} onClick={() => onDownload(String(sub.packageDocument), `${base}-package.pdf`)}>Letter + signed agreement (PDF)</button>}
      </div>

      {sub.sentBy === "artist" && sub.status === "ready" && (
        <div className="mt-3 text-xs text-gray-300 space-y-1">
          <p className="font-medium text-white">How to send it</p>
          {agency?.instructions ? <p className="whitespace-pre-line">{agency.instructions}</p> : <p>Send the package through {sub.agencyName}&apos;s member services: their online portal, or the contact in your member account.</p>}
          {agency?.requirements && <p className="whitespace-pre-line text-gray-400">{agency.requirements}</p>}
          <p className="flex gap-3 flex-wrap">
            {agency?.portalUrl && <a className="text-second hover:underline" href={agency.portalUrl} target="_blank" rel="noreferrer">Member portal</a>}
            {agency?.website && <a className="text-second hover:underline" href={agency.website} target="_blank" rel="noreferrer">Website</a>}
          </p>
          <p className="text-gray-400">Ask them to reply to you and copy HGC Radio. The letter says so too.</p>
          {!open ? (
            <button className={`${btn.primary} mt-2`} onClick={() => setOpen(true)}>I&apos;ve sent it</button>
          ) : (
            <div className="grid md:grid-cols-2 gap-3 mt-3">
              <Field label="How">
                <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
                  {Object.entries(SUBMISSION_METHODS).filter(([k]) => k !== "unknown").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="To" hint="Email address, portal or department">
                <input className={inputCls} value={recipient} onChange={(e) => setRecipient(e.target.value)} />
              </Field>
              <Field label="Date sent"><input className={inputCls} type="date" value={sentAt} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setSentAt(e.target.value)} /></Field>
              <Field label="Their reference (optional)"><input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
              <Field label="Receipt or screenshot (optional)" className="md:col-span-2">
                <input type="file" accept={ACCEPT_UPLOAD} className="text-xs" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              </Field>
              <div className="md:col-span-2 flex gap-2">
                <button className={btn.primary} disabled={saving} onClick={markSent}>{saving ? "Saving…" : "Record as sent"}</button>
                <button className={btn.ghost} onClick={() => setOpen(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {sub.events.length > 0 && (
        <ul className="mt-3 space-y-1 text-[11px] text-gray-400 border-t border-white/10 pt-2">
          {sub.events.map((e, i) => (
            <li key={e._id || i}>{fmtDate(e.at)} · {SUBMISSION_STATUSES[e.status] || e.status}{e.note ? ` — ${e.note}` : ""}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
