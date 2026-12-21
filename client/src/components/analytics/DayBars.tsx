import React from "react";

/* Side-by-side bars per UTC day, up to three measures on one scale. */

export interface Series { key: string; label: string; color: string } // color: a background class

export default function DayBars({ days, series }: { days: { day: string; values: Record<string, number> }[]; series: Series[] }) {
  if (!days.length) return null;
  const max = Math.max(1, ...days.flatMap((d) => series.map((s) => d.values[s.key] || 0)));
  const names = series.map((s) => s.label.toLowerCase());
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400 mb-2">
        <span>Per day (UTC)</span>
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1"><span className={`inline-block w-2.5 h-2.5 ${s.color}`} /> {s.label}</span>
        ))}
      </div>
      <div className="flex items-end gap-[3px] h-32 border-b border-white/10 overflow-x-auto" role="img" aria-label={`${names.join(" and ")} per day`}>
        {days.map((d) => (
          <div
            key={d.day}
            className="flex items-end gap-px h-full min-w-[10px] flex-1"
            title={`${d.day}: ${series.map((s, i) => `${d.values[s.key] || 0} ${names[i]}`).join(", ")}`}
          >
            {series.map((s) => {
              const v = d.values[s.key] || 0;
              return <div key={s.key} className={`${s.color} flex-1`} style={{ height: `${(v / max) * 100}%`, minHeight: v ? 2 : 0 }} />;
            })}
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-gray-500 mt-1">
        <span>{days[0].day}</span>
        <span>{days[days.length - 1].day}</span>
      </div>
    </div>
  );
}
