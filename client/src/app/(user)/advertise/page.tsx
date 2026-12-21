"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Breadcrum from "@/components/Breadcrum";
import { useData } from "@/context/Context";
import { AdsConfig, PACKAGES, PLACEMENTS, PUBLIC_ADS_API, Placement, money } from "@/utils/ads";
import { useFetched } from "@/utils/useFetched";

/* The public way into self-serve ads: what it is, what it costs, and sign up or log in. */

const pick = (d: unknown) => d as AdsConfig | false;

const STEPS = [
  ["Create your account", "It's free. If you already have one for buying or selling albums, use that."],
  ["Build your ad", "Upload an image or video and add your link. Artists can promote one of their albums in a click."],
  ["Choose who sees it", "Everywhere, or only the countries and US states you pick."],
  ["Choose where and when", "Pick the spots and dates, then pay by card."],
  ["We check it, then it runs", "Follow its views and clicks day by day from your dashboard."],
];

export default function AdvertisePage() {
  const { userData } = useData();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const config = useFetched<AdsConfig | false>(`${PUBLIC_ADS_API}/info`, pick, false);
  const signedIn = mounted && Boolean(userData?._id && userData?.token);

  const main = "inline-block bg-second text-black font-semibold px-6 py-3 hover:bg-second/90";
  const start = signedIn ? (
    <Link href={`/dashboard/${userData._id}/ads`} className={main}>Create an ad</Link>
  ) : (
    <div className="flex flex-wrap gap-3">
      <Link href="/registation?next=ads" className={main}>Create an account</Link>
      <Link href="/login?next=ads" className="inline-block border border-second text-second font-semibold px-6 py-3 hover:bg-second/10">Log in</Link>
    </div>
  );

  return (
    <div>
      <Breadcrum mainTitle="Advertise With Us" subTitle="Advertise" />
      <div className="bg-[#071022] text-white py-12 px-3">
        <div className="max-w-[1000px] mx-auto space-y-12">
          <section>
            <h2 className="text-2xl md:text-4xl font-bold max-w-[24ch]">Put your music, church or business in front of gospel listeners</h2>
            <p className="mt-4 mb-6 text-gray-200 max-w-[65ch]">Make the ad yourself, choose where in the world it shows, and see the results.</p>
            {start}
            {config && config.whoCanAdvertise === "approved_sellers" && (
              <p className="mt-4 text-sm text-amber-300">Advertising is open to approved artists only at the moment.</p>
            )}
          </section>

          <section>
            <h2 className="text-xl md:text-2xl font-semibold mb-4">How it works</h2>
            <ol className="space-y-3 list-decimal pl-6 marker:text-second">
              {STEPS.map(([title, text]) => (
                <li key={title} className="pl-1"><span className="font-semibold">{title}.</span> <span className="text-gray-300">{text}</span></li>
              ))}
            </ol>
          </section>

          <section>
            <h2 className="text-xl md:text-2xl font-semibold mb-4">Prices</h2>
            {config === null ? (
              <p className="text-gray-300">Loading…</p>
            ) : config && config.open ? (
              <dl className="border-t border-white/10">
                {([
                  [`${PACKAGES.starter.label}, ${PACKAGES.starter.days} days`, money(config.starterPrice)],
                  [`${PACKAGES.standard.label}, ${PACKAGES.standard.days} days`, money(config.standardPrice)],
                  ["Your own dates", `${money(config.customPerDay)} a day`],
                ]).map(([label, price]) => (
                  <div key={label} className="flex justify-between gap-4 py-3 border-b border-white/10">
                    <dt>{label}</dt>
                    <dd className="font-semibold tabular-nums">{price}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-gray-300 max-w-[65ch]">
                {config ? "We aren't taking orders yet. You can build your ad now and save it; you'll be able to pay once prices are set." : "Prices didn't load. You'll see them before you pay."}
              </p>
            )}
          </section>

          <section>
            <h2 className="text-xl md:text-2xl font-semibold mb-4">Where your ad can show</h2>
            <dl className="border-t border-white/10">
              {(Object.keys(PLACEMENTS) as Placement[]).map((p) => (
                <div key={p} className="grid sm:grid-cols-[14rem,1fr] gap-x-4 py-3 border-b border-white/10">
                  <dt className="font-semibold">{PLACEMENTS[p].label}</dt>
                  <dd className="text-gray-300">{PLACEMENTS[p].where}</dd>
                </div>
              ))}
            </dl>
          </section>

          {config && config.contentRules?.length > 0 && (
            <section>
              <h2 className="text-xl md:text-2xl font-semibold mb-4">What we don&apos;t accept</h2>
              <ul className="list-disc pl-6 text-gray-300 space-y-1">{config.contentRules.map((r) => <li key={r}>{r}</li>)}</ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
