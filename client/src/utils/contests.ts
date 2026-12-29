import { BACKEND } from "@/utils/api";
import { useFetched } from "@/utils/useFetched";

/* Contests listeners and artists can see: /api/public/rewards */

export interface Contest {
  id: string;
  title: string;
  description: string;
  audience: "artist" | "listener";
  measure: string; // what is counted, in words
  unit: string;
  winnerRule: "top" | "threshold";
  targetValue: number | null;
  maxWinners: number;
  startAt: string;
  endAt: string;
  live: boolean;
  rewards: { place: number; type: "cash" | "other"; amount: number | null; otherText: string }[];
  terms: string;
}

const pick = (d: unknown) => {
  const list = (d as { contests?: Contest[] })?.contests;
  return Array.isArray(list) ? list : [];
};
const NONE: Contest[] = [];

export const useContests = (waitMs = 0) => useFetched<Contest[]>(`${BACKEND}/api/public/rewards`, pick, NONE, waitMs);

export const prizeText = (r?: Contest["rewards"][number]) =>
  !r ? "" : r.type === "cash" ? `$${(r.amount ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : r.otherText;

export const howToWin = (c: Contest) => {
  const goal =
    c.winnerRule === "threshold" && c.targetValue != null
      ? `Reach ${c.unit === "USD" ? `$${c.targetValue.toLocaleString()}` : `${c.targetValue.toLocaleString()} ${c.unit}`.trim()}`
      : "Get the most";
  return `${goal}: ${c.measure}`;
};

export const contestTime = (c: Contest) => {
  const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return c.live ? `Ends ${date(c.endAt)}` : `Starts ${date(c.startAt)}`;
};
