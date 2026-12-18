/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useData } from "@/context/Context";
import { PageLoading } from "@/utils/Loading";
import ArtistShell from "@/components/rights/ArtistShell";
import { Agency, RightsRecord, USER_API, api, fail } from "@/utils/rights";
import Editor from "./Editor";
import StatusView from "./StatusView";

/*
  One album's authorization. While it's a draft (or returned for changes) the
  artist fills it in step by step; once submitted, the page shows who has
  signed, the documents, and each organization's letter.
*/
export default function RightsApplicationPage() {
  const { userData } = useData();
  const params = useParams<{ appId: string }>();
  const appId = params?.appId;
  const [mounted, setMounted] = useState(false);
  const [record, setRecord] = useState<RightsRecord | null>(null);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [error, setError] = useState("");

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    if (!userData.token || !appId) return;
    try {
      const [rec, ag] = await Promise.all([
        api<RightsRecord>(`${USER_API}/${appId}`, userData.token),
        api<{ agencies: Agency[] }>(`${USER_API}/agencies`, userData.token),
      ]);
      setRecord(rec);
      setAgencies(ag.agencies);
    } catch (e: any) {
      setError(e.message);
      fail(e.message);
    }
  }, [userData.token, appId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!mounted) return <PageLoading />;
  // signed out (or the session ended): say so instead of "Loading…" forever
  if (!userData.token)
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="text-gray-300">Please log in to see your music authorizations.</p>
        <a href="/login" className="px-4 py-2 bg-second text-black font-semibold">Log in</a>
      </div>
    );

  const back = { href: `/dashboard/${userData._id}/rights`, label: "All albums" };
  const app = record?.application;
  const title = app ? `${app.albumTitle} · ${app.passportNo}` : "Music Authorization";

  return (
    <ArtistShell title={title} crumb="Music authorization" back={back}>
      {error && !record ? (
        <p className="text-red-300">{error}</p>
      ) : !record || !app ? (
        <p className="text-gray-400">Loading…</p>
      ) : app.status === "draft" || app.status === "needs_changes" ? (
        <Editor record={record} agencies={agencies} token={userData.token} onChange={setRecord} />
      ) : (
        <StatusView record={record} agencies={agencies} token={userData.token} onChange={setRecord} reload={load} />
      )}
    </ArtistShell>
  );
}
