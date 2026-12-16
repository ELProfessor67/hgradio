import mongoose from "mongoose";
import RewardCampaign from "../../models/rewardCampaign.model.js";
import User from "../../models/user.model.js";
import { REWARD_METRICS, isValidMetric } from "../../utils/rewardMetrics.js";
import { computeStandings, winnersFromStandings, isTracked } from "../../utils/rewardStandings.js";

/*
  Admin side of reward campaigns: create, edit, publish/cancel, delete,
  live standings, and the winners the admin delivers rewards to by hand.
*/

const bad = (res, message) => res.status(400).json({ success: false, message });

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/*
  GET /api/admin/reward-campaigns/user-search?q=&audience=artist|all

  The "add a winner by hand" picker. It returns only what the picker shows, so
  a team member with the Rewards permission can find a winner without being
  given the full user list (balances, purchases, contracts, addresses). Admin
  and team accounts are never returned: they can't win.
*/
export const searchRewardUsers = async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 100);
    if (q.length < 2) return res.status(200).json({ success: true, users: [] });

    const rx = { $regex: escapeRegex(q), $options: "i" };
    const filter = { role: "User", $or: [{ name: rx }, { email: rx }, { username: rx }] };
    if (req.query.audience === "artist") filter.accountType = "seller";

    const users = await User.find(filter)
      .select("_id name email username accountType")
      .sort({ name: 1 })
      .limit(8)
      .lean();
    return res.status(200).json({ success: true, users });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Search failed", error: error.message });
  }
};

// Field names as the admin sees them in the form
const FIELD_LABEL = {
  title: "title",
  description: "description",
  termsText: "terms",
  metricText: "description of what counts",
  otherText: "reward description",
  name: "winner's name",
  email: "winner's contact",
  note: "note",
};

// Mongoose validation (e.g. text over its length limit) is the admin's input,
// not a server fault; a VersionError means another save got there first.
const serverError = (res, err) => {
  if (err?.name === "ValidationError") {
    // Mongoose's own message repeats the whole value back; say it plainly instead
    const first = Object.values(err.errors || {})[0];
    const path = String(first?.path || "").split(".").pop();
    const field = FIELD_LABEL[path] || path || "value";
    if (first?.kind === "maxlength") {
      return bad(res, `The ${field} is too long — at most ${first.properties?.maxlength} characters`);
    }
    return bad(res, `The ${field} is not valid`);
  }
  if (err?.name === "VersionError") {
    return res.status(409).json({ success: false, message: "This campaign was just changed somewhere else — reload it and try again." });
  }
  return res.status(500).json({ success: false, message: err?.message || "Something went wrong" });
};

// draft / scheduled / live / ended / cancelled — from status + dates, never stored
export const campaignPhase = (c, now = new Date()) => {
  if (c.status === "draft") return "draft";
  if (c.status === "cancelled") return "cancelled";
  if (now < new Date(c.startAt)) return "scheduled";
  if (now > new Date(c.endAt)) return "ended";
  return "live";
};

const withPhase = (c) => ({ ...c, phase: campaignPhase(c) });

// Validates and normalises the body. Returns { error } or { data }.
const readBody = (body = {}) => {
  const title = String(body.title || "").trim();
  if (!title) return { error: "Give the campaign a title" };

  const audience = body.audience;
  if (!["artist", "listener"].includes(audience)) return { error: "Choose who the campaign is for: artists or listeners" };

  const metric = String(body.metric || "");
  if (!isValidMetric(audience, metric)) return { error: "Choose what the campaign measures" };
  const metricText = String(body.metricText || "").trim();
  if (metric === "other" && !metricText) return { error: "Describe what the campaign measures" };

  const winnerRule = body.winnerRule;
  if (!["top", "threshold"].includes(winnerRule)) return { error: "Choose how winners are decided" };

  let targetValue;
  if (winnerRule === "threshold") {
    targetValue = Number(body.targetValue);
    if (!Number.isFinite(targetValue) || targetValue <= 0) return { error: "Set the target people have to reach" };
  }
  const maxWinners = Math.max(0, Math.floor(Number(body.maxWinners) || 0));

  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) return { error: "Set a start and end date" };
  if (endAt <= startAt) return { error: "The end date has to be after the start date" };

  const rawRewards = Array.isArray(body.rewards) ? body.rewards : [];
  if (rawRewards.length === 0) return { error: "Add at least one reward" };
  if (winnerRule === "threshold" && rawRewards.length > 1) {
    return { error: "A target campaign gives one reward to everyone who reaches it — keep a single reward" };
  }
  if (rawRewards.length > 50) return { error: "At most 50 reward places" };

  const rewards = [];
  for (let i = 0; i < rawRewards.length; i++) {
    const r = rawRewards[i] || {};
    const where = winnerRule === "top" ? `Reward for place ${i + 1}` : "The reward";
    if (r.type === "cash") {
      const amount = Number(r.amount);
      if (!Number.isFinite(amount) || amount <= 0) return { error: `${where}: enter a cash amount above 0` };
      rewards.push({ place: i + 1, type: "cash", amount: Math.round(amount * 100) / 100, currency: "USD" });
    } else if (r.type === "other") {
      const otherText = String(r.otherText || "").trim();
      if (!otherText) return { error: `${where}: describe what the winner gets` };
      rewards.push({ place: i + 1, type: "other", otherText });
    } else {
      return { error: `${where}: choose Cash or Other` };
    }
  }

  return {
    data: {
      title,
      description: String(body.description || "").trim(),
      audience,
      metric,
      metricText: metric === "other" ? metricText : "",
      winnerRule,
      targetValue: winnerRule === "threshold" ? targetValue : undefined,
      maxWinners: winnerRule === "threshold" ? maxWinners : 0,
      startAt,
      endAt,
      rewards,
      termsText: String(body.termsText || "").trim(),
    },
  };
};

// GET /api/admin/reward-campaigns/metrics
export const getRewardMetrics = (req, res) => {
  res.json({ success: true, metrics: REWARD_METRICS });
};

// GET /api/admin/reward-campaigns?audience=artist|listener
export const listCampaigns = async (req, res) => {
  try {
    const filter = {};
    if (["artist", "listener"].includes(req.query.audience)) filter.audience = req.query.audience;
    const campaigns = await RewardCampaign.find(filter).sort({ startAt: -1 }).lean();

    // What is still owed to winners across every campaign, for the page header
    const totals = { cashOwed: 0, cashDelivered: 0, otherOwed: 0, winnersWaiting: 0 };
    const out = campaigns.map((c) => {
      const winners = c.winners || [];
      for (const w of winners) {
        const cash = w.reward?.type === "cash" ? Number(w.reward.amount) || 0 : 0;
        if (w.status === "delivered") totals.cashDelivered += cash;
        else {
          totals.winnersWaiting += 1;
          if (cash) totals.cashOwed += cash;
          else totals.otherOwed += 1;
        }
      }
      const rest = { ...c };
      delete rest.winners;
      return {
        ...withPhase(rest),
        winnerCount: winners.length,
        deliveredCount: winners.filter((w) => w.status === "delivered").length,
      };
    });
    res.json({ success: true, campaigns: out, totals });
  } catch (err) {
    serverError(res, err);
  }
};

// GET /api/admin/reward-campaigns/:id
export const getCampaign = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, "Unknown campaign");
    const c = await RewardCampaign.findById(req.params.id).lean();
    if (!c) return res.status(404).json({ success: false, message: "Campaign not found" });
    res.json({ success: true, campaign: { ...winnerOut(c), tracked: isTracked(c) } });
  } catch (err) {
    serverError(res, err);
  }
};

// POST /api/admin/reward-campaigns   (body.publish = true to publish right away)
export const createCampaign = async (req, res) => {
  try {
    const { error, data } = readBody(req.body);
    if (error) return bad(res, error);
    const c = await RewardCampaign.create({
      ...data,
      status: req.body.publish ? "published" : "draft",
      createdBy: req.user?.id,
      updatedBy: req.user?.id,
    });
    res.status(201).json({ success: true, campaign: withPhase(c.toObject()) });
  } catch (err) {
    serverError(res, err);
  }
};

// PUT /api/admin/reward-campaigns/:id
export const updateCampaign = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, "Unknown campaign");
    const existing = await RewardCampaign.findById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: "Campaign not found" });

    const { error, data } = readBody(req.body);
    if (error) return bad(res, error);

    // Once a published campaign has started, people are already competing on
    // its terms: who it is for and what it measures stay fixed.
    if (existing.status === "published" && new Date() >= existing.startAt) {
      if (
        data.audience !== existing.audience ||
        data.metric !== existing.metric ||
        data.metricText !== (existing.metricText || "") ||
        data.winnerRule !== existing.winnerRule
      ) {
        return bad(res, "This campaign has started — its audience, measure and winner rule can't change. Cancel it and create a new one instead.");
      }
    }

    // Once winners are picked, the rules they won under are the record:
    // only the wording can change.
    if (existing.winners.length) {
      const rewardKey = (rs) => JSON.stringify(rs.map((r) => [r.type, r.amount ?? null, r.otherText ?? ""]));
      // The form works in minutes, so a re-saved date can differ in its seconds
      const minute = (d) => Math.floor(new Date(d).getTime() / 60000);
      const changed =
        data.audience !== existing.audience ||
        data.metric !== existing.metric ||
        data.metricText !== (existing.metricText || "") ||
        data.winnerRule !== existing.winnerRule ||
        (data.targetValue ?? null) !== (existing.targetValue ?? null) ||
        data.maxWinners !== (existing.maxWinners || 0) ||
        minute(data.startAt) !== minute(existing.startAt) ||
        minute(data.endAt) !== minute(existing.endAt) ||
        rewardKey(data.rewards) !== rewardKey(existing.rewards);
      if (changed) {
        return bad(res, "This campaign already has winners, so only its title, description and terms can change.");
      }
    }

    if (existing.winners.length) {
      // Write only the wording, so nothing the winners won under moves at all
      Object.assign(existing, {
        title: data.title,
        description: data.description,
        termsText: data.termsText,
        updatedBy: req.user?.id,
      });
    } else {
      Object.assign(existing, data, { updatedBy: req.user?.id });
      if (data.winnerRule === "top") existing.targetValue = undefined;
    }
    await existing.save();
    res.json({ success: true, campaign: withPhase(existing.toObject()) });
  } catch (err) {
    serverError(res, err);
  }
};

// PATCH /api/admin/reward-campaigns/:id/status   { status: draft|published|cancelled }
export const setCampaignStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, "Unknown campaign");
    const status = req.body?.status;
    if (!["draft", "published", "cancelled"].includes(status)) return bad(res, "Unknown status");
    const c = await RewardCampaign.findById(req.params.id);
    if (!c) return res.status(404).json({ success: false, message: "Campaign not found" });

    if (c.status !== status) {
      const phase = campaignPhase(c);
      if (c.winners.length) return bad(res, "This campaign has winners, so its status can't change.");
      const allowed = {
        published: c.status === "draft",
        draft: c.status === "cancelled" || phase === "scheduled",
        cancelled: phase === "scheduled" || phase === "live",
      }[status];
      if (!allowed) {
        return bad(res, phase === "ended" ? "This campaign has ended, so its status can't change." : `A ${phase} campaign can't be moved to ${status}.`);
      }
      c.status = status;
      c.updatedBy = req.user?.id;
      await c.save();
    }
    res.json({ success: true, campaign: withPhase(c.toObject()) });
  } catch (err) {
    serverError(res, err);
  }
};

// DELETE /api/admin/reward-campaigns/:id
export const deleteCampaign = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, "Unknown campaign");
    const c = await RewardCampaign.findById(req.params.id);
    if (!c) return res.status(404).json({ success: false, message: "Campaign not found" });
    // A winner already contacted or paid is a record of money or goods going
    // out; deleting the campaign would erase it.
    if (c.winners.some((w) => w.status !== "pending")) {
      return res.status(409).json({
        success: false,
        message: "Some winners of this campaign were already contacted or given their reward, so it is kept as a record and can't be deleted.",
      });
    }
    await c.deleteOne();
    res.json({ success: true });
  } catch (err) {
    serverError(res, err);
  }
};

/* ------------------------------------------------------------------ */
/* Phase 2: standings and winners                                      */
/* ------------------------------------------------------------------ */

const loadCampaign = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    bad(res, "Unknown campaign");
    return null;
  }
  const c = await RewardCampaign.findById(req.params.id);
  if (!c) {
    res.status(404).json({ success: false, message: "Campaign not found" });
    return null;
  }
  return c;
};

// Winners are settled once the campaign is over — before that the standings
// are still moving. To close one early, move its end date.
const requireEnded = (c, res) => {
  const phase = campaignPhase(c);
  if (phase === "ended") return true;
  const why = {
    draft: "This campaign is a draft — publish it first.",
    cancelled: "This campaign was cancelled, so it has no winners.",
    scheduled: "This campaign hasn't started yet.",
    live: "This campaign is still running. Winners can be picked once it ends — to finish it early, change its end date.",
  }[phase];
  bad(res, why);
  return false;
};

// A plain copy, so later edits to the campaign never change a winner's reward
const plainReward = (r) => (r?.toObject ? r.toObject() : { ...r });
const rewardFor = (c, place) => plainReward(c.winnerRule === "top" ? c.rewards[place - 1] : c.rewards[0]);

const winnerOut = (c) => {
  const o = c.toObject ? c.toObject() : c;
  return { ...withPhase(o), winners: [...(o.winners || [])].sort((a, b) => a.place - b.place) };
};

// GET /api/admin/reward-campaigns/:id/standings?limit=100
export const getStandings = async (req, res) => {
  try {
    const c = await loadCampaign(req, res);
    if (!c) return;
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 100));
    const s = await computeStandings(c);
    res.json({ success: true, ...s, rows: s.rows.slice(0, limit), totalRows: s.rows.length });
  } catch (err) {
    serverError(res, err);
  }
};

// POST /api/admin/reward-campaigns/:id/winners/pick   { replace?: boolean }
// Fills the winners from the standings. Replacing is refused once any winner
// has been contacted or paid, so that history is never wiped by a click.
export const pickWinners = async (req, res) => {
  try {
    const c = await loadCampaign(req, res);
    if (!c) return;
    if (!requireEnded(c, res)) return;
    if (!isTracked(c)) return bad(res, "The site doesn't record this measure, so add the winners yourself.");

    if (c.winners.some((w) => w.status !== "pending")) {
      return bad(res, "Some winners are already contacted or delivered. Remove winners one by one instead of re-picking.");
    }
    if (c.winners.length && !req.body?.replace) {
      // code tells the page to ask "replace?" — a plain 409 is a save conflict
      return res.status(409).json({ success: false, code: "HAS_WINNERS", message: "This campaign already has winners. Replace them?" });
    }

    const { rows } = await computeStandings(c);
    const picked = winnersFromStandings(c, rows);
    if (!picked.length) return bad(res, "Nobody qualified — no one has a result in this campaign's dates.");

    c.winners = picked.map(({ row, place, reward }) => ({
      place,
      user: row.userId || null,
      participantKey: row.key,
      name: row.name,
      email: row.email,
      username: row.username,
      value: row.value,
      reachedAt: row.reachedAt || row.lastAt || null,
      reward: plainReward(reward),
      source: "standings",
      addedBy: req.user?.id,
    }));
    c.winnersPickedAt = new Date();
    await c.save();
    res.json({ success: true, campaign: winnerOut(c) });
  } catch (err) {
    serverError(res, err);
  }
};

// POST /api/admin/reward-campaigns/:id/winners
// { userId? , name?, email?, place?, value?, note? } — a winner added by hand
export const addWinner = async (req, res) => {
  try {
    const c = await loadCampaign(req, res);
    if (!c) return;
    if (!requireEnded(c, res)) return;

    const b = req.body || {};
    if (c.winnerRule === "top" && c.winners.length >= c.rewards.length) {
      return bad(res, "Every reward place already has a winner");
    }
    let user = null;
    if (b.userId) {
      if (!mongoose.isValidObjectId(b.userId)) return bad(res, "Unknown account");
      user = await User.findById(b.userId).select("name email username role").lean();
      if (!user) return bad(res, "That account no longer exists");
      if (user.role === "Admin") return bad(res, "Admin accounts can't win campaigns");
      if (c.winners.some((w) => w.user && String(w.user) === String(user._id))) {
        return bad(res, `${user.name} is already a winner of this campaign`);
      }
    }
    const name = user?.name || String(b.name || "").trim();
    if (!name) return bad(res, "Choose an account or type the winner's name");
    const email = user?.email || String(b.email || "").trim();
    const same = c.winners.find(
      (w) =>
        (email && w.email && w.email.toLowerCase() === email.toLowerCase()) ||
        (user && w.participantKey === `user:${user._id}`)
    );
    if (same) return bad(res, `${same.name} is already a winner of this campaign`);

    let place;
    if (c.winnerRule === "top") {
      const taken = new Set(c.winners.map((w) => w.place));
      if (b.place != null && b.place !== "") {
        place = parseInt(b.place);
        if (!(place >= 1 && place <= c.rewards.length)) return bad(res, `Place has to be between 1 and ${c.rewards.length}`);
        if (taken.has(place)) return bad(res, `Place ${place} already has a winner — remove them first`);
      } else {
        place = [...Array(c.rewards.length).keys()].map((i) => i + 1).find((p) => !taken.has(p));
        if (!place) return bad(res, "Every reward place already has a winner");
      }
    } else {
      if (c.maxWinners > 0 && c.winners.length >= c.maxWinners) {
        return bad(res, `This campaign is limited to ${c.maxWinners} winner${c.maxWinners === 1 ? "" : "s"}`);
      }
      place = (c.winners.reduce((m, w) => Math.max(m, w.place), 0) || 0) + 1;
    }

    const value = b.value === "" || b.value == null ? null : Number(b.value);
    c.winners.push({
      place,
      user: user?._id || null,
      participantKey: user ? `user:${user._id}` : "",
      name,
      email,
      username: user?.username || "",
      value: Number.isFinite(value) ? value : null,
      reward: rewardFor(c, place),
      source: "manual",
      note: String(b.note || "").trim(),
      addedBy: req.user?.id,
    });
    if (!c.winnersPickedAt) c.winnersPickedAt = new Date();
    await c.save();
    res.status(201).json({ success: true, campaign: winnerOut(c) });
  } catch (err) {
    serverError(res, err);
  }
};

/*
  A winner's status and note are edited one at a time and don't depend on the
  rest of the campaign, but each save bumps the campaign's version: a note
  saved on blur while the status dropdown changes would collide. For these
  edits, re-read and apply again instead of failing.
*/
const retryOnConflict = async (fn, tries = 3) => {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (err?.name !== "VersionError" || i >= tries) throw err;
    }
  }
};

// PATCH /api/admin/reward-campaigns/:id/winners/:winnerId   { status?, note? }
export const updateWinner = async (req, res) => {
  try {
    const { status, note } = req.body || {};
    if (status !== undefined && !["pending", "contacted", "delivered"].includes(status)) {
      return bad(res, "Unknown status");
    }
    await retryOnConflict(async () => {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const w = c.winners.id(req.params.winnerId);
      if (!w) return res.status(404).json({ success: false, message: "Winner not found" });
      if (status !== undefined) {
        w.status = status;
        w.deliveredAt = status === "delivered" ? w.deliveredAt || new Date() : null;
      }
      if (note !== undefined) w.note = String(note).trim();
      await c.save();
      res.json({ success: true, campaign: winnerOut(c) });
    });
  } catch (err) {
    serverError(res, err);
  }
};

// DELETE /api/admin/reward-campaigns/:id/winners/:winnerId
export const removeWinner = async (req, res) => {
  try {
    await retryOnConflict(async () => {
      const c = await loadCampaign(req, res);
      if (!c) return;
      const w = c.winners.id(req.params.winnerId);
      if (!w) return res.status(404).json({ success: false, message: "Winner not found" });
      // A delivered reward is a record of money or goods given out. Undoing it
      // takes two deliberate steps: move the status back, then remove.
      if (w.status === "delivered") {
        return bad(res, `${w.name}'s reward is marked delivered, so they can't be removed. If that was a mistake, change their status first.`);
      }
      w.deleteOne();
      await c.save();
      res.json({ success: true, campaign: winnerOut(c) });
    });
  } catch (err) {
    serverError(res, err);
  }
};
