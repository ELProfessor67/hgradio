/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageLoading } from "@/utils/Loading";
import { FaFileSignature } from "react-icons/fa";
import { useData } from "@/context/Context";
import { Badge, btn, inputAuto, inputCls } from "@/components/rights/ui";
import { ADMIN_API, APPLICATION_STATUSES, AppStatus, SUBMISSION_STATUSES, api, fail, fmtDay } from "@/utils/rights";
import RecordDetail from "./RecordDetail";
import Directory from "./Directory";
import Statements from "./Statements";
import RightsSettings from "./RightsSettings";

/*
  Music authorizations: every artist's record (who owns what, who has
  signed, what went to which organization and what they answered, which uses
  are cleared), the organization directory, artist statements and settings.
*/

interface Row {
  _id: string;
  passportNo: string;
  albumTitle: string;
  albumArtist: string;
  applicant: { legalName: string; stageName?: string };
  status: AppStatus;
  version: number;
  submittedAt?: string;
  executedAt?: string;
  updatedAt: string;
  songCount: number;
  songs: string[];
  cleared: number;
  signatures: { signed: number; total: number };
  submissions: { agencyName: string; status: string; version: number }[];
}

const TABS = ["Records", "Organizations", "Statements", "Settings"] as const;
type Tab = (typeof TABS)[number];

function RightsAdmin() {
  const { userData } = useData();
  const focus = useSearchParams()?.get("focus");
  const token = userData.token;
  const [tab, setTab] = useState<Tab>("Records");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [notice, setNotice] = useState("all");
  const [summary, setSummary] = useState<{ counts: Record<string, number>; hgcToSend: number; albumsOnHold: number } | null>(null);
  // a notification deep link opens its record straight away
  const [viewing, setViewing] = useState<string | null>(focus && /^[a-f0-9]{24}$/i.test(focus) ? focus : null);
  // a second notification clicked while already on this page changes only ?focus
  useEffect(() => {
    if (focus && /^[a-f0-9]{24}$/i.test(focus)) {
      setTab("Records");
      setViewing(focus);
    }
  }, [focus]);
  // the summary cards set both filters and go back to page 1
  const pick = (s: string, n: string) => {
    setPage(1);
    setStatus(s);
    setNotice(n);
  };

  const load = useCallback(async () => {
    if (!token) return;
    const params = new URLSearchParams({ page: String(page), status, notice });
    if (query) params.set("q", query);
    try {
      const [list, sum] = await Promise.all([
        api<{ records: Row[]; total: number; pages: number }>(`${ADMIN_API}?${params}`, token),
        api<{ counts: Record<string, number>; hgcToSend: number; albumsOnHold: number }>(`${ADMIN_API}/summary`, token),
      ]);
      setRows(list.records);
      setTotal(list.total);
      setPages(list.pages || 1);
      setSummary(sum);
    } catch (e: any) {
      fail(e.message);
      setRows([]);
    }
  }, [token, page, status, notice, query]);

  useEffect(() => {
    load();
  }, [load]);

  // search after typing stops
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuery(q.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const chip = (active: boolean) =>
    `px-3.5 py-1.5 text-sm font-medium border transition-all ${active ? "bg-second/15 border-second/40 text-second" : "bg-white/5 border-white/10 text-gray-400 hover:text-white"}`;

  if (viewing) return <RecordDetail id={viewing} token={token} onClose={() => { setViewing(null); load(); }} />;

  return (
    <div className="text-white">
      <div className="mb-6">
        <h2 className="text-2xl font-semibold flex items-center gap-2"><FaFileSignature className="text-second" /> Music Authorizations</h2>
        <p className="text-sm text-gray-400 mt-1">Artists&apos; signed permissions, rights holders, organization letters and replies, and what each song is cleared for.</p>
      </div>

      <div className="flex gap-2 flex-wrap mb-5">
        {TABS.map((t) => <button key={t} className={chip(tab === t)} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === "Organizations" && <Directory token={token} />}
      {tab === "Statements" && <Statements token={token} />}
      {tab === "Settings" && <RightsSettings token={token} />}

      {tab === "Records" && (
        <>
          {summary && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
              {[
                ["Awaiting signatures", summary.counts.awaiting_signatures || 0, () => pick("awaiting_signatures", "all")],
                ["Signed", summary.counts.executed || 0, () => pick("executed", "all")],
                ["Letters for HGC to send", summary.hgcToSend, () => pick("all", "hgc_ready")],
                ["Suspended", summary.counts.suspended || 0, () => pick("suspended", "all")],
                ["Albums on hold", summary.albumsOnHold, null],
              ].map(([label, n, onClick]: any) => (
                <button key={label} onClick={onClick || undefined} disabled={!onClick} className="text-left bg-white/5 border border-white/10 p-3 hover:bg-white/10 disabled:hover:bg-white/5">
                  <p className="text-xs text-gray-400">{label}</p>
                  <p className="text-2xl font-semibold">{n}</p>
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-3 flex-wrap mb-4">
            <input className={`${inputCls} max-w-[340px]`} placeholder="Search artist, album, song, rights holder, ISRC, record no." value={q} onChange={(e) => setQ(e.target.value)} />
            <select className={`${inputAuto}`} value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
              <option value="all">Every status</option>
              {Object.entries(APPLICATION_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className={`${inputAuto}`} value={notice} onChange={(e) => { setPage(1); setNotice(e.target.value); }}>
              <option value="all">Any organization status</option>
              <option value="hgc_ready">Letters for HGC to send</option>
              {Object.entries(SUBMISSION_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>

          {!rows ? (
            <p className="text-gray-400 text-sm">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-gray-400 text-sm">No authorizations{query || status !== "all" || notice !== "all" ? " match these filters" : " yet. Artists start them from their dashboard"}.</p>
          ) : (
            <div className="overflow-x-auto border border-white/10">
              <table className="w-full text-sm">
                <thead className="bg-white/5">
                  <tr className="text-left text-gray-400">
                    <th className="p-3 font-medium">Record</th>
                    <th className="p-3 font-medium">Artist / album</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium">Signatures</th>
                    <th className="p-3 font-medium">Organizations</th>
                    <th className="p-3 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} onClick={() => setViewing(r._id)} className="border-t border-white/10 hover:bg-white/5 cursor-pointer">
                      <td className="p-3 whitespace-nowrap text-gray-300">{r.passportNo}<span className="block text-[11px] text-gray-500">v{r.version}</span></td>
                      <td className="p-3">
                        <p className="text-white">{r.applicant?.legalName}{r.applicant?.stageName ? ` (${r.applicant.stageName})` : ""}</p>
                        <p className="text-xs text-gray-400">{r.albumTitle} · {r.songCount} song{r.songCount === 1 ? "" : "s"}</p>
                      </td>
                      <td className="p-3"><Badge status={r.status} label={APPLICATION_STATUSES[r.status]} /></td>
                      <td className="p-3 text-gray-300 whitespace-nowrap">{r.signatures.total ? `${r.signatures.signed} / ${r.signatures.total}` : "—"}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          {r.submissions.filter((s) => s.version === r.version).map((s) => <Badge key={s.agencyName} status={s.status} label={`${s.agencyName}: ${SUBMISSION_STATUSES[s.status]}`} />)}
                          {!r.submissions.length && <span className="text-xs text-gray-500">—</span>}
                        </div>
                      </td>
                      <td className="p-3 text-gray-400 whitespace-nowrap">{fmtDay(r.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pages > 1 && (
            <div className="flex items-center gap-3 mt-4 text-sm">
              <button className={btn.small} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <span className="text-gray-400">Page {page} of {pages} · {total} records</span>
              <button className={btn.small} disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* useSearchParams (for the ?focus deep link) needs a Suspense boundary */
export default function RightsAdminPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <RightsAdmin />
    </Suspense>
  );
}
