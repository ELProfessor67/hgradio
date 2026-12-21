import RewardCampaign from "../../models/rewardCampaign.model.js";
import { REWARD_METRICS } from "../../utils/rewardMetrics.js";

/*
  GET /api/public/rewards: contests listeners and artists can see on the site,
  the running ones first, then the ones about to start. No standings, winners
  or staff names: those stay in the admin panel.
*/
export const listPublicRewards = async (req, res) => {
  try {
    const now = new Date();
    const rows = await RewardCampaign.find({ status: "published", endAt: { $gt: now } })
      .select("title description audience metric metricText winnerRule targetValue maxWinners startAt endAt rewards termsText")
      .sort({ startAt: 1 })
      .limit(20)
      .lean();
    const contests = rows
      .map((c) => {
        const m = REWARD_METRICS[c.audience]?.[c.metric];
        return {
          id: String(c._id),
          title: c.title,
          description: c.description,
          audience: c.audience,
          measure: c.metric === "other" ? c.metricText : m?.label || "",
          unit: m?.unit || "",
          winnerRule: c.winnerRule,
          targetValue: c.targetValue ?? null,
          maxWinners: c.maxWinners || 0,
          startAt: c.startAt,
          endAt: c.endAt,
          live: c.startAt <= now,
          rewards: c.rewards.map((r) => ({ place: r.place, type: r.type, amount: r.amount ?? null, otherText: r.otherText || "" })),
          terms: c.termsText,
        };
      })
      .sort((a, b) => Number(b.live) - Number(a.live));
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, contests });
  } catch (err) {
    console.error("public rewards error:", err);
    res.status(500).json({ success: false, message: "Server error while loading contests." });
  }
};
