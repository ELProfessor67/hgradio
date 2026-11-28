/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback } from "react";
import { toast } from "sonner";
import { useData } from "@/context/Context";

const BASE = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/admin/bmi`;

/* ───────────── API ───────────── */

export const useBmiApi = () => {
  const { userData } = useData();
  const token = (userData as any)?.token as string | undefined;

  const call = useCallback(
    async (method: string, path: string, body?: unknown) => {
      if (!token) throw new Error("Not signed in");
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
      return data;
    },
    [token]
  );

  const download = useCallback(
    async (path: string) => {
      if (!token) throw new Error("Not signed in");
      const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || `Download failed (${res.status})`);
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "report.csv";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
    [token]
  );

  return {
    ready: !!token,
    get: (p: string) => call("GET", p),
    post: (p: string, b: unknown) => call("POST", p, b),
    patch: (p: string, b: unknown) => call("PATCH", p, b),
    del: (p: string) => call("DELETE", p),
    download,
  };
};

export const toastError = (err: any) =>
  toast.error(err?.message || "Something went wrong", { style: { background: "red", color: "white", border: "none" } });
export const toastOk = (msg: string) =>
  toast.success(msg, { style: { background: "green", color: "white", border: "none" } });

/* ───────────── formatting ───────────── */

export const money = (n: number) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (n: number, d = 1) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: d });
export const dateStr = (d?: string | Date | null) => (d ? new Date(d).toLocaleDateString() : "—");
export const dateTimeStr = (d?: string | Date | null) =>
  d ? new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—";
export const isoDay = (d?: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
export const label = (s = "") => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/* ───────────── UI kit (matches the rest of the admin panel) ───────────── */

export const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-[#071126] border border-white/10 rounded-xl ${className}`}>{children}</div>
);

export const SectionTitle = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
    <div className="text-sm font-semibold">{children}</div>
    {right}
  </div>
);

export const Btn = ({
  children, onClick, kind = "ghost", disabled, type = "button", className = "",
}: {
  children: React.ReactNode; onClick?: () => void; kind?: "primary" | "ghost" | "danger";
  disabled?: boolean; type?: "button" | "submit"; className?: string;
}) => {
  const styles = {
    primary: "bg-[#66FCF1]/15 border-[#66FCF1]/40 text-[#66FCF1] hover:bg-[#66FCF1]/25",
    ghost: "bg-white/5 border-white/10 text-gray-200 hover:bg-white/10",
    danger: "bg-red-500/10 border-red-400/30 text-red-300 hover:bg-red-500/20",
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors disabled:opacity-40 ${styles[kind]} ${className}`}>
      {children}
    </button>
  );
};

export const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick}
    className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${active ? "bg-[#66FCF1]/15 border-[#66FCF1]/40 text-[#66FCF1]" : "bg-white/5 border-white/10 text-gray-400 hover:text-white hover:bg-white/10"}`}>
    {children}
  </button>
);

const inputCls = "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#66FCF1]/40";

export const Field = ({ label: l, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block space-y-1">
    <span className="text-xs text-gray-400">{l}</span>
    {children}
    {hint && <span className="block text-[11px] text-gray-500">{hint}</span>}
  </label>
);

export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className || ""}`} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={`${inputCls} ${p.className || ""}`} />;
export const Select = ({ options, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: [string, string][] }) => (
  <select {...p} className={`${inputCls} bg-[#0b1630] ${p.className || ""}`}>
    {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
  </select>
);
export const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) => (
  <label className="flex items-start gap-2 text-sm cursor-pointer select-none">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-[#66FCF1]" />
    <span>{children}</span>
  </label>
);

export const Modal = ({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) => (
  <div className="fixed inset-0 z-[200] bg-black/70 flex items-start justify-center overflow-y-auto p-4" onClick={onClose}>
    <div className={`bg-[#071126] border border-white/10 rounded-xl w-full ${wide ? "max-w-3xl" : "max-w-lg"} my-8`} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
        <div className="font-semibold">{title}</div>
        <button onClick={onClose} className="text-gray-400 hover:text-white text-xl leading-none" aria-label="Close">×</button>
      </div>
      <div className="p-5">{children}</div>
    </div>
  </div>
);

export const Pager = ({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) =>
  totalPages > 1 ? (
    <div className="flex items-center justify-center gap-3 py-3">
      <Btn disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Btn>
      <span className="text-sm text-gray-400">Page {page} of {totalPages} · {total} total</span>
      <Btn disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</Btn>
    </div>
  ) : null;

export const Table = ({ head, children, empty, loading, minWidth = 760 }: {
  head: string[]; children: React.ReactNode; empty: boolean; loading?: boolean; minWidth?: number;
}) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm" style={{ minWidth }}>
      <thead>
        <tr className="text-left text-gray-400 border-b border-white/10">
          {head.map((h) => <th key={h} className="py-3 px-4 font-medium whitespace-nowrap">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {loading ? (
          <tr><td colSpan={head.length} className="py-12 text-center text-gray-400">Loading…</td></tr>
        ) : empty ? (
          <tr><td colSpan={head.length} className="py-12 text-center text-gray-400">Nothing here yet.</td></tr>
        ) : children}
      </tbody>
    </table>
  </div>
);

export const Td = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <td className={`py-2.5 px-4 align-top ${className}`}>{children}</td>
);

const statusTone: Record<string, string> = {
  verified_independent: "bg-green-500/15 text-green-300 border-green-400/25",
  direct_license: "bg-green-500/15 text-green-300 border-green-400/25",
  bmi: "bg-sky-500/15 text-sky-300 border-sky-400/25",
  other_pro: "bg-sky-500/15 text-sky-300 border-sky-400/25",
  incomplete: "bg-amber-500/15 text-amber-300 border-amber-400/25",
  dispute: "bg-red-500/15 text-red-300 border-red-400/25",
};
export const RIGHTS_LABEL: Record<string, string> = {
  verified_independent: "Verified independent",
  direct_license: "Directly licensed to HGC",
  bmi: "BMI affiliated",
  other_pro: "Other PRO affiliated",
  incomplete: "Ownership incomplete",
  dispute: "Dispute / restriction",
};
export const RightsBadge = ({ status }: { status: string }) => (
  <span className={`inline-block px-2 py-0.5 rounded border text-xs whitespace-nowrap ${statusTone[status] || "bg-white/5 border-white/10"}`}>
    {RIGHTS_LABEL[status] || status}
  </span>
);

export const REVENUE_LABEL: Record<string, string> = {
  advertising: "Radio advertising",
  sponsorship: "Radio sponsorship",
  ad_commission: "Advertising commission",
  referral: "Referral income",
  music_promotion: "Music promotion",
  subscription: "Subscription / access fee",
  kingdom_partner: "Kingdom Partner",
  donation: "Donation (radio)",
  music_sales: "Album / music sales",
  other_service: "Other service revenue",
  barter: "Barter / non-cash",
};
