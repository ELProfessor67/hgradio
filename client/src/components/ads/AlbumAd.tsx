"use client";

import React, { useEffect, useRef, useState } from "react";
import AdSlot, { useServedAds } from "@/components/ads/AdSlot";

/*
  The ad that opens over the page after an album is clicked. At most once per
  album in a tab, and not again within GAP_MS, so browsing the store doesn't
  mean closing an ad on every click. No ad to show: nothing opens.
*/
const KEY = "hgcAlbumAd";
const GAP_MS = 2 * 60 * 1000;

const read = (): { at: number; albums: string[] } => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "");
    return { at: Number(v.at) || 0, albums: Array.isArray(v.albums) ? v.albums : [] };
  } catch {
    return { at: 0, albums: [] };
  }
};
const remember = (albumId: string) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), albums: [...read().albums.slice(-49), albumId] }));
  } catch {
    // storage blocked: the ad may show again, nothing breaks
  }
};

function AdDialog({ albumId }: { albumId: string }) {
  const ads = useServedAds("web_album", 1, 3000);
  const ref = useRef<HTMLDialogElement>(null);
  const ad = ads?.[0];

  useEffect(() => {
    if (!ad || !ref.current || ref.current.open) return;
    ref.current.showModal();
    remember(albumId);
  }, [ad, albumId]);

  if (!ad) return null;
  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-label={ad.sponsored ? "Advertisement" : "From HGC Radio"}
      // a click on the dimmed page around it lands on the dialog itself
      onClick={(e) => e.target === e.currentTarget && close()}
      className="m-auto w-[92vw] max-w-[640px] bg-[#0b1834] p-0 text-white border border-white/15 backdrop:bg-black/70"
    >
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-gray-300">{ad.sponsored ? "" : "From HGC Radio"}</span>
          <button type="button" autoFocus onClick={close} className="px-3 py-1.5 text-sm bg-second text-black font-semibold">
            Continue to album
          </button>
        </div>
        <AdSlot ad={ad} placement="web_album" />
      </div>
    </dialog>
  );
}

export default function AlbumAd({ albumId }: { albumId: string }) {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const seen = read();
    setDue(!seen.albums.includes(albumId) && Date.now() - seen.at > GAP_MS);
  }, [albumId]);
  return due ? <AdDialog key={albumId} albumId={albumId} /> : null;
}
