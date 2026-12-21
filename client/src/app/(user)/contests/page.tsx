"use client";

import React from "react";
import Breadcrum from "@/components/Breadcrum";
import { Contest, contestTime, howToWin, prizeText, useContests } from "@/utils/contests";

/* Every contest that is running or about to start, with its prizes and terms. */

const place = (n: number) => ["1st", "2nd", "3rd"][n - 1] || `${n}th`;

const Row = ({ c }: { c: Contest }) => (
  <article className="bg-[#0b1834] border border-white/10 p-5 md:p-6">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl md:text-2xl font-semibold text-white">{c.title}</h2>
      <span className={`text-sm ${c.live ? "text-second" : "text-gray-300"}`}>{contestTime(c)}</span>
    </div>
    {c.description && <p className="mt-3 text-gray-200 whitespace-pre-line max-w-[70ch]">{c.description}</p>}
    <dl className="mt-4 grid sm:grid-cols-[8rem,1fr] gap-x-4 gap-y-2 text-sm">
      <dt className="text-gray-400">Open to</dt>
      <dd className="text-white">{c.audience === "artist" ? "Artists on HGC Radio" : "Listeners with an account"}</dd>
      <dt className="text-gray-400">How to win</dt>
      <dd className="text-white">{howToWin(c)}</dd>
      <dt className="text-gray-400">Prizes</dt>
      <dd className="text-white">
        {c.rewards.length === 0
          ? "To be announced"
          : c.winnerRule === "threshold"
            ? prizeText(c.rewards[0])
            : c.rewards.map((r) => <span key={r.place} className="block">{place(r.place)}: {prizeText(r)}</span>)}
      </dd>
    </dl>
    {c.terms && (
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-second">Terms</summary>
        <p className="mt-2 text-gray-300 whitespace-pre-line max-w-[70ch]">{c.terms}</p>
      </details>
    )}
  </article>
);

export default function ContestsPage() {
  const contests = useContests();
  return (
    <div>
      <Breadcrum mainTitle="Contests & Rewards" subTitle="Contests" />
      <div className="bg-[#071022] min-h-[50vh] py-10 px-3">
        <div className="max-w-[900px] mx-auto space-y-5">
          {contests === null ? (
            <p className="text-gray-300">Loading…</p>
          ) : contests.length === 0 ? (
            <p className="text-gray-300">No contests are running right now. New ones appear here as soon as they open.</p>
          ) : (
            contests.map((c) => <Row key={c.id} c={c} />)
          )}
        </div>
      </div>
    </div>
  );
}
