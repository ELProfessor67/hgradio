/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useData } from "@/context/Context";
import { FetchLoading } from "@/utils/Loading";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MdClose } from "react-icons/md";
import { FaTrophy, FaPlus } from "react-icons/fa";
import ConfirmRemoveDialog from "@/components/ConfirmRemoveDialog";
import CampaignDetail from "./CampaignDetail";
import {
  API,
  Audience,
  Campaign,
  Metrics,
  PHASE_LABEL,
  PHASE_STYLE,
  Phase,
  WinnerRule,
  fail,
  fmtDate,
  money,
  ok,
  ordinal,
  rewardText,
} from "./shared";


/*
  Reward campaigns: the admin creates a campaign for artists or listeners,
  says what is measured and how winners are decided, and sets the reward for
  each place — a cash amount or anything else ("Other"). Standings and winners
  live in CampaignDetail. Rewards are handed out by the admin by hand; nothing
  here pays anyone.
*/

// ISO -> value for <input type="datetime-local"> in the admin's own timezone
const toLocalInput = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// Default: starts now, runs to the end of this month
const defaultDates = () => {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59);
  return { start: toLocalInput(now.toISOString()), end: toLocalInput(end.toISOString()) };
};

// The form picks minutes; an end of 23:59 means through 23:59:59, so a sale
// in the campaign's last minute still counts. Re-saving gives the same value.
const endOfMinute = (local: string) => {
  const d = new Date(local);
  d.setSeconds(59, 999);
  return d.toISOString();
};

interface RewardRow {
  type: "cash" | "other";
  amount: string;
  otherText: string;
}

interface FormState {
  title: string;
  description: string;
  audience: Audience;
  metric: string;
  metricText: string;
  winnerRule: WinnerRule;
  targetValue: string;
  maxWinners: string;
  startAt: string;
  endAt: string;
  rewards: RewardRow[];
  termsText: string;
}

const emptyForm = (): FormState => {
  const { start, end } = defaultDates();
  return {
    title: "",
    description: "",
    audience: "artist",
    metric: "",
    metricText: "",
    winnerRule: "top",
    targetValue: "",
    maxWinners: "",
    startAt: start,
    endAt: end,
    rewards: [{ type: "cash", amount: "", otherText: "" }],
    termsText: "",
  };
};

const formFrom = (c: Campaign): FormState => ({
  title: c.title,
  description: c.description || "",
  audience: c.audience,
  metric: c.metric,
  metricText: c.metricText || "",
  winnerRule: c.winnerRule,
  targetValue: c.targetValue != null ? String(c.targetValue) : "",
  maxWinners: c.maxWinners ? String(c.maxWinners) : "",
  startAt: toLocalInput(c.startAt),
  endAt: toLocalInput(c.endAt),
  rewards: c.rewards.map((r) => ({
    type: r.type,
    amount: r.amount != null ? String(r.amount) : "",
    otherText: r.otherText || "",
  })),
  termsText: c.termsText || "",
});

const inputCls = "w-full px-3 py-2 bg-[#1b192e] outline-none text-white border border-white/10 focus:border-second/50";
const labelCls = "block mb-1 text-sm text-gray-300";

const Page = () => {
  const { userData } = useData();
  const token = userData?.token;

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [audienceFilter, setAudienceFilter] = useState<"all" | Audience>("all");
  const [phaseFilter, setPhaseFilter] = useState<"all" | Phase>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [viewingId, setViewingId] = useState<string | null>(null);
  const [totals, setTotals] = useState({ cashOwed: 0, cashDelivered: 0, otherOwed: 0, winnersWaiting: 0 });
  const [pendingDelete, setPendingDelete] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const authHeaders = useMemo(
    () => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` }),
    [token]
  );

  const fetchCampaigns = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(API, { headers: authHeaders });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not load campaigns");
      setCampaigns(data.campaigns || []);
      if (data.totals) setTotals(data.totals);
    } catch (err: any) {
      fail(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, authHeaders]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/metrics`, { headers: authHeaders })
      .then((r) => r.json())
      .then((d) => d.success && setMetrics(d.metrics))
      .catch(() => fail("Could not load the list of measures"));
  }, [token, authHeaders]);

  const metricInfo = (audience: Audience, key: string) => metrics?.[audience]?.[key];
  const metricLabel = (c: Pick<Campaign, "audience" | "metric" | "metricText">) =>
    c.metric === "other" ? c.metricText : metricInfo(c.audience, c.metric)?.label || c.metric;
  const metricUnit = (audience: Audience, key: string) => metricInfo(audience, key)?.unit || "";

  const visible = campaigns.filter(
    (c) =>
      (audienceFilter === "all" || c.audience === audienceFilter) &&
      (phaseFilter === "all" || c.phase === phaseFilter)
  );
  const countBy = (p: Phase) => campaigns.filter((c) => c.phase === p).length;

  /* ---------- form ---------- */

  const closeDetail = useCallback(() => setViewingId(null), []);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = (c: Campaign) => {
    setViewingId(null);
    setEditing(c);
    setForm(formFrom(c));
    setFormOpen(true);
  };

  // Edit is opened from a campaign's detail, so closing the form goes back to it
  const closeForm = () => {
    setFormOpen(false);
    if (editing) setViewingId(editing._id);
    setEditing(null);
  };

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const setRule = (rule: WinnerRule) =>
    setForm((f) => ({
      ...f,
      winnerRule: rule,
      // A target campaign has a single reward for every qualifier
      rewards: rule === "threshold" ? f.rewards.slice(0, 1) : f.rewards,
    }));

  const setAudience = (a: Audience) => setForm((f) => ({ ...f, audience: a, metric: "", metricText: "" }));

  const setReward = (i: number, patch: Partial<RewardRow>) =>
    setForm((f) => ({ ...f, rewards: f.rewards.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) }));

  const addPlace = () =>
    setForm((f) => ({ ...f, rewards: [...f.rewards, { type: "cash", amount: "", otherText: "" }] }));

  const removePlace = (i: number) =>
    setForm((f) => ({ ...f, rewards: f.rewards.filter((_, idx) => idx !== i) }));

  const startedLocked =
    !!editing && editing.status === "published" && new Date() >= new Date(editing.startAt);
  // Once winners are picked, only the wording can change (the server enforces this too)
  const winnersLocked = !!editing?.winners?.length;

  const submit = async (publish: boolean) => {
    const body = {
      ...form,
      startAt: form.startAt ? new Date(form.startAt).toISOString() : "",
      endAt: form.endAt ? endOfMinute(form.endAt) : "",
      targetValue: form.targetValue === "" ? undefined : Number(form.targetValue),
      maxWinners: form.maxWinners === "" ? 0 : Number(form.maxWinners),
      rewards: form.rewards.map((r) => ({
        type: r.type,
        amount: r.type === "cash" ? Number(r.amount) : undefined,
        otherText: r.type === "other" ? r.otherText : undefined,
      })),
      publish,
    };

    setSaving(true);
    try {
      const res = await fetch(editing ? `${API}/${editing._id}` : API, {
        method: editing ? "PUT" : "POST",
        headers: authHeaders,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not save the campaign");
      ok(editing ? "Campaign saved" : publish ? "Campaign published" : "Saved as a draft");
      closeForm();
      fetchCampaigns();
    } catch (err: any) {
      fail(err.message);
    } finally {
      setSaving(false);
    }
  };

  /* ---------- status / delete ---------- */

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API}/${pendingDelete._id}`, { method: "DELETE", headers: authHeaders });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not delete");
      ok("Campaign deleted");
      setPendingDelete(null);
      setViewingId(null);
      fetchCampaigns();
    } catch (err: any) {
      fail(err.message);
    } finally {
      setDeleting(false);
    }
  };

  /* ---------- render ---------- */

  const chip = (active: boolean) =>
    `px-3.5 py-1.5 text-sm font-medium border transition-all ${
      active ? "bg-second/15 border-second/40 text-second" : "bg-white/5 border-white/10 text-gray-400 hover:text-white"
    }`;

  const formMetric = metricInfo(form.audience, form.metric);
  const formUnit = metricUnit(form.audience, form.metric);

  return (
    <div className="text-white">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-semibold flex items-center gap-2">
            <FaTrophy className="text-second" /> Rewards &amp; Campaigns
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Run campaigns for artists and listeners and set what the winners get.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="bg-second text-black px-5 py-2 font-semibold hover:bg-second/80 transition flex items-center gap-2"
        >
          <FaPlus /> New campaign
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-3">
        {(["all", "live", "scheduled", "draft", "ended", "cancelled"] as const).map((p) => (
          <button key={p} onClick={() => setPhaseFilter(p)} className={chip(phaseFilter === p)}>
            {p === "all" ? `All (${campaigns.length})` : `${PHASE_LABEL[p]} (${countBy(p)})`}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-6">
        {(["all", "artist", "listener"] as const).map((a) => (
          <button key={a} onClick={() => setAudienceFilter(a)} className={chip(audienceFilter === a)}>
            {a === "all" ? "Artists & listeners" : a === "artist" ? "Artists" : "Listeners"}
          </button>
        ))}
      </div>

      {(totals.winnersWaiting > 0 || totals.cashDelivered > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          <div className="bg-[#25233bb4] p-4">
            <div className="text-xs text-gray-400">Cash still owed to winners</div>
            <div className="text-2xl font-semibold text-amber-300">{money(totals.cashOwed)}</div>
          </div>
          <div className="bg-[#25233bb4] p-4">
            <div className="text-xs text-gray-400">Other rewards still owed</div>
            <div className="text-2xl font-semibold text-amber-300">{totals.otherOwed}</div>
          </div>
          <div className="bg-[#25233bb4] p-4">
            <div className="text-xs text-gray-400">Cash delivered</div>
            <div className="text-2xl font-semibold text-green-300">{money(totals.cashDelivered)}</div>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="min-h-[200px] relative">
          <FetchLoading />
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-[#25233bb4] p-8 text-center text-gray-400">
          {campaigns.length === 0 ? (
            <>
              No campaigns yet.{" "}
              <button onClick={openCreate} className="text-second underline">
                Create the first one
              </button>
              .
            </>
          ) : (
            "No campaigns match these filters."
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((c) => (
            <button
              key={c._id}
              onClick={() => setViewingId(c._id)}
              className="text-left bg-[#25233bb4] p-5 border border-transparent hover:border-second/30 transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="font-semibold text-lg leading-tight">{c.title}</div>
                <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-1 border ${PHASE_STYLE[c.phase]}`}>
                  {PHASE_LABEL[c.phase]}
                </span>
              </div>
              <div className="mt-2 text-xs text-gray-400">
                {c.audience === "artist" ? "Artists" : "Listeners"} · {metricLabel(c)}
              </div>
              <div className="mt-1 text-xs text-gray-500">
                {fmtDate(c.startAt)} → {fmtDate(c.endAt)}
              </div>
              <div className="mt-3 text-sm text-gray-300">
                {c.winnerRule === "top" ? (
                  <span>
                    {c.rewards
                      .slice(0, 3)
                      .map((r) => `${ordinal(r.place)}: ${rewardText(r)}`)
                      .join(" · ")}
                    {c.rewards.length > 3 ? ` · +${c.rewards.length - 3} more` : ""}
                  </span>
                ) : (
                  <span>
                    Reach {c.targetValue?.toLocaleString()} {metricUnit(c.audience, c.metric)} →{" "}
                    {c.rewards[0] ? rewardText(c.rewards[0]) : "—"}
                  </span>
                )}
              </div>
              {!!c.winnerCount && (
                <div className={`mt-3 text-xs ${c.deliveredCount === c.winnerCount ? "text-green-300" : "text-amber-300"}`}>
                  {c.winnerCount} winner{c.winnerCount === 1 ? "" : "s"} · {c.deliveredCount} delivered
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Detail — the one place a campaign is edited, published, cancelled or deleted */}
      {viewingId && (
        <CampaignDetail
          campaignId={viewingId}
          token={token}
          metrics={metrics}
          onClose={closeDetail}
          onEdit={openEdit}
          onDelete={setPendingDelete}
          onChanged={fetchCampaigns}
        />
      )}

      {/* Create / edit */}
      {formOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-start justify-center px-3 py-8 overflow-y-auto">
          <div className="bg-[#16142a] w-full max-w-3xl p-6 border border-white/10">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-xl font-semibold text-second">{editing ? "Edit campaign" : "New campaign"}</h3>
              <button onClick={closeForm} aria-label="Close" className="text-2xl text-gray-400 hover:text-white">
                <MdClose />
              </button>
            </div>

            <div className="space-y-6">
              {/* Basics */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className={labelCls}>Title *</label>
                  <input value={form.title} maxLength={120} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Top Artist of December" className={inputCls} />
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>Description</label>
                  <textarea value={form.description} maxLength={2000} onChange={(e) => set("description", e.target.value)} rows={3} placeholder="What the campaign is about, shown to participants later" className={inputCls} />
                </div>
              </section>

              {winnersLocked && (
                <p className="text-sm text-amber-300/90 bg-amber-500/10 border border-amber-400/25 px-3 py-2">
                  Winners have been picked for this campaign, so only its title, description and terms can change.
                </p>
              )}
              <fieldset disabled={winnersLocked} className="space-y-6 min-w-0 disabled:opacity-60">
              {/* Who + what */}
              <section>
                <div className={labelCls}>Who is it for? *</div>
                <div className="flex gap-2">
                  {(["artist", "listener"] as const).map((a) => (
                    <button key={a} type="button" disabled={startedLocked} onClick={() => setAudience(a)} className={`${chip(form.audience === a)} disabled:opacity-50`}>
                      {a === "artist" ? "Artists" : "Listeners"}
                    </button>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>What counts? *</label>
                    <select value={form.metric} disabled={startedLocked} onChange={(e) => set("metric", e.target.value)} className={`${inputCls} disabled:opacity-50`}>
                      <option value="">Choose…</option>
                      {metrics &&
                        Object.entries(metrics[form.audience]).map(([key, m]) => (
                          <option key={key} value={key}>
                            {m.label}
                          </option>
                        ))}
                    </select>
                  </div>
                  {form.metric === "other" && (
                    <div>
                      <label className={labelCls}>Describe it *</label>
                      <input value={form.metricText} maxLength={300} disabled={startedLocked} onChange={(e) => set("metricText", e.target.value)} placeholder="e.g. Most shares of their song" className={`${inputCls} disabled:opacity-50`} />
                    </div>
                  )}
                </div>
                {formMetric && !formMetric.tracked && (
                  <p className="mt-2 text-xs text-amber-300/90">
                    The site doesn&apos;t record this per person yet, so you&apos;ll pick the winners yourself for this campaign.
                  </p>
                )}
                {startedLocked && (
                  <p className="mt-2 text-xs text-gray-500">
                    This campaign has started, so who it&apos;s for, what counts and how winners are decided are locked.
                  </p>
                )}
              </section>

              {/* Winner rule */}
              <section>
                <div className={labelCls}>How are winners decided? *</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={startedLocked}
                    onClick={() => setRule("top")}
                    className={`text-left p-3 border disabled:opacity-50 ${form.winnerRule === "top" ? "border-second/50 bg-second/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                  >
                    <div className="font-semibold">Top performers</div>
                    <div className="text-xs text-gray-400">The best at the end win — 1st, 2nd, 3rd…</div>
                  </button>
                  <button
                    type="button"
                    disabled={startedLocked}
                    onClick={() => setRule("threshold")}
                    className={`text-left p-3 border disabled:opacity-50 ${form.winnerRule === "threshold" ? "border-second/50 bg-second/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
                  >
                    <div className="font-semibold">Reach a target</div>
                    <div className="text-xs text-gray-400">Everyone who reaches it gets the reward</div>
                  </button>
                </div>

                {form.winnerRule === "threshold" && (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={labelCls}>Target *{formUnit ? ` (${formUnit})` : ""}</label>
                      <input type="number" min={0} value={form.targetValue} onChange={(e) => set("targetValue", e.target.value)} placeholder="e.g. 100" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Max winners</label>
                      <input type="number" min={0} value={form.maxWinners} onChange={(e) => set("maxWinners", e.target.value)} placeholder="Leave empty for no limit" className={inputCls} />
                    </div>
                  </div>
                )}
              </section>

              {/* Dates */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Starts *</label>
                  <input type="datetime-local" value={form.startAt} onChange={(e) => set("startAt", e.target.value)} className={`${inputCls} [color-scheme:dark]`} />
                </div>
                <div>
                  <label className={labelCls}>Ends *</label>
                  <input type="datetime-local" value={form.endAt} onChange={(e) => set("endAt", e.target.value)} className={`${inputCls} [color-scheme:dark]`} />
                </div>
              </section>

              {/* Rewards */}
              <section>
                <div className={labelCls}>{form.winnerRule === "top" ? "Reward for each place *" : "What each winner gets *"}</div>
                <div className="space-y-2">
                  {form.rewards.map((r, i) => (
                    <div key={i} className="flex flex-wrap md:flex-nowrap items-center gap-2 bg-[#1b192e] p-2">
                      <span className="text-second font-semibold w-24 shrink-0 px-1">
                        {form.winnerRule === "top" ? `${ordinal(i + 1)} place` : "Each winner"}
                      </span>
                      <select value={r.type} onChange={(e) => setReward(i, { type: e.target.value as RewardRow["type"] })} className="px-2 py-2 bg-[#25233b] outline-none text-white border border-white/10">
                        <option value="cash">Cash</option>
                        <option value="other">Other</option>
                      </select>
                      {r.type === "cash" ? (
                        <div className="flex items-center flex-1 min-w-[140px] bg-[#25233b] border border-white/10">
                          <span className="pl-3 text-gray-400">$</span>
                          <input type="number" min={0} step="0.01" value={r.amount} onChange={(e) => setReward(i, { amount: e.target.value })} placeholder="Amount" className="w-full px-2 py-2 bg-transparent outline-none text-white" />
                        </div>
                      ) : (
                        <input value={r.otherText} maxLength={300} onChange={(e) => setReward(i, { otherText: e.target.value })} placeholder="e.g. Featured interview on air, signed T-shirt…" className="flex-1 min-w-[200px] px-3 py-2 bg-[#25233b] outline-none text-white border border-white/10" />
                      )}
                      {form.winnerRule === "top" && form.rewards.length > 1 && (
                        <button type="button" onClick={() => removePlace(i)} aria-label={`Remove ${ordinal(i + 1)} place`} className="text-gray-400 hover:text-red-300 text-xl px-1">
                          <MdClose />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {form.winnerRule === "top" && (
                  <button type="button" onClick={addPlace} className="mt-2 text-sm text-second hover:underline flex items-center gap-1">
                    <FaPlus className="text-xs" /> Add {ordinal(form.rewards.length + 1)} place
                  </button>
                )}
              </section>

              </fieldset>

              <section>
                <label className={labelCls}>Terms (optional)</label>
                <textarea value={form.termsText} maxLength={4000} onChange={(e) => set("termsText", e.target.value)} rows={3} placeholder="Eligibility, how winners are contacted, etc." className={inputCls} />
              </section>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-white/10 pt-5">
              <button onClick={closeForm} className="px-4 py-2 bg-white/5 border border-white/15 text-gray-300 hover:bg-white/10">
                Cancel
              </button>
              {editing ? (
                <button disabled={saving} onClick={() => submit(false)} className="px-5 py-2 bg-second text-black font-semibold hover:bg-second/80 disabled:opacity-50">
                  {saving ? "Saving…" : "Save changes"}
                </button>
              ) : (
                <>
                  <button disabled={saving} onClick={() => submit(false)} className="px-4 py-2 bg-white/5 border border-white/15 text-white hover:bg-white/10 disabled:opacity-50">
                    Save as draft
                  </button>
                  <button disabled={saving} onClick={() => submit(true)} className="px-5 py-2 bg-second text-black font-semibold hover:bg-second/80 disabled:opacity-50">
                    {saving ? "Saving…" : "Publish"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmRemoveDialog
        open={!!pendingDelete}
        title="Delete this campaign?"
        itemName={pendingDelete?.title}
        body="The campaign, its rewards and its winner list are removed. This can't be undone."
        warning={
          pendingDelete?.winners?.length
            ? "Its winner list goes too. (A campaign whose winners were already contacted or paid can't be deleted.)"
            : pendingDelete?.phase === "live"
              ? "This campaign is live right now."
              : undefined
        }
        confirmLabel="Yes, delete it"
        busy={deleting}
        onCancel={() => {
          setDeleting(false);
          setPendingDelete(null);
        }}
        onConfirm={confirmDelete}
      />
    </div>
  );
};

export default Page;
