/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from "recharts";
import { Btn, Card, Chip, Input, Pager, SectionTitle, Table, Td, dateTimeStr, isoDay, num, toastError, useBmiApi } from "./shared";

const yearAgo = () => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 1); return isoDay(d); };

const Listening = () => {
  const api = useBmiApi();
  const [from, setFrom] = useState(yearAgo());
  const [to, setTo] = useState(isoDay(new Date()));
  const [unit, setUnit] = useState<"month" | "day">("month");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const [sessions, setSessions] = useState<any>({ sessions: [], page: 1, totalPages: 1, total: 0 });
  const [sPage, setSPage] = useState(1);
  const [sSource, setSSource] = useState("");
  const [openOnly, setOpenOnly] = useState(false);

  const load = useCallback(async () => {
    if (!api.ready) return;
    setLoading(true);
    try {
      setData(await api.get(`/listening?from=${from}&to=${to}&unit=${unit}`));
    } catch (e) { toastError(e); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready, from, to, unit]);

  const loadSessions = useCallback(async () => {
    if (!api.ready) return;
    try {
      const qs = new URLSearchParams({ page: String(sPage), limit: "20" });
      if (sSource) qs.set("source", sSource);
      if (openOnly) qs.set("open", "1");
      setSessions(await api.get(`/sessions?${qs}`));
    } catch (e) { toastError(e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready, sPage, sSource, openOnly]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadSessions(); }, [loadSessions]);

  const t = data?.totals;
  const coverage = t && t.sampledMinutes ? Math.round((t.livekitCoveredMinutes / t.sampledMinutes) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-gray-400">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-[160px]" /></label>
        <label className="text-xs text-gray-400">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-[160px]" /></label>
        <Chip active={unit === "month"} onClick={() => setUnit("month")}>Monthly</Chip>
        <Chip active={unit === "day"} onClick={() => setUnit("day")}>Daily</Chip>
        <Btn onClick={load} disabled={loading}>{loading ? "Loading…" : "Refresh"}</Btn>
      </div>

      {t && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Music hours (counted)" value={`${num(t.musicHours)} h`} accent />
          <Stat label="Music — U.S." value={`${num(t.musicUsHours)} h`} />
          <Stat label="Music — international" value={`${num(t.musicIntlHours)} h`} />
          <Stat label="Music — country unknown" value={`${num(t.musicUnknownHours)} h`} />
          <Stat label="Spoken word (excluded)" value={`${num(t.spokenHours)} h`} sub={`${t.spokenWindows} programme window${t.spokenWindows === 1 ? "" : "s"}`} />
          <Stat label="All listening" value={`${num(t.allHours)} h`} />
          <Stat label="Auto DJ / Live" value={`${num(t.icecastHours)} / ${num(t.livekitHours)} h`} />
          <Stat label="Live-show coverage" value={`${coverage}%`} sub="of minutes had LiveKit data" warn={coverage < 100} />
        </div>
      )}

      <Card>
        <SectionTitle>Listening hours by {unit}</SectionTitle>
        <div className="p-4 h-[320px]">
          {data?.series?.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="period" tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <Tooltip contentStyle={{ background: "#0b1630", border: "1px solid rgba(255,255,255,0.1)", color: "#fff" }} formatter={(v: any) => `${num(Number(v))} h`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="musicUsHours" stackId="a" name="Music U.S." fill="#66FCF1" />
                <Bar dataKey="musicIntlHours" stackId="a" name="Music international" fill="#a78bfa" />
                <Bar dataKey="musicUnknownHours" stackId="a" name="Music country unknown" fill="#64748b" />
                <Bar dataKey="spokenHours" stackId="a" name="Spoken word (excluded)" fill="#f59e0b" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-gray-400 text-sm">{loading ? "Loading…" : "No listening recorded in this range yet."}</div>
          )}
        </div>
      </Card>

      <Card>
        <SectionTitle right={
          <div className="flex flex-wrap gap-2">
            <Chip active={!sSource} onClick={() => { setSSource(""); setSPage(1); }}>All</Chip>
            <Chip active={sSource === "icecast"} onClick={() => { setSSource("icecast"); setSPage(1); }}>Auto DJ</Chip>
            <Chip active={sSource === "livekit"} onClick={() => { setSSource("livekit"); setSPage(1); }}>Live</Chip>
            <Chip active={openOnly} onClick={() => { setOpenOnly(!openOnly); setSPage(1); }}>Listening now</Chip>
          </div>
        }>Listening sessions</SectionTitle>
        <Table head={["Source", "Started", "Ended", "Duration", "Country", "Device"]} empty={!sessions.sessions.length}>
          {sessions.sessions.map((s: any) => {
            const secs = s.endedAt ? s.durationSec : (Date.now() - new Date(s.startedAt).getTime()) / 1000;
            return (
              <tr key={s._id} className="border-b border-white/5">
                <Td>{s.source === "icecast" ? "Auto DJ" : "Live"}</Td>
                <Td className="whitespace-nowrap">{dateTimeStr(s.startedAt)}</Td>
                <Td className="whitespace-nowrap">{s.endedAt ? dateTimeStr(s.endedAt) : <span className="text-green-300">listening</span>}</Td>
                <Td className="tabular-nums">{num(secs / 60, 0)} min</Td>
                <Td>{s.country}</Td>
                <Td className="text-xs text-gray-400 max-w-[260px] truncate">{s.userAgent || s.identity || "—"}</Td>
              </tr>
            );
          })}
        </Table>
        <Pager page={sessions.page} totalPages={sessions.totalPages} total={sessions.total} onPage={setSPage} />
        <div className="px-4 pb-3 text-xs text-gray-500">
          Each connection is its own session: a listener who leaves and returns counts twice, and two devices on one network count separately.
          Sessions appear only for sources with per-listener data (see Dashboard → Data collection).
        </div>
      </Card>
    </div>
  );
};

const Stat = ({ label, value, sub, accent, warn }: { label: string; value: string; sub?: string; accent?: boolean; warn?: boolean }) => (
  <Card className="p-4">
    <div className="text-xs text-gray-400">{label}</div>
    <div className={`text-xl font-bold mt-1 tabular-nums ${accent ? "text-[#66FCF1]" : warn ? "text-amber-300" : ""}`}>{value}</div>
    {sub && <div className="text-[11px] text-gray-500 mt-0.5">{sub}</div>}
  </Card>
);

export default Listening;
