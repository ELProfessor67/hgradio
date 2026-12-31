"use client";

import React, { useSyncExternalStore } from "react";
import Link from "next/link";
import AdSlot, { useServedAds } from "@/components/ads/AdSlot";
import { HeroBox, HeroTextBox } from "@/utils/Util";
import { Contest, contestTime, prizeText, useContests } from "@/utils/contests";
import type { ServedAd } from "@/utils/ads";

/*
  The boxes that slide in either side of the home page's opening screen. The
  left one shows a contest that is running, the right one an ad. A side with
  neither takes the second ad, or keeps the station's own words.
*/

const WAIT_MS = 1500;

const ContestCard = ({ contest, more }: { contest: Contest; more: number }) => (
  <Link href="/contests" className="block bg-[#0b1834]/95 p-4 text-center text-white">
    <span className="block text-xs font-semibold text-second">Contest on now</span>
    <span className="block text-lg font-semibold leading-snug mt-1 line-clamp-3">{contest.title}</span>
    {prizeText(contest.rewards[0]) && <span className="block text-sm mt-2 line-clamp-2">Win {prizeText(contest.rewards[0])}</span>}
    <span className="block text-xs text-gray-300 mt-1">{contestTime(contest)}</span>
    <span className="inline-block bg-second text-black text-sm font-semibold px-3 py-1.5 mt-3">
      {more ? `See all ${more + 1} contests` : "See how to win"}
    </span>
  </Link>
);

type Side = { contest: Contest; more: number } | { ad: ServedAd } | null;

const Promo = ({ side }: { side: NonNullable<Side> }) =>
  "contest" in side ? <ContestCard contest={side.contest} more={side.more} /> : <AdSlot ad={side.ad} placement="web_hero" />;

const useSides = (): [Side, Side] | null => {
  const ads = useServedAds("web_hero", 2, WAIT_MS);
  const contests = useContests(WAIT_MS);
  if (!ads || !contests) return null;
  const live = contests.filter((c) => c.live);
  const right: Side = ads[0] ? { ad: ads[0] } : null;
  const left: Side = live[0] ? { contest: live[0], more: live.length - 1 } : ads[1] ? { ad: ads[1] } : null;
  return [left, right];
};

// Tailwind's md. Only the layout in use is drawn: a hidden copy would still download a video ad
const WIDE = "(min-width: 768px)";
const onWidth = (changed: () => void) => {
  const q = window.matchMedia(WIDE);
  q.addEventListener("change", changed);
  return () => q.removeEventListener("change", changed);
};
const useWide = () => useSyncExternalStore(onWidth, () => window.matchMedia(WIDE).matches, () => true);

export default function HeroPromos({ children }: { children: React.ReactNode }) {
  const sides = useSides();
  const wide = useWide();
  const [left, right] = sides ?? [null, null];
  const words = (side: "left" | "right", texts: string[]) => <HeroTextBox direction={side} texts={texts} />;
  return (
    <>
      <div className="relative overflow-hidden">
        {children}
        {sides && wide && (
          <>
            {left ? <HeroBox direction="left"><Promo side={left} /></HeroBox> : words("left", ["Hallelujah Gospel Choice Radio Station", "The Revival Station"])}
            {right ? <HeroBox direction="right"><Promo side={right} /></HeroBox> : words("right", ["Hallelujah Gospel Choice Radio Station", "Your highest praise", "Radio Station"])}
          </>
        )}
      </div>
      {/* Phones have no room either side, so the same two sit just below */}
      {!wide && (left || right) && (
        <div className="bg-black p-3 space-y-3">
          {left && <Promo side={left} />}
          {right && <Promo side={right} />}
        </div>
      )}
    </>
  );
}
