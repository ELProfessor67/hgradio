/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import { FaFileImport, FaSearch } from "react-icons/fa";
import { Btn, Card, Check, Chip, Field, Input, SectionTitle, toastError, toastOk } from "@/components/admin/bmi/shared";
import { useData } from "@/context/Context";

const API = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/admin`;

/*
  Put music uploaded through the DJ panel onto an artist's website account.
  The DJ panel is only read; its copies are never changed.
*/
const PanelImportPage = () => {
  const { userData } = useData();
  const token = (userData as any)?.token as string | undefined;
  const call = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  };

  // 1. website account
  const [userQ, setUserQ] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [user, setUser] = useState<any>(null);
  // 2. panel artist name
  const [artist, setArtist] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [view, setView] = useState<"albums" | "playlists">("albums");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [price, setPrice] = useState("5");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    if (!token || userQ.trim().length < 2) { setUsers([]); return; }
    const t = setTimeout(() => {
      call(`/users?role=artist&limit=10&q=${encodeURIComponent(userQ.trim())}`).then((d) => setUsers(d.users || [])).catch(toastError);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userQ, token]);

  const loadPreview = async () => {
    if (!user) return toastError(new Error("Pick the website account first"));
    setBusy(true);
    setResult(null);
    try {
      const d = await call(`/panel-import/preview?userId=${user._id}&artist=${encodeURIComponent(artist.trim())}`);
      setPreview(d);
      setView(d.albums.length || !d.playlists.length ? "albums" : "playlists");
      setPicked(new Set());
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  const groups: any[] = preview ? preview[view] : [];
  const selectable = groups.filter((g) => !g.imported);

  const runImport = async () => {
    setBusy(true);
    try {
      const d = await call("/panel-import", {
        method: "POST",
        body: JSON.stringify({ userId: user._id, artist: preview.artist, keys: [...picked], price: Number(price), confirmRights: confirm }),
      });
      setResult(d);
      toastOk(`${d.created.length} album${d.created.length === 1 ? "" : "s"} added to ${user.name}`);
      await loadPreview();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  return (
    <div className="text-white space-y-6">
      <div>
        <div className="flex items-center gap-2 text-[#66FCF1]">
          <FaFileImport size={20} />
          <h1 className="text-2xl font-bold">Import from DJ panel</h1>
        </div>
        <p className="text-sm text-gray-400 mt-1 max-w-3xl">
          Put music that was uploaded through the DJ panel onto an artist&apos;s website account, so listeners and DJs can buy it.
          The DJ panel is only read — its own copies stay exactly as they are.
        </p>
      </div>

      <Card>
        <SectionTitle>1. Website account the albums go to</SectionTitle>
        <div className="p-4 space-y-3">
          {user ? (
            <div className="flex items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-lg px-3 py-2">
              <div>
                <div className="font-medium">{user.name} {user.username && <span className="text-gray-400 font-normal">@{user.username}</span>}</div>
                <div className="text-xs text-gray-400">{user.email} · {user.albumCount ?? "?"} albums on the website · ID {user._id}</div>
              </div>
              <Btn onClick={() => { setUser(null); setPreview(null); }}>Change</Btn>
            </div>
          ) : (
            <>
              <div className="relative max-w-md">
                <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={12} />
                <Input value={userQ} onChange={(e) => setUserQ(e.target.value)} placeholder="Search artists by name, email or username" className="pl-8" />
              </div>
              {users.map((u) => (
                <button key={u._id} onClick={() => { setUser(u); if (!artist) setArtist(u.name); }}
                  className="w-full max-w-md text-left px-3 py-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10">
                  <div className="text-sm font-medium">{u.name} {u.username && <span className="text-gray-400 font-normal">@{u.username}</span>}</div>
                  <div className="text-xs text-gray-400">{u.email} · {u.albumCount ?? 0} albums · ID {String(u._id).slice(-6)}</div>
                </button>
              ))}
            </>
          )}
        </div>
      </Card>

      <Card>
        <SectionTitle>2. Artist name as it appears in the DJ panel</SectionTitle>
        <form onSubmit={(e) => { e.preventDefault(); loadPreview(); }} className="p-4 flex flex-wrap items-end gap-2">
          <Field label="Matches any song whose artist contains this text" hint="e.g. “Wyatt” finds “Gary L. Wyatt” and “Gary Wyatt”.">
            <Input value={artist} onChange={(e) => setArtist(e.target.value)} className="w-[280px]" />
          </Field>
          <Btn type="submit" kind="primary" disabled={busy || !user || artist.trim().length < 3}>{busy && !preview ? "Looking…" : "Find uploads"}</Btn>
        </form>
      </Card>

      {preview && (
        <Card>
          <SectionTitle right={
            <div className="flex gap-2">
              <Chip active={view === "albums"} onClick={() => { setView("albums"); setPicked(new Set()); }}>By album name ({preview.albums.length})</Chip>
              <Chip active={view === "playlists"} onClick={() => { setView("playlists"); setPicked(new Set()); }}>By panel playlist ({preview.playlists.length})</Chip>
            </div>
          }>
            3. Found {preview.songCount} panel-uploaded song{preview.songCount === 1 ? "" : "s"} for &ldquo;{preview.artist}&rdquo;
          </SectionTitle>
          <div className="p-4 space-y-3">
            {preview.looseSongs > 0 && view === "albums" && (
              <div className="text-xs text-amber-300">
                {preview.looseSongs} song{preview.looseSongs === 1 ? " has" : "s have"} no album name — check &ldquo;By panel playlist&rdquo; for those.
              </div>
            )}
            {groups.length === 0 && <div className="text-sm text-gray-400">Nothing in this view.</div>}
            {selectable.length > 0 && (
              <div className="flex gap-2">
                <Btn onClick={() => setPicked(new Set(selectable.filter((g) => !g.sameTitle).map((g) => g.key)))}>Select all new</Btn>
                <Btn onClick={() => setPicked(new Set())}>Clear</Btn>
              </div>
            )}
            <div className="divide-y divide-white/5 border border-white/10 rounded-lg">
              {groups.map((g) => (
                <label key={g.key} className={`flex gap-3 px-3 py-2.5 ${g.imported ? "opacity-60" : "cursor-pointer hover:bg-white/[0.03]"}`}>
                  <input type="checkbox" className="mt-1 accent-[#66FCF1]" disabled={!!g.imported} checked={picked.has(g.key)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(g.key); else next.delete(g.key);
                      setPicked(next);
                    }} />
                  {g.cover
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={g.cover} alt="" className="w-12 h-12 rounded object-cover bg-white/5 shrink-0" />
                    : <div className="w-12 h-12 rounded bg-white/5 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{g.title}</div>
                    <div className="text-xs text-gray-400">
                      {g.artist} · {g.songCount} song{g.songCount === 1 ? "" : "s"} · {g.minutes} min
                      {g.otherSongs > 0 && <> · {g.otherSongs} track{g.otherSongs === 1 ? "" : "s"} by other artists left out</>}
                    </div>
                    <div className="text-xs text-gray-500 truncate">{g.songs.slice(0, 6).map((s: any) => s.title).join(" · ")}{g.songs.length > 6 ? " …" : ""}</div>
                    {g.imported && <div className="text-xs text-green-300 mt-0.5">Already on the website (${g.imported.price})</div>}
                    {!g.imported && g.sameTitle && (
                      <div className="text-xs text-amber-300 mt-0.5">This account already has an album called &ldquo;{g.sameTitle.title}&rdquo; — probably the same music. Left unselected.</div>
                    )}
                  </div>
                </label>
              ))}
            </div>

            {selectable.length > 0 && (
              <div className="border-t border-white/10 pt-4 space-y-3">
                <Field label="Price per album (USD)"><Input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="w-[140px]" /></Field>
                <Check checked={confirm} onChange={setConfirm}>
                  I confirm HGC Radio has {user?.name}&apos;s permission to sell this music on the website. (Recorded on each album with my name.)
                </Check>
                <Btn kind="primary" disabled={busy || !picked.size || !confirm} onClick={runImport}>
                  {busy ? "Importing…" : `Add ${picked.size} album${picked.size === 1 ? "" : "s"} to ${user?.name} at $${price || 0}`}
                </Btn>
              </div>
            )}

            {result && (
              <div className="text-sm space-y-1 border-t border-white/10 pt-3">
                {result.created.map((c: any) => <div key={c.albumId} className="text-green-300">Added &ldquo;{c.title}&rdquo; ({c.songs} songs)</div>)}
                {result.skipped.map((s: any) => <div key={s.key} className="text-gray-400">Skipped {s.title || s.key}: {s.reason}</div>)}
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};

export default PanelImportPage;
