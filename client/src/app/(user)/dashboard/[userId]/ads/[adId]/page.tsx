/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
import { useData } from "@/context/Context";
import { PageLoading } from "@/utils/Loading";
import ArtistShell from "@/components/rights/ArtistShell";
import { fail } from "@/utils/rights";
import { Ad, AdsConfig, Results, USER_ADS_API, adsApi } from "@/utils/ads";
import Editor from "./Editor";
import Details from "./Details";

/*
  One ad. While it's a draft (or sent back with changes asked for) the
  advertiser builds it step by step; after that the page shows where it stands
  and its results.
*/
export default function AdPage() {
  const { userData } = useData();
  const params = useParams<{ adId: string }>();
  const adId = params?.adId;
  const [mounted, setMounted] = useState(false);
  const [ad, setAd] = useState<Ad | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [config, setConfig] = useState<AdsConfig | null>(null);
  const [error, setError] = useState("");
  const shown = useRef(false);

  useEffect(() => setMounted(true), []);

  // Returns the fresh ad (the editor uses it to tell what happened to a payment)
  const load = useCallback(async (): Promise<Ad | null> => {
    if (!userData.token || !adId) return null;
    try {
      const [one, cfg] = await Promise.all([
        adsApi<{ ad: Ad; results: Results }>(`${USER_ADS_API}/${adId}`, userData.token),
        adsApi<{ config: AdsConfig }>(`${USER_ADS_API}/config`, userData.token),
      ]);
      setAd(one.ad);
      shown.current = true;
      setResults(one.results);
      setConfig(cfg.config);
      setError("");
      return one.ad;
    } catch (e: any) {
      fail(e.message);
      // Once the ad is on screen, keep it: a failed refresh only gets the toast
      if (!shown.current) setError(e.message);
      return null;
    }
  }, [userData.token, adId]);

  // A card payment being checked: look again every 30 s until it's settled
  const pending = Boolean(ad?.paymentPending);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 30000);
    return () => clearInterval(t);
  }, [pending, load]);

  const reloadConfig = useCallback(async () => {
    if (!userData.token) return;
    const cfg = await adsApi<{ config: AdsConfig }>(`${USER_ADS_API}/config`, userData.token);
    setConfig(cfg.config);
  }, [userData.token]);

  useEffect(() => {
    load();
  }, [load]);

  if (!mounted) return <PageLoading />;
  // signed out (or the session ended): say so instead of "Loading…" forever
  if (!userData?.token || !userData?._id)
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="text-gray-300">Please log in to see your ads.</p>
        <a href="/login" className="px-4 py-2 bg-second text-black font-semibold">Log in</a>
      </div>
    );
  const back = { href: `/dashboard/${userData._id}/ads`, label: "All my ads" };
  if (error && !ad) {
    return (
      <ArtistShell title="Ad" crumb="Ads" back={back}>
        <p className="text-red-300">{error}</p>
        <button
          type="button"
          className="mt-3 px-4 py-2 border border-white/20 text-white hover:bg-white/5"
          onClick={() => {
            setError("");
            load();
          }}
        >
          Try again
        </button>
      </ArtistShell>
    );
  }
  if (!ad || !config || !results) return <PageLoading />;

  // A charge whose result is being checked: nothing can change, so show it read-only
  const editing = (ad.status === "draft" || ad.status === "rejected") && !ad.paymentPending;
  return (
    <ArtistShell title={ad.name || ad.headline || "New ad"} crumb="Ads" back={back}>
      {editing ? (
        <Editor ad={ad} config={config} token={userData.token} onChange={setAd} onSubmitted={load} onReload={load} onReloadConfig={reloadConfig} />
      ) : (
        <Details ad={ad} results={results} />
      )}
    </ArtistShell>
  );
}
