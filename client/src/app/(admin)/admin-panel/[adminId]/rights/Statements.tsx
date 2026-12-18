/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import { StatementView, inputAuto } from "@/components/rights/ui";
import { ADMIN_API, Statement, api, fail, thisMonth } from "@/utils/rights";

// Any artist's monthly statement: sales, love-gift payouts, rewards, withdrawals
export default function Statements({ token }: { token?: string }) {
  const [artists, setArtists] = useState<{ _id: string; name: string; email: string; username?: string }[]>([]);
  const [artistId, setArtistId] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [s, setS] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<{ artists: typeof artists }>(`${ADMIN_API}/statements/artists`, token).then((r) => setArtists(r.artists)).catch((e) => fail(e.message));
  }, [token]);

  useEffect(() => {
    if (!artistId || !/^\d{4}-\d{2}$/.test(month)) return;
    setLoading(true);
    api<{ statement: Statement }>(`${ADMIN_API}/statements?artistId=${artistId}&month=${month}`, token)
      .then((r) => setS(r.statement))
      .catch((e: any) => fail(e.message))
      .finally(() => setLoading(false));
  }, [artistId, month, token]);

  return (
    <div className="space-y-4">
      <div className="flex gap-3 flex-wrap">
        <select className={`${inputAuto} min-w-[260px]`} value={artistId} onChange={(e) => { setS(null); setArtistId(e.target.value); }}>
          <option value="">Choose an artist…</option>
          {artists.map((a) => <option key={a._id} value={a._id}>{a.name}{a.username ? ` (@${a.username})` : ""} — {a.email}</option>)}
        </select>
        <input type="month" className={`${inputAuto}`} value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} />
      </div>
      {!artistId ? (
        <p className="text-sm text-gray-400">Choose an artist to see their month.</p>
      ) : loading && !s ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : s ? (
        <StatementView s={s} />
      ) : null}
    </div>
  );
}
