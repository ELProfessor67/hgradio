/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card, Field, inputCls } from "@/components/rights/ui";
import LoadError from "@/components/ads/LoadError";
import DayBars from "@/components/analytics/DayBars";
import { addDaysIso, adsApi, countryName, money, todayIso } from "@/utils/ads";

/*
  Album page views, song plays and sales over a range of days. The admin sees
  every album (/api/admin/analytics/albums); an artist sees their own
  (/api/user/album-analytics). Contests count the same records, more strictly
  (backend/utils/rewardStandings.js).
*/

interface Data {
  from: string;
  to: string;
  countingSince: string | null;
  totals: { views: number; plays: number; visitors: number; sales: number; revenue: number };
  daily: { day: string; views: number; plays: number; sales: number }[];
  albums: { id: string; title: string; artist: string; views: number; plays: number; sales: number; revenue: number }[];
  songs: { id: string; name: string; album: string; artist: string; plays: number }[];
  countries: { country: string; views: number; plays: number }[];
  channels: { channel: string; views: number; plays: number }[];
}

const SERIES = [
  { key: "views", label: "Album views", color: "bg-second" },
  { key: "plays", label: "Song plays", color: "bg-sky-400" },
  { key: "sales", label: "Sales", color: "bg-amber-400" },
];
const PRESETS = [7, 30, 90];

const Table = ({ head, rows, empty }: { head: string[]; rows: (string | number | React.ReactNode)[][]; empty: string }) =>
  rows.length === 0 ? (
    <p className="text-sm text-gray-400">{empty}</p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-400 border-b border-white/10">
            {head.map((h, i) => <th key={h} className={`py-2 pr-3 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n} className="border-b border-white/5">
              {r.map((c, i) => <td key={i} className={`py-2 pr-3 ${i ? "text-right tabular-nums" : ""}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

export default function AlbumAnalytics({ url, token, showArtist }: { url: string; token?: string; showArtist: boolean }) {
  const [range, setRange] = useState(() => ({ from: addDaysIso(todayIso(), -29), to: todayIso() }));
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let current = true; // only the answer for the range now on screen
    adsApi<Data>(`${url}?from=${range.from}&to=${range.to}`, token)
      .then((d) => {
        if (!current) return;
        setData(d);
        setError("");
      })
      .catch((e: any) => current && setError(e.message || "the server didn't answer"));
    return () => {
      current = false;
    };
  }, [url, token, range, tries]);

  const names = (title: string, artist: string, href?: string) => (
    <>
      {href ? <Link href={href} className="text-white hover:text-second">{title}</Link> : <span className="text-white">{title}</span>}
      {artist && <span className="block text-xs text-gray-400">{artist}</span>}
    </>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From (UTC day)"><input type="date" className={inputCls} value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" className={inputCls} value={range.to} min={range.from} max={todayIso()} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></Field>
        {PRESETS.map((n) => (
          <button key={n} type="button" className="px-3 py-2 border border-white/20 text-sm text-white hover:bg-white/5" onClick={() => setRange({ from: addDaysIso(todayIso(), 1 - n), to: todayIso() })}>
            Last {n} days
          </button>
        ))}
      </div>

      {error ? (
        <LoadError message={error} onRetry={() => { setError(""); setTries((n) => n + 1); }} />
      ) : !data ? (
        <p className="text-gray-400 text-sm">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              ["Album views", data.totals.views.toLocaleString()],
              ["Song plays", data.totals.plays.toLocaleString()],
              ["Visitors", data.totals.visitors.toLocaleString()],
              ["Sales", data.totals.sales.toLocaleString()],
              ["Sales value", money(data.totals.revenue)],
            ].map(([label, value]) => (
              <div key={label} className="bg-white/5 border border-white/10 px-4 py-3">
                <div className="text-xs text-gray-400">{label}</div>
                <div className="text-2xl font-semibold text-white tabular-nums mt-0.5">{value}</div>
              </div>
            ))}
          </div>

          <DayBars days={data.daily.map(({ day, ...values }) => ({ day, values }))} series={SERIES} />

          <Card title="Albums">
            <Table
              head={["Album", "Views", "Plays", "Sales", "Sales value"]}
              rows={data.albums.map((a) => [names(a.title, showArtist ? a.artist : "", `/albums/${a.id}`), a.views, a.plays, a.sales, money(a.revenue)])}
              empty="Nothing in this period."
            />
          </Card>
          <Card title="Most played songs">
            <Table
              head={["Song", "Plays"]}
              rows={data.songs.map((s) => [names(s.name, [s.album, showArtist ? s.artist : ""].filter(Boolean).join(", ")), s.plays])}
              empty="No plays in this period."
            />
          </Card>
          <div className="grid md:grid-cols-2 gap-6">
            <Card title="By country">
              <Table head={["Country", "Views", "Plays"]} rows={data.countries.map((c) => [countryName(c.country), c.views, c.plays])} empty="Nothing in this period." />
            </Card>
            <Card title="Website and app">
              <Table head={["Where", "Views", "Plays"]} rows={data.channels.map((c) => [c.channel === "app" ? "App" : "Website", c.views, c.plays])} empty="Nothing in this period." />
            </Card>
          </div>

          <p className="text-xs text-gray-400 max-w-[80ch]">
            The same visitor counts once per album or song every 30 minutes. An artist&apos;s own visits, admins and search engines aren&apos;t counted.
            Contests are stricter: one visitor counts once a day per album or song.
            {data.countingSince
              ? ` Views and plays by date start on ${new Date(data.countingSince).toLocaleDateString(undefined, { dateStyle: "medium" })}; earlier plays were only kept as a running total.`
              : " Views and plays by date start with the first one after this page went live; earlier plays were only kept as a running total."}
          </p>
        </>
      )}
    </div>
  );
}
