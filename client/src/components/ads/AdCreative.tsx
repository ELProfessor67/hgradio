/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useState } from "react";

// Visitors who asked their system for less motion get the video paused, with controls
const useReducedMotion = () => {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(q.matches);
    const on = (e: MediaQueryListEvent) => setReduce(e.matches);
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return reduce;
};

const hostOf = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
import type { Template } from "@/utils/ads";

/*
  Draws one ad in its template. Ads Manager previews ads with its own
  copy of this file (web/src/components/AdCreative.tsx): change both together.
*/

export interface CreativeAd {
  template: Template;
  mediaUrl: string;
  mediaType: "image" | "video" | "";
  headline: string;
  body: string;
  buttonLabel: string;
  link: string;
}

const Button = ({ label }: { label: string }) =>
  label ? (
    <span className="inline-block bg-second text-black text-xs md:text-sm font-semibold px-3 py-1.5 whitespace-nowrap">{label}</span>
  ) : null;

const Sponsored = () => (
  <span className="absolute top-2 left-2 z-10 bg-black/70 text-[10px] uppercase tracking-wider text-gray-200 px-1.5 py-0.5">Sponsored</span>
);

const Empty = ({ text }: { text: string }) => (
  <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-500 bg-white/5">{text}</div>
);

export default function AdCreative({
  ad,
  sponsored = false,
  onOpen,
  preview = false,
  compact = false,
}: {
  ad: CreativeAd;
  sponsored?: boolean;
  onOpen?: () => void;
  preview?: boolean; // in a preview the link doesn't navigate
  compact?: boolean; // a narrow box (the home page opening): small text above the button, so a full headline fits
}) {
  const reduce = useReducedMotion();
  let inner: React.ReactNode;

  if (ad.template === "spotlight") {
    inner = (
      <div className="flex gap-3 bg-[#111] border border-white/10 p-3 h-full">
        <div className="relative w-24 h-24 md:w-28 md:h-28 shrink-0 bg-white/5 overflow-hidden">
          {ad.mediaUrl ? <img src={ad.mediaUrl} alt="" className="w-full h-full object-cover" /> : <Empty text="Image" />}
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <div className="text-white font-semibold text-sm md:text-base leading-snug line-clamp-2">{ad.headline || "Title"}</div>
          <div className="text-gray-300 text-xs md:text-sm mt-1 line-clamp-2">{ad.body || "Two lines of text"}</div>
          <div className="mt-auto pt-2"><Button label={ad.buttonLabel} /></div>
        </div>
      </div>
    );
  } else if (ad.template === "video") {
    inner = (
      <div className="relative w-full h-full bg-black">
        {ad.mediaUrl ? (
          // Less motion asked for: the first frame only. No controls: the whole ad is
          // a link, so a play button inside it would open the advertiser's site.
          <video key={reduce ? "still" : "play"} src={ad.mediaUrl} autoPlay={!reduce} preload={reduce ? "metadata" : "auto"} muted loop playsInline className="w-full h-full object-cover" />
        ) : (
          <Empty text="Video" />
        )}
        {ad.buttonLabel && (
          <div className="absolute bottom-3 right-3"><Button label={ad.buttonLabel} /></div>
        )}
      </div>
    );
  } else {
    inner = (
      <div className="relative w-full h-full bg-black">
        {ad.mediaUrl ? <img src={ad.mediaUrl} alt="" className="w-full h-full object-cover" /> : <Empty text="Image" />}
        <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent ${compact ? "p-2 flex flex-col items-start gap-1.5" : "p-3 md:p-4 flex items-end justify-between gap-3"}`}>
          <div className={`text-white font-semibold leading-snug line-clamp-2 ${compact ? "text-xs" : "text-sm md:text-lg"}`}>{ad.headline || "Headline"}</div>
          <Button label={ad.buttonLabel} />
        </div>
      </div>
    );
  }

  const box = ad.template === "spotlight" ? "relative h-full" : "relative overflow-hidden shadow-md aspect-video";
  const content = (
    <>
      {sponsored && <Sponsored />}
      {inner}
    </>
  );

  if (!ad.link || preview) return <div className={box}>{content}</div>;
  return (
    <a
      href={ad.link}
      target="_blank"
      rel="noopener noreferrer sponsored"
      className={`${box} block`}
      onClick={onOpen}
      // a middle-click opens it in a new tab too
      onAuxClick={(e) => {
        if (e.button === 1) onOpen?.();
      }}
    >
      {content}
      {/* read with the ad's own text and button, not instead of them */}
      <span className="sr-only">
        {` Advertisement${hostOf(ad.link) ? ` from ${hostOf(ad.link)}` : ""}, opens in a new tab`}
      </span>
    </a>
  );
}
