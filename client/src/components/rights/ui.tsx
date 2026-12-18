"use client";

import React, { useEffect, useRef, useState } from "react";
import { ApiError, STATUS_STYLE, Statement, fmtDay, money } from "@/utils/rights";

/* Small building blocks shared by the artist pages, the signing page and the admin panel. */

export const Badge = ({ status, label }: { status: string; label: string }) => (
  <span className={`inline-block px-2.5 py-0.5 text-xs font-medium border whitespace-nowrap ${STATUS_STYLE[status] || STATUS_STYLE.draft}`}>
    {label}
  </span>
);

export const inputCls =
  "w-full bg-black/40 border border-white/15 px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-second/60 disabled:opacity-60";

// the same, sized to its content (w-full in inputCls would win over w-auto)
export const inputAuto = inputCls.replace("w-full ", "") + " w-auto";

export const Field = ({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) => (
  <label className={`block ${className}`}>
    <span className="block text-xs font-medium text-gray-300 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-gray-500 mt-1">{hint}</span>}
  </label>
);

export const Card = ({ title, action, children, className = "" }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={`bg-black/50 border border-white/10 p-4 md:p-5 ${className}`}>
    {(title || action) && (
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        {title && <h3 className="text-base font-semibold text-white">{title}</h3>}
        {action}
      </div>
    )}
    {children}
  </section>
);

export const btn = {
  primary: "bg-second text-black px-4 py-2 text-sm font-semibold hover:bg-second/85 transition disabled:opacity-50 disabled:cursor-not-allowed",
  ghost: "bg-white/5 border border-white/15 text-gray-200 px-4 py-2 text-sm hover:bg-white/10 transition disabled:opacity-50 disabled:cursor-not-allowed",
  danger: "bg-red-600/80 text-white px-4 py-2 text-sm font-semibold hover:bg-red-600 transition disabled:opacity-50 disabled:cursor-not-allowed",
  small: "bg-white/5 border border-white/15 text-gray-200 px-2.5 py-1 text-xs hover:bg-white/10 transition disabled:opacity-50 disabled:cursor-not-allowed",
};

export const Messages = ({ errors = [], warnings = [] }: { errors?: string[]; warnings?: string[] }) =>
  errors.length || warnings.length ? (
    <div className="space-y-2">
      {errors.length > 0 && (
        <div className="border border-red-400/30 bg-red-500/10 p-3">
          <p className="text-sm font-semibold text-red-300 mb-1">To fix before submitting</p>
          <ul className="list-disc ml-5 text-sm text-red-200 space-y-0.5">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="border border-amber-400/30 bg-amber-500/10 p-3">
          <p className="text-sm font-semibold text-amber-300 mb-1">Worth checking</p>
          <ul className="list-disc ml-5 text-sm text-amber-100 space-y-0.5">
            {warnings.map((e) => <li key={e}>{e}</li>)}
          </ul>
        </div>
      )}
    </div>
  ) : null;

/*
  Draw-your-signature box. Gives back a small PNG data URL, or "" when cleared.
  Pointer events cover mouse, pen and touch.
*/
export const SignaturePad = ({ onChange }: { onChange: (dataUrl: string) => void }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (empty) setEmpty(false);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (!empty && ref.current) onChange(ref.current.toDataURL("image/png"));
  };
  const clear = () => {
    const c = ref.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
    onChange("");
  };

  return (
    <div>
      <canvas
        ref={ref}
        width={600}
        height={180}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="w-full max-w-[600px] h-[150px] bg-white touch-none cursor-crosshair border border-white/20"
        aria-label="Draw your signature"
      />
      <div className="flex items-center justify-between max-w-[600px] mt-1">
        <span className="text-[11px] text-gray-500">{empty ? "Sign inside the box with your mouse, finger or pen." : "Signature drawn."}</span>
        <button type="button" onClick={clear} className="text-xs text-gray-400 hover:text-white underline">Clear</button>
      </div>
    </div>
  );
};

/*
  The signing step itself: email code, consent, typed or drawn signature.
  Used for the artist's own signature and on the co-signer page.
*/
export interface SignPayload {
  code: string;
  consent: boolean;
  signatureType: "typed" | "drawn";
  signedName: string;
  signatureImage: string;
}

export const SignForm = ({
  email,
  defaultName,
  onSendCode,
  onSign,
  busy,
}: {
  email: string;
  defaultName: string;
  onSendCode: () => Promise<void>;
  onSign: (p: SignPayload) => Promise<void>;
  busy: boolean;
}) => {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [type, setType] = useState<"typed" | "drawn">("typed");
  const [name, setName] = useState(defaultName);
  const [image, setImage] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async () => {
    setSending(true);
    try {
      await onSendCode();
      setSent(true);
      setCooldown(60);
    } catch (e) {
      // the page already showed the error. A code sent under a minute ago (a
      // reload, another tab) is still valid: show the box so it can be typed.
      if (e instanceof ApiError && e.status === 429 && /just sent/i.test(e.message)) {
        setSent(true);
        setCooldown(60);
      }
    } finally {
      setSending(false);
    }
  };

  // a drawing only counts while the pad showing it is on screen
  const chooseType = (t: "typed" | "drawn") => {
    if (t !== type) setImage("");
    setType(t);
  };

  const ready = sent && /^\d{6}$/.test(code.trim()) && consent && name.trim() && (type === "typed" || image);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-300 mb-2">
          1. Confirm your email. We&apos;ll send a 6-digit code to <span className="text-white font-medium">{email}</span>.
        </p>
        <div className="flex gap-2 flex-wrap items-center">
          <button type="button" className={btn.ghost} onClick={send} disabled={sending || cooldown > 0}>
            {sending ? "Sending…" : sent ? (cooldown > 0 ? `Send again in ${cooldown}s` : "Send a new code") : "Email me a code"}
          </button>
          {sent && (
            <input
              className={`${inputCls} max-w-[160px] tracking-[0.3em] text-center`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              aria-label="Code from the email"
            />
          )}
        </div>
      </div>

      <div>
        <p className="text-sm text-gray-300 mb-2">2. Sign.</p>
        <div className="flex gap-2 mb-3">
          {(["typed", "drawn"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => chooseType(t)}
              className={`px-3 py-1.5 text-sm border ${type === t ? "bg-second/15 border-second/40 text-second" : "bg-white/5 border-white/10 text-gray-400"}`}
            >
              {t === "typed" ? "Type my name" : "Draw my signature"}
            </button>
          ))}
        </div>
        <Field label="Your full legal name" hint={type === "typed" ? "Your typed name is your signature." : "Printed under your drawn signature."}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        {type === "typed" && name.trim() && (
          <p className="mt-2 text-2xl italic font-serif text-white/90">{name}</p>
        )}
        {type === "drawn" && (
          <div className="mt-3">
            <SignaturePad onChange={setImage} />
          </div>
        )}
      </div>

      <label className="flex items-start gap-2 text-sm text-gray-200">
        <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          I agree to sign this agreement electronically and to receive it electronically. My electronic signature has the same effect as
          my handwritten signature.
        </span>
      </label>

      <button
        type="button"
        className={btn.primary}
        disabled={!ready || busy}
        onClick={() => onSign({ code: code.trim(), consent, signatureType: type, signedName: name.trim(), signatureImage: type === "drawn" ? image : "" })}
      >
        {busy ? "Signing…" : "Sign the agreement"}
      </button>
    </div>
  );
};

const TYPE_LABEL: Record<string, string> = { sale: "Sale", payout: "Love-gift payout", reward: "Reward", withdrawal: "Withdrawal" };

// A month's statement: totals, then every line
export const StatementView = ({ s }: { s: Statement }) => (
  <div className="space-y-4">
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {[
        ["Album sales", money(s.totals.salesGross), `${s.totals.salesCount} sale${s.totals.salesCount === 1 ? "" : "s"}`],
        ["Love-gift payouts", money(s.totals.payoutsNet), s.totals.payoutFees ? `after ${money(s.totals.payoutFees)} fees` : "net paid"],
        ["Rewards", money(s.totals.rewards), "cash rewards delivered"],
        ["Withdrawn", money(s.totals.withdrawn), "paid out to you"],
      ].map(([k, v, sub]) => (
        <div key={k} className="bg-white/5 border border-white/10 p-3">
          <p className="text-xs text-gray-400">{k}</p>
          <p className="text-xl font-semibold text-white">{v}</p>
          <p className="text-[11px] text-gray-500">{sub}</p>
        </div>
      ))}
    </div>
    <p className="text-xs text-gray-400">
      Account now: balance {money(s.account.balance)} · total earned {money(s.account.totalEarnings)} · total withdrawn {money(s.account.totalWithdrawn)}.
      Radio plays are not sales and earn no royalty here unless a rewards program says so.
    </p>
    {s.lines.length === 0 ? (
      <p className="text-sm text-gray-400">Nothing in {fmtMonth(s.from)}.</p>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-400 border-b border-white/10">
              <th className="py-2 pr-3 font-medium">Date</th>
              <th className="py-2 pr-3 font-medium">Type</th>
              <th className="py-2 pr-3 font-medium">Description</th>
              <th className="py-2 pr-3 font-medium text-right">Gross</th>
              <th className="py-2 pr-3 font-medium text-right">Fees</th>
              <th className="py-2 font-medium text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {s.lines.map((l, i) => (
              <tr key={i} className="border-b border-white/5">
                <td className="py-2 pr-3 whitespace-nowrap text-gray-300">{fmtDay(l.at)}</td>
                <td className="py-2 pr-3 text-gray-300">{TYPE_LABEL[l.type]}</td>
                <td className="py-2 pr-3 text-gray-200">{l.description}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{money(l.gross)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-gray-400">{l.fees ? money(l.fees) : "—"}</td>
                <td className="py-2 text-right tabular-nums font-medium">{money(l.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </div>
);

export const fmtMonth = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
