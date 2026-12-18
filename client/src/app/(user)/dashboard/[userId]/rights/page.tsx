/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useData } from "@/context/Context";
import { PageLoading } from "@/utils/Loading";
import ArtistShell from "@/components/rights/ArtistShell";
import { Badge, Card, StatementView, btn, inputAuto } from "@/components/rights/ui";
import { APPLICATION_STATUSES, AppStatus, Statement, USER_API, api, fail, fmtDay, thisMonth } from "@/utils/rights";

/*
  The artist's music authorizations: one per album. Each album shows where its
  authorization stands; starting one prefills it from the album and profile.
  Below, the monthly statement of what the artist earned and was paid.
*/

interface Row {
  album: { _id: string; title: string; coverImg?: string; releaseYear?: number; approvalStatus: string; songCount: number; rightsHold: boolean };
  application: {
    _id: string;
    passportNo: string;
    status: AppStatus;
    version: number;
    submittedAt?: string;
    executedAt?: string;
    returnReason?: string;
    signatures: { signed: number; total: number } | null;
  } | null;
  withdrawn: { _id: string; passportNo: string; withdrawnAt: string }[];
}

export default function RightsHome() {
  const { userData } = useData();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [starting, setStarting] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [statement, setStatement] = useState<Statement | null>(null);
  const [stLoading, setStLoading] = useState(false);

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    if (!userData.token) return;
    try {
      const d = await api<{ albums: Row[] }>(USER_API, userData.token);
      setRows(d.albums);
    } catch (e: any) {
      fail(e.message);
      setRows([]);
    }
  }, [userData.token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!userData.token || !/^\d{4}-\d{2}$/.test(month)) return;
    setStLoading(true);
    api<{ statement: Statement }>(`${USER_API}/statement?month=${month}`, userData.token)
      .then((d) => setStatement(d.statement))
      .catch((e) => fail(e.message))
      .finally(() => setStLoading(false));
  }, [userData.token, month]);

  const open = async (row: Row) => {
    if (row.application) {
      router.push(`/dashboard/${userData._id}/rights/${row.application._id}`);
      return;
    }
    setStarting(row.album._id);
    try {
      const d = await api<{ application: { _id: string } }>(`${USER_API}/albums/${row.album._id}`, userData.token, { method: "POST" });
      router.push(`/dashboard/${userData._id}/rights/${d.application._id}`);
    } catch (e: any) {
      fail(e.message);
      setStarting("");
    }
  };

  if (!mounted) return <PageLoading />;
  // signed out (or the session ended): say so instead of "Loading…" forever
  if (!userData.token)
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="text-gray-300">Please log in to see your music authorizations.</p>
        <a href="/login" className="px-4 py-2 bg-second text-black font-semibold">Log in</a>
      </div>
    );

  return (
    <ArtistShell title="Music Authorizations" crumb="Music authorizations" back={{ href: `/dashboard/${userData._id}`, label: "Dashboard" }}>
      <div className="space-y-6">
        <Card>
          <p className="text-lg font-semibold text-white mb-1">Your music. Your rights. Your decision.</p>
          <p className="text-sm text-gray-300 leading-relaxed">
            For each album, tell HGC Radio exactly what it may do with your music: play it on air, use it to promote you, list it in the
            store. Everyone who owns a share of a song or recording signs for their own part, wherever they are: we email them a link.
            When everyone has signed, you get a signed copy and a letter for each organization you belong to (BMI, ASCAP, SoundExchange
            and others). Nothing you sign transfers ownership to HGC Radio.
          </p>
        </Card>

        <Card title="Your albums">
          {!rows ? (
            <p className="text-sm text-gray-400">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-gray-400">You haven&apos;t uploaded an album yet. Add one from your dashboard first.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {rows.map((row) => {
                const a = row.application;
                return (
                  <div key={row.album._id} className="py-3 flex items-center gap-4 flex-wrap">
                    <div className="w-14 h-14 bg-white/10 shrink-0 overflow-hidden relative">
                      {row.album.coverImg ? (
                        <Image src={row.album.coverImg} alt="" fill sizes="56px" className="object-cover" unoptimized />
                      ) : null}
                    </div>
                    <div className="flex-1 min-w-[200px]">
                      <p className="font-medium text-white">{row.album.title}</p>
                      <p className="text-xs text-gray-400">
                        {row.album.releaseYear || "—"} · {row.album.songCount ? `${row.album.songCount} songs` : "songs listed from airplay"}
                        {a && ` · ${a.passportNo}`}
                      </p>
                      {a?.status === "needs_changes" && a.returnReason && <p className="text-xs text-orange-300 mt-1">{a.returnReason}</p>}
                      {row.album.rightsHold && <p className="text-xs text-red-300 mt-1">Held off the site and store while HGC Radio reviews its rights.</p>}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      {a ? (
                        <>
                          <Badge status={a.status} label={APPLICATION_STATUSES[a.status]} />
                          {a.status === "awaiting_signatures" && a.signatures && (
                            <span className="text-xs text-gray-300">{a.signatures.signed} of {a.signatures.total} signed</span>
                          )}
                          {a.status === "executed" && <span className="text-xs text-gray-400">Signed {fmtDay(a.executedAt)}</span>}
                        </>
                      ) : (
                        <span className="text-xs text-gray-400">{row.withdrawn.length ? "Withdrawn; not authorized" : "Not started"}</span>
                      )}
                      <button className={a ? btn.ghost : btn.primary} disabled={starting === row.album._id} onClick={() => open(row)}>
                        {starting === row.album._id ? "Opening…" : a ? (a.status === "draft" || a.status === "needs_changes" ? "Continue" : "Open") : "Start"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card
          title="Statement"
          action={
            <input type="month" className={`${inputAuto}`} value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
          }
        >
          {stLoading && !statement ? <p className="text-sm text-gray-400">Loading…</p> : statement ? <StatementView s={statement} /> : null}
        </Card>
      </div>
    </ArtistShell>
  );
}
