/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FaSearch } from "react-icons/fa";
import { Btn, Card, Input, Pager, RightsBadge, SectionTitle, Table, Td, dateTimeStr, toastError, toastOk, useBmiApi } from "./shared";

const Plays = () => {
  const api = useBmiApi();
  const [data, setData] = useState<any>({ plays: [], page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!api.ready) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "25" });
      if (q) qs.set("q", q);
      setData(await api.get(`/plays?${qs}`));
    } catch (e) { toastError(e); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready, page, q]);

  useEffect(() => { load(); }, [load]);

  const importNow = async () => {
    try {
      await api.post("/run/songs", {});
      toastOk("Song history imported");
      load();
    } catch (e) { toastError(e); }
  };

  return (
    <Card>
      <SectionTitle right={
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(qInput.trim()); }} className="flex items-center gap-2">
            <div className="relative">
              <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={12} />
              <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Title, artist or album" className="pl-8 w-[220px] py-1.5" />
            </div>
            <Btn type="submit">Search</Btn>
          </form>
          <Btn onClick={importNow}>Import now</Btn>
        </div>
      }>Music plays — every track played on air</SectionTitle>
      <Table head={["Played", "Title", "Artist", "Album", "Duration", "Listeners", "Category", "Rights"]} empty={!data.plays.length} loading={loading} minWidth={900}>
        {data.plays.map((p: any) => (
          <tr key={p._id} className="border-b border-white/5 hover:bg-white/[0.03]">
            <Td className="whitespace-nowrap text-gray-300">{dateTimeStr(p.playedAt)}</Td>
            <Td className="font-medium">{p.title}</Td>
            <Td>{p.artist || "—"}</Td>
            <Td className="text-gray-400">{p.album || "—"}</Td>
            <Td className="tabular-nums whitespace-nowrap">
              {p.durationSec ? `${Math.floor(p.durationSec / 60)}:${String(p.durationSec % 60).padStart(2, "0")}` : "—"}
              {p.durationSource === "gap" && <span className="text-[10px] text-gray-500 ml-1" title="Estimated from the time until the next song">est.</span>}
            </Td>
            <Td className="tabular-nums">{p.listenersAtPlay ?? 0}</Td>
            <Td className="text-xs text-gray-300 whitespace-nowrap">{p.category}</Td>
            <Td>{p.work ? <RightsBadge status={p.work.rightsStatus} /> : "—"}</Td>
          </tr>
        ))}
      </Table>
      <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
      <div className="px-4 pb-3 text-xs text-gray-500">
        Imported from the DJ panel&apos;s song history every 5 minutes, covering Auto DJ and live shows. Fix rights details in Rights files — every play of that track updates with it.
      </div>
    </Card>
  );
};

export default Plays;
