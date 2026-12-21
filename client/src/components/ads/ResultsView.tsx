"use client";

import React from "react";
import DayBars from "@/components/analytics/DayBars";
import { Results, countryName } from "@/utils/ads";

/*
  An ad's numbers: the 4 headline figures, a bar per day of its run, and the
  split by country and by website vs app. Shared by the advertiser's ad page
  and the admin's ad detail.
*/

const Stat = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="bg-white/5 border border-white/10 px-4 py-3">
    <div className="text-xs text-gray-400">{label}</div>
    <div className="text-2xl font-semibold text-white tabular-nums mt-0.5">{value}</div>
  </div>
);

const Split = ({ title, rows }: { title: string; rows: { label: string; views: number; clicks: number }[] }) => (
  <div>
    <div className="text-xs font-medium text-gray-300 mb-2">{title}</div>
    {rows.length === 0 ? (
      <div className="text-xs text-gray-500">No views yet.</div>
    ) : (
      <table className="w-full text-xs">
        <thead>
          <tr className="text-gray-500 text-left">
            <th className="font-normal pb-1"></th>
            <th className="font-normal pb-1 text-right">Views</th>
            <th className="font-normal pb-1 text-right">Clicks</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-white/5">
              <td className="py-1 text-gray-200">{r.label}</td>
              <td className="py-1 text-right tabular-nums">{r.views}</td>
              <td className="py-1 text-right tabular-nums">{r.clicks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

export default function ResultsView({ results, showDaysLeft = true }: { results: Results; showDaysLeft?: boolean }) {
  return (
    <div className="space-y-5">
      <div className={`grid gap-3 ${showDaysLeft ? "grid-cols-2 md:grid-cols-4" : "grid-cols-3"}`}>
        <Stat label="Views" value={results.views} />
        <Stat label="Clicks" value={results.clicks} />
        <Stat label="Click rate" value={`${results.ctr}%`} />
        {showDaysLeft && <Stat label="Days left" value={results.daysLeft} />}
      </div>

      <DayBars
        days={results.daily.map(({ day, ...values }) => ({ day, values }))}
        series={[{ key: "views", label: "Views", color: "bg-second" }, { key: "clicks", label: "Clicks", color: "bg-sky-400" }]}
      />

      <div className="grid md:grid-cols-2 gap-5">
        <Split title="By country" rows={results.byCountry.slice(0, 15).map((r) => ({ label: countryName(r.country), views: r.views, clicks: r.clicks }))} />
        <Split title="Website vs app" rows={results.byChannel.map((r) => ({ label: r.channel === "web" ? "Website" : "App", views: r.views, clicks: r.clicks }))} />
      </div>
    </div>
  );
}
