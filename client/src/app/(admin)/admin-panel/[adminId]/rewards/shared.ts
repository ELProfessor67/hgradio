import { toast } from "sonner";

export type Audience = "artist" | "listener";
export type WinnerRule = "top" | "threshold";
export type Phase = "draft" | "scheduled" | "live" | "ended" | "cancelled";
export type WinnerStatus = "pending" | "contacted" | "delivered";

export interface Reward {
  place: number;
  type: "cash" | "other";
  amount?: number;
  currency?: string;
  otherText?: string;
}

export interface Winner {
  _id: string;
  place: number;
  user: string | null;
  participantKey: string;
  name: string;
  email: string;
  username: string;
  value: number | null;
  reachedAt: string | null;
  reward: Reward;
  source: "standings" | "manual";
  status: WinnerStatus;
  note: string;
  deliveredAt: string | null;
}

export interface Campaign {
  _id: string;
  title: string;
  description: string;
  audience: Audience;
  metric: string;
  metricText: string;
  winnerRule: WinnerRule;
  targetValue?: number;
  maxWinners: number;
  startAt: string;
  endAt: string;
  rewards: Reward[];
  status: "draft" | "published" | "cancelled";
  phase: Phase;
  termsText: string;
  // list only
  winnerCount?: number;
  deliveredCount?: number;
  // detail only
  winners?: Winner[];
  winnersPickedAt?: string | null;
  tracked?: boolean;
}

export interface MetricInfo {
  label: string;
  unit: string;
  tracked: boolean;
}
export type Metrics = Record<Audience, Record<string, MetricInfo>>;

export interface StandingRow {
  key: string;
  userId: string | null;
  name: string;
  email: string;
  username: string;
  value: number;
  events: number;
  lastAt: string;
  reachedAt: string | null;
  qualifies?: boolean;
  matchedBy: string;
  rank: number;
}

export interface Standings {
  tracked: boolean;
  windowStart: string;
  windowEnd: string;
  summary: { participants: number; total: number; qualified: number };
  rows: StandingRow[];
  totalRows: number;
}

export const API = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/admin/reward-campaigns`;

export const ok = (msg: string) => toast.success(msg, { style: { background: "green", color: "white" } });
export const fail = (msg: string) => toast.error(msg, { style: { background: "red", color: "white" } });

export const PHASE_STYLE: Record<Phase, string> = {
  draft: "bg-white/10 border-white/20 text-gray-300",
  scheduled: "bg-sky-500/15 border-sky-400/30 text-sky-300",
  live: "bg-green-500/15 border-green-400/30 text-green-300",
  ended: "bg-purple-500/15 border-purple-400/30 text-purple-300",
  cancelled: "bg-red-500/15 border-red-400/30 text-red-300",
};

export const PHASE_LABEL: Record<Phase, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  live: "Live",
  ended: "Ended",
  cancelled: "Cancelled",
};

export const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export const money = (n?: number | null) =>
  `$${(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const rewardText = (r?: Reward) => (!r ? "—" : r.type === "cash" ? money(r.amount) : r.otherText || "—");

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

// A metric value with its unit: "$120", "14 plays"
export const fmtValue = (v: number | null | undefined, unit: string) => {
  if (v == null) return "—";
  if (unit === "USD") return money(v);
  return `${v.toLocaleString()}${unit ? ` ${unit}` : ""}`;
};
