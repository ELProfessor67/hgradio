"use client";

import React, { useEffect, useRef } from "react";
import AdCreative from "@/components/ads/AdCreative";
import { PUBLIC_ADS_API, Placement, ServedAd, trackAd } from "@/utils/ads";
import { useFetched } from "@/utils/useFetched";

/* What every ad spot on the website shares: getting ads, and drawing one with its views and clicks counted. */

const pick = (d: unknown) => {
  const ads = (d as { ads?: ServedAd[] })?.ads;
  return Array.isArray(ads) ? ads : [];
};
const NONE: ServedAd[] = [];

export const useServedAds = (placement: Placement, count: number, waitMs = 0) =>
  useFetched<ServedAd[]>(PUBLIC_ADS_API && `${PUBLIC_ADS_API}/serve?placement=${placement}&count=${count}`, pick, NONE, waitMs);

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

export default function AdSlot({ ad, placement }: { ad: ServedAd; placement: Placement }) {
  return (
    <Viewed ad={ad} placement={placement}>
      <AdCreative ad={ad} compact={placement === "web_hero"} sponsored={ad.sponsored} onOpen={() => trackAd({ adId: ad.id, placement, type: "click" }, true)} />
    </Viewed>
  );
}

// An ad between two sections of a page. Nothing to show: takes no space.
export function InlineAd({ ad }: { ad?: ServedAd }) {
  if (!ad) return null;
  return (
    <div className="bg-black py-8 px-3">
      <div className="max-w-[900px] mx-auto">
        <AdSlot ad={ad} placement="web_inline" />
      </div>
    </div>
  );
}

// Two for a page to spread out as the listener scrolls: a banner first and a video later, when both exist
export const useInlineAds = (): (ServedAd | undefined)[] => {
  const ads = useServedAds("web_inline", 2) ?? NONE;
  const first = ads.find((a) => a.template === "banner") ?? ads[0];
  return [first, ads.find((a) => a !== first)];
};
