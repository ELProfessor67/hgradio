"use client";

import React, { useEffect, useRef, useState } from "react";
import AdCreative from "@/components/ads/AdCreative";
import { PUBLIC_ADS_API, Placement, ServedAd, trackAd } from "@/utils/ads";

/*
  An ad row on the website. Shows paid ads chosen by the server for this
  listener's location, then the station's house ads. If the server has nothing
  (or can't be reached), the page's own videos fill the row, as before Ads
  Manager existed.
*/

interface AdItem {
  videoSrc: string;
  link?: string;
}

interface AdsProps {
  items: AdItem[];
  placement?: Extract<Placement, "web_strip" | "web_home">;
  // Show a heading over the row: "Our Sponsors" only when a paid ad is in it
  heading?: boolean;
}

// Counts a view once at least half the ad has been on screen, in a tab the
// listener is looking at, for 1 second without a break
const Viewed = ({ ad, placement, children }: { ad: ServedAd; placement: Placement; children: React.ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let t: ReturnType<typeof setTimeout> | null = null;
    let done = false;
    let onScreen = false;
    const stop = () => {
      if (t) clearTimeout(t);
      t = null;
    };
    const check = () => {
      if (done) return;
      if (!onScreen || document.visibilityState !== "visible") return stop();
      t = t || setTimeout(() => {
        done = true;
        trackAd({ adId: ad.id, placement, type: "view" });
        io.disconnect();
        document.removeEventListener("visibilitychange", check);
      }, 1000);
    };
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]; // the newest: a fast scroll can bring in and out at once
        // 0.49: a browser may report 0.4999 at the half-way crossing
        onScreen = entry.intersectionRatio >= 0.49;
        check();
      },
      { threshold: [0, 0.49, 0.5, 0.6, 0.75, 1] }
    );
    io.observe(el);
    document.addEventListener("visibilitychange", check);
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", check);
    };
  }, [ad.id, placement]);
  return <div ref={ref}>{children}</div>;
};

const WAIT_MS = 1500;

const Ads = ({ items, placement = "web_strip", heading = false }: AdsProps) => {
  const slots = Math.max(1, items.length);
  const [served, setServed] = useState<ServedAd[] | null>(null);

  /*
    The ad server gets WAIT_MS. After that the page's own videos show, and a
    late answer is ignored, so a slow server never leaves the row empty and
    the row never swaps once something is playing.
  */
  useEffect(() => {
    let live = true;
    const ctrl = new AbortController();
    const settle = (ads: ServedAd[]) => live && setServed((prev) => prev ?? ads);
    const giveUp = setTimeout(() => {
      settle([]);
      ctrl.abort();
    }, WAIT_MS);
    fetch(`${PUBLIC_ADS_API}/serve?placement=${placement}&count=${slots}`, { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { ads: [] }))
      .then((d) => settle(Array.isArray(d.ads) ? d.ads : []))
      .catch(() => settle([]))
      .finally(() => clearTimeout(giveUp));
    return () => {
      live = false;
      clearTimeout(giveUp);
      ctrl.abort();
    };
  }, [placement, slots]);

  // Until the server answers, hold the row's height so the page doesn't jump
  const fallback = served ? items.slice(served.length, slots) : [];

  return (
    <>
    {heading && (
      // Same height before the answer, so the page doesn't jump
      <h2 className={`text-[2rem] font-bold pl-4 text-[#fff] bg-black ${served === null ? "invisible" : ""}`}>
        {served?.some((a) => a.sponsored) ? "Our Sponsors" : "From HGC Radio"}
      </h2>
    )}
    <div className="bg-black py-5 px-3 ">
      <div className="flex flex-col  md:flex-row gap-5  max-w-[1400px] mx-auto py-5">
        {served === null &&
          items.map((_, i) => <div key={`hold-${i}`} className="flex-1 aspect-video bg-white/5" />)}
        {served?.map((ad) => (
          <div key={ad.id} className="flex-1 min-w-0">
            <Viewed ad={ad} placement={placement}>
              <AdCreative ad={ad} sponsored={ad.sponsored} onOpen={() => trackAd({ adId: ad.id, placement, type: "click" }, true)} />
            </Viewed>
          </div>
        ))}
        {fallback.map((item, index) => (
          <div key={`page-${index}`} className="flex-1 min-w-0 overflow-hidden shadow-md aspect-video">
            <video src={item.videoSrc} autoPlay muted loop playsInline className="w-full h-full object-cover" />
          </div>
        ))}
      </div>
    </div>
    </>
  );
};

export default Ads;
