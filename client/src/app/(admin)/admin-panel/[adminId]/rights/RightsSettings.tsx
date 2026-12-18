/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import { Card, Field, btn, inputCls } from "@/components/rights/ui";
import { ADMIN_API, api, fail, ok } from "@/utils/rights";

interface S {
  rightsContactEmail: string;
  rightsRepName: string;
  rightsRepTitle: string;
  requireStoreClearance: boolean;
}

// Who signs HGC Radio's letters, where organizations copy their replies, and the store gate
export default function RightsSettings({ token }: { token?: string }) {
  const [s, setS] = useState<S | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ settings: S }>(`${ADMIN_API}/settings`, token).then((r) => setS(r.settings)).catch((e) => fail(e.message));
  }, [token]);

  const save = async () => {
    if (!s) return;
    setSaving(true);
    try {
      setS((await api<{ settings: S }>(`${ADMIN_API}/settings`, token, { method: "PATCH", body: s })).settings);
      ok("Saved");
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (!s) return <p className="text-sm text-gray-400">Loading…</p>;
  return (
    <Card>
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="HGC Radio records email" hint="Printed in every letter: organizations are asked to copy their reply here.">
          <input className={inputCls} type="email" value={s.rightsContactEmail} onChange={(e) => setS({ ...s, rightsContactEmail: e.target.value })} placeholder="rights@…" />
        </Field>
        <div />
        <Field label="Name on HGC Radio's letters" hint="Who signs letters HGC Radio sends.">
          <input className={inputCls} value={s.rightsRepName} onChange={(e) => setS({ ...s, rightsRepName: e.target.value })} />
        </Field>
        <Field label="Their title">
          <input className={inputCls} value={s.rightsRepTitle} onChange={(e) => setS({ ...s, rightsRepTitle: e.target.value })} />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm mt-5">
        <input type="checkbox" className="mt-1" checked={s.requireStoreClearance} onChange={(e) => setS({ ...s, requireStoreClearance: e.target.checked })} />
        <span>
          Require store clearance before approving an album
          <span className="block text-xs text-gray-400">
            When on, an album that has a music authorization can&apos;t be approved for the store until every song is cleared for store use. Albums without one are not affected.
          </span>
        </span>
      </label>
      <button className={`${btn.primary} mt-5`} disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
    </Card>
  );
}
