/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FaDownload } from "react-icons/fa";
import { Btn, Card, Field, Input, Modal, Pager, SectionTitle, Select, Table, Td, Textarea, dateStr, dateTimeStr, isoDay, label, toastError, toastOk, useBmiApi } from "./shared";

const yearAgo = () => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 1); return isoDay(d); };

const Reports = () => {
  const api = useBmiApi();
  const [reports, setReports] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(yearAgo());
  const [to, setTo] = useState(isoDay(new Date()));
  const [busy, setBusy] = useState("");

  const [records, setRecords] = useState<any[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [adding, setAdding] = useState<any>(null);

  const [audit, setAudit] = useState<any>({ entries: [], page: 1, totalPages: 1, total: 0 });
  const [aPage, setAPage] = useState(1);

  const loadRecords = useCallback(async () => {
    if (!api.ready) return;
    try { const r = await api.get("/records"); setRecords(r.records); setTypes(r.types); } catch (e) { toastError(e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready]);

  const loadAudit = useCallback(async () => {
    if (!api.ready) return;
    try { setAudit(await api.get(`/audit?page=${aPage}&limit=20`)); } catch (e) { toastError(e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready, aPage]);

  useEffect(() => {
    if (!api.ready) return;
    api.get("/reports").then((r) => setReports(r.reports)).catch(toastError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready]);
  useEffect(() => { loadRecords(); }, [loadRecords]);
  useEffect(() => { loadAudit(); }, [loadAudit]);

  const download = async (type: string) => {
    setBusy(type);
    try {
      await api.download(`/reports/${type}?from=${from}&to=${to}`);
      loadAudit();
    } catch (e) { toastError(e); } finally { setBusy(""); }
  };

  const saveRecord = async () => {
    try {
      await api.post("/records", adding);
      toastOk("Record saved");
      setAdding(null);
      loadRecords();
      loadAudit();
    } catch (e) { toastError(e); }
  };

  return (
    <div className="space-y-5">
      <Card>
        <SectionTitle right={
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-gray-400">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-[150px] py-1.5" /></label>
            <label className="text-xs text-gray-400">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-[150px] py-1.5" /></label>
          </div>
        }>Reports (CSV — opens in Excel or Google Sheets)</SectionTitle>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-2">
          {Object.entries(reports).map(([type, name]) => (
            <button key={type} onClick={() => download(type)} disabled={!!busy}
              className="flex items-center justify-between gap-3 text-left px-4 py-3 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-50">
              <span className="text-sm">{name}</span>
              <FaDownload className={busy === type ? "animate-pulse text-[#66FCF1]" : "text-gray-400"} size={13} />
            </button>
          ))}
        </div>
        <div className="px-4 pb-4 text-xs text-gray-500">
          Under the $385 arrangement, do not submit quarterly reports unless BMI confirms they are required. Music Use Reports are optional,
          but any music-use data supplied to another performing-rights licensor must also be supplied to BMI. Every download is logged below.
        </div>
      </Card>

      <Card>
        <SectionTitle right={<Btn kind="primary" onClick={() => setAdding({ type: "agreement", title: "", date: isoDay(new Date()), url: "", notes: "" })}>Add record</Btn>}>
          BMI agreements, correspondence & submitted reports
        </SectionTitle>
        <Table head={["Date", "Type", "Title", "Link", "Added by"]} empty={!records.length} minWidth={720}>
          {records.map((r) => (
            <tr key={r._id} className="border-b border-white/5">
              <Td className="whitespace-nowrap">{dateStr(r.date)}</Td>
              <Td className="text-xs">{label(r.type)}</Td>
              <Td>
                <div className="font-medium">{r.title}</div>
                {r.notes && <div className="text-xs text-gray-400">{r.notes}</div>}
              </Td>
              <Td>{r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="text-[#66FCF1] hover:underline text-xs">Open</a> : "—"}</Td>
              <Td className="text-xs text-gray-400 whitespace-nowrap">{r.createdByName}<div>{dateTimeStr(r.createdAt)}</div></Td>
            </tr>
          ))}
        </Table>
        <div className="px-4 py-3 text-xs text-gray-500">Records are kept permanently and cannot be deleted from the panel.</div>
      </Card>

      <Card>
        <SectionTitle>Change & report history</SectionTitle>
        <Table head={["When", "Who", "Action", "What"]} empty={!audit.entries.length} minWidth={720}>
          {audit.entries.map((a: any) => (
            <tr key={a._id} className="border-b border-white/5">
              <Td className="whitespace-nowrap text-gray-300">{dateTimeStr(a.createdAt)}</Td>
              <Td>{a.byName}</Td>
              <Td className="text-xs font-mono text-gray-400">{a.action}</Td>
              <Td className="text-xs">{a.summary}</Td>
            </tr>
          ))}
        </Table>
        <Pager page={audit.page} totalPages={audit.totalPages} total={audit.total} onPage={setAPage} />
      </Card>

      {adding && (
        <Modal title="Add BMI record" onClose={() => setAdding(null)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type"><Select value={adding.type} onChange={(e) => setAdding({ ...adding, type: e.target.value })} options={types.map((t) => [t, label(t)])} /></Field>
              <Field label="Date"><Input type="date" value={adding.date} onChange={(e) => setAdding({ ...adding, date: e.target.value })} /></Field>
            </div>
            <Field label="Title"><Input value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} placeholder="BMI Digital Multi-Use agreement — Tier 1" /></Field>
            <Field label="Link to the document" hint="Google Drive, Dropbox or wherever the file is stored."><Input value={adding.url} onChange={(e) => setAdding({ ...adding, url: e.target.value })} /></Field>
            <Field label="Notes"><Textarea value={adding.notes} onChange={(e) => setAdding({ ...adding, notes: e.target.value })} /></Field>
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setAdding(null)}>Cancel</Btn>
              <Btn kind="primary" onClick={saveRecord}>Save</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Reports;
