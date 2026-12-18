"use client";

import React from "react";
import { Card } from "@/components/rights/ui";
import AdBadge from "@/components/ads/AdBadge";
import AdCreative from "@/components/ads/AdCreative";
import ResultsView from "@/components/ads/ResultsView";
import {
  Ad,
  PACKAGES,
  PAYMENT_LABEL,
  PLACEMENTS,
  Results,
  TEMPLATES,
  audienceText,
  fmtUtcDay,
  lastDay,
  money,
} from "@/utils/ads";
import { fmtDate } from "@/utils/rights";

/* A submitted ad: where it stands, what it looks like, and how it's doing. */

const NEXT_STEP: Partial<Record<Ad["effectiveStatus"], string>> = {
  pending_review: "Our team is reviewing your ad. You'll get a notification and an email when it's approved, or if anything needs changing.",
  approved: "Your ad is approved and starts showing on its start date.",
  running: "Your ad is showing now.",
  ended: "Your ad has finished its run.",
};

export const Facts = ({ ad }: { ad: Ad }) => (
  <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
    <dt className="text-gray-400">Template</dt>
    <dd>{TEMPLATES[ad.template].label}</dd>
    <dt className="text-gray-400">Audience</dt>
    <dd>{audienceText(ad)}</dd>
    <dt className="text-gray-400">Shows on</dt>
    <dd>{ad.placements.map((p) => PLACEMENTS[p].label).join(", ") || "—"}</dd>
    <dt className="text-gray-400">Package</dt>
    <dd>{ad.package ? `${PACKAGES[ad.package].label}, ${ad.days} days` : "—"}</dd>
    <dt className="text-gray-400">Dates</dt>
    <dd>{ad.startAt ? `${fmtUtcDay(ad.startAt)} – ${fmtUtcDay(lastDay(ad.endAt))}` : "—"}</dd>
    <dt className="text-gray-400">Price</dt>
    <dd>
      {money(ad.price)} · {ad.paymentPending ? "Being checked" : PAYMENT_LABEL[ad.paymentStatus]}
      {ad.refund?.at && ` (${money(ad.refund.amount)} refunded)`}
    </dd>
    {ad.link && (
      <>
        <dt className="text-gray-400">Link</dt>
        <dd className="break-all">
          <a href={ad.link} target="_blank" rel="noopener noreferrer" className="text-second hover:underline">{ad.link}</a>
        </dd>
      </>
    )}
  </dl>
);

export const History = ({ ad }: { ad: Ad }) => (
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
);

export default function Details({ ad, results }: { ad: Ad; results: Results }) {
  const st = ad.effectiveStatus;
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-3 flex-wrap">
          <AdBadge status={st} />
          {ad.paymentStatus === "held" && <span className="text-xs text-amber-300">Your payment is being checked by the card processor.</span>}
        </div>
        {ad.paymentPending ? (
          <p className="text-sm text-amber-300 mt-3">
            We&apos;re checking a card payment for this ad. Please don&apos;t pay again; our team will update it shortly.
          </p>
        ) : (
          NEXT_STEP[st] && <p className="text-sm text-gray-300 mt-3">{NEXT_STEP[st]}</p>
        )}
        {st === "paused" && (
          <p className="text-sm text-orange-300 mt-3">
            HGC Radio paused this ad{ad.pausedReason ? `: ${ad.pausedReason}` : "."} The paused days are added back if it resumes.
          </p>
        )}
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Your ad">
          <div className={ad.template === "spotlight" ? "max-w-sm" : ""}>
            <AdCreative ad={ad} sponsored />
          </div>
        </Card>
        <Card title="Details">
          <Facts ad={ad} />
        </Card>
      </div>

      <Card title="Results">
        {["pending_review", "approved"].includes(st) && results.views === 0 ? (
          <p className="text-sm text-gray-400">Results appear here once your ad starts showing.</p>
        ) : (
          <ResultsView results={results} />
        )}
        <p className="text-xs text-gray-500 mt-4">
          Updated within a few minutes. A view counts when at least half the ad is on screen for 1 second; the same visitor counts once every 30 minutes.
        </p>
      </Card>

      <Card title="History">
        <History ad={ad} />
      </Card>
    </div>
  );
}
