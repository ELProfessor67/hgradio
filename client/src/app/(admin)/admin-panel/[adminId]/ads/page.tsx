/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FaBullhorn } from "react-icons/fa";
import { PageLoading } from "@/utils/Loading";
import { useData } from "@/context/Context";
import { btn, inputAuto, inputCls } from "@/components/rights/ui";
import { fail } from "@/utils/rights";
import AdBadge from "@/components/ads/AdBadge";
import LoadError from "@/components/ads/LoadError";
import { ADMIN_ADS_API, Ad, PAYMENT_LABEL, STATUS_LABEL, TEMPLATES, adsApi, fmtUtcDay, lastDay, money, rowButton, rowOpener } from "@/utils/ads";
import AdDetail from "./AdDetail";
import HouseAds from "./HouseAds";
import AdsSettings from "./AdsSettings";
import AdResults from "./AdResults";

/*
  Ads Manager: the queue of paid ads waiting for review, every ad with its
  status, the station's house ads, prices and rules, and results.
*/

const TABS = ["Review queue", "All ads", "House ads", "Prices & rules", "Results"] as const;
type Tab = (typeof TABS)[number];

interface Summary { counts: Record<string, number>; heldPayments: number }

function AdsAdmin() {
  const { userData } = useData();
  const token = userData.token;
  const focus = useSearchParams()?.get("focus");
  const router = useRouter();
  const pathname = usePathname();
  // Results' date range lives here, so opening an ad from Results and closing it keeps it
  const [range, setRange] = useState({ from: "", to: "" });
  const [tab, setTab] = useState<Tab>("Review queue");
  const [rows, setRows] = useState<Ad[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [viewing, setViewing] = useState<string | null>(focus && /^[a-f0-9]{24}$/i.test(focus) ? focus : null);

  useEffect(() => {
    if (focus && /^[a-f0-9]{24}$/i.test(focus)) setViewing(focus);
  }, [focus]);

  const listStatus = tab === "Review queue" ? "pending_review" : status;

  // Only the newest request may fill the list (a slow older one is dropped)
  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!token || (tab !== "Review queue" && tab !== "All ads")) return;
    const mine = ++latest.current;
    const params = new URLSearchParams({ page: String(page) });
    if (listStatus !== "all") params.set("status", listStatus);
    if (query && tab === "All ads") params.set("q", query);
    try {
      const [list, sum] = await Promise.all([
        adsApi<{ ads: Ad[]; total: number; pages: number }>(`${ADMIN_ADS_API}?${params}`, token),
        adsApi<Summary>(`${ADMIN_ADS_API}/summary`, token),
      ]);
      if (mine !== latest.current) return;
      setRows(list.ads);
      setLoadError("");
      setTotal(list.total);
      setPages(list.pages);
      setSummary(sum);
    } catch (e: any) {
      if (mine !== latest.current) return;
      fail(e.message);
      // not "no ads": say it didn't load
      setRows(null);
      setLoadError(e.message || "the server didn't answer");
    }
  }, [token, tab, page, listStatus, query]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuery(q.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const switchTab = (t: Tab) => {
    setTab(t);
    setPage(1);
    setRows(null);
  };
  const pick = (s: string) => {
    setTab("All ads");
    setStatus(s);
    setPage(1);
  };

  const chip = (active: boolean) =>
    `px-3.5 py-1.5 text-sm font-medium border transition-all ${active ? "bg-second/15 border-second/40 text-second" : "bg-white/5 border-white/10 text-gray-400 hover:text-white"}`;

  // Keyboard users go back to the row they opened, not the top of the page
  const lastOpened = useRef<string | null>(null);
  const open = (id: string) => {
    lastOpened.current = id;
    setViewing(id);
  };
  // The list (or Results) reloads after closing, so the row may take a moment
  // to come back. If it never does (approved out of the queue), the heading.
  useEffect(() => {
    if (viewing || !lastOpened.current) return;
    const id = lastOpened.current;
    let tries = 0;
    const t = setInterval(() => {
      const row = document.querySelector<HTMLElement>(`[data-ad-row="${id}"]`);
      if (!row && ++tries < 30) return;
      clearInterval(t);
      lastOpened.current = null;
      (row || document.querySelector<HTMLElement>("[data-ads-heading]"))?.focus();
    }, 100);
    return () => clearInterval(t);
  }, [viewing]);

  const closeDetail = () => {
    setViewing(null);
    // Drop ?focus= so a refresh doesn't reopen it and the same notification can open it again
    if (focus) router.replace(pathname);
    load();
  };
  // keyed: a different ad starts with a clean form, nothing typed for the last one
  if (viewing) return <AdDetail key={viewing} id={viewing} token={token} onClose={closeDetail} />;

  return (
    <div className="text-white">
      <div className="mb-6">
        <h2 tabIndex={-1} data-ads-heading className="text-2xl font-semibold flex items-center gap-2 focus:outline-none"><FaBullhorn className="text-second" /> Ads Manager</h2>
        <p className="text-sm text-gray-400 mt-1">Paid ads from listeners and artists. Nothing shows on the site or app until it&apos;s approved here.</p>
      </div>

      <div className="flex gap-2 flex-wrap mb-5">
        {TABS.map((t) => (
          <button key={t} className={chip(tab === t)} aria-pressed={tab === t} onClick={() => switchTab(t)}>
            {t}
            {t === "Review queue" && summary?.counts.pending_review ? ` (${summary.counts.pending_review})` : ""}
          </button>
        ))}
      </div>

      {tab === "House ads" && <HouseAds token={token} />}
      {tab === "Prices & rules" && <AdsSettings token={token} />}
      {tab === "Results" && <AdResults token={token} onOpen={open} range={range} onRange={setRange} />}

      {(tab === "Review queue" || tab === "All ads") && (
        <>
          {summary && tab === "All ads" && (
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-5">
              {(["pending_review", "approved", "running", "paused", "rejected", "ended"] as const).map((k) => (
                <button key={k} onClick={() => pick(k)} className={`text-left border p-3 hover:bg-white/10 ${status === k ? "bg-white/10 border-second/40" : "bg-white/5 border-white/10"}`}>
                  <p className="text-xs text-gray-400">{STATUS_LABEL[k]}</p>
                  <p className="text-2xl font-semibold">{summary.counts[k] || 0}</p>
                </button>
              ))}
            </div>
          )}
          {tab === "Review queue" && summary?.heldPayments ? (
            <p className="text-sm text-amber-300 mb-4">
              {summary.heldPayments} ad{summary.heldPayments === 1 ? " has a payment" : "s have payments"} held by Authorize.Net. Check {summary.heldPayments === 1 ? "it" : "them"} there before approving.
            </p>
          ) : null}

          {tab === "All ads" && (
            <div className="flex gap-3 flex-wrap mb-4">
              <input aria-label="Search ads" className={`${inputCls} max-w-[340px]`} placeholder="Search ad name, headline, advertiser" value={q} onChange={(e) => setQ(e.target.value)} />
              <select aria-label="Status" className={inputAuto} value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
                <option value="all">Every status</option>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          )}

          {loadError && !rows ? (
            <LoadError
              message={loadError}
              onRetry={() => {
                setLoadError("");
                load();
              }}
            />
          ) : !rows ? (
            <p className="text-gray-400 text-sm">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-gray-400 text-sm">
              {tab === "Review queue" ? "No ads waiting for review." : query || status !== "all" ? "No ads match these filters." : "No ads yet."}
            </p>
          ) : (
            <div className="overflow-x-auto border border-white/10">
              <table className="w-full text-sm">
                <thead className="bg-white/5">
                  <tr className="text-left text-gray-400">
                    <th className="p-3 font-medium">Ad</th>
                    <th className="p-3 font-medium">Advertiser</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium">Dates</th>
                    <th className="p-3 font-medium">Paid</th>
                    <th className="p-3 font-medium text-right">Views</th>
                    <th className="p-3 font-medium text-right">Clicks</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr
                      key={a._id}
                      {...rowOpener(() => open(a._id))}
                      className="border-t border-white/10 hover:bg-white/5 focus-within:bg-white/10 cursor-pointer"
                    >
                      <td className="p-3">
                        <button {...rowButton(() => open(a._id), a._id)}>
                          <span className="text-white">{a.name || a.headline || "Untitled ad"}</span>
                        </button>
                        <p className="text-xs text-gray-400">{TEMPLATES[a.template].label}</p>
                      </td>
                      <td className="p-3">
                        <p>{a.advertiserName}</p>
                        <p className="text-xs text-gray-400">{a.advertiserEmail}</p>
                      </td>
                      <td className="p-3"><AdBadge status={a.effectiveStatus} /></td>
                      <td className="p-3 whitespace-nowrap text-gray-300">{a.startAt ? `${fmtUtcDay(a.startAt)} – ${fmtUtcDay(lastDay(a.endAt))}` : "—"}</td>
                      <td className="p-3 whitespace-nowrap">
                        {money(a.price)}
                        <span className={`block text-xs ${a.paymentStatus === "held" ? "text-amber-300" : "text-gray-400"}`}>{PAYMENT_LABEL[a.paymentStatus]}</span>
                      </td>
                      <td className="p-3 text-right tabular-nums">{a.totals?.views ?? 0}</td>
                      <td className="p-3 text-right tabular-nums">{a.totals?.clicks ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pages > 1 && (
            <div className="flex items-center gap-3 mt-4 text-sm">
              <button className={btn.small} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <span className="text-gray-400">Page {page} of {pages} · {total} ads</span>
              <button className={btn.small} disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AdsAdminPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <AdsAdmin />
    </Suspense>
  );
}
