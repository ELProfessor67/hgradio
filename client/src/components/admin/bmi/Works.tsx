/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FaSearch } from "react-icons/fa";
import {
  Btn, Card, Check, Chip, Field, Input, Modal, Pager, RightsBadge, RIGHTS_LABEL, SectionTitle, Select, Table, Td, Textarea,
  dateStr, isoDay, toastError, toastOk, useBmiApi,
} from "./shared";

const PROS: [string, string][] = [
  ["unknown", "Unknown"], ["BMI", "BMI"], ["ASCAP", "ASCAP"], ["SESAC", "SESAC"], ["GMR", "GMR"], ["Other", "Other PRO"], ["None", "None (not affiliated)"],
];

const Works = () => {
  const api = useBmiApi();
  const [data, setData] = useState<any>({ works: [], page: 1, totalPages: 1, total: 0, statusCounts: {} });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const load = useCallback(async () => {
    if (!api.ready) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "25" });
      if (status) qs.set("status", status);
      if (q) qs.set("q", q);
      setData(await api.get(`/works?${qs}`));
    } catch (e) { toastError(e); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready, page, status, q]);

  useEffect(() => { load(); }, [load]);

  const counts = data.statusCounts || {};
  const totalAll = Object.values(counts).reduce((a: number, b: any) => a + Number(b), 0);

  return (
    <div className="space-y-4">
      <div className="text-sm text-gray-400 max-w-3xl">
        One rights file per track. Files are created automatically the first time a track plays and start as
        <b className="text-amber-300"> Ownership incomplete</b>. A track is never marked independent just because the artist says they own it —
        an admin verifies the paperwork and sets the status.
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Chip active={!status} onClick={() => { setStatus(""); setPage(1); }}>All ({totalAll})</Chip>
        {Object.keys(RIGHTS_LABEL).map((s) => (
          <Chip key={s} active={status === s} onClick={() => { setStatus(s); setPage(1); }}>
            {RIGHTS_LABEL[s]} ({counts[s] || 0})
          </Chip>
        ))}
      </div>

      <Card>
        <SectionTitle right={
          <form onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(qInput.trim()); }} className="flex items-center gap-2">
            <div className="relative">
              <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={12} />
              <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Title, artist, writer, publisher" className="pl-8 w-[240px] py-1.5" />
            </div>
            <Btn type="submit">Search</Btn>
          </form>
        }>Rights files</SectionTitle>
        <Table head={["Title", "Artist", "Plays", "PRO", "Writers / publishers", "Category", "Status", ""]} empty={!data.works.length} loading={loading} minWidth={980}>
          {data.works.map((w: any) => (
            <tr key={w._id} className="border-b border-white/5 hover:bg-white/[0.03]">
              <Td className="font-medium">
                {w.title}
                {w.contentType === "spoken_word" && <span className="ml-2 text-[10px] text-amber-300 border border-amber-400/30 rounded px-1">spoken</span>}
              </Td>
              <Td>{w.artist || "—"}</Td>
              <Td className="tabular-nums">{w.plays}</Td>
              <Td>{w.pro === "Other" ? w.proOther || "Other" : w.pro}</Td>
              <Td className="text-xs text-gray-400 max-w-[220px]">
                {[w.songwriters?.join(", "), w.publishers?.join(", ")].filter(Boolean).join(" · ") || "—"}
              </Td>
              <Td className="text-xs whitespace-nowrap">{w.category}</Td>
              <Td><RightsBadge status={w.rightsStatus} /></Td>
              <Td><Btn onClick={() => setEditing(w)}>Edit</Btn></Td>
            </tr>
          ))}
        </Table>
        <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
      </Card>

      {editing && <WorkEditor work={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
};

const WorkEditor = ({ work, onClose, onSaved }: { work: any; onClose: () => void; onSaved: () => void }) => {
  const api = useBmiApi();
  const [f, setF] = useState<any>({
    contentType: work.contentType,
    artistLegalName: work.artistLegalName || "",
    artistContact: work.artistContact || "",
    songwriters: (work.songwriters || []).join("; "),
    publishers: (work.publishers || []).join("; "),
    masterOwner: work.masterOwner || "",
    compositionOwner: work.compositionOwner || "",
    pro: work.pro,
    proOther: work.proOther || "",
    agreementSigned: !!work.agreementSigned,
    agreementDate: isoDay(work.agreementDate),
    ownershipWarranty: !!work.ownershipWarranty,
    directLicenseGranted: !!work.directLicenseGranted,
    licenseExpiresAt: isoDay(work.licenseExpiresAt),
    bmiDirectLicenseNotice: work.bmiDirectLicenseNotice || "",
    rightsStatus: work.rightsStatus,
    notes: work.notes || "",
  });
  const [docs, setDocs] = useState<any[]>(work.documents || []);
  const [doc, setDoc] = useState({ name: "", url: "", note: "" });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (v: any) => setF((p: any) => ({ ...p, [k]: v?.target ? v.target.value : v }));

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/works/${work._id}`, f);
      toastOk("Rights file saved");
      onSaved();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };

  const addDoc = async () => {
    try {
      const r = await api.post(`/works/${work._id}/documents`, doc);
      setDocs(r.work.documents);
      setDoc({ name: "", url: "", note: "" });
      toastOk("Document added");
    } catch (e) { toastError(e); }
  };

  return (
    <Modal title={`${work.title} — ${work.artist || "unknown artist"}`} onClose={onClose} wide>
      <div className="space-y-5">
        {(work.declaredOwnership || work.declaredSignatureName) && (
          <div className="text-xs bg-white/5 border border-white/10 rounded-lg p-3 text-gray-300">
            Declared by the artist on album upload: <b>{work.declaredOwnership === "sole_owner" ? "sole owner" : work.declaredOwnership === "obtained_permission" ? "obtained permission" : work.declaredOwnership}</b>
            {work.declaredSignatureName && <> · signed &ldquo;{work.declaredSignatureName}&rdquo; {dateStr(work.declaredSignatureDate)}</>}
            <div className="text-gray-500 mt-1">This is the artist&apos;s own statement — evidence, not verification.</div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Content type" hint="Spoken word is left out of BMI music hours.">
            <Select value={f.contentType} onChange={set("contentType")} options={[["music", "Music"], ["spoken_word", "Spoken word (sermon, teaching…)"]]} />
          </Field>
          <Field label="Rights status">
            <Select value={f.rightsStatus} onChange={set("rightsStatus")} options={Object.entries(RIGHTS_LABEL)} />
          </Field>
          <Field label="Artist legal name"><Input value={f.artistLegalName} onChange={set("artistLegalName")} /></Field>
          <Field label="Artist business / contact information"><Input value={f.artistContact} onChange={set("artistContact")} /></Field>
          <Field label="Songwriters / composers" hint="Separate names with ;"><Input value={f.songwriters} onChange={set("songwriters")} /></Field>
          <Field label="Publishers" hint="Separate names with ;"><Input value={f.publishers} onChange={set("publishers")} /></Field>
          <Field label="Sound recording (master) owner"><Input value={f.masterOwner} onChange={set("masterOwner")} /></Field>
          <Field label="Underlying composition owner"><Input value={f.compositionOwner} onChange={set("compositionOwner")} /></Field>
          <Field label="Performing-rights organization"><Select value={f.pro} onChange={set("pro")} options={PROS} /></Field>
          {f.pro === "Other" && <Field label="Which PRO"><Input value={f.proOther} onChange={set("proOther")} /></Field>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-white/10 pt-4">
          <div className="space-y-2">
            <Check checked={f.agreementSigned} onChange={set("agreementSigned")}>Signed HGC artist agreement on file</Check>
            <Check checked={f.ownershipWarranty} onChange={set("ownershipWarranty")}>Ownership warranty given</Check>
            <Check checked={f.directLicenseGranted} onChange={set("directLicenseGranted")}>Direct license / permission granted to HGC</Check>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Agreement signed on"><Input type="date" value={f.agreementDate} onChange={set("agreementDate")} /></Field>
            <Field label="Expires (if any)"><Input type="date" value={f.licenseExpiresAt} onChange={set("licenseExpiresAt")} /></Field>
          </div>
          <Field label="BMI direct-license notification evidence"><Input value={f.bmiDirectLicenseNotice} onChange={set("bmiDirectLicenseNotice")} placeholder="Reference, date sent, link…" /></Field>
          <Field label="Notes"><Textarea value={f.notes} onChange={set("notes")} rows={2} /></Field>
        </div>

        <div className="border-t border-white/10 pt-4 space-y-2">
          <div className="text-sm font-semibold">Supporting documents</div>
          {docs.length === 0 && <div className="text-xs text-gray-500">None yet.</div>}
          {docs.map((d: any) => (
            <div key={d._id} className="text-sm flex flex-wrap gap-x-2">
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="text-[#66FCF1] hover:underline">{d.name}</a> : <span>{d.name}</span>}
              <span className="text-xs text-gray-500">{dateStr(d.addedAt)}{d.note ? ` · ${d.note}` : ""}</span>
            </div>
          ))}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_1fr_auto] gap-2 items-end">
            <Field label="Document"><Input value={doc.name} onChange={(e) => setDoc({ ...doc, name: e.target.value })} placeholder="Signed agreement.pdf" /></Field>
            <Field label="Link (Drive, Dropbox…)"><Input value={doc.url} onChange={(e) => setDoc({ ...doc, url: e.target.value })} /></Field>
            <Field label="Note"><Input value={doc.note} onChange={(e) => setDoc({ ...doc, note: e.target.value })} /></Field>
            <Btn onClick={addDoc} disabled={!doc.name.trim()}>Add</Btn>
          </div>
        </div>

        <div className="flex justify-between items-center border-t border-white/10 pt-4">
          <div className="text-xs text-gray-500">
            {work.updatedByName ? `Last edited by ${work.updatedByName}, ${dateStr(work.updatedAt)}` : "Never edited"}
          </div>
          <div className="flex gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn kind="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default Works;
