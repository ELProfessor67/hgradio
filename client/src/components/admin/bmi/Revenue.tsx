/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FaSearch } from "react-icons/fa";
import {
  Btn, Card, Check, Chip, Field, Input, Modal, Pager, SectionTitle, Select, Table, Td, Textarea,
  REVENUE_LABEL, dateStr, isoDay, money, toastError, toastOk, useBmiApi,
} from "./shared";

const ORIGIN: Record<string, string> = { manual: "Entered by hand", LoveGift: "Love gift (site)", Sponsor: "Sponsor gift (site)", AlbumSale: "Album sale (site)" };

const Revenue = () => {
  const api = useBmiApi();
  const [data, setData] = useState<any>({ entries: [], page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState("");
  const [counted, setCounted] = useState("");
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const load = useCallback(async () => {
    if (!api.ready) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "25" });
      if (category) qs.set("category", category);
      if (counted) qs.set("counted", counted);
      if (q) qs.set("q", q);
      setData(await api.get(`/revenue?${qs}`));
    } catch (e) { toastError(e); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready, page, category, counted, q]);

  useEffect(() => { load(); }, [load]);

  const remove = async (e: any) => {
    if (!confirm(`Delete ${money(e.amount)} from ${e.payer || "unknown"}? This is recorded in the change history.`)) return;
    try { await api.del(`/revenue/${e._id}`); toastOk("Deleted"); load(); } catch (err) { toastError(err); }
  };

  const importNow = async () => {
    try { await api.post("/run/revenue", {}); toastOk("Site payments imported"); load(); } catch (e) { toastError(e); }
  };

  return (
    <div className="space-y-4">
      <div className="text-sm text-gray-400 max-w-3xl">
        Gross revenue — money received, not profit. Love gifts, sponsor gifts and album sales come in automatically; enter advertising,
        commissions, referral income, barter and anything else received off-site by hand. Only contributions genuinely collected for
        remittance to a 501(c)(3) or other bona fide charity are excluded, and each one must be marked individually.
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Chip active={!counted} onClick={() => { setCounted(""); setPage(1); }}>All</Chip>
        <Chip active={counted === "1"} onClick={() => { setCounted("1"); setPage(1); }}>Counted for BMI</Chip>
        <Chip active={counted === "0"} onClick={() => { setCounted("0"); setPage(1); }}>Excluded</Chip>
        <span className="w-px h-6 bg-white/10 mx-1" />
        <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="w-[220px] py-1.5"
          options={[["", "All categories"], ...Object.entries(REVENUE_LABEL)]} />
      </div>

      <Card>
        <SectionTitle right={
          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(qInput.trim()); }} className="flex items-center gap-2">
              <div className="relative">
                <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={12} />
                <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Payer, description, transaction" className="pl-8 w-[230px] py-1.5" />
              </div>
              <Btn type="submit">Search</Btn>
            </form>
            <Btn onClick={importNow}>Import site payments</Btn>
            <Btn kind="primary" onClick={() => setEditing({ sourceModel: "manual", receivedAt: isoDay(new Date()), amount: "", category: "advertising", payer: "", description: "", radioConnected: true, charitableRemittance: false, charityName: "", noncashValuation: "", transactionId: "", supportingDoc: "" })}>Add revenue</Btn>
          </div>
        }>Revenue ledger</SectionTitle>
        <Table head={["Received", "Amount", "Category", "Payer / description", "Counted", "Origin", ""]} empty={!data.entries.length} loading={loading} minWidth={920}>
          {data.entries.map((e: any) => {
            const countedForBmi = e.radioConnected && !e.charitableRemittance;
            return (
              <tr key={e._id} className="border-b border-white/5 hover:bg-white/[0.03]">
                <Td className="whitespace-nowrap text-gray-300">{dateStr(e.receivedAt)}</Td>
                <Td className="tabular-nums font-bold">{money(e.amount)}</Td>
                <Td className="text-xs whitespace-nowrap">{REVENUE_LABEL[e.category] || e.category}</Td>
                <Td>
                  <div className="font-medium">{e.payer || "—"}</div>
                  <div className="text-xs text-gray-400 max-w-[320px] truncate">{e.description}</div>
                </Td>
                <Td>
                  {countedForBmi ? <span className="text-green-300 text-xs">Yes</span> : (
                    <span className="text-gray-400 text-xs">No — {e.charitableRemittance ? `charitable (${e.charityName})` : "not radio-connected"}</span>
                  )}
                </Td>
                <Td className="text-xs text-gray-400 whitespace-nowrap">{ORIGIN[e.sourceModel]}</Td>
                <Td className="whitespace-nowrap">
                  <Btn onClick={() => setEditing({ ...e, receivedAt: isoDay(e.receivedAt) })}>Edit</Btn>{" "}
                  {e.sourceModel === "manual" && <Btn kind="danger" onClick={() => remove(e)}>Delete</Btn>}
                </Td>
              </tr>
            );
          })}
        </Table>
        <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
      </Card>

      {editing && <Editor initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
};

const Editor = ({ initial, onClose, onSaved }: { initial: any; onClose: () => void; onSaved: () => void }) => {
  const api = useBmiApi();
  const [f, setF] = useState<any>(initial);
  const [saving, setSaving] = useState(false);
  const imported = f.sourceModel !== "manual";
  const set = (k: string) => (v: any) => setF((p: any) => ({ ...p, [k]: v?.target ? v.target.value : v }));

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...f, amount: Number(f.amount) };
      if (f._id) await api.patch(`/revenue/${f._id}`, body);
      else await api.post("/revenue", body);
      toastOk("Saved");
      onSaved();
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };

  return (
    <Modal title={f._id ? "Edit revenue entry" : "Add revenue"} onClose={onClose}>
      <div className="space-y-4">
        {imported && (
          <div className="text-xs bg-white/5 border border-white/10 rounded-lg p-3 text-gray-300">
            {ORIGIN[f.sourceModel]}{f.transactionId ? ` · transaction ${f.transactionId}` : ""}. Amount, payer and date come from the real payment and cannot be changed here.
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date received"><Input type="date" value={f.receivedAt} onChange={set("receivedAt")} disabled={imported} /></Field>
          <Field label="Gross amount (USD)"><Input type="number" min={0} step="0.01" value={f.amount} onChange={set("amount")} disabled={imported} /></Field>
        </div>
        <Field label="Category"><Select value={f.category} onChange={set("category")} options={Object.entries(REVENUE_LABEL)} /></Field>
        <Field label="Payer / source"><Input value={f.payer} onChange={set("payer")} disabled={imported} /></Field>
        <Field label="Description"><Textarea value={f.description} onChange={set("description")} rows={2} /></Field>
        {f.category === "barter" && (
          <Field label="How the non-cash value was set" hint="Record fair value of goods or services received.">
            <Input value={f.noncashValuation} onChange={set("noncashValuation")} disabled={imported} />
          </Field>
        )}
        <div className="space-y-2 border-t border-white/10 pt-4">
          <Check checked={f.radioConnected} onChange={set("radioConnected")}>Connected with the operation of the radio service</Check>
          <Check checked={f.charitableRemittance} onChange={set("charitableRemittance")}>
            Collected for remittance to a 501(c)(3) or other bona fide nonprofit charity (excluded from BMI revenue)
          </Check>
          {f.charitableRemittance && <Field label="Charity it is remitted to"><Input value={f.charityName} onChange={set("charityName")} /></Field>}
        </div>
        {!imported && <Field label="Transaction / reference ID"><Input value={f.transactionId} onChange={set("transactionId")} /></Field>}
        <Field label="Supporting document link"><Input value={f.supportingDoc} onChange={set("supportingDoc")} placeholder="Invoice, contract, receipt…" /></Field>
        <div className="flex justify-between items-center">
          <div className="text-xs text-gray-500">{f.updatedByName ? `Last edited by ${f.updatedByName}` : f.createdByName ? `Entered by ${f.createdByName}` : ""}</div>
          <div className="flex gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn kind="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default Revenue;
