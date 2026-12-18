/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Card, Field, Messages, btn, inputAuto, inputCls } from "@/components/rights/ui";
import {
  ACCEPT_UPLOAD,
  Agency,
  AgencySelection,
  ApiError,
  DELIVERY,
  Delivery,
  HOLDER_ROLES,
  Holder,
  REQUEST_TYPES,
  RIGHTS_TYPES,
  RightsRecord,
  RightsType,
  Track,
  USER_API,
  USES,
  USE_KEYS,
  UseKey,
  Validation,
  api,
  fail,
  ok,
  readFileForUpload,
} from "@/utils/rights";

/*
  The five steps an artist fills in. Everything is kept in one local form and
  saved whole (PUT) when moving between steps or on Save. Leaving with unsaved
  answers asks first.
*/

const STEPS = ["About you", "Songs & rights holders", "What this means", "Uses & organizations", "Review & submit"];

// A new holder needs an id right away (songs point at it before the first save)
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

type Update = (p: Partial<Form> | ((f: Form) => Partial<Form>)) => void;

type Form = Pick<RightsRecord["application"], "applicant" | "holders" | "tracks" | "uses" | "territory" | "term" | "limitations" | "agencies"> & {
  explanationAccepted: boolean;
  accuracyConfirmed: boolean;
};

const toForm = (r: RightsRecord): Form => {
  const a = r.application;
  return {
    applicant: { ...a.applicant, address: { ...a.applicant.address } },
    holders: a.holders.map((h) => ({ ...h, roles: [...(h.roles || [])] })),
    tracks: a.tracks.map((t) => ({ ...t, producers: [...(t.producers || [])], musicians: [...(t.musicians || [])], rights: t.rights.map((x) => ({ ...x, holderId: String(x.holderId) })) })),
    uses: { ...a.uses },
    territory: a.territory,
    term: a.term,
    limitations: a.limitations || "",
    agencies: a.agencies.map((s) => ({ ...s, agency: String(s.agency) })),
    explanationAccepted: !!a.explanationAcceptedAt,
    accuracyConfirmed: !!a.accuracyConfirmedAt,
  };
};

export default function Editor({
  record,
  agencies,
  token,
  onChange,
}: {
  record: RightsRecord;
  agencies: Agency[];
  token?: string;
  onChange: (r: RightsRecord) => void;
}) {
  const app = record.application;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(() => toForm(record));
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validation, setValidation] = useState<Validation>(record.validation);
  const [dirty, setDirty] = useState(false);
  // counts edits, so a save knows whether the artist kept typing while it ran
  const edits = useRef(0);

  const update: Update = (patch) => {
    setForm((f) => ({ ...f, ...(typeof patch === "function" ? patch(f) : patch) }));
    edits.current += 1;
    setDirty(true);
  };

  // leaving with unsaved answers (tab close, reload, or a link such as "All albums") asks first
  useEffect(() => {
    if (!dirty) return;
    const warn = "You have unsaved answers. Leave without saving?";
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.href.startsWith("blob:")) return;
      if (!window.confirm(warn)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const save = async (quiet = false) => {
    if (saving) return null;
    setSaving(true);
    const at = edits.current;
    try {
      const rec = await api<RightsRecord>(`${USER_API}/${app._id}`, token, { method: "PUT", body: form });
      onChange(rec);
      setValidation(rec.validation);
      // nothing typed meanwhile: take the server's copy (ids for new songs, cleaned values)
      if (edits.current === at) {
        setForm(toForm(rec));
        setDirty(false);
      }
      if (!quiet) ok("Saved");
      return rec;
    } catch (e: any) {
      fail(e.message);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const go = async (to: number) => {
    if (saving || submitting) return;
    if (dirty && !(await save(true))) return;
    setStep(to);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelAmendment = async () => {
    if (!window.confirm(`Drop these changes and go back to your signed version ${app.amendmentOf}?`)) return;
    setSubmitting(true);
    try {
      const rec = await api<RightsRecord>(`${USER_API}/${app._id}/cancel-amendment`, token, { method: "POST" });
      ok("Amendment cancelled. Your signed version is back in place.");
      onChange(rec);
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async () => {
    if (dirty && !(await save(true))) return;
    setSubmitting(true);
    try {
      const rec = await api<RightsRecord & { warnings: string[] }>(`${USER_API}/${app._id}/submit`, token, { method: "POST" });
      ok("Submitted. Sign it now, and we've emailed everyone else their link.");
      onChange(rec);
    } catch (e: any) {
      if (e instanceof ApiError && e.details) setValidation(e.details);
      fail(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {app.status === "needs_changes" && (app.returnReason || app.amendmentOf) && (
        <div className="border border-orange-400/30 bg-orange-500/10 p-3 text-sm text-orange-200">
          <span className="font-semibold">Needs changes: </span>
          {app.returnReason}
          {app.amendmentOf ? (
            <span className="block text-xs text-orange-300/80 mt-1">
              Your signed version {app.amendmentOf} stays in force until this amendment is signed.{" "}
              <button type="button" className="underline hover:text-white disabled:opacity-50" disabled={saving || submitting} onClick={cancelAmendment}>
                Cancel the amendment
              </button>{" "}
              to go back to it and drop these changes.
            </span>
          ) : app.executedDocument ? (
            <span className="block text-xs text-orange-300/80 mt-1">Your signed version stays in force until this amendment is signed.</span>
          ) : null}
        </div>
      )}

      <ol className="flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => go(i)}
              disabled={saving || submitting}
              className={`px-3 py-1.5 text-sm border ${i === step ? "bg-second/15 border-second/40 text-second" : "bg-white/5 border-white/10 text-gray-400 hover:text-white"}`}
            >
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && <AboutYou form={form} update={update} declaration={record.declaration} />}
      {step === 1 && <SongsAndHolders form={form} update={update} appId={app._id} token={token} />}
      {step === 2 && <Explanation form={form} update={update} />}
      {step === 3 && <UsesAndOrgs form={form} update={update} agencies={agencies} />}
      {step === 4 && <Review form={form} update={update} validation={validation} agencies={agencies} />}

      <div className="flex items-center justify-between gap-3 flex-wrap border-t border-white/10 pt-4">
        <div className="flex gap-2">
          {step > 0 && <button className={btn.ghost} onClick={() => go(step - 1)} disabled={saving}>Back</button>}
          <button className={btn.ghost} onClick={() => save()} disabled={saving || !dirty}>{saving ? "Saving…" : dirty ? "Save" : "Saved"}</button>
        </div>
        {step < STEPS.length - 1 ? (
          <button className={btn.primary} onClick={() => go(step + 1)} disabled={saving}>Next: {STEPS[step + 1]}</button>
        ) : (
          <button className={btn.primary} onClick={submit} disabled={submitting || saving || !form.accuracyConfirmed}>
            {submitting ? "Submitting…" : "Submit for signatures"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ───────────── Step 1: about you ───────────── */

function AboutYou({ form, update, declaration }: { form: Form; update: Update; declaration?: RightsRecord["declaration"] }) {
  const a = form.applicant;
  const set = (patch: Partial<Form["applicant"]>) => update({ applicant: { ...a, ...patch } });
  const setAddr = (patch: Partial<Form["applicant"]["address"]>) => set({ address: { ...a.address, ...patch } });
  const toggleRole = (r: string) => set({ roles: a.roles.includes(r) ? a.roles.filter((x) => x !== r) : [...a.roles, r] });

  return (
    <div className="space-y-5">
      <Card title="You, the applicant">
        <div className="grid md:grid-cols-2 gap-3">
          <Field label="Legal name *" hint="As it appears on contracts. This is the name you sign with.">
            <input className={inputCls} value={a.legalName} onChange={(e) => set({ legalName: e.target.value })} maxLength={200} />
          </Field>
          <Field label="Artist / stage name">
            <input className={inputCls} value={a.stageName} onChange={(e) => set({ stageName: e.target.value })} maxLength={200} />
          </Field>
          <Field label="Company or label">
            <input className={inputCls} value={a.company} onChange={(e) => set({ company: e.target.value })} maxLength={200} />
          </Field>
          <Field label="Email" hint="Your account email. Signing codes go here.">
            <input className={inputCls} value={a.email} disabled />
          </Field>
          <Field label="Phone">
            <input className={inputCls} value={a.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={50} />
          </Field>
          <Field label="Performing rights organization" hint="e.g. BMI, ASCAP, SESAC. Leave empty if none.">
            <input className={inputCls} value={a.pro} onChange={(e) => set({ pro: e.target.value })} maxLength={120} />
          </Field>
          <Field label="Membership number">
            <input className={inputCls} value={a.memberNumber} onChange={(e) => set({ memberNumber: e.target.value })} maxLength={100} />
          </Field>
        </div>
        <p className="text-xs font-medium text-gray-300 mt-4 mb-2">Your roles</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(HOLDER_ROLES).map(([k, v]) => (
            <label key={k} className="flex items-center gap-1.5 text-sm text-gray-200 bg-white/5 border border-white/10 px-2.5 py-1">
              <input type="checkbox" checked={a.roles.includes(k)} onChange={() => toggleRole(k)} />
              {v}
            </label>
          ))}
        </div>
      </Card>

      <Card title="Mailing address">
        <div className="grid md:grid-cols-2 gap-3">
          <Field label="Address line 1"><input className={inputCls} value={a.address.line1} onChange={(e) => setAddr({ line1: e.target.value })} /></Field>
          <Field label="Address line 2"><input className={inputCls} value={a.address.line2} onChange={(e) => setAddr({ line2: e.target.value })} /></Field>
          <Field label="City"><input className={inputCls} value={a.address.city} onChange={(e) => setAddr({ city: e.target.value })} /></Field>
          <Field label="State / region"><input className={inputCls} value={a.address.state} onChange={(e) => setAddr({ state: e.target.value })} /></Field>
          <Field label="ZIP / postal code"><input className={inputCls} value={a.address.zip} onChange={(e) => setAddr({ zip: e.target.value })} /></Field>
          <Field label="Country"><input className={inputCls} value={a.address.country} onChange={(e) => setAddr({ country: e.target.value })} /></Field>
        </div>
      </Card>

      <Card title="Authorized representative (optional)">
        <p className="text-xs text-gray-400 mb-3">A manager or attorney who acts for you. They are named in the letters; they don&apos;t sign in your place.</p>
        <div className="grid md:grid-cols-3 gap-3">
          <Field label="Name"><input className={inputCls} value={a.repName} onChange={(e) => set({ repName: e.target.value })} /></Field>
          <Field label="Title"><input className={inputCls} value={a.repTitle} onChange={(e) => set({ repTitle: e.target.value })} /></Field>
          <Field label="Email"><input className={inputCls} value={a.repEmail} onChange={(e) => set({ repEmail: e.target.value })} /></Field>
        </div>
      </Card>

      <Card title="Biography">
        <textarea className={`${inputCls} min-h-[110px]`} value={a.biography} onChange={(e) => set({ biography: e.target.value })} maxLength={5000} />
      </Card>

      {declaration && (declaration.ownership || declaration.signedName) && (
        <p className="text-xs text-gray-400">
          When you uploaded this album you declared:{" "}
          {declaration.ownership === "sole_owner" ? "you are the sole owner" : declaration.ownership === "obtained_permission" ? "you obtained permission from the other owners" : declaration.ownership}
          {declaration.signedName ? `, signed "${declaration.signedName}"` : ""}. This authorization records each owner by name and has them sign.
        </p>
      )}
    </div>
  );
}

/* ───────────── Step 2: songs and who owns them ───────────── */

function SongsAndHolders({ form, update, appId, token }: { form: Form; update: Update; appId: string; token?: string }) {
  const me = form.holders.find((h) => h.isApplicant);
  const [uploading, setUploading] = useState("");

  const setHolder = (id: string, patch: Partial<Holder>) => update({ holders: form.holders.map((h) => (h._id === id ? { ...h, ...patch } : h)) });
  const addHolder = () => update({ holders: [...form.holders, { _id: newId(), legalName: "", email: "", roles: [], entityType: "person" }] });
  const removeHolder = (id: string) =>
    update({
      holders: form.holders.filter((h) => h._id !== id),
      tracks: form.tracks.map((t) => ({ ...t, rights: t.rights.filter((r) => r.holderId !== id) })),
    });

  const setTrack = (i: number, patch: Partial<Track>) => update({ tracks: form.tracks.map((t, idx) => (idx === i ? { ...t, ...patch } : t)) });
  const addTrack = () =>
    update({ tracks: [...form.tracks, { trackNo: form.tracks.length + 1, title: "", isrc: "", producers: [], musicians: [], rights: [], source: "manual" }] });
  const removeTrack = (i: number) => update({ tracks: form.tracks.filter((_, idx) => idx !== i).map((t, idx) => ({ ...t, trackNo: idx + 1 })) });

  // The common case, one click: the applicant owns the song and the recording outright
  const iOwnAll = () => {
    if (!me) return;
    update({ tracks: form.tracks.map((t) => ({ ...t, rights: [{ holderId: me._id, rightsType: "composition", share: 100 }, { holderId: me._id, rightsType: "master", share: 100 }] })) });
  };
  const copyFirstToAll = () => {
    const first = form.tracks[0];
    if (!first) return;
    update({ tracks: form.tracks.map((t, i) => (i === 0 ? t : { ...t, rights: first.rights.map((r) => ({ ...r })) })) });
  };

  const uploadAuthority = async (h: Holder, file?: File) => {
    if (!file) return;
    setUploading(h._id);
    try {
      const body = await readFileForUpload(file);
      const d = await api<{ document: { _id: string } }>(`${USER_API}/${appId}/documents`, token, { method: "POST", body: { ...body, note: `Authority for ${h.legalName || "a rights holder"}` } });
      // from the latest form: other answers may have changed while the file uploaded
      update((f) => ({
        holders: f.holders.map((x) => (x._id === h._id ? { ...x, authorityDocumentIds: [...(x.authorityDocumentIds || []), d.document._id] } : x)),
      }));
      ok(`${file.name} attached`);
    } catch (e: any) {
      fail(e.message);
    } finally {
      setUploading("");
    }
  };

  return (
    <div className="space-y-5">
      <Card
        title="People and companies who own a share"
        action={<button className={btn.small} onClick={addHolder}>+ Add a person or company</button>}
      >
        <p className="text-xs text-gray-400 mb-3">
          List everyone who owns or controls part of a song (songwriters, publishers) or of a recording (you, a label, a studio). Each one signs
          for their own share from a link we email them. A credit alone (producer, session musician) doesn&apos;t need to sign; add those on the song.
        </p>
        <div className="space-y-3">
          {form.holders.map((h) => (
            <div key={h._id} className="border border-white/10 bg-white/[0.03] p-3">
              <div className="grid md:grid-cols-4 gap-3">
                <Field label={h.isApplicant ? "You" : "Legal name *"}>
                  <input className={inputCls} value={h.isApplicant ? form.applicant.legalName : h.legalName} disabled={h.isApplicant} onChange={(e) => setHolder(h._id, { legalName: e.target.value })} />
                </Field>
                <Field label="Email *" hint={h.isApplicant ? undefined : "Their signing link goes here."}>
                  <input className={inputCls} type="email" value={h.isApplicant ? form.applicant.email : h.email} disabled={h.isApplicant} onChange={(e) => setHolder(h._id, { email: e.target.value })} />
                </Field>
                <Field label="Organization (PRO)">
                  <input className={inputCls} value={h.isApplicant ? form.applicant.pro : h.pro || ""} disabled={h.isApplicant} onChange={(e) => setHolder(h._id, { pro: e.target.value })} placeholder="BMI, ASCAP…" />
                </Field>
                <Field label="Membership number">
                  <input className={inputCls} value={h.isApplicant ? form.applicant.memberNumber : h.memberNumber || ""} disabled={h.isApplicant} onChange={(e) => setHolder(h._id, { memberNumber: e.target.value })} />
                </Field>
              </div>
              {!h.isApplicant && (
                <div className="grid md:grid-cols-4 gap-3 mt-3">
                  <Field label="Person or company">
                    <select className={inputCls} value={h.entityType || "person"} onChange={(e) => setHolder(h._id, { entityType: e.target.value as "person" | "company" })}>
                      <option value="person">Person</option>
                      <option value="company">Company</option>
                    </select>
                  </Field>
                  <Field label="Phone"><input className={inputCls} value={h.phone || ""} onChange={(e) => setHolder(h._id, { phone: e.target.value })} /></Field>
                  <Field label="Role">
                    <select className={inputCls} value={h.roles[0] || ""} onChange={(e) => setHolder(h._id, { roles: e.target.value ? [e.target.value] : [] })}>
                      <option value="">Choose…</option>
                      {Object.entries(HOLDER_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="Publisher / admin account"><input className={inputCls} value={h.publisherAccount || ""} onChange={(e) => setHolder(h._id, { publisherAccount: e.target.value })} /></Field>
                </div>
              )}
              <div className="flex items-end gap-3 mt-3 flex-wrap">
                <Field label="Authority (optional)" hint="E.g. 'Signs for Zion Records as its owner'. Attach a split sheet or license if you have one." className="flex-1 min-w-[220px]">
                  <input className={inputCls} value={h.authorityNote || ""} onChange={(e) => setHolder(h._id, { authorityNote: e.target.value })} />
                </Field>
                <label className={`${btn.small} cursor-pointer`}>
                  {uploading === h._id ? "Uploading…" : `Attach a document${h.authorityDocumentIds?.length ? ` (${h.authorityDocumentIds.length})` : ""}`}
                  <input type="file" className="hidden" accept={ACCEPT_UPLOAD} onChange={(e) => { uploadAuthority(h, e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {!h.isApplicant && <button className={`${btn.small} text-red-300`} onClick={() => removeHolder(h._id)}>Remove</button>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Songs, and who owns each one"
        action={
          <div className="flex gap-2 flex-wrap">
            <button className={btn.small} onClick={iOwnAll}>I own all songs and recordings</button>
            {form.tracks.length > 1 && <button className={btn.small} onClick={copyFirstToAll}>Copy song 1&apos;s owners to all</button>}
            <button className={btn.small} onClick={addTrack}>+ Add a song</button>
          </div>
        }
      >
        <p className="text-xs text-gray-400 mb-3">
          Every song needs two kinds of owner: the <b>composition</b> (the song and lyrics, owned by its writers or publishers) and the{" "}
          <b>master</b> (this recording, owned by whoever paid for or made it). Each kind adds up to 100%.
        </p>
        {form.tracks.length === 0 && <p className="text-sm text-gray-400">No songs yet. Add each song on the album.</p>}
        <div className="space-y-3">
          {form.tracks.map((t, i) => (
            <TrackRow key={t._id || `new-${i}`} t={t} holders={form.holders} applicantName={form.applicant.legalName} onChange={(p) => setTrack(i, p)} onRemove={() => removeTrack(i)} />
          ))}
        </div>
      </Card>
    </div>
  );
}

function TrackRow({ t, holders, applicantName, onChange, onRemove }: { t: Track; holders: Holder[]; applicantName: string; onChange: (p: Partial<Track>) => void; onRemove: () => void }) {
  const sums = useMemo(() => {
    const s: Record<string, number> = {};
    for (const r of t.rights) s[r.rightsType] = (s[r.rightsType] || 0) + Number(r.share || 0);
    return s;
  }, [t.rights]);
  const nameOf = (h: Holder) => (h.isApplicant ? `${applicantName || "You"} (you)` : h.legalName || "Unnamed");
  const setRight = (j: number, patch: Partial<Track["rights"][number]>) => onChange({ rights: t.rights.map((r, idx) => (idx === j ? { ...r, ...patch } : r)) });

  return (
    <div className="border border-white/10 bg-white/[0.03] p-3">
      <div className="grid md:grid-cols-[60px_1fr_180px] gap-3 items-end">
        <Field label="No.">
          <input className={inputCls} value={t.trackNo} type="number" min={1} onChange={(e) => onChange({ trackNo: Number(e.target.value) || 1 })} />
        </Field>
        <Field label={`Title *${t.source === "airplay" ? " (from what HGC Radio has played)" : ""}`}>
          <input className={inputCls} value={t.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={300} />
        </Field>
        <Field label="ISRC" hint="12 characters, e.g. USABC2500001">
          <input className={inputCls} value={t.isrc} onChange={(e) => onChange({ isrc: e.target.value.toUpperCase() })} maxLength={15} />
        </Field>
      </div>
      <div className="grid md:grid-cols-2 gap-3 mt-3">
        <Field label="Producers (credit only)" hint="Separate names with commas.">
          <input className={inputCls} value={t.producers.join(", ")} onChange={(e) => onChange({ producers: e.target.value.split(",").map((x) => x.trimStart()) })} />
        </Field>
        <Field label="Musicians (credit only)">
          <input className={inputCls} value={t.musicians.join(", ")} onChange={(e) => onChange({ musicians: e.target.value.split(",").map((x) => x.trimStart()) })} />
        </Field>
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium text-gray-300 mb-1">Owners</p>
        {t.rights.length === 0 && <p className="text-xs text-gray-500 mb-2">No owners yet.</p>}
        <div className="space-y-2">
          {t.rights.map((r, j) => (
            <div key={j} className="flex gap-2 items-center flex-wrap">
              <select className={`${inputAuto} min-w-[200px]`} value={r.holderId} onChange={(e) => setRight(j, { holderId: e.target.value })}>
                {holders.map((h) => <option key={h._id} value={h._id}>{nameOf(h)}</option>)}
              </select>
              <select className={`${inputAuto}`} value={r.rightsType} onChange={(e) => setRight(j, { rightsType: e.target.value as RightsType })}>
                {Object.entries(RIGHTS_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <div className="flex items-center gap-1">
                <input className={`${inputCls} w-20 text-right`} type="number" min={0} max={100} step="0.01" value={r.share} onChange={(e) => setRight(j, { share: Number(e.target.value) })} aria-label="Share percent" />
                <span className="text-sm text-gray-400">%</span>
              </div>
              <button className="text-xs text-gray-400 hover:text-red-300" onClick={() => onChange({ rights: t.rights.filter((_, idx) => idx !== j) })}>Remove</button>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between mt-2 flex-wrap gap-2">
          <button
            className={btn.small}
            disabled={!holders.length}
            onClick={() => onChange({ rights: [...t.rights, { holderId: holders[0]._id, rightsType: !sums.composition ? "composition" : "master", share: 100 - (sums[!sums.composition ? "composition" : "master"] || 0) }] })}
          >
            + Add an owner
          </button>
          <div className="flex gap-3 text-xs">
            {(["composition", "master", "publishing"] as RightsType[]).filter((k) => k !== "publishing" || sums.publishing).map((k) => {
              const v = Math.round((sums[k] || 0) * 100) / 100;
              const good = Math.abs(v - 100) < 0.01;
              return (
                <span key={k} className={good ? "text-green-300" : "text-amber-300"}>
                  {k === "composition" ? "Composition" : k === "master" ? "Master" : "Publishing"}: {v}%
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <div className="text-right mt-2">
        <button className="text-xs text-gray-500 hover:text-red-300" onClick={onRemove}>Remove this song</button>
      </div>
    </div>
  );
}

/* ───────────── Step 3: what this means ───────────── */

function Explanation({ form, update }: { form: Form; update: Update }) {
  return (
    <Card>
      <p className="text-xl font-semibold text-second mb-3">Your music. Your rights. Your decision.</p>
      <div className="space-y-3 text-sm text-gray-200 leading-relaxed">
        <p>You keep ownership of your songs and recordings. Signing this gives HGC Radio <b>permission</b> for the uses you choose, nothing more. It is non-exclusive: you can give the same permission to anyone else.</p>
        <p>Each person signs only for what they own. If a co-writer, publisher or label owns part of a song, they sign for their own part from the link we email them. You can&apos;t sign for someone else&apos;s share unless you have their written authority, and then you attach it.</p>
        <p>Performing rights organizations (BMI, ASCAP, SESAC, SoundExchange and others) are not bound by this agreement. When everyone has signed, you get a letter for each organization you choose. The letter informs them, or asks them to acknowledge or consent. It never says they have released anything. Only their own written reply does that, and we record it.</p>
        <p>You can stop at any time. Withdrawing tells HGC Radio to stop the uses you granted; your album is taken off the site and store while we act on it.</p>
        <p>HGC Radio does not promise airplay, royalties, sales or contracts. Album sales and payments follow the artist agreement you accepted when you registered, and you can see every sale and payment in your monthly statement.</p>
      </div>
      <label className="flex items-start gap-2 text-sm text-white mt-5">
        <input type="checkbox" className="mt-1" checked={form.explanationAccepted} onChange={(e) => update({ explanationAccepted: e.target.checked })} />
        <span>I have read this and understand what I am authorizing.</span>
      </label>
    </Card>
  );
}

/* ───────────── Step 4: uses and organizations ───────────── */

const USE_HELP: Record<UseKey, string> = {
  broadcast: "Play your songs on HGC Radio, live and on Auto DJ, on the website and the app.",
  promotional: "Short clips and features about your music.",
  likeness: "Use your name, photo, biography and album artwork to promote you.",
  store: "List the album for sale in the HGC Radio music store.",
  download: "Sell downloads of the songs. Needs store listing too.",
  rewards: "Take part in HGC Radio rewards campaigns.",
};

function UsesAndOrgs({ form, update, agencies }: { form: Form; update: Update; agencies: Agency[] }) {
  const selected = new Map(form.agencies.map((s) => [s.agency, s]));
  const toggle = (ag: Agency) => {
    if (selected.has(ag._id)) update({ agencies: form.agencies.filter((s) => s.agency !== ag._id) });
    else
      update({
        agencies: [
          ...form.agencies,
          { agency: ag._id, agencyName: ag.name, requestType: "notice", delivery: "self", memberName: form.applicant.legalName, memberNumber: form.applicant.pro === ag.name ? form.applicant.memberNumber : "" },
        ],
      });
  };
  const setSel = (id: string, patch: Partial<AgencySelection>) => update({ agencies: form.agencies.map((s) => (s.agency === id ? { ...s, ...patch } : s)) });

  return (
    <div className="space-y-5">
      <Card title="What HGC Radio may do">
        <div className="grid md:grid-cols-2 gap-2">
          {USE_KEYS.map((k) => (
            <label key={k} className="flex items-start gap-2 border border-white/10 bg-white/[0.03] p-3">
              <input type="checkbox" className="mt-1" checked={!!form.uses[k]} onChange={(e) => update({ uses: { ...form.uses, [k]: e.target.checked } })} />
              <span>
                <span className="block text-sm text-white">{USES[k]}</span>
                <span className="block text-xs text-gray-400">{USE_HELP[k]}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="grid md:grid-cols-2 gap-3 mt-4">
          <Field label="Where"><input className={inputCls} value={form.territory} onChange={(e) => update({ territory: e.target.value })} /></Field>
          <Field label="For how long"><input className={inputCls} value={form.term} onChange={(e) => update({ term: e.target.value })} /></Field>
        </div>
        <Field label="Limits (optional)" hint="Anything HGC Radio must not do, e.g. 'Not before 6 AM' or 'Song 4 not for promotion'." className="mt-3">
          <textarea className={`${inputCls} min-h-[70px]`} value={form.limitations} onChange={(e) => update({ limitations: e.target.value })} maxLength={2000} />
        </Field>
      </Card>

      <Card title="Organizations to inform">
        <p className="text-xs text-gray-400 mb-3">
          Choose each organization you belong to or that collects for your music. When everyone has signed, you get a letter for each, with the signed agreement attached.
          You can send it yourself, or have HGC Radio send it where HGC Radio has a checked contact for them.
        </p>
        <div className="space-y-2">
          {agencies.map((ag) => {
            const s = selected.get(ag._id);
            return (
              <div key={ag._id} className={`border p-3 ${s ? "border-second/40 bg-second/5" : "border-white/10 bg-white/[0.03]"}`}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={!!s} onChange={() => toggle(ag)} />
                  <span className="flex-1">
                    <span className="text-sm text-white font-medium">{ag.name}</span>
                    {ag.handles && <span className="block text-xs text-gray-400">{ag.handles}</span>}
                  </span>
                  {ag.website && <a href={ag.website} target="_blank" rel="noreferrer" className="text-xs text-second hover:underline">Website</a>}
                </label>
                {s && (
                  <div className="grid md:grid-cols-4 gap-3 mt-3">
                    <Field label="What to ask">
                      <select className={inputCls} value={s.requestType} onChange={(e) => setSel(ag._id, { requestType: e.target.value })}>
                        {Object.entries(REQUEST_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </Field>
                    <Field label="Who sends it" hint={!ag.hgcCanSend ? "HGC Radio has no checked contact for them yet." : undefined}>
                      <select className={inputCls} value={s.delivery} onChange={(e) => setSel(ag._id, { delivery: e.target.value as Delivery })}>
                        {(Object.keys(DELIVERY) as Delivery[]).filter((d) => d !== "hgc" || ag.hgcCanSend || s.delivery === "hgc").map((d) => <option key={d} value={d}>{DELIVERY[d]}</option>)}
                      </select>
                    </Field>
                    <Field label="Member name"><input className={inputCls} value={s.memberName || ""} onChange={(e) => setSel(ag._id, { memberName: e.target.value })} /></Field>
                    <Field label="Member number"><input className={inputCls} value={s.memberNumber || ""} onChange={(e) => setSel(ag._id, { memberNumber: e.target.value })} /></Field>
                    <Field label="Publisher / admin account" className="md:col-span-2"><input className={inputCls} value={s.publisherAccount || ""} onChange={(e) => setSel(ag._id, { publisherAccount: e.target.value })} /></Field>
                    <Field label="Titles they administer (optional)" className="md:col-span-2"><input className={inputCls} value={s.titlesAdministered || ""} onChange={(e) => setSel(ag._id, { titlesAdministered: e.target.value })} placeholder="All titles" /></Field>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ───────────── Step 5: review ───────────── */

function Review({ form, update, validation, agencies }: { form: Form; update: Update; validation: Validation; agencies: Agency[] }) {
  const holderName = (id: string) => {
    const h = form.holders.find((x) => x._id === id);
    return h?.isApplicant ? form.applicant.legalName || "You" : h?.legalName || "?";
  };
  const signers = form.holders.filter((h) => h.isApplicant || form.tracks.some((t) => t.rights.some((r) => r.holderId === h._id)));
  const agencyName = (id: string) => agencies.find((a) => a._id === id)?.name || form.agencies.find((a) => a.agency === id)?.agencyName || "";

  return (
    <div className="space-y-5">
      <Messages errors={validation.errors.filter((e) => !e.startsWith("Confirm that the information"))} warnings={validation.warnings} />
      <p className="text-xs text-gray-500">These checks reflect your last save. Save to re-check.</p>

      <Card title="Songs">
        <div className="space-y-2 text-sm">
          {form.tracks.map((t, i) => (
            <div key={i}>
              <p className="text-white">{t.trackNo}. {t.title || "Untitled"} {t.isrc && <span className="text-xs text-gray-400">· {t.isrc}</span>}</p>
              <p className="text-xs text-gray-400">{t.rights.map((r) => `${holderName(r.holderId)}: ${RIGHTS_TYPES[r.rightsType]} ${r.share}%`).join(" · ") || "No owners"}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid md:grid-cols-2 gap-5">
        <Card title="Who signs">
          <ul className="text-sm space-y-1">
            {signers.map((h) => (
              <li key={h._id} className="text-gray-200">
                {h.isApplicant ? `${form.applicant.legalName || "You"} (you, in your account)` : `${h.legalName} — link emailed to ${h.email || "?"}`}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Permissions">
          <ul className="text-sm space-y-1">
            {USE_KEYS.map((k) => (
              <li key={k} className={form.uses[k] ? "text-green-300" : "text-gray-500"}>{form.uses[k] ? "✓" : "✗"} {USES[k]}</li>
            ))}
          </ul>
          <p className="text-xs text-gray-400 mt-2">{form.territory} · {form.term}</p>
        </Card>
      </div>

      <Card title="Organizations">
        {form.agencies.length === 0 ? (
          <p className="text-sm text-gray-400">None chosen.</p>
        ) : (
          <ul className="text-sm space-y-1">
            {form.agencies.map((s) => (
              <li key={s.agency} className="text-gray-200">{agencyName(s.agency)}: {REQUEST_TYPES[s.requestType]} · {DELIVERY[s.delivery]}</li>
            ))}
          </ul>
        )}
      </Card>

      <label className="flex items-start gap-2 text-sm text-white">
        <input type="checkbox" className="mt-1" checked={form.accuracyConfirmed} onChange={(e) => update({ accuracyConfirmed: e.target.checked })} />
        <span>
          The information above is accurate. I own or control the rights I am granting, or have written authority from whoever does, and I
          understand everyone listed must sign for their own share.
        </span>
      </label>
      <p className="text-xs text-gray-400">
        Submitting locks these answers into an agreement and emails each co-signer their link. You then sign it here. To change anything
        afterwards, you stop the signing, edit, and everyone signs the new version.
      </p>
    </div>
  );
}
