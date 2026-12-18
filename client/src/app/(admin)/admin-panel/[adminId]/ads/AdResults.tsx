/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import { Card, Field, inputCls } from "@/components/rights/ui";
import { fail } from "@/utils/rights";
import AdBadge from "@/components/ads/AdBadge";
import LoadError from "@/components/ads/LoadError";
import { ADMIN_ADS_API, AdStatus, adsApi, money, rowButton, rowOpener } from "@/utils/ads";

/* Views and clicks for every ad and every advertiser, over any date range. */

interface AdRow { _id: string; name: string; advertiserName: string; isHouse: boolean; status: AdStatus; views: number; clicks: number; ctr: number }
interface AdvRow { advertiser: string; advertiserName: string; ads: number; views: number; clicks: number; ctr: number; spent: number }

type Range = { from: string; to: string };

export default function AdResults({ token, onOpen, range, onRange }: { token?: string; onOpen: (id: string) => void; range: Range; onRange: (r: Range) => void }) {
  const { from, to } = range;
  const setFrom = (v: string) => onRange({ ...range, from: v });
  const setTo = (v: string) => onRange({ ...range, to: v });
  const [data, setData] = useState<{ ads: AdRow[]; advertisers: AdvRow[] } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    // only the answer for the range now on screen (a slower, older one is dropped)
    let current = true;
    adsApi<{ ads: AdRow[]; advertisers: AdvRow[] }>(`${ADMIN_ADS_API}/results?${p}`, token)
      .then((d) => {
        if (!current) return;
        setData(d);
        setLoadError("");
      })
      .catch((e: any) => {
        if (!current) return;
        fail(e.message);
        setLoadError(e.message || "the server didn't answer");
      });
    return () => {
      current = false;
    };
  }, [token, from, to, tries]);

  return (
    <div className="space-y-5">
      <div className="flex gap-3 flex-wrap items-end">
        <Field label="From (UTC day)"><input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      {loadError ? (
        <LoadError
          message={loadError}
          onRetry={() => {
            setLoadError("");
            setTries((n) => n + 1);
          }}
        />
      ) : !data ? (
        <p className="text-gray-400 text-sm">Loading…</p>
      ) : (
        <>
          <Card title="By advertiser">
            {data.advertisers.length === 0 ? (
              <p className="text-sm text-gray-400">No views in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-400 border-b border-white/10">
                      <th className="py-2 pr-3 font-medium">Advertiser</th>
                      <th className="py-2 pr-3 font-medium text-right">Ads</th>
                      <th className="py-2 pr-3 font-medium text-right">Views</th>
                      <th className="py-2 pr-3 font-medium text-right">Clicks</th>
                      <th className="py-2 pr-3 font-medium text-right">Click rate</th>
                      <th className="py-2 pr-3 font-medium text-right" title="Paid ads, all time, refunds left out">Paid (all time)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.advertisers.map((r) => (
                      <tr key={r.advertiser} className="border-b border-white/5">
                        <td className="py-2 pr-3">{r.advertiserName}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.ads}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.views}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.clicks}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.ctr}%</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{money(r.spent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="By ad">
            {data.ads.length === 0 ? (
              <p className="text-sm text-gray-400">No views in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-400 border-b border-white/10">
                      <th className="py-2 pr-3 font-medium">Ad</th>
                      <th className="py-2 pr-3 font-medium">Advertiser</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium text-right">Views</th>
                      <th className="py-2 pr-3 font-medium text-right">Clicks</th>
                      <th className="py-2 pr-3 font-medium text-right">Click rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ads.map((r) => (
                      <tr
                        key={r._id}
                        className={`border-b border-white/5 ${r.isHouse ? "" : "hover:bg-white/5 focus-within:bg-white/10 cursor-pointer"}`}
                        {...(r.isHouse ? {} : rowOpener(() => onOpen(r._id)))}
                      >
                        <td className="py-2 pr-3">
                          {r.isHouse ? r.name : <button {...rowButton(() => onOpen(r._id), r._id)}>{r.name}</button>}
                        </td>
                        <td className="py-2 pr-3 text-gray-300">{r.advertiserName}</td>
                        <td className="py-2 pr-3"><AdBadge status={r.status} /></td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.views}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.clicks}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.ctr}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
