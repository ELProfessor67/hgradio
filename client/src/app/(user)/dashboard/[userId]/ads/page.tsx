/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useData } from "@/context/Context";
import { PageLoading } from "@/utils/Loading";
import ArtistShell from "@/components/rights/ArtistShell";
import { Card } from "@/components/rights/ui";
import AdBadge from "@/components/ads/AdBadge";
import { fail } from "@/utils/rights";
import {
  Ad,
  AdsConfig,
  TEMPLATES,
  Template,
  USER_ADS_API,
  adsApi,
  fmtUtcDay,
  lastDay,
  money,
} from "@/utils/ads";

/*
  The advertiser's ads: each one's status and numbers, and a way to start a
  new one by picking a template.
*/

export default function MyAdsPage() {
  const { userData } = useData();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [ads, setAds] = useState<Ad[] | null>(null);
  const [config, setConfig] = useState<AdsConfig | null>(null);
  const [eligible, setEligible] = useState(true);
  const [creating, setCreating] = useState<Template | "">("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    if (!userData.token) return;
    try {
      const [list, cfg] = await Promise.all([
        adsApi<{ ads: Ad[] }>(USER_ADS_API, userData.token),
        adsApi<{ config: AdsConfig; eligible: boolean }>(`${USER_ADS_API}/config`, userData.token),
      ]);
      setAds(list.ads);
      setConfig(cfg.config);
      setEligible(cfg.eligible);
      setLoadError("");
    } catch (e: any) {
      fail(e.message);
      // not an empty account: say it didn't load, and offer a retry
      setLoadError(e.message || "Couldn't load your ads.");
    }
  }, [userData.token]);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (template: Template) => {
    setCreating(template);
    try {
      const d = await adsApi<{ ad: Ad }>(USER_ADS_API, userData.token, { method: "POST", body: { template } });
      router.push(`/dashboard/${userData._id}/ads/${d.ad._id}`);
    } catch (e: any) {
      fail(e.message);
      setCreating("");
    }
  };

  if (!mounted) return <PageLoading />;
  // signed out (or the session ended): say so instead of "Loading…" forever
  if (!userData?.token || !userData?._id)
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="text-gray-300">Please log in to see your ads.</p>
        <a href="/login?next=ads" className="px-4 py-2 bg-second text-black font-semibold">Log in</a>
      </div>
    );
  if (loadError && ads === null)
    return (
      <ArtistShell title="Ads" crumb="Ads" back={{ href: `/dashboard/${userData._id}`, label: "Back to dashboard" }}>
        <p className="text-red-300">Your ads didn&apos;t load: {loadError}</p>
        <button
          type="button"
          className="mt-3 px-4 py-2 border border-white/20 text-white hover:bg-white/5"
          onClick={() => {
            setLoadError("");
            load();
          }}
        >
          Try again
        </button>
      </ArtistShell>
    );
  if (ads === null) return <PageLoading />;

  return (
    <ArtistShell title="Ads" crumb="Ads" back={{ href: `/dashboard/${userData._id}`, label: "Back to dashboard" }}>
      <div className="space-y-6">
        <Card title="Create an ad">
          {!eligible ? (
            <p className="text-sm text-gray-300">
              {config?.whoCanAdvertise === "approved_sellers"
                ? "Advertising is open to approved artists only."
                : "This account can't create ads."}
            </p>
          ) : (
            <>
              {!config?.open && (
                <p className="text-sm text-amber-300 mb-3">
                  HGC Radio isn&apos;t taking new ad orders yet. You can build an ad and save it as a draft; paying opens when prices are set.
                </p>
              )}
              <p className="text-sm text-gray-300 mb-4">
                Pick a template. Your ad shows on the HGC Radio website and app once our team approves it.
              </p>
              <div className="grid md:grid-cols-3 gap-3">
                {(Object.keys(TEMPLATES) as Template[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => create(t)}
                    disabled={Boolean(creating)}
                    className="text-left bg-white/5 border border-white/15 hover:border-second/60 p-4 transition disabled:opacity-50"
                  >
                    <div className="text-second font-semibold">{TEMPLATES[t].label}</div>
                    <div className="text-xs text-gray-300 mt-1">{TEMPLATES[t].about}</div>
                    {creating === t && <div className="text-xs text-gray-400 mt-2">Creating…</div>}
                  </button>
                ))}
              </div>
              {config?.open && (
                <p className="text-xs text-gray-400 mt-3">
                  Starter, 7 days: {money(config.starterPrice)} · Standard, 30 days: {money(config.standardPrice)} · Custom: {money(config.customPerDay)} a day
                </p>
              )}
            </>
          )}
        </Card>

        <Card title={`My ads (${ads.length})`}>
          {ads.length === 0 ? (
            <p className="text-sm text-gray-400">You haven&apos;t made any ads yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-400 border-b border-white/10">
                    <th className="py-2 pr-3 font-medium">Ad</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Dates</th>
                    <th className="py-2 pr-3 font-medium text-right">Views</th>
                    <th className="py-2 pr-3 font-medium text-right">Clicks</th>
                    <th className="py-2 pr-3 font-medium text-right">Click rate</th>
                  </tr>
                </thead>
                <tbody>
                  {ads.map((a) => (
                    <tr key={a._id} className="border-b border-white/5 hover:bg-white/5">
                      <td className="py-2 pr-3">
                        <Link href={`/dashboard/${userData._id}/ads/${a._id}`} className="text-white hover:text-second">
                          {a.name || a.headline || "Untitled ad"}
                        </Link>
                        <div className="text-xs text-gray-500">{TEMPLATES[a.template].label}</div>
                      </td>
                      <td className="py-2 pr-3"><AdBadge status={a.effectiveStatus} /></td>
                      <td className="py-2 pr-3 text-gray-300 whitespace-nowrap">
                        {a.startAt ? `${fmtUtcDay(a.startAt)} – ${fmtUtcDay(lastDay(a.endAt))}` : "—"}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{a.totals?.views ?? 0}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{a.totals?.clicks ?? 0}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{a.totals?.ctr ?? 0}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <p className="text-xs text-gray-500">
          A view counts when at least half the ad is on screen for 1 second. The same visitor is counted once every 30 minutes.
        </p>
      </div>
    </ArtistShell>
  );
}
