"use client";

import React from "react";
import AdSlot, { useServedAds } from "@/components/ads/AdSlot";
import type { Placement } from "@/utils/ads";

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

const WAIT_MS = 1500;

const Ads = ({ items, placement = "web_strip", heading = false }: AdsProps) => {
  const slots = Math.max(1, items.length);
  // The ad server gets WAIT_MS; after that the page's own videos show and the
  // row never swaps once something is playing.
  const served = useServedAds(placement, slots, WAIT_MS);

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
            <AdSlot ad={ad} placement={placement} />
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
