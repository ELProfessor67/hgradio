/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MdClose, MdRefresh } from "react-icons/md";
import { FaPlus } from "react-icons/fa";
import ConfirmRemoveDialog from "@/components/ConfirmRemoveDialog";
import {
  API,
  Campaign,
  Metrics,
  PHASE_LABEL,
  PHASE_STYLE,
  Standings,
  Winner,
  WinnerStatus,
  fail,
  fmtDate,
  fmtValue,
  ok,
  ordinal,
  rewardText,
} from "./shared";

/*
  One campaign: its details, live standings worked out from the site's own
  records, and the winners the admin delivers rewards to by hand.
*/

type Tab = "details" | "standings" | "winners";

const STATUS_STYLE: Record<WinnerStatus, string> = {
  pending: "text-amber-300",
  contacted: "text-sky-300",
  delivered: "text-green-300",
};

interface UserHit {
  _id: string;
  name: string;
  email: string;
  username?: string;
  accountType?: string;
}

export default function CampaignDetail({
  campaignId,
  token,
  metrics,
  onClose,
  onEdit,
  onDelete,
  onChanged,
}: {
  campaignId: string;
  token?: string;
  metrics: Metrics | null;
  onClose: () => void;
  onEdit: (c: Campaign) => void;
  onDelete: (c: Campaign) => void;
  onChanged: () => void;
}) {
  const headers = useMemo(
    () => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }),
    [token]
  );

  const [c, setC] = useState<Campaign | null>(null);
  const [tab, setTab] = useState<Tab>("details");
  const [busy, setBusy] = useState(false);

  const [standings, setStandings] = useState<Standings | null>(null);
  const [standingsLoading, setStandingsLoading] = useState(false);

  const [confirmReplace, setConfirmReplace] = useState(false);
  const [removing, setRemoving] = useState<Winner | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  // Add-by-hand form
  const [addOpen, setAddOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<UserHit[]>([]);
  const [picked, setPicked] = useState<UserHit | null>(null);
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualPlace, setManualPlace] = useState("");
  const [manualValue, setManualValue] = useState("");
  const [manualNote, setManualNote] = useState("");

  const unit = c ? metrics?.[c.audience]?.[c.metric]?.unit || "" : "";
  const metricLabel = c ? (c.metric === "other" ? c.metricText : metrics?.[c.audience]?.[c.metric]?.label || c.metric) : "";

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/${campaignId}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not load the campaign");
      setC(data.campaign);
    } catch (err: any) {
      fail(err.message);
      onClose();
    }
  }, [campaignId, headers, onClose]);

  useEffect(() => {
    load();
  }, [load]);

  const loadStandings = useCallback(async () => {
    setStandingsLoading(true);
    try {
      const res = await fetch(`${API}/${campaignId}/standings?limit=200`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not load standings");
      setStandings(data);
    } catch (err: any) {
      fail(err.message);
    } finally {
      setStandingsLoading(false);
    }
  }, [campaignId, headers]);

  useEffect(() => {
    if (tab === "standings" && !standings && c?.tracked) loadStandings();
  }, [tab, standings, c?.tracked, loadStandings]);

  // Account search for adding a winner by hand
  useEffect(() => {
    if (!addOpen || picked || q.trim().length < 2) {
      setHits([]);
      return;
    }
    const audience = c?.audience === "artist" ? "artist" : "all";
    const t = setTimeout(async () => {
      try {
        // Rewards-only search: returns just the fields shown here, never
        // admin accounts, so team members aren't handed the full user list.
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/admin/reward-campaigns/user-search?audience=${audience}&q=${encodeURIComponent(q.trim())}`,
          { headers }
        );
        const data = await res.json();
        if (res.ok) setHits(data.users || []);
      } catch {
        /* search just shows nothing */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, addOpen, picked, c?.audience, headers]);

  if (!c) {
    return (
      <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center text-gray-300">Loading…</div>
    );
  }

  const winners = c.winners || [];
  const ended = c.phase === "ended";

  /* ---------- actions ---------- */

  const call = async (url: string, method: string, body?: any) => {
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    return { res, data };
  };

  const changeStatus = async (status: Campaign["status"], msg: string) => {
    setBusy(true);
    try {
      const { res, data } = await call(`${API}/${c._id}/status`, "PATCH", { status });
      if (!res.ok) throw new Error(data.message || "Could not change the campaign");
      ok(msg);
      await load();
      onChanged();
    } catch (err: any) {
      fail(err.message);
    } finally {
      setBusy(false);
    }
  };

  const pickWinners = async (replace = false) => {
    setBusy(true);
    try {
      const { res, data } = await call(`${API}/${c._id}/winners/pick`, "POST", { replace });
      if (res.status === 409 && data.code === "HAS_WINNERS") {
        setConfirmReplace(true);
        return;
      }
      if (!res.ok) throw new Error(data.message || "Could not pick winners");
      setConfirmReplace(false);
      setC({ ...data.campaign, tracked: c.tracked });
      ok(`${data.campaign.winners.length} winner${data.campaign.winners.length === 1 ? "" : "s"} picked`);
      onChanged();
    } catch (err: any) {
      fail(err.message);
    } finally {
      setBusy(false);
    }
  };

  const updateWinner = async (w: Winner, patch: Partial<Pick<Winner, "status" | "note">>) => {
    try {
      const { res, data } = await call(`${API}/${c._id}/winners/${w._id}`, "PATCH", patch);
      if (!res.ok) throw new Error(data.message || "Could not update the winner");
      setC({ ...data.campaign, tracked: c.tracked });
      if (patch.status) ok(`${w.name}: ${patch.status}`);
      onChanged();
    } catch (err: any) {
      fail(err.message);
    }
  };

  const removeWinner = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      const { res, data } = await call(`${API}/${c._id}/winners/${removing._id}`, "DELETE");
      if (!res.ok) throw new Error(data.message || "Could not remove the winner");
      setC({ ...data.campaign, tracked: c.tracked });
      ok("Winner removed");
      setRemoving(null);
      onChanged();
    } catch (err: any) {
      fail(err.message);
    } finally {
      setRemoveBusy(false);
    }
  };

  const resetAdd = () => {
    setAddOpen(false);
    setQ("");
    setHits([]);
    setPicked(null);
    setManualName("");
    setManualEmail("");
    setManualPlace("");
    setManualValue("");
    setManualNote("");
  };

  const addWinner = async () => {
    setBusy(true);
    try {
      const { res, data } = await call(`${API}/${c._id}/winners`, "POST", {
        userId: picked?._id,
        name: picked ? undefined : manualName,
        email: picked ? undefined : manualEmail,
        place: manualPlace || undefined,
        value: manualValue,
        note: manualNote,
      });
      if (!res.ok) throw new Error(data.message || "Could not add the winner");
      setC({ ...data.campaign, tracked: c.tracked });
      ok("Winner added");
      resetAdd();
      onChanged();
    } catch (err: any) {
      fail(err.message);
    } finally {
      setBusy(false);
    }
  };

  /* ---------- render helpers ---------- */

  const tabBtn = (t: Tab, label: string) => (
    <button
      onClick={() => setTab(t)}
      className={`px-4 py-2 text-sm font-medium border-b-2 transition ${
        tab === t ? "border-second text-second" : "border-transparent text-gray-400 hover:text-white"
      }`}
    >
      {label}
    </button>
  );

  // Which standings rows would win right now, and what they'd get
  const showPrizes = c.phase !== "cancelled";
  const wouldWin = (rank: number, qualifies?: boolean, idxAmongQualified?: number) => {
    if (!showPrizes) return null;
    if (c.winnerRule === "top") return rank <= c.rewards.length ? c.rewards[rank - 1] : null;
    if (!qualifies) return null;
    if (c.maxWinners > 0 && (idxAmongQualified ?? 0) >= c.maxWinners) return null;
    return c.rewards[0];
  };

  // For target campaigns, order of reaching the target decides who is inside maxWinners
  const qualifiedOrder = new Map<string, number>();
  if (standings && c.winnerRule === "threshold") {
    [...standings.rows]
      .filter((r) => r.qualifies)
      .sort((a, b) => new Date(a.reachedAt!).getTime() - new Date(b.reachedAt!).getTime())
      .forEach((r, i) => qualifiedOrder.set(r.key, i));
  }

  const freePlaces =
    c.winnerRule === "top"
      ? c.rewards.map((r) => r.place).filter((p) => !winners.some((w) => w.place === p))
      : [];
  const full =
    c.winnerRule === "top" ? freePlaces.length === 0 : c.maxWinners > 0 && winners.length >= c.maxWinners;

  const inputCls = "w-full px-3 py-2 bg-[#1b192e] outline-none text-white border border-white/10 focus:border-second/50";

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex items-start justify-center px-3 py-8 overflow-y-auto" onClick={onClose}>
      <div className="bg-[#16142a] w-full max-w-5xl border border-white/10" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="p-6 pb-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-1 border ${PHASE_STYLE[c.phase]}`}>
                {PHASE_LABEL[c.phase]}
              </span>
              <h3 className="text-2xl font-semibold mt-2">{c.title}</h3>
              <div className="text-sm text-gray-400 mt-1">
                {c.audience === "artist" ? "Artists" : "Listeners"} · {metricLabel} · {fmtDate(c.startAt)} → {fmtDate(c.endAt)}
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="text-2xl text-gray-400 hover:text-white">
              <MdClose />
            </button>
          </div>
          <div className="mt-4 flex gap-1 border-b border-white/10">
            {tabBtn("details", "Details")}
            {tabBtn("standings", "Standings")}
            {tabBtn("winners", `Winners${winners.length ? ` (${winners.length})` : ""}`)}
          </div>
        </div>

        <div className="p-6">
          {/* ---------------- Details ---------------- */}
          {tab === "details" && (
            <>
              {c.description && <p className="text-gray-300 whitespace-pre-line">{c.description}</p>}

              <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <div>
                  <dt className="text-gray-500">Winners</dt>
                  <dd>
                    {c.winnerRule === "top"
                      ? `Top ${c.rewards.length} at the end`
                      : `Everyone who reaches ${fmtValue(c.targetValue ?? 0, unit)}${c.maxWinners ? ` (first ${c.maxWinners} only)` : ""}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Counted from the site&apos;s records</dt>
                  <dd>{c.tracked ? "Yes — see Standings" : "No — winners are added by hand"}</dd>
                </div>
              </dl>

              <div className="mt-5">
                <div className="text-sm text-gray-500 mb-2">Rewards</div>
                <div className="space-y-1.5">
                  {c.rewards.map((r) => (
                    <div key={r.place} className="flex items-center gap-3 bg-[#1b192e] px-3 py-2">
                      <span className="text-second font-semibold w-24 shrink-0">
                        {c.winnerRule === "top" ? `${ordinal(r.place)} place` : "Each winner"}
                      </span>
                      <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 border border-white/15 text-gray-400">
                        {r.type === "cash" ? "Cash" : "Other"}
                      </span>
                      <span>{rewardText(r)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {c.termsText && (
                <div className="mt-5">
                  <div className="text-sm text-gray-500 mb-1">Terms</div>
                  <p className="text-sm text-gray-300 whitespace-pre-line">{c.termsText}</p>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-5">
                <button onClick={() => onEdit(c)} className="px-4 py-2 bg-second text-black font-semibold hover:bg-second/80">
                  Edit
                </button>
                {c.status === "draft" && (
                  <button disabled={busy} onClick={() => changeStatus("published", "Campaign published")} className="px-4 py-2 bg-green-500/15 border border-green-400/30 text-green-300 hover:bg-green-500/25 disabled:opacity-50">
                    Publish
                  </button>
                )}
                {c.status === "published" && c.phase === "scheduled" && (
                  <button disabled={busy} onClick={() => changeStatus("draft", "Moved back to drafts")} className="px-4 py-2 bg-white/5 border border-white/15 text-gray-300 hover:bg-white/10 disabled:opacity-50">
                    Unpublish
                  </button>
                )}
                {c.status === "published" && c.phase !== "ended" && (
                  <button disabled={busy} onClick={() => changeStatus("cancelled", "Campaign cancelled")} className="px-4 py-2 bg-amber-500/15 border border-amber-400/30 text-amber-300 hover:bg-amber-500/25 disabled:opacity-50">
                    Cancel campaign
                  </button>
                )}
                {c.status === "cancelled" && (
                  <button disabled={busy} onClick={() => changeStatus("draft", "Moved back to drafts")} className="px-4 py-2 bg-white/5 border border-white/15 text-gray-300 hover:bg-white/10 disabled:opacity-50">
                    Restore as draft
                  </button>
                )}
                {winners.some((w) => w.status !== "pending") ? (
                  <span className="ml-auto self-center text-xs text-gray-500 max-w-[260px] text-right">
                    Kept as a record — winners were already contacted or paid, so it can&apos;t be deleted.
                  </span>
                ) : (
                  <button onClick={() => onDelete(c)} className="ml-auto px-4 py-2 bg-red-500/10 border border-red-400/30 text-red-300 hover:bg-red-500/20">
                    Delete
                  </button>
                )}
              </div>
            </>
          )}

          {/* ---------------- Standings ---------------- */}
          {tab === "standings" && (
            <>
              {!c.tracked ? (
                <p className="text-amber-300/90 text-sm">
                  The site doesn&apos;t record &ldquo;{metricLabel}&rdquo; per person, so there are no standings for this campaign.
                  Add the winners yourself on the Winners tab once it ends.
                </p>
              ) : c.phase === "scheduled" ? (
                <p className="text-gray-400 text-sm">
                  This campaign starts {fmtDate(c.startAt)}. Standings appear once it is running.
                </p>
              ) : standingsLoading && !standings ? (
                <p className="text-gray-400">Working out the standings…</p>
              ) : standings ? (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <p className="text-xs text-gray-500">
                      Counting {fmtDate(standings.windowStart)} → {fmtDate(standings.windowEnd)}
                      {c.phase === "live" ? " (now — still running)" : ""}. Admin accounts are left out.
                    </p>
                    <button onClick={loadStandings} disabled={standingsLoading} className="text-sm text-second flex items-center gap-1 hover:underline disabled:opacity-50">
                      <MdRefresh /> {standingsLoading ? "Refreshing…" : "Refresh"}
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="bg-[#1b192e] p-3">
                      <div className="text-xs text-gray-500">Taking part</div>
                      <div className="text-xl font-semibold">{standings.summary.participants.toLocaleString()}</div>
                    </div>
                    <div className="bg-[#1b192e] p-3">
                      <div className="text-xs text-gray-500">Total {metricLabel.toLowerCase()}</div>
                      <div className="text-xl font-semibold">{fmtValue(standings.summary.total, unit)}</div>
                    </div>
                    {c.winnerRule === "threshold" && (
                      <div className="bg-[#1b192e] p-3">
                        <div className="text-xs text-gray-500">Reached the target</div>
                        <div className="text-xl font-semibold">{standings.summary.qualified.toLocaleString()}</div>
                      </div>
                    )}
                  </div>

                  {standings.rows.length === 0 ? (
                    <p className="mt-5 text-gray-400">Nobody has a result in this campaign&apos;s dates yet.</p>
                  ) : (
                    <div className="mt-5 overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-gray-500 border-b border-white/10">
                            <th className="py-2 pr-3 w-12">#</th>
                            <th className="py-2 pr-3">Name</th>
                            <th className="py-2 pr-3 text-right">{unit === "USD" ? "Amount" : metricLabel}</th>
                            {c.winnerRule === "threshold" && <th className="py-2 pr-3">Reached target</th>}
                            {showPrizes && (
                              <th className="py-2">{c.phase === "ended" ? "Wins by standings" : "Would win now"}</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {standings.rows.map((r) => {
                            const prize = wouldWin(r.rank, r.qualifies, qualifiedOrder.get(r.key));
                            return (
                              <tr key={r.key} className={`border-b border-white/5 ${prize ? "bg-second/5" : ""}`}>
                                <td className="py-2 pr-3 text-gray-400">{r.rank}</td>
                                <td className="py-2 pr-3">
                                  <div className="font-medium">{r.name}</div>
                                  <div className="text-xs text-gray-500">
                                    {r.username ? `@${r.username} · ` : ""}
                                    {r.email || ""}
                                    {r.matchedBy === "name" ? " · matched by name" : ""}
                                  </div>
                                </td>
                                <td className="py-2 pr-3 text-right font-semibold">{fmtValue(r.value, unit)}</td>
                                {c.winnerRule === "threshold" && (
                                  <td className="py-2 pr-3 text-xs text-gray-400">{r.reachedAt ? fmtDate(r.reachedAt) : "—"}</td>
                                )}
                                {showPrizes && (
                                <td className="py-2 text-xs">
                                  {prize ? (
                                    <span className="text-second">
                                      {c.winnerRule === "top" ? `${ordinal(r.rank)}: ` : ""}
                                      {rewardText(prize)}
                                    </span>
                                  ) : (
                                    <span className="text-gray-600">—</span>
                                  )}
                                </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {standings.totalRows > standings.rows.length && (
                        <p className="mt-2 text-xs text-gray-500">
                          Showing the top {standings.rows.length} of {standings.totalRows}.
                        </p>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </>
          )}

          {/* ---------------- Winners ---------------- */}
          {tab === "winners" && (
            <>
              {!ended && (
                <p className="text-sm text-gray-400 mb-4">
                  {c.phase === "live"
                    ? "This campaign is still running. Winners can be picked once it ends — to finish it early, edit its end date."
                    : c.phase === "cancelled"
                      ? "This campaign was cancelled, so it has no winners."
                      : "Winners are picked after the campaign has run."}
                </p>
              )}

              {ended && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {c.tracked && (
                    <button
                      disabled={busy || winners.some((w) => w.status !== "pending")}
                      title={winners.some((w) => w.status !== "pending") ? "Some winners were already contacted or paid — remove winners one by one instead" : undefined}
                      onClick={() => pickWinners(false)}
                      className="px-4 py-2 bg-second text-black font-semibold hover:bg-second/80 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {winners.length ? "Re-pick from standings" : "Pick winners from standings"}
                    </button>
                  )}
                  <button
                    disabled={full && !addOpen}
                    title={full ? "Every reward place has a winner — remove one first" : undefined}
                    onClick={() => (addOpen ? resetAdd() : setAddOpen(true))}
                    className="px-4 py-2 bg-white/5 border border-white/15 text-white hover:bg-white/10 flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <FaPlus className="text-xs" /> Add a winner by hand
                  </button>
                  {full && <span className="self-center text-xs text-gray-500">Every reward place has a winner.</span>}
                </div>
              )}

              {/* Add by hand */}
              {addOpen && ended && (
                <div className="bg-[#1b192e] p-4 mb-5 space-y-3">
                  {picked ? (
                    <div className="flex items-center justify-between bg-[#25233b] px-3 py-2">
                      <div>
                        <div className="font-medium">{picked.name}</div>
                        <div className="text-xs text-gray-500">
                          {picked.username ? `@${picked.username} · ` : ""}
                          {picked.email}
                        </div>
                      </div>
                      <button onClick={() => setPicked(null)} className="text-xs text-gray-400 hover:text-white">
                        Change
                      </button>
                    </div>
                  ) : (
                    <div>
                      <label className="block mb-1 text-sm text-gray-300">Find their account</label>
                      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or username" className={inputCls} />
                      {hits.length > 0 && (
                        <div className="mt-1 border border-white/10 divide-y divide-white/5">
                          {hits.map((u) => (
                            <button key={u._id} onClick={() => setPicked(u)} className="w-full text-left px-3 py-2 hover:bg-white/5">
                              <div className="text-sm">{u.name}</div>
                              <div className="text-xs text-gray-500">
                                {u.username ? `@${u.username} · ` : ""}
                                {u.email}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="mt-2 text-xs text-gray-500">No account? Type their name and email instead:</p>
                      <div className="mt-1 grid grid-cols-1 md:grid-cols-2 gap-2">
                        <input value={manualName} maxLength={200} onChange={(e) => setManualName(e.target.value)} placeholder="Name" className={inputCls} />
                        <input value={manualEmail} maxLength={200} onChange={(e) => setManualEmail(e.target.value)} placeholder="Email or phone" className={inputCls} />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {c.winnerRule === "top" && (
                      <div>
                        <label className="block mb-1 text-sm text-gray-300">Place</label>
                        <select value={manualPlace} onChange={(e) => setManualPlace(e.target.value)} className={inputCls}>
                          <option value="">Next free place</option>
                          {freePlaces.map((p) => (
                            <option key={p} value={p}>
                              {ordinal(p)} — {rewardText(c.rewards[p - 1])}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block mb-1 text-sm text-gray-300">Their result{unit ? ` (${unit})` : ""}</label>
                      <input type="number" value={manualValue} onChange={(e) => setManualValue(e.target.value)} placeholder="Optional" className={inputCls} />
                    </div>
                    <div className={c.winnerRule === "top" ? "" : "md:col-span-2"}>
                      <label className="block mb-1 text-sm text-gray-300">Note</label>
                      <input value={manualNote} maxLength={1000} onChange={(e) => setManualNote(e.target.value)} placeholder="Why they won, optional" className={inputCls} />
                    </div>
                  </div>

                  <div className="flex gap-2 justify-end">
                    <button onClick={resetAdd} className="px-4 py-2 bg-white/5 border border-white/15 text-gray-300 hover:bg-white/10">
                      Cancel
                    </button>
                    <button disabled={busy || (!picked && !manualName.trim())} onClick={addWinner} className="px-4 py-2 bg-second text-black font-semibold hover:bg-second/80 disabled:opacity-50">
                      Add winner
                    </button>
                  </div>
                </div>
              )}

              {winners.length === 0 ? (
                ended && <p className="text-gray-400">No winners yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-white/10">
                        <th className="py-2 pr-3">Place</th>
                        <th className="py-2 pr-3">Winner</th>
                        <th className="py-2 pr-3 text-right">Result</th>
                        <th className="py-2 pr-3">Reward</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Note</th>
                        <th className="py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {winners.map((w) => (
                        <tr key={w._id} className="border-b border-white/5 align-top">
                          <td className="py-2 pr-3 text-second font-semibold whitespace-nowrap">
                            {c.winnerRule === "top" ? ordinal(w.place) : `#${w.place}`}
                          </td>
                          <td className="py-2 pr-3">
                            <div className="font-medium">{w.name}</div>
                            <div className="text-xs text-gray-500">
                              {w.username ? `@${w.username} · ` : ""}
                              {w.email ? (
                                w.email.includes("@") ? (
                                  <a href={`mailto:${w.email}`} className="hover:text-second underline">
                                    {w.email}
                                  </a>
                                ) : (
                                  w.email
                                )
                              ) : (
                                "no contact on file"
                              )}
                            </div>
                            {w.source === "manual" && <div className="text-[10px] uppercase tracking-wide text-gray-500 mt-0.5">added by hand</div>}
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap">{fmtValue(w.value, unit)}</td>
                          <td className="py-2 pr-3">{rewardText(w.reward)}</td>
                          <td className="py-2 pr-3">
                            <select
                              value={w.status}
                              onChange={(e) => updateWinner(w, { status: e.target.value as WinnerStatus })}
                              className={`bg-[#1b192e] border border-white/10 px-2 py-1 outline-none ${STATUS_STYLE[w.status]}`}
                            >
                              <option value="pending">Pending</option>
                              <option value="contacted">Contacted</option>
                              <option value="delivered">Delivered</option>
                            </select>
                            {w.deliveredAt && <div className="text-[11px] text-gray-500 mt-1">{fmtDate(w.deliveredAt)}</div>}
                          </td>
                          <td className="py-2 pr-3 min-w-[180px]">
                            <input
                              defaultValue={w.note}
                              maxLength={1000}
                              onBlur={(e) => e.target.value.trim() !== (w.note || "") && updateWinner(w, { note: e.target.value })}
                              placeholder="e.g. paid via Zelle 12/12"
                              className="w-full bg-transparent border-b border-white/10 focus:border-second/50 outline-none py-1 text-gray-300"
                            />
                          </td>
                          <td className="py-2 text-right">
                            <button
                              onClick={() => setRemoving(w)}
                              disabled={w.status === "delivered"}
                              aria-label={`Remove ${w.name}`}
                              title={w.status === "delivered" ? "Delivered rewards stay on record. Change the status first to remove." : undefined}
                              className="text-gray-500 hover:text-red-300 text-lg disabled:opacity-30 disabled:hover:text-gray-500 disabled:cursor-not-allowed"
                            >
                              <MdClose />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-3 text-xs text-gray-500">
                    Rewards are given out by you. Contact each winner, then move them to Contacted and Delivered so this list
                    shows what is still owed.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Clicks inside these dialogs must not reach the backdrop and close the detail */}
      <div onClick={(e) => e.stopPropagation()}>
      <ConfirmRemoveDialog
        open={confirmReplace}
        title="Replace the winners?"
        itemName={`${winners.length} winner${winners.length === 1 ? "" : "s"} of ${c.title}`}
        body="The current winners are cleared and picked again from the latest standings, including anyone you added by hand."
        confirmLabel="Yes, re-pick"
        busy={busy}
        onCancel={() => setConfirmReplace(false)}
        onConfirm={() => pickWinners(true)}
      />

      <ConfirmRemoveDialog
        open={!!removing}
        title="Remove this winner?"
        itemName={removing ? `${removing.name} — ${rewardText(removing.reward)}` : undefined}
        body="They come off this campaign's winner list. Their place becomes free."
        confirmLabel="Yes, remove"
        busy={removeBusy}
        onCancel={() => setRemoving(null)}
        onConfirm={removeWinner}
      />
      </div>
    </div>
  );
}
