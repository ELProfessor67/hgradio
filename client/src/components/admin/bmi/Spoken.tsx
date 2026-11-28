/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Btn, Card, Chip, Field, Input, Modal, SectionTitle, Select, Table, Td, Textarea, dateTimeStr, dateStr, isoDay, label, toastError, toastOk, useBmiApi } from "./shared";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// <input type="datetime-local"> works in local time; the API stores UTC
const toLocalInput = (d?: string | null) => {
  if (!d) return "";
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const blank = { title: "", host: "", category: "sermon", weekly: false, startAt: "", endAt: "", daysOfWeek: [] as number[], startTimeUtc: "", durationMin: 60, activeFrom: "", activeUntil: "", notes: "" };

const Spoken = () => {
  const api = useBmiApi();
  const [rows, setRows] = useState<any[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const load = useCallback(async () => {
    if (!api.ready) return;
    setLoading(true);
    try {
      const r = await api.get("/spoken");
      setRows(r.programs);
      setCats(r.categories);
    } catch (e) { toastError(e); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready]);

  useEffect(() => { load(); }, [load]);

  const remove = async (p: any) => {
    if (!confirm(`Delete "${p.title}"? Its listening minutes will count as music again.`)) return;
    try { await api.del(`/spoken/${p._id}`); toastOk("Deleted"); load(); } catch (e) { toastError(e); }
  };

  return (
    <div className="space-y-4">
      <div className="text-sm text-gray-400 max-w-3xl">
        BMI excludes spoken-word programming from Aggregate Streaming Hours (Violet&apos;s written confirmation). Every listening minute that falls
        inside a programme below is counted as spoken word, not music. Add weekly shows once as a weekly slot; add one-off broadcasts by date.
        Tracks marked &ldquo;Spoken word&rdquo; in Rights files are excluded automatically while they play.
      </div>
      <Card>
        <SectionTitle right={<Btn kind="primary" onClick={() => setEditing({ ...blank })}>Add programme</Btn>}>Spoken-word programmes</SectionTitle>
        <Table head={["Programme", "Host", "Category", "When", "Duration", "Entered by", ""]} empty={!rows.length} loading={loading} minWidth={880}>
          {rows.map((p) => (
            <tr key={p._id} className="border-b border-white/5">
              <Td className="font-medium">{p.title}</Td>
              <Td>{p.host || "—"}</Td>
              <Td>{label(p.category)}</Td>
              <Td className="text-xs whitespace-nowrap">
                {p.weekly ? (
                  <>
                    Every {p.daysOfWeek.map((d: number) => DAYS[d]).join(", ")} at {p.startTimeUtc} UTC
                    {(p.activeFrom || p.activeUntil) && <div className="text-gray-500">{dateStr(p.activeFrom)} → {p.activeUntil ? dateStr(p.activeUntil) : "ongoing"}</div>}
                  </>
                ) : (
                  <>{dateTimeStr(p.startAt)}<div className="text-gray-500">to {dateTimeStr(p.endAt)}</div></>
                )}
              </Td>
              <Td className="tabular-nums">{p.weekly ? p.durationMin : Math.round((new Date(p.endAt).getTime() - new Date(p.startAt).getTime()) / 60000)} min</Td>
              <Td className="text-xs text-gray-400">{p.createdByName}</Td>
              <Td className="whitespace-nowrap">
                <Btn onClick={() => setEditing({ ...p, startAt: toLocalInput(p.startAt), endAt: toLocalInput(p.endAt), activeFrom: isoDay(p.activeFrom), activeUntil: isoDay(p.activeUntil) })}>Edit</Btn>{" "}
                <Btn kind="danger" onClick={() => remove(p)}>Delete</Btn>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      {editing && <Editor initial={editing} cats={cats} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
};

const Editor = ({ initial, cats, onClose, onSaved }: { initial: any; cats: string[]; onClose: () => void; onSaved: () => void }) => {
  const api = useBmiApi();
  const [f, setF] = useState<any>(initial);
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: any) => setF((p: any) => ({ ...p, [k]: e?.target ? e.target.value : e }));

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        title: f.title, host: f.host, category: f.category, notes: f.notes, weekly: f.weekly,
        ...(f.weekly
          ? { daysOfWeek: f.daysOfWeek, startTimeUtc: f.startTimeUtc, durationMin: Number(f.durationMin), activeFrom: f.activeFrom || null, activeUntil: f.activeUntil || null, startAt: null, endAt: null }
          : { startAt: f.startAt ? new Date(f.startAt).toISOString() : null, endAt: f.endAt ? new Date(f.endAt).toISOString() : null }),
      };
      if (f._id) await api.patch(`/spoken/${f._id}`, body);
      else await api.post("/spoken", body);
      toastOk("Saved");
      onSaved();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };

  return (
    <Modal title={f._id ? "Edit programme" : "Add spoken-word programme"} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Programme title"><Input value={f.title} onChange={set("title")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Host"><Input value={f.host} onChange={set("host")} /></Field>
          <Field label="Category"><Select value={f.category} onChange={set("category")} options={cats.map((c) => [c, label(c)])} /></Field>
        </div>
        <div className="flex gap-2">
          <Chip active={!f.weekly} onClick={() => setF({ ...f, weekly: false })}>One-off broadcast</Chip>
          <Chip active={f.weekly} onClick={() => setF({ ...f, weekly: true })}>Weekly slot</Chip>
        </div>
        {f.weekly ? (
          <>
            <Field label="Days">
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((d, i) => (
                  <Chip key={d} active={f.daysOfWeek.includes(i)}
                    onClick={() => setF({ ...f, daysOfWeek: f.daysOfWeek.includes(i) ? f.daysOfWeek.filter((x: number) => x !== i) : [...f.daysOfWeek, i].sort() })}>{d}</Chip>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start time (UTC)" hint="The DJ schedule runs on UTC."><Input type="time" value={f.startTimeUtc} onChange={set("startTimeUtc")} /></Field>
              <Field label="Duration (minutes)"><Input type="number" min={1} value={f.durationMin} onChange={set("durationMin")} /></Field>
              <Field label="Runs from (optional)"><Input type="date" value={f.activeFrom} onChange={set("activeFrom")} /></Field>
              <Field label="Runs until (optional)"><Input type="date" value={f.activeUntil} onChange={set("activeUntil")} /></Field>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start (your local time)"><Input type="datetime-local" value={f.startAt} onChange={set("startAt")} /></Field>
            <Field label="End (your local time)"><Input type="datetime-local" value={f.endAt} onChange={set("endAt")} /></Field>
          </div>
        )}
        <Field label="Notes"><Textarea value={f.notes} onChange={set("notes")} rows={2} /></Field>
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn kind="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Btn>
        </div>
      </div>
    </Modal>
  );
};

export default Spoken;
