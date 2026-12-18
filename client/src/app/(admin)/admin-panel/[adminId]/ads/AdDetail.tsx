/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Card, Field, btn, inputCls } from "@/components/rights/ui";
import { fail, ok, fmtDate } from "@/utils/rights";
import AdBadge from "@/components/ads/AdBadge";
import AdCreative from "@/components/ads/AdCreative";
import ResultsView from "@/components/ads/ResultsView";
import { ADMIN_ADS_API, Ad, AdsConfig, PACKAGES, PAYMENT_LABEL, PLACEMENTS, Results, TEMPLATES, adsApi, audienceText, fmtUtcDay, lastDay, money } from "@/utils/ads";

/*
  One ad, for the reviewer: what it looks like, who placed it and paid what,
  and the actions its status allows.
*/

type Action = "approve" | "reject" | "pause" | "resume" | "end" | "refund" | "payment_paid" | "payment_failed";

export default function AdDetail({ id, token, onClose }: { id: string; token?: string; onClose: () => void }) {
  const [ad, setAd] = useState<Ad | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [rules, setRules] = useState<string[]>([]);
  const [open, setOpen] = useState<Action | null>(null);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  // the parent passes a new onClose each render; keep it out of load's deps
  const closeRef = useRef(onClose);
  const loaded = useRef(false);
  // Opening an ad moves keyboard focus to its title, once
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current && headingRef.current) {
      focused.current = true;
      headingRef.current.focus();
    }
  });
  closeRef.current = onClose;

  const load = useCallback(async () => {
    try {
      const [d, cfg] = await Promise.all([
        adsApi<{ ad: Ad; results: Results }>(`${ADMIN_ADS_API}/${id}`, token),
        adsApi<{ config: AdsConfig }>(`${ADMIN_ADS_API}/config`, token),
      ]);
      setAd(d.ad);
      setResults(d.results);
      setRules(cfg.config.contentRules || []);
      loaded.current = true;
    } catch (e: any) {
      fail(e.message);
      // Close only if the ad never loaded. A failed refresh after an action
      // keeps it open (the action itself went through).
      if (!loaded.current) closeRef.current();
    }
  }, [id, token]);

  useEffect(() => {
    load();
  }, [load]);

  if (!ad || !results) return <p className="text-gray-400 text-sm">Loading…</p>;
  const st = ad.effectiveStatus;

  const run = async (action: Action) => {
    const path =
      action === "payment_paid" || action === "payment_failed" ? "payment" : action;
    const body =
      action === "reject" ? { reason: text }
      : action === "pause" ? { reason: text }
      : action === "end" ? { note: text }
      : action === "refund" ? { amount: Number(amount), note: text }
      : action === "payment_paid" ? { status: "paid" }
      : action === "payment_failed" ? { status: "failed" }
      : undefined;
    setBusy(true);
    try {
      const d = await adsApi<{ ad: Ad }>(`${ADMIN_ADS_API}/${ad._id}/${path}`, token, { method: "POST", body });
      setAd(d.ad);
      setOpen(null);
      setText("");
      setAmount("");
      ok("Saved");
      load();
    } catch (e: any) {
      fail(e.message);
      // someone else acted first: show the ad as it is now
      if (e.status === 409) load();
    } finally {
      setBusy(false);
    }
  };

  // A held payment was never taken (mark it declined instead). Refunds add up to the price at most.
  const refundLeft = Math.round((ad.price - (ad.refund?.amount || 0)) * 100) / 100;
  const canRefund = ad.paymentStatus === "paid" && refundLeft > 0 && ["rejected", "paused", "ended"].includes(st);

  const form = (action: Action) => {
    if (open !== action) return null;
    const needsText = action === "reject";
    return (
      <div className="mt-3 border border-white/10 p-3 space-y-3 bg-black/30">
        {action === "reject" && rules.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {rules.map((r) => (
              <button key={r} type="button" className={btn.small} onClick={() => setText(r)}>{r}</button>
            ))}
          </div>
        )}
        {action === "refund" && (
          <Field label={`Amount refunded in Authorize.Net (up to ${money(refundLeft)})`}>
            <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        )}
        {!action.startsWith("payment") && action !== "approve" && action !== "resume" && (
          <Field label={action === "reject" ? "Reason the advertiser will see" : action === "pause" ? "Reason (the advertiser sees it)" : "Note (the advertiser sees it)"}>
            <textarea className={inputCls} rows={2} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          </Field>
        )}
        {action === "payment_failed" && (
          <p className="text-xs text-amber-300">
            Void or decline this transaction in Authorize.Net first. Marking it declined here only updates our records and lets the advertiser pay again; if the held charge is later approved there, they&apos;d be charged twice.
          </p>
        )}
        {action === "refund" && (
          <p className="text-xs text-gray-400">This records a refund you made in Authorize.Net. It doesn&apos;t move money. Only a full refund cancels the ad&apos;s payment; a partial one is noted and the ad stays as it is.</p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            className={action === "reject" || action === "end" || action === "payment_failed" ? btn.danger : btn.primary}
            disabled={busy || (needsText && !text.trim()) || (action === "refund" && !amount)}
            onClick={() => run(action)}
          >
            {busy ? "Saving…" : "Confirm"}
          </button>
          <button type="button" className={btn.ghost} onClick={() => setOpen(null)}>Cancel</button>
        </div>
      </div>
    );
  };

  const actionBtn = (action: Action, label: string, kind: keyof typeof btn = "ghost") => (
    <button type="button" className={btn[kind]} onClick={() => { setOpen(open === action ? null : action); setText(""); setAmount(""); }} disabled={busy}>
      {label}
    </button>
  );

  return (
    <div className="text-white space-y-5">
      <button type="button" className={btn.ghost} onClick={onClose}>← Back to ads</button>

      <div className="flex items-center gap-3 flex-wrap">
        <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold focus:outline-none">{ad.name || ad.headline || "Untitled ad"}</h2>
        <AdBadge status={st} />
        {ad.paymentStatus === "held" && <span className="text-xs text-amber-300 border border-amber-400/30 px-2 py-0.5">Payment held</span>}
      </div>

      <Card title="Actions">
        <div className="flex flex-wrap gap-2">
          {st === "pending_review" && ad.paymentStatus === "paid" && (
            <button type="button" className={btn.primary} onClick={() => run("approve")} disabled={busy}>Approve</button>
          )}
          {st === "pending_review" && actionBtn("reject", "Reject", "danger")}
          {ad.paymentStatus === "held" && actionBtn("payment_paid", "Payment went through")}
          {ad.paymentStatus === "held" && actionBtn("payment_failed", "Payment was declined")}
          {["approved", "running"].includes(st) && actionBtn("pause", "Pause")}
          {st === "paused" && <button type="button" className={btn.primary} onClick={() => run("resume")} disabled={busy}>Resume</button>}
          {["approved", "running", "paused"].includes(st) && actionBtn("end", "End now", "danger")}
          {canRefund && actionBtn("refund", "Record a refund")}
          {!["pending_review", "approved", "running", "paused"].includes(st) && !canRefund && ad.paymentStatus !== "held" && (
            <span className="text-sm text-gray-400">Nothing to do on this ad.</span>
          )}
        </div>
        {ad.paymentStatus === "held" && (
          <p className="text-xs text-amber-300 mt-2">Authorize.Net held this payment for review. Look it up there, then say whether it went through. The ad can be approved once it&apos;s paid.</p>
        )}
        {(["reject", "pause", "end", "refund", "payment_paid", "payment_failed"] as Action[]).map((a) => (
          <React.Fragment key={a}>{form(a)}</React.Fragment>
        ))}
        {st === "rejected" && ad.rejectReason && <p className="text-sm text-red-300 mt-3">Rejected: {ad.rejectReason}</p>}
        {st === "paused" && <p className="text-sm text-orange-300 mt-3">Paused{ad.pausedReason ? `: ${ad.pausedReason}` : ""}</p>}
      </Card>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card title="The ad">
          <div className={ad.template === "spotlight" ? "max-w-sm" : ""}>
            <AdCreative ad={ad} sponsored preview />
          </div>
          {ad.link && (
            <p className="text-xs text-gray-400 mt-3 break-all">
              Link: <a href={ad.link} target="_blank" rel="noopener noreferrer" className="text-second hover:underline">{ad.link}</a>
            </p>
          )}
          {ad.mediaUrl && (
            <p className="text-xs text-gray-400 mt-1 break-all">
              Media: <a href={ad.mediaUrl} target="_blank" rel="noopener noreferrer" className="text-second hover:underline">open file</a>
            </p>
          )}
        </Card>
        <Card title="Details">
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-gray-400">Advertiser</dt><dd>{ad.advertiserName}<span className="block text-xs text-gray-400">{ad.advertiserEmail}</span></dd>
            <dt className="text-gray-400">Template</dt><dd>{TEMPLATES[ad.template].label}</dd>
            <dt className="text-gray-400">Audience</dt><dd>{audienceText(ad)}</dd>
            <dt className="text-gray-400">Shows on</dt><dd>{ad.placements.map((p) => PLACEMENTS[p].label).join(", ")}</dd>
            <dt className="text-gray-400">Package</dt><dd>{ad.package ? `${PACKAGES[ad.package].label}, ${ad.days} days` : "—"}</dd>
            <dt className="text-gray-400">Dates</dt><dd>{ad.startAt ? `${fmtUtcDay(ad.startAt)} – ${fmtUtcDay(lastDay(ad.endAt))}` : "—"}</dd>
            <dt className="text-gray-400">Price</dt><dd>{money(ad.price)} · {PAYMENT_LABEL[ad.paymentStatus]}</dd>
            {ad.refund?.at && (<><dt className="text-gray-400">Refund</dt><dd>{money(ad.refund.amount)} on {fmtDate(ad.refund.at)}{ad.refund.note ? ` · ${ad.refund.note}` : ""}</dd></>)}
            {ad.reviewedByName && (<><dt className="text-gray-400">Reviewed by</dt><dd>{ad.reviewedByName}</dd></>)}
          </dl>
          {ad.payments.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-medium text-gray-300 mb-1">Payments</div>
              <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[480px]">
                <tbody>
                  {ad.payments.map((p, i) => (
                    <tr key={i} className="border-t border-white/5">
                      <td className="py-1 text-gray-400">{fmtDate(p.at)}</td>
                      <td className="py-1">{money(p.amount)}</td>
                      <td className="py-1">{p.status}{p.error ? ` (${p.error})` : ""}</td>
                      <td className="py-1 text-gray-400">{p.cardLast4 ? `card …${p.cardLast4}` : ""}</td>
                      <td className="py-1 text-gray-400">{p.transactionId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card title="Results"><ResultsView results={results} /></Card>

      <Card title="History">
        <ol className="space-y-2 text-sm">
          {[...ad.history].reverse().map((h, i) => (
            <li key={i} className="flex gap-3">
              <span className="text-gray-500 whitespace-nowrap text-xs pt-0.5">{fmtDate(h.at)}</span>
              <span>
                <span className="text-white">{h.action}</span>
                {h.byName && <span className="text-gray-400"> · {h.byName}</span>}
                {h.note && <span className="block text-gray-400 text-xs">{h.note}</span>}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
