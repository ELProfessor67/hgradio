/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState } from "react";
import { Card, Field, btn, inputCls } from "@/components/rights/ui";
import LoadError from "@/components/ads/LoadError";
import { fail, ok, fmtDate } from "@/utils/rights";
import { ADMIN_ADS_API, adsApi } from "@/utils/ads";

/*
  Prices, who may advertise, the content rules advertisers see (and reviewers
  pick reject reasons from), and the switch that opens ads for orders.
*/

interface Config {
  open: boolean;
  starterPrice: number | null;
  standardPrice: number | null;
  customPerDay: number | null;
  whoCanAdvertise: "anyone" | "approved_sellers";
  contentRules: string[];
  updatedByName?: string;
  updatedAt?: string;
}

const asText = (n: number | null) => (n == null ? "" : String(n));

export default function AdsSettings({ token }: { token?: string }) {
  const [c, setC] = useState<Config | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tries, setTries] = useState(0);
  const [prices, setPrices] = useState({ starterPrice: "", standardPrice: "", customPerDay: "" });
  const [rules, setRules] = useState("");
  const [saving, setSaving] = useState(false);

  const take = (cfg: Config) => {
    setC(cfg);
    setPrices({ starterPrice: asText(cfg.starterPrice), standardPrice: asText(cfg.standardPrice), customPerDay: asText(cfg.customPerDay) });
    setRules(cfg.contentRules.join("\n"));
  };

  useEffect(() => {
    adsApi<{ config: Config }>(`${ADMIN_ADS_API}/config`, token)
      .then((d) => {
        take(d.config);
        setLoadError("");
      })
      .catch((e) => {
        fail(e.message);
        setLoadError(e.message || "the server didn't answer");
      });
  }, [token, tries]);

  const save = async (extra: Partial<Config> = {}) => {
    if (!c) return;
    setSaving(true);
    try {
      const d = await adsApi<{ config: Config }>(`${ADMIN_ADS_API}/config`, token, {
        method: "PUT",
        body: {
          starterPrice: prices.starterPrice === "" ? null : prices.starterPrice,
          standardPrice: prices.standardPrice === "" ? null : prices.standardPrice,
          customPerDay: prices.customPerDay === "" ? null : prices.customPerDay,
          whoCanAdvertise: c.whoCanAdvertise,
          contentRules: rules.split("\n").map((r) => r.trim()).filter(Boolean),
          ...extra,
        },
      });
      take(d.config);
      ok("Saved");
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  // Opening or closing sends only that switch: unsaved price or rule edits
  // stay in the form (and can't block closing orders)
  const toggleOpen = async () => {
    if (!c) return;
    setSaving(true);
    try {
      const d = await adsApi<{ config: Config }>(`${ADMIN_ADS_API}/config`, token, { method: "PUT", body: { open: !c.open } });
      setC((p) => (p ? { ...p, open: d.config.open } : p));
      ok(d.config.open ? "Taking orders" : "Orders stopped");
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (!c && loadError)
    return (
      <LoadError
        message={loadError}
        onRetry={() => {
          setLoadError("");
          setTries((n) => n + 1);
        }}
      />
    );
  if (!c) return <p className="text-gray-400 text-sm">Loading…</p>;

  return (
    <div className="space-y-5 max-w-3xl">
      <Card title="Taking orders">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <p className="text-sm text-gray-300">
            {c.open
              ? "Open: advertisers can pay for new ads."
              : "Closed: advertisers can build drafts but can't pay. Set all three prices, then open."}
          </p>
          <button type="button" className={c.open ? btn.danger : btn.primary} onClick={toggleOpen} disabled={saving}>
            {c.open ? "Stop taking orders" : "Open for orders"}
          </button>
        </div>
        <p className="text-xs text-gray-500 mt-2">Closing doesn&apos;t touch ads already paid for or running.</p>
      </Card>

      <Card title="Prices">
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Starter, 7 days ($)">
            <input className={inputCls} inputMode="decimal" value={prices.starterPrice} onChange={(e) => setPrices({ ...prices, starterPrice: e.target.value })} />
          </Field>
          <Field label="Standard, 30 days ($)">
            <input className={inputCls} inputMode="decimal" value={prices.standardPrice} onChange={(e) => setPrices({ ...prices, standardPrice: e.target.value })} />
          </Field>
          <Field label="Custom, per day ($)">
            <input className={inputCls} inputMode="decimal" value={prices.customPerDay} onChange={(e) => setPrices({ ...prices, customPerDay: e.target.value })} />
          </Field>
        </div>
        <p className="text-xs text-gray-500 mt-2">One price covers every spot the advertiser picks. New prices apply to ads paid from now on.</p>
      </Card>

      <Card title="Who may advertise">
        <div className="space-y-2 text-sm" role="radiogroup" aria-label="Who may advertise">
          <label className="flex items-center gap-2">
            <input type="radio" name="who-can-advertise" checked={c.whoCanAdvertise === "anyone"} onChange={() => setC({ ...c, whoCanAdvertise: "anyone" })} />
            Any signed-in listener or artist
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="who-can-advertise" checked={c.whoCanAdvertise === "approved_sellers"} onChange={() => setC({ ...c, whoCanAdvertise: "approved_sellers" })} />
            Approved artists only
          </label>
        </div>
      </Card>

      <Card title="Content rules">
        <Field label="One rule per line" hint="Advertisers see these while making an ad. When you reject an ad you can pick one as the reason.">
          <textarea className={inputCls} rows={5} value={rules} onChange={(e) => setRules(e.target.value)} placeholder={"No political ads\nNo ads for alcohol, gambling or tobacco"} />
        </Field>
      </Card>

      <div className="flex items-center gap-3">
        <button type="button" className={btn.primary} onClick={() => save()} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        {c.updatedAt && <span className="text-xs text-gray-500">Last changed {fmtDate(c.updatedAt)}{c.updatedByName ? ` by ${c.updatedByName}` : ""}</span>}
      </div>
    </div>
  );
}
