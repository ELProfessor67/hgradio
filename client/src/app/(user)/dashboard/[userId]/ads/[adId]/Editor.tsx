/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Field, btn, inputCls } from "@/components/rights/ui";
import PromoteAlbum from "@/components/ads/PromoteAlbum";
import AdCreative from "@/components/ads/AdCreative";
import { fail, ok } from "@/utils/rights";
import { uploadFile, uploadVideo } from "@/utils/imageUpload";
import {
  Ad,
  AdsConfig,
  BUTTON_LABELS,
  COUNTRIES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  PACKAGES,
  PLACEMENTS,
  Pkg,
  Placement,
  TEMPLATES,
  Template,
  USER_ADS_API,
  US_STATES,
  addDaysIso,
  adsApi,
  audienceText,
  countryName,
  fmtUtcDay,
  isoDay,
  lastDay,
  money,
  todayIso,
} from "@/utils/ads";

/*
  The 6-step ad form with a live preview beside it. Each step saves when the
  advertiser moves on, so a draft can be left and finished later. A rejected
  ad has already been paid for: its package and length stay fixed, and the
  last step sends it back for review instead of taking payment.
*/

const STEPS = ["Template", "Content", "Audience", "Where it shows", "Dates & package", "Review & pay"];

interface Form {
  name: string;
  template: Template;
  mediaUrl: string;
  mediaType: "image" | "video" | "";
  headline: string;
  body: string;
  buttonLabel: string;
  link: string;
  everywhere: boolean;
  countries: string[];
  states: string[];
  placements: Placement[];
  package: Pkg | "";
  startDate: string;
  endDate: string;
}

const fromAd = (ad: Ad): Form => ({
  name: ad.name,
  template: ad.template,
  mediaUrl: ad.mediaUrl,
  mediaType: ad.mediaType,
  headline: ad.headline,
  body: ad.body,
  // banners and spotlights need a button: show "Visit" and mean it (videos may have none)
  buttonLabel: ad.buttonLabel || (ad.template === "video" ? "" : "Visit"),
  link: ad.link,
  everywhere: !ad.countries.length && !ad.states.length,
  countries: ad.countries,
  states: ad.states,
  placements: ad.placements,
  package: ad.package,
  // A start day that has passed while the ad waited moves to today
  startDate: maxIso(isoDay(ad.startAt) || todayIso(), todayIso()),
  endDate: ad.endAt ? isoDay(lastDay(ad.endAt)) : addDaysIso(todayIso(), 13),
});

const videoSeconds = (file: File) =>
  new Promise<number>((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration);
    };
    v.onerror = () => {
      URL.revokeObjectURL(v.src);
      resolve(NaN);
    };
    v.src = URL.createObjectURL(file);
  });

const maxIso = (a: string, b: string) => (b > a ? b : a);

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;

export default function Editor({
  ad,
  config,
  token,
  onChange,
  onSubmitted,
  onReload,
  onReloadConfig,
}: {
  ad: Ad;
  config: AdsConfig;
  token?: string;
  onChange: (ad: Ad) => void;
  onSubmitted: () => unknown;
  onReload: () => Promise<Ad | null>; // the fresh ad, or null if it didn't load
  onReloadConfig?: () => Promise<void>;
}) {
  const router = useRouter();
  const paidAlready = ad.status === "rejected";
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(() => fromAd(ad));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [card, setCard] = useState({ cardNumber: "", expiryMonth: "", expiryYear: "", cvv: "" });
  const [paying, setPaying] = useState(false);
  const [unsure, setUnsure] = useState(false); // a payment may have gone through and we couldn't check
  const countries = useMemo(() => COUNTRIES(), []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  // What this step sends to the server
  const payloadFor = (s: number): Record<string, unknown> => {
    switch (s) {
      case 0:
        return { template: f.template, placements: f.placements, mediaUrl: f.mediaUrl, mediaType: f.mediaType };
      case 1:
        return { name: f.name, mediaUrl: f.mediaUrl, mediaType: f.mediaType, headline: f.headline, body: f.body, buttonLabel: f.buttonLabel, link: f.link };
      case 2:
        return f.everywhere ? { countries: [], states: [] } : { countries: f.countries, states: f.countries.includes("US") ? f.states : [] };
      case 3:
        return { placements: f.placements };
      case 4:
        if (paidAlready) return { startDate: f.startDate };
        if (!config.open) return f.package ? { package: f.package } : {};
        return f.package ? { package: f.package, startDate: f.startDate, endDate: f.package === "custom" ? f.endDate : undefined } : {};
      default:
        return {};
    }
  };

  // The saved ad, or null if the save failed
  const save = async (s = step): Promise<Ad | null> => {
    const body = payloadFor(s);
    if (!Object.keys(body).length) return ad;
    setSaving(true);
    try {
      const d = await adsApi<{ ad: Ad }>(`${USER_ADS_API}/${ad._id}`, token, { method: "PUT", body });
      onChange(d.ad);
      // The server may move the dates (a start day that has just passed
      // becomes today): show what it saved, so the price matches
      if ("startDate" in body && d.ad.startAt) {
        setF((p) => ({
          ...p,
          startDate: isoDay(d.ad.startAt) || p.startDate,
          endDate: p.package === "custom" && d.ad.endAt ? isoDay(lastDay(d.ad.endAt)) || p.endDate : p.endDate,
        }));
      }
      return d.ad;
    } catch (e: any) {
      fail(e.message);
      // Changed elsewhere (paid in another tab, a payment being checked):
      // reload, which shows it read-only instead of a form that can't save
      if (e.status === 409) await onReload();
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Every move saves the step being left, back as well as forward, so what
  // the Review step shows is always what the server has
  const go = async (to: number) => {
    if (to !== step && !(await save())) return;
    // Prices or "taking orders" may have changed since the page opened
    if (to === STEPS.length - 1) await onReloadConfig?.().catch(() => {});
    setStep(to);
    window.scrollTo({ top: 0, behavior: "smooth" });
    moved.current = true;
  };

  // After a step change, move keyboard and screen-reader focus to the new step
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) stepHeading.current?.focus({ preventScroll: true });
    moved.current = false;
  }, [step]);

  const pickTemplate = (t: Template) => {
    setF((p) => ({
      ...p,
      template: t,
      placements: p.placements.filter((x) => PLACEMENTS[x].templates.includes(t)),
      // a video doesn't carry over to an image template, or the other way round
      ...((t === "video") !== (p.mediaType === "video") ? { mediaUrl: "", mediaType: "" as const } : {}),
      ...(t === "video" ? {} : { buttonLabel: p.buttonLabel || "Visit" }),
    }));
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const video = f.template === "video";
    if (video) {
      if (!file.type.startsWith("video/")) return fail("Choose a video file (MP4).");
      if (file.size > MAX_VIDEO_BYTES) return fail(`The video must be under ${MAX_VIDEO_BYTES / 1048576} MB.`);
      const secs = await videoSeconds(file);
      if (Number.isFinite(secs) && secs > MAX_VIDEO_SECONDS + 0.5) return fail(`The video must be ${MAX_VIDEO_SECONDS} seconds or shorter (this one is ${Math.round(secs)}).`);
    } else {
      if (!file.type.startsWith("image/")) return fail("Choose an image file.");
      if (file.size > MAX_IMAGE_BYTES) return fail("The image must be under 5 MB.");
    }
    setUploading(true);
    const url = video ? await uploadVideo(file) : await uploadFile(file);
    setUploading(false);
    if (!url) return fail("Upload failed. Please try again.");
    setF((p) => ({ ...p, mediaUrl: url, mediaType: video ? "video" : "image" }));
    ok(video ? "Video uploaded" : "Image uploaded");
  };

  const price = (() => {
    if (paidAlready) return ad.price;
    if (f.package === "starter") return config.starterPrice;
    if (f.package === "standard") return config.standardPrice;
    if (f.package === "custom" && config.customPerDay != null) {
      const d = daysBetween(f.startDate, f.endDate);
      return d > 0 ? Math.round(config.customPerDay * d * 100) / 100 : null;
    }
    return null;
  })();
  const runDays = paidAlready ? ad.days : f.package === "custom" ? daysBetween(f.startDate, f.endDate) : f.package ? PACKAGES[f.package].days! : 0;

  const pay = async () => {
    // Save every step first, so the server charges for exactly what Review shows
    let saved: Ad | null = ad;
    for (const s of [0, 1, 2, 3, 4]) {
      saved = await save(s);
      if (!saved) {
        setStep(s); // show the step that needs fixing
        moved.current = true;
        return;
      }
    }
    // What was just saved is priced on the server. If that isn't the total on
    // screen (prices changed, or the start day moved), show it, charge nothing.
    if (!paidAlready && saved.price != null && price != null && Math.round(saved.price * 100) !== Math.round(price * 100)) {
      await onReloadConfig?.().catch(() => {});
      fail(`The price is now ${money(saved.price)}. Check the new total and pay again.`);
      return;
    }
    setPaying(true);
    try {
      const d = await adsApi<{ ad: Ad; held: boolean }>(`${USER_ADS_API}/${ad._id}/pay`, token, {
        method: "POST",
        body: {
          cardNumber: card.cardNumber.replace(/\D/g, ""), // "4111 1111 …" as typed or autofilled
          expiryMonth: card.expiryMonth.padStart(2, "0"),
          expiryYear: card.expiryYear,
          cvv: card.cvv,
          expectedPrice: price,
        },
      });
      setCard({ cardNumber: "", expiryMonth: "", expiryYear: "", cvv: "" });
      onChange(d.ad); // paid: the page shows it in review straight away, no Pay button
      ok(d.held ? "Your card payment is being checked. Once it's confirmed, our team reviews your ad." : "Paid. Your ad is with our team for review.");
      onSubmitted();
    } catch (e: any) {
      /*
        Reload whenever the charge may have gone through: a server error, a
        timeout at the proxy (502/504) or a lost connection (no status). The
        reload shows a payment being checked, or the ad in review, instead of
        a Pay button. Also reload when prices changed (shows the new total,
        nothing was charged) or the ad changed meanwhile (409).
      */
      const maybeCharged = !e.status || e.status >= 500;
      if (!maybeCharged) {
        fail(e.message);
        if (e.data?.priceChanged || e.status === 409) await onReload();
      } else {
        // The fresh ad says what happened: a payment being checked (or already
        // in review) means it may have gone through; still an unpaid draft
        // means nothing was charged
        const fresh = await onReload();
        if (fresh && fresh.status === "draft" && !fresh.paymentPending)
          fail(`Nothing was charged. ${e.status ? e.message : "The connection dropped."} You can try again.`);
        else {
          fail("We couldn't confirm your payment. We're checking it now; please don't pay again.");
          // couldn't even reload: no Pay button until the page shows what happened
          if (!fresh) setUnsure(true);
        }
      }
    } finally {
      setPaying(false);
    }
  };

  const resubmit = async () => {
    for (const s of [1, 2, 3, 4]) if (!(await save(s))) return;
    setPaying(true);
    try {
      const d = await adsApi<{ ad: Ad }>(`${USER_ADS_API}/${ad._id}/resubmit`, token, { method: "POST" });
      onChange(d.ad); // in review now: the page shows it, no button to press twice
      ok("Sent for review again");
      await onSubmitted();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setPaying(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(hasPaid ? "Remove this ad from your list? It was refunded, so the station keeps a record of it." : "Delete this draft?")) return;
    try {
      await adsApi(`${USER_ADS_API}/${ad._id}`, token, { method: "DELETE" });
      router.push(`/dashboard/${ad.advertiser}/ads`);
    } catch (e: any) {
      fail(e.message);
    }
  };

  // Unpaid, or every payment refunded in full
  const hasPaid = ad.payments.some((p) => p.status === "paid"); // then every payment was refunded in full
  const canDelete =
    ad.status === "draft" && ad.payments.every((p) => p.status === "failed" || (p.status === "paid" && (p.refunded || 0) >= p.amount));
  const fitting = (Object.keys(PLACEMENTS) as Placement[]).filter((p) => PLACEMENTS[p].templates.includes(f.template));
  const shownCountries = countries.filter((c) => c.name.toLowerCase().includes(countrySearch.toLowerCase()));

  return (
    <div className="space-y-5">
      {paidAlready && (
        <div className="border border-red-400/30 bg-red-500/10 p-4 text-sm">
          <div className="font-semibold text-red-300">Changes needed</div>
          <div className="text-gray-200 mt-1">{ad.rejectReason}</div>
          <div className="text-gray-400 mt-1">Edit your ad and send it again. You won&apos;t be charged again.</div>
        </div>
      )}

      <ol className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => go(i)}
              aria-current={i === step ? "step" : undefined}
              disabled={saving || uploading || paying}
              className={`px-3 py-1.5 border ${i === step ? "border-second text-second bg-second/10" : "border-white/15 text-gray-300 hover:bg-white/5"}`}
            >
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>

      <div className="grid lg:grid-cols-[1fr,420px] gap-6 items-start">
        <Card>
          <h3 ref={stepHeading} tabIndex={-1} className="sr-only">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </h3>
          {step === 0 && (
            <div className="space-y-3">
              <p className="text-sm text-gray-300">
                {paidAlready
                  ? `This ad was paid for as a ${TEMPLATES[ad.template].label}, so the kind can't change. Start a new ad for a different one.`
                  : "Pick the kind of ad. You can change it until you pay."}
              </p>
              <div className="grid gap-3">
                {(Object.keys(TEMPLATES) as Template[]).map((t) => (
                  <label key={t} className={`flex gap-3 p-3 border ${paidAlready ? "cursor-default" : "cursor-pointer"} ${f.template === t ? "border-second bg-second/5" : paidAlready ? "border-white/10 opacity-50" : "border-white/15 hover:bg-white/5"}`}>
                    <input type="radio" name="template" checked={f.template === t} disabled={paidAlready} onChange={() => pickTemplate(t)} className="mt-1" />
                    <span>
                      <span className="block text-white font-medium">{TEMPLATES[t].label}</span>
                      <span className="block text-xs text-gray-400">{TEMPLATES[t].about}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <PromoteAlbum
                token={token}
                onPick={(a) =>
                  setF((p) => ({
                    ...p,
                    // keep what they typed or uploaded; replace what an earlier pick filled in
                    name: p.name && !a.others.titles.some((t) => t.slice(0, 80) === p.name) ? p.name : a.title.slice(0, 80),
                    headline: a.title.slice(0, 60),
                    link: a.link,
                    buttonLabel: "Listen",
                    // a video ad keeps its video; the cover is an image
                    ...(p.template === "video"
                      ? {}
                      : a.coverImg
                        ? { mediaUrl: a.coverImg, mediaType: "image" as const }
                        : a.others.covers.includes(p.mediaUrl)
                          ? { mediaUrl: "", mediaType: "" as const }
                          : {}),
                  }))
                }
              />
              <Field label="Name for your own records" hint="Only you and HGC Radio see this.">
                <input className={inputCls} value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Christmas concert promo" />
              </Field>
              <Field
                label={f.template === "video" ? "Video" : "Image"}
                hint={
                  f.template === "video"
                    ? `MP4, up to ${MAX_VIDEO_SECONDS} seconds and ${MAX_VIDEO_BYTES / 1048576} MB. It plays muted and loops.`
                    : f.template === "spotlight"
                      ? "Square works best. Up to 5 MB."
                      : "Wide (16:9) works best. Up to 5 MB."
                }
              >
                <input type="file" accept={f.template === "video" ? "video/mp4,video/*" : "image/*"} onChange={onFile} disabled={uploading} className="block text-sm text-gray-300" />
                {uploading && <span className="block text-xs text-gray-400 mt-1">Uploading…</span>}
              </Field>
              {f.template !== "video" && (
                <Field label="Headline" hint={`${f.headline.length}/60`}>
                  <input className={inputCls} value={f.headline} maxLength={60} onChange={(e) => set("headline", e.target.value)} />
                </Field>
              )}
              {f.template === "spotlight" && (
                <Field label="Text (2 short lines)" hint={`${f.body.length}/140`}>
                  <textarea className={inputCls} rows={2} value={f.body} maxLength={140} onChange={(e) => set("body", e.target.value)} />
                </Field>
              )}
              <Field label={f.template === "video" ? "Button (optional)" : "Button"}>
                <select className={inputCls} value={f.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)}>
                  {f.template === "video" && <option value="">No button</option>}
                  {BUTTON_LABELS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Link" hint={f.template === "video" ? "Where a click on the video takes people. Optional unless you add a button." : "Where the button takes people."}>
                <input className={inputCls} value={f.link} maxLength={600} onChange={(e) => set("link", e.target.value)} placeholder="https://" />
              </Field>
              {config.contentRules.length > 0 && (
                <div className="text-xs text-gray-400 border border-white/10 p-3">
                  <div className="text-gray-300 font-medium mb-1">What HGC Radio doesn&apos;t accept</div>
                  <ul className="list-disc pl-4 space-y-0.5">{config.contentRules.map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={f.everywhere} onChange={(e) => set("everywhere", e.target.checked)} />
                Show to listeners everywhere
              </label>
              {!f.everywhere && (
                <>
                  <Field label="Countries" hint="Listeners' location comes from their internet address.">
                    <input className={inputCls} value={countrySearch} onChange={(e) => setCountrySearch(e.target.value)} placeholder="Search countries" />
                  </Field>
                  {f.countries.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {f.countries.map((c) => (
                        <button key={c} type="button" className={btn.small} aria-label={`Remove ${countryName(c)}`} onClick={() => set("countries", f.countries.filter((x) => x !== c))}>
                          {countryName(c)} ✕
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-56 overflow-y-auto border border-white/10 p-2 grid sm:grid-cols-2 gap-1">
                    {shownCountries.map((c) => (
                      <label key={c.code} className="flex items-center gap-2 text-sm text-gray-200">
                        <input
                          type="checkbox"
                          checked={f.countries.includes(c.code)}
                          onChange={(e) => set("countries", e.target.checked ? [...f.countries, c.code] : f.countries.filter((x) => x !== c.code))}
                        />
                        {c.name}
                      </label>
                    ))}
                  </div>
                  {f.countries.includes("US") && (
                    <div>
                      <div className="text-xs font-medium text-gray-300 mb-1">US states (optional)</div>
                      <div className="max-h-48 overflow-y-auto border border-white/10 p-2 grid sm:grid-cols-3 gap-1">
                        {Object.entries(US_STATES).map(([code, name]) => (
                          <label key={code} className="flex items-center gap-2 text-sm text-gray-200">
                            <input
                              type="checkbox"
                              checked={f.states.includes(code)}
                              onChange={(e) => set("states", e.target.checked ? [...f.states, code] : f.states.filter((x) => x !== code))}
                            />
                            {name}
                          </label>
                        ))}
                      </div>
                      <div className="text-[11px] text-gray-500 mt-1">Leave all unticked for the whole United States.</div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <p className="text-sm text-gray-300">Pick where your ad shows. One price covers every spot you pick.</p>
              {fitting.map((p) => (
                <label key={p} className="flex gap-3 p-3 border border-white/15 cursor-pointer hover:bg-white/5">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={f.placements.includes(p)}
                    onChange={(e) => set("placements", e.target.checked ? [...f.placements, p] : f.placements.filter((x) => x !== p))}
                  />
                  <span>
                    <span className="block text-white">{PLACEMENTS[p].label}</span>
                    <span className="block text-xs text-gray-400">{PLACEMENTS[p].where}</span>
                  </span>
                </label>
              ))}
              <p className="text-xs text-gray-500">
                {f.template === "spotlight" ? "Spotlight cards show in the app." : "Banners and videos show on the website."} Pick a different template to show elsewhere.
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              {paidAlready ? (
                <p className="text-sm text-gray-300">
                  You paid for {PACKAGES[ad.package as Pkg].label}, {ad.days} days. You can move the start date.
                </p>
              ) : (
                <>
                  {!config.open && <p className="text-sm text-amber-300">Prices haven&apos;t been set yet, so dates can&apos;t be booked. Your draft is saved.</p>}
                  <div className="grid gap-2">
                    {(Object.keys(PACKAGES) as Pkg[]).map((p) => (
                      <label key={p} className={`flex items-center justify-between gap-3 p-3 border cursor-pointer ${f.package === p ? "border-second bg-second/5" : "border-white/15 hover:bg-white/5"}`}>
                        <span className="flex items-center gap-3">
                          <input type="radio" name="pkg" checked={f.package === p} onChange={() => set("package", p)} />
                          <span>
                            <span className="text-white">{PACKAGES[p].label}</span>
                            <span className="text-xs text-gray-400 ml-2">{PACKAGES[p].days ? `${PACKAGES[p].days} days` : "you pick the dates, up to 90 days"}</span>
                          </span>
                        </span>
                        <span className="text-sm text-gray-200">
                          {p === "starter" ? money(config.starterPrice) : p === "standard" ? money(config.standardPrice) : `${money(config.customPerDay)} / day`}
                        </span>
                      </label>
                    ))}
                  </div>
                </>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Start date" hint="Days run on UTC time.">
                  <input type="date" className={inputCls} value={f.startDate} min={todayIso()} onChange={(e) => e.target.value && set("startDate", e.target.value)} />
                </Field>
                {f.package === "custom" && !paidAlready && (
                  <Field label="Last day">
                    <input type="date" className={inputCls} value={f.endDate} min={f.startDate} onChange={(e) => e.target.value && set("endDate", e.target.value)} />
                  </Field>
                )}
              </div>
              {f.package && runDays > 0 && (
                <p className="text-sm text-gray-300">
                  Runs {runDays} days: {fmtUtcDay(`${f.startDate}T00:00:00Z`)} – {fmtUtcDay(`${addDaysIso(f.startDate, (paidAlready ? ad.days : runDays) - 1)}T00:00:00Z`)}
                  {!paidAlready && price != null && <> · <span className="text-white font-semibold">{money(price)}</span></>}
                </p>
              )}
              <p className="text-xs text-gray-500">If your ad is approved after its start date, it still runs the full number of days from the day it&apos;s approved.</p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-gray-400">Template</dt><dd>{TEMPLATES[f.template].label}</dd>
                <dt className="text-gray-400">Audience</dt><dd>{f.everywhere ? "Everywhere" : audienceText({ countries: f.countries, states: f.countries.includes("US") ? f.states : [] })}</dd>
                <dt className="text-gray-400">Shows on</dt><dd>{f.placements.map((p) => PLACEMENTS[p].label).join(", ") || <span className="text-red-300">Nothing picked</span>}</dd>
                <dt className="text-gray-400">Dates</dt>
                <dd>{f.package ? `${fmtUtcDay(`${f.startDate}T00:00:00Z`)} – ${fmtUtcDay(`${addDaysIso(f.startDate, (paidAlready ? ad.days : runDays) - 1)}T00:00:00Z`)}` : <span className="text-red-300">No package picked</span>}</dd>
                <dt className="text-gray-400">Price</dt><dd className="text-white font-semibold">{paidAlready ? `${money(ad.price)} (already paid)` : money(price)}</dd>
              </dl>

              {ad.paymentPending ? (
                <p className="text-sm text-amber-300">
                  We&apos;re checking a card payment for this ad. Please don&apos;t pay again; our team will update it shortly.
                </p>
              ) : paidAlready ? (
                <button type="button" className={btn.primary} onClick={resubmit} disabled={paying || saving}>
                  {paying ? "Sending…" : "Send for review again"}
                </button>
              ) : !config.open ? (
                <p className="text-sm text-amber-300">HGC Radio isn&apos;t taking ad orders yet. Your draft is saved; come back once prices are set.</p>
              ) : (
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="text-sm text-gray-300">Pay by card. Your ad goes to our team for review straight after.</div>
                  <Field label="Card number">
                    <input className={inputCls} inputMode="numeric" autoComplete="cc-number" value={card.cardNumber} onChange={(e) => setCard({ ...card, cardNumber: e.target.value.replace(/[^\d ]/g, "") })} />
                  </Field>
                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Month (MM)">
                      <input className={inputCls} inputMode="numeric" autoComplete="cc-exp-month" maxLength={2} value={card.expiryMonth} onChange={(e) => setCard({ ...card, expiryMonth: e.target.value.replace(/\D/g, "") })} />
                    </Field>
                    <Field label="Year (YYYY)">
                      <input className={inputCls} inputMode="numeric" autoComplete="cc-exp-year" maxLength={4} value={card.expiryYear} onChange={(e) => setCard({ ...card, expiryYear: e.target.value.replace(/\D/g, "") })} />
                    </Field>
                    <Field label="CVV">
                      <input className={inputCls} inputMode="numeric" autoComplete="cc-csc" maxLength={4} value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, "") })} />
                    </Field>
                  </div>
                  {unsure && (
                    <p className="text-sm text-amber-300">
                      We couldn&apos;t check whether your payment went through. Reload this page before trying again.
                    </p>
                  )}
                  <button type="button" className={btn.primary} onClick={pay} disabled={paying || saving || unsure || price == null}>
                    {paying ? "Paying…" : `Pay ${money(price)} and send for review`}
                  </button>
                  <p className="text-xs text-gray-500">If our team doesn&apos;t approve the ad, you can fix it and send it again without paying twice.</p>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 mt-6 pt-4 border-t border-white/10 flex-wrap">
            <div className="flex gap-2">
              {step > 0 && <button type="button" className={btn.ghost} onClick={() => go(step - 1)} disabled={saving || uploading || paying}>Back</button>}
              {step < STEPS.length - 1 && (
                <button type="button" className={btn.primary} onClick={() => go(step + 1)} disabled={saving || uploading}>
                  {saving ? "Saving…" : "Save and continue"}
                </button>
              )}
            </div>
            {canDelete && <button type="button" className="text-xs text-red-300 hover:underline disabled:opacity-50" onClick={remove} disabled={saving || uploading || paying}>Delete draft</button>}
          </div>
        </Card>

        {/* on phones the preview sits above the form, small, so it's in view while typing */}
        <div className="order-first lg:order-none lg:sticky lg:top-4 space-y-2">
          <div className="text-xs text-gray-400">Preview</div>
          <div className={f.template === "spotlight" ? "max-w-sm" : "max-w-xs lg:max-w-none"}>
            <AdCreative ad={f} sponsored preview />
          </div>
        </div>
      </div>
    </div>
  );
}
