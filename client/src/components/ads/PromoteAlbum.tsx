"use client";

import React, { useEffect, useState } from "react";
import { Field, inputCls } from "@/components/rights/ui";
import { BACKEND, MEDIA_PREFIX, adsApi } from "@/utils/ads";

interface Album { _id: string; title: string; coverImg: string; approvalStatus?: string; rightsHold?: boolean }
export interface PickedAlbum {
  title: string;
  coverImg: string; // "" when ads can't use it
  link: string;
  others: { titles: string[]; covers: string[] }; // the artist's other albums, to clear what an earlier pick filled in
}

/*
  Fills an ad from one of the artist's own albums: cover, title and a link to
  its page. Only albums listeners can open. Anyone without one sees nothing.
*/
export default function PromoteAlbum({ token, onPick }: { token?: string; onPick: (a: PickedAlbum) => void }) {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [noCover, setNoCover] = useState(false);

  useEffect(() => {
    let current = true;
    adsApi<{ albums?: Album[] }>(`${BACKEND}/api/user/get-albums`, token)
      .then((d) => current && setAlbums((d.albums || []).filter((a) => a.approvalStatus === "approved" && !a.rightsHold)))
      .catch(() => {}); // a shortcut only: the form below works without it
    return () => {
      current = false;
    };
  }, [token]);

  if (!albums.length) return null;
  return (
    <Field label="Promote one of your albums (optional)" hint={noCover ? "This album's cover can't be used in an ad. Upload an image instead." : "Fills in the cover, title and link. You can change anything after."}>
      <select
        className={inputCls}
        defaultValue=""
        onChange={(e) => {
          const a = albums.find((x) => x._id === e.target.value);
          const usable = Boolean(a?.coverImg?.startsWith(MEDIA_PREFIX));
          setNoCover(Boolean(a) && !usable);
          if (!a) return;
          const others = albums.filter((x) => x !== a);
          onPick({
            title: a.title,
            coverImg: usable ? a.coverImg : "",
            link: `${window.location.origin}/albums/${a._id}`,
            others: { titles: others.map((x) => x.title), covers: others.map((x) => x.coverImg).filter(Boolean) },
          });
        }}
      >
        <option value="">Choose an album</option>
        {albums.map((a) => <option key={a._id} value={a._id}>{a.title}</option>)}
      </select>
    </Field>
  );
}
