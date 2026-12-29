"use client";

import { useEffect, useRef, useState } from "react";

/*
  Loads something a page can do without. null until settled. With `waitMs`, an
  answer later than that is ignored and `empty` is used, so nothing on screen
  swaps after the page has settled. A failure also gives `empty`.
*/
export const useFetched = <T,>(url: string, pick: (data: unknown) => T, empty: T, waitMs = 0): T | null => {
  const [value, setValue] = useState<T | null>(null);
  const opts = useRef({ pick, empty });

  useEffect(() => {
    if (!url) return setValue(opts.current.empty); // nothing to ask
    let live = true;
    const ctrl = new AbortController();
    const settle = (v: T) => live && setValue((prev) => prev ?? v);
    const giveUp = waitMs
      ? setTimeout(() => {
          settle(opts.current.empty);
          ctrl.abort();
        }, waitMs)
      : undefined;
    fetch(url, { cache: "no-store", signal: ctrl.signal })
      .then(async (r) => settle(r.ok ? opts.current.pick(await r.json()) : opts.current.empty))
      .catch(() => settle(opts.current.empty))
      .finally(() => clearTimeout(giveUp));
    return () => {
      live = false;
      clearTimeout(giveUp);
      ctrl.abort();
    };
  }, [url, waitMs]);

  return value;
};
