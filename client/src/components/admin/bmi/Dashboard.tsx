/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FaSyncAlt, FaExclamationTriangle } from "react-icons/fa";
import { Btn, Card, SectionTitle, money, num, dateTimeStr, dateStr, useBmiApi, toastError, toastOk, REVENUE_LABEL } from "./shared";

const meterTone = (pct: number, warnAt: number[]) => {
  const [w1 = 80, w2 = 90] = [...warnAt].sort((a, b) => a - b);
  if (pct >= 100) return { bar: "bg-red-500", text: "text-red-300" };
  if (pct >= w2) return { bar: "bg-orange-500", text: "text-orange-300" };
  if (pct >= w1) return { bar: "bg-amber-400", text: "text-amber-300" };
  return { bar: "bg-[#66FCF1]", text: "text-[#66FCF1]" };
};

const Meter = ({ title, used, limit, remaining, pct, fmt, warnAt, foot }: {
  title: string; used: number; limit: number; remaining: number; pct: number; fmt: (n: number) => string; warnAt: number[]; foot?: React.ReactNode;
}) => {
  const tone = meterTone(pct, warnAt);
  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs text-gray-400">{title}</div>
          <div className="text-2xl font-bold mt-1 tabular-nums">{fmt(used)}</div>
          <div className="text-xs text-gray-500">of {fmt(limit)} allowed</div>
        </div>
        <div className={`text-3xl font-bold tabular-nums ${tone.text}`}>{num(pct)}%</div>
      </div>
      <div className="relative h-3 rounded-full bg-white/10 overflow-hidden" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={title}>
        <div className={`h-full ${tone.bar} transition-all`} style={{ width: `${Math.min(100, pct)}%` }} />
        {warnAt.filter((w) => w < 100).map((w) => (
          <div key={w} className="absolute top-0 h-full w-px bg-white/40" style={{ left: `${w}%` }} title={`${w}% warning`} />
        ))}
      </div>
      <div className="flex justify-between text-xs text-gray-400">
        <span>Remaining: <span className={remaining < 0 ? "text-red-300 font-semibold" : "text-gray-200"}>{fmt(remaining)}</span></span>
        <span>Warnings at {warnAt.join(" / ")}%</span>
      </div>
      {foot}
    </Card>
  );
};

const Job = ({ name, job }: { name: string; job: any }) => (
  <div className="flex items-center justify-between text-xs py-1.5">
    <span className="text-gray-400">{name}</span>
    {job ? (
      <span className={job.ok ? "text-green-300" : "text-red-300"} title={job.error || job.icecastError || job.livekitError || ""}>
        {job.ok ? "OK" : "Failed"} · {dateTimeStr(job.at)}
      </span>
    ) : (
      <span className="text-gray-500">not run yet</span>
    )}
  </div>
);

const Dashboard = ({ onGo }: { onGo: (tab: string) => void }) => {
  const api = useBmiApi();
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (!api.ready) return;
    setBusy(true);
    try {
      setData(await api.get(`/status${refresh ? "?refresh=1" : ""}`));
      if (refresh) toastOk("Recalculated");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready]);

  useEffect(() => { load(); }, [load]);

  if (!data) return <Card className="p-10 text-center text-gray-400">{busy ? "Calculating…" : "No data yet."}</Card>;

  const s = data.status;
  const c = data.collector;
  const tier = s.tier;
  const nextTier = s.tiers[tier.index + 1];
  const maxPct = Math.max(s.revenue.pct, s.hours.pct);
  const [w1 = 80, w2 = 90] = [...s.warnAt].sort((a: number, b: number) => a - b);

  return (
    <div className="space-y-5">
      {/* Tier + period */}
      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-gray-400">Current BMI license</div>
          <div className="text-xl font-bold text-[#66FCF1]">{tier.name} — ${num(tier.fee, 0)}/year</div>
          <div className="text-xs text-gray-400 mt-1">
            {s.period.label}: {dateStr(s.period.from)} → {dateStr(s.period.to)}
            {s.period.periodEnd && <> · license year ends {dateStr(s.period.periodEnd)}</>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-400">Last calculated</div>
          <div className="text-sm">{dateTimeStr(s.calculatedAt)}</div>
          <Btn className="mt-2 inline-flex items-center gap-2" onClick={() => load(true)} disabled={busy}>
            <FaSyncAlt className={busy ? "animate-spin" : ""} size={11} /> Recalculate now
          </Btn>
        </div>
      </Card>

      {/* Upgrade banner */}
      {maxPct >= w1 && (
        <div className={`rounded-xl border p-4 flex gap-3 ${maxPct >= 100 ? "bg-red-500/10 border-red-400/30" : maxPct >= w2 ? "bg-orange-500/10 border-orange-400/30" : "bg-amber-500/10 border-amber-400/30"}`}>
          <FaExclamationTriangle className="mt-0.5 shrink-0" />
          <div className="text-sm">
            <div className="font-semibold">
              {maxPct >= 100 ? "License limit reached — upgrade now." : maxPct >= w2 ? "Prepare the BMI upgrade now." : "Approaching the license limit — management notified."}
            </div>
            {nextTier ? (
              <div className="text-gray-300 mt-0.5">
                Next tier: {nextTier.name} (${num(nextTier.fee, 0)}) — up to {money(nextTier.maxRevenue)} revenue and {num(nextTier.maxHours, 0)} streaming hours.
                {s.suggestedTier > tier.index && <> Current usage fits <b>{s.tiers[s.suggestedTier].name}</b>.</>}
              </div>
            ) : (
              <div className="text-gray-300 mt-0.5">This is the highest tier on file — contact BMI about the next arrangement.</div>
            )}
          </div>
        </div>
      )}

      {/* Meters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Meter
          title="Gross revenue (counted for BMI)"
          used={s.revenue.grossRevenue} limit={s.revenue.limit} remaining={s.revenue.remaining} pct={s.revenue.pct}
          fmt={money} warnAt={s.warnAt}
          foot={
            <div className="text-xs text-gray-400 border-t border-white/10 pt-3 space-y-1">
              {Object.entries(s.revenue.byCategory).length === 0 && <div>No counted revenue in this period.</div>}
              {Object.entries(s.revenue.byCategory as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                <div key={k} className="flex justify-between"><span>{REVENUE_LABEL[k] || k}</span><span className="tabular-nums text-gray-200">{money(v)}</span></div>
              ))}
              {s.revenue.excludedRevenue > 0 && (
                <div className="flex justify-between text-gray-500"><span>Excluded (charitable / not radio)</span><span className="tabular-nums">{money(s.revenue.excludedRevenue)}</span></div>
              )}
              <button className="text-[#66FCF1] hover:underline mt-1" onClick={() => onGo("revenue")}>Open revenue ledger →</button>
            </div>
          }
        />
        <Meter
          title={`Aggregate streaming hours (music${s.hoursBasis === "us_and_unknown" ? ", U.S. + unknown" : ""})`}
          used={s.hours.used} limit={s.hours.limit} remaining={s.hours.remaining} pct={s.hours.pct}
          fmt={(n) => `${num(n)} h`} warnAt={s.warnAt}
          foot={
            <div className="text-xs text-gray-400 border-t border-white/10 pt-3 space-y-1">
              <div className="flex justify-between"><span>Music — U.S.</span><span className="tabular-nums text-gray-200">{num(s.hours.musicUsHours)} h</span></div>
              <div className="flex justify-between"><span>Music — international</span><span className="tabular-nums text-gray-200">{num(s.hours.musicIntlHours)} h</span></div>
              <div className="flex justify-between"><span>Music — country unknown</span><span className="tabular-nums text-gray-200">{num(s.hours.musicUnknownHours)} h</span></div>
              <div className="flex justify-between text-gray-500"><span>Spoken word (excluded)</span><span className="tabular-nums">{num(s.hours.spokenHours)} h</span></div>
              <button className="text-[#66FCF1] hover:underline mt-1" onClick={() => onGo("listening")}>Open listening report →</button>
            </div>
          }
        />
      </div>

      {/* Data coverage — be honest about what is and is not being counted */}
      <Card>
        <SectionTitle>Data collection</SectionTitle>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2 text-sm">
            <Coverage ok label="Auto DJ listeners (Icecast)"
              detail={c.icecastDetailed ? "Per-listener sessions and countries." : "Listener count only — sessions and countries need the Icecast admin login on the server (ICECAST_ADMIN_USER / ICECAST_ADMIN_PASSWORD)."}
              warn={!c.icecastDetailed} />
            <Coverage
              ok={c.livekit && !c.jobs?.listeners?.livekitError}
              label="Live-show listeners (LiveKit)"
              detail={
                !c.livekit
                  ? "Switched off on this server (BMI_LIVEKIT=off) — live-show listening is not counted."
                  : c.jobs?.listeners?.livekitError
                  ? `NOT being counted right now: ${c.jobs.listeners.livekitError}. If this says 404, the DJ panel needs its room-listeners update deployed.`
                  : `Counted from the LiveKit room via the ${c.livekitVia}.`
              }
            />
            <Coverage ok label="Song plays" detail="Imported from the DJ panel's song history every 5 minutes." />
            <Coverage ok label="Revenue" detail="Love gifts, sponsor gifts and album sales imported every 15 minutes; enter ads and other income by hand." />
            {!c.enabled && <div className="text-red-300 text-xs">Collector is switched off on this server (BMI_COLLECTOR=off).</div>}
          </div>
          <div>
            <Job name="Listener count (every minute)" job={c.jobs?.listeners} />
            <Job name="Song plays (every 5 min)" job={c.jobs?.songs} />
            <Job name="Revenue import (every 15 min)" job={c.jobs?.revenue} />
            <Job name="Recalculate + alerts (hourly)" job={c.jobs?.recalc} />
            {data.now && (
              <div className="text-xs text-gray-400 mt-2">
                Listening now: <span className="text-white font-semibold">{data.now.total}</span> ({data.now.icecast} Auto DJ, {data.now.livekit} live) · {dateTimeStr(data.now.minute)}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Tier table */}
      <Card>
        <SectionTitle>BMI tiers</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[520px]">
            <thead>
              <tr className="text-left text-gray-400 border-b border-white/10">
                <th className="py-2.5 px-4 font-medium">Tier</th>
                <th className="py-2.5 px-4 font-medium text-right">Annual fee</th>
                <th className="py-2.5 px-4 font-medium text-right">Max gross revenue</th>
                <th className="py-2.5 px-4 font-medium text-right">Max streaming hours</th>
              </tr>
            </thead>
            <tbody>
              {s.tiers.map((t: any, i: number) => (
                <tr key={i} className={`border-b border-white/5 ${i === tier.index ? "bg-[#66FCF1]/10" : ""}`}>
                  <td className="py-2.5 px-4">{t.name}{i === tier.index && <span className="ml-2 text-xs text-[#66FCF1]">current</span>}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{money(t.fee)}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{money(t.maxRevenue)}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{num(t.maxHours, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

const Coverage = ({ ok, label, detail, warn }: { ok: boolean; label: string; detail: string; warn?: boolean }) => (
  <div className="flex gap-2">
    <span className={`mt-1 inline-block w-2 h-2 rounded-full shrink-0 ${!ok ? "bg-red-400" : warn ? "bg-amber-400" : "bg-green-400"}`} />
    <div>
      <div className="font-medium">{label}</div>
      <div className="text-xs text-gray-400">{detail}</div>
    </div>
  </div>
);

export default Dashboard;
