"use client";

import AboutUs, { Stats } from "@/components/AboutUs";
import Hero from "@/components/Hero";
import Review from "@/components/Review";
import Schedule from "@/components/Schedule";
import Team from "@/components/Team";
import Trending from "@/components/Trending";
import { InlineAd, useInlineAds } from "@/components/ads/AdSlot";
import { HomeAds } from "@/utils/Util";

export default function Home() {
  const [first, second] = useInlineAds();
  return (
    <div>
      <Hero />
      <AboutUs />
      <Trending />
      <InlineAd ad={first} />
      <Schedule />
      <Stats />
      <Team />
      <InlineAd ad={second} />
      <Review />
      <HomeAds />
    </div>
  );
}
