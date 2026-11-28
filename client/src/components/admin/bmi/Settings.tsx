/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import { Btn, Card, Field, Input, SectionTitle, Select, isoDay, toastError, toastOk, useBmiApi } from "./shared";

const Settings = () => {
  const api = useBmiApi();
  const [f, setF] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!api.ready) return;
    api.get("/config")
      .then((r) => setF({ ...r.config, licenseStart: isoDay(r.config.licenseStart), warnAt: r.config.warnAt.join(", "), alertEmails: (r.config.alertEmails || []).join(", ") }))
      .catch(toastError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.ready]);

  if (!f) return <Card className="p-10 text-center text-gray-400">Loading…</Card>;

  const setTier = (i: number, k: string, v: string) =>
    setF({ ...f, tiers: f.tiers.map((t: any, j: number) => (j === i ? { ...t, [k]: k === "name" ? v : v === "" ? "" : Number(v) } : t)) });

  const save = async () => {
    setSaving(true);
    try {
      await api.patch("/config", {
        tiers: f.tiers,
        currentTier: Number(f.currentTier),
        periodMode: f.periodMode,
        licenseStart: f.licenseStart || null,
        hoursBasis: f.hoursBasis,
        warnAt: String(f.warnAt).split(/[,\s]+/).filter(Boolean).map(Number),
        alertEmails: f.alertEmails,
      });
      toastOk("Settings saved and totals recalculated");
    } catch (e) { toastError(e); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <Card>
        <SectionTitle>License</SectionTitle>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Current BMI tier" hint="Change this when HGC signs a higher tier — nothing else needs rebuilding.">
            <Select value={String(f.currentTier)} onChange={(e) => setF({ ...f, currentTier: Number(e.target.value) })}
              options={f.tiers.map((t: any, i: number) => [String(i), `${t.name} — $${t.fee}`])} />
          </Field>
          <Field label="Limits apply to">
            <Select value={f.periodMode} onChange={(e) => setF({ ...f, periodMode: e.target.value })}
              options={[["rolling12", "Trailing 12 months"], ["licenseYear", "License year (from the start date)"]]} />
          </Field>
          <Field label="License start date" hint="Needed for license-year mode; the year restarts on each anniversary.">
            <Input type="date" value={f.licenseStart} onChange={(e) => setF({ ...f, licenseStart: e.target.value })} />
          </Field>
          <Field label="Streaming hours that count toward the limit"
            hint="'All music listening' warns earliest. Switch only if BMI confirms international listening is outside the agreement.">
            <Select value={f.hoursBasis} onChange={(e) => setF({ ...f, hoursBasis: e.target.value })}
              options={[["all", "All music listening (cautious)"], ["us_and_unknown", "U.S. + country unknown"]]} />
          </Field>
        </div>
      </Card>

      <Card>
        <SectionTitle right={<Btn onClick={() => setF({ ...f, tiers: [...f.tiers, { name: `Tier ${f.tiers.length + 1}`, fee: "", maxRevenue: "", maxHours: "" }] })}>Add tier</Btn>}>
          Tiers
        </SectionTitle>
        <div className="p-4 space-y-2">
          <div className="hidden md:grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 text-xs text-gray-400">
            <span>Name</span><span>Annual fee ($)</span><span>Max gross revenue ($)</span><span>Max streaming hours</span><span />
          </div>
          {f.tiers.map((t: any, i: number) => (
            <div key={i} className="grid grid-cols-2 md:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2">
              <Input value={t.name} onChange={(e) => setTier(i, "name", e.target.value)} aria-label="Tier name" />
              <Input type="number" min={0} value={t.fee} onChange={(e) => setTier(i, "fee", e.target.value)} aria-label="Fee" />
              <Input type="number" min={0} value={t.maxRevenue} onChange={(e) => setTier(i, "maxRevenue", e.target.value)} aria-label="Max revenue" />
              <Input type="number" min={0} value={t.maxHours} onChange={(e) => setTier(i, "maxHours", e.target.value)} aria-label="Max hours" />
              <Btn kind="danger" disabled={f.tiers.length <= 1 || i === Number(f.currentTier)}
                onClick={() => setF({ ...f, tiers: f.tiers.filter((_: any, j: number) => j !== i), currentTier: Number(f.currentTier) > i ? Number(f.currentTier) - 1 : f.currentTier })}>
                Remove
              </Btn>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle>Warnings</SectionTitle>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Warn at (% of either limit)" hint="80 = notify management · 90 = prepare the upgrade · 100 = limit reached">
            <Input value={f.warnAt} onChange={(e) => setF({ ...f, warnAt: e.target.value })} />
          </Field>
          <Field label="Also email these people" hint="Comma-separated. Every warning also appears in the admin Notifications feed.">
            <Input value={f.alertEmails} onChange={(e) => setF({ ...f, alertEmails: e.target.value })} placeholder="ceo@example.com, manager@example.com" />
          </Field>
        </div>
      </Card>

      <div className="flex justify-end">
        <Btn kind="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save settings"}</Btn>
      </div>
    </div>
  );
};

export default Settings;
