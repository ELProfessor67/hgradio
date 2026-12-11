import mongoose from "mongoose";

/*
  A reward campaign the admin runs: who can take part (artists or listeners),
  what they are measured on, how winners are decided, and what each winner gets.

  Nothing is recorded while a campaign runs: standings are worked out on demand
  from data the site already keeps (utils/rewardStandings.js). Measures marked
  tracked: false in utils/rewardMetrics.js have no data; their winners are
  added by hand.

  Rewards are handed out by the admin by hand — a cash amount or anything else
  ("other" + free text). Nothing here moves money.
*/

const rewardSchema = new mongoose.Schema(
  {
    // 1 = first place, 2 = second... For a "threshold" campaign there is one
    // reward, place 1, given to everyone who qualifies.
    place: { type: Number, required: true, min: 1 },
    type: { type: String, enum: ["cash", "other"], required: true },
    amount: {
      type: Number,
      min: 0,
      required: function () {
        return this.type === "cash";
      },
    },
    currency: { type: String, default: "USD" },
    otherText: {
      type: String,
      trim: true,
      maxlength: 300,
      required: function () {
        return this.type === "other";
      },
    },
  },
  { _id: false }
);

/*
  A confirmed winner. Contact details and the reward are copied in when the
  winner is added, so the record stays true if the account is renamed or the
  campaign's rewards are edited afterwards. The admin delivers the reward by
  hand and moves status along: pending -> contacted -> delivered.
*/
const winnerSchema = new mongoose.Schema(
  {
    place: { type: Number, required: true, min: 1 },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    participantKey: { type: String, default: "" }, // standings key, e.g. user:<id>, email:<addr>, name:<artist>
    name: { type: String, required: true, trim: true, maxlength: 200 },
    email: { type: String, default: "", trim: true, maxlength: 200 },
    username: { type: String, default: "" },
    value: { type: Number, default: null }, // their total when picked; null when picked by hand without one
    reachedAt: { type: Date, default: null },
    reward: { type: rewardSchema, required: true },
    source: { type: String, enum: ["standings", "manual"], default: "standings" },
    status: { type: String, enum: ["pending", "contacted", "delivered"], default: "pending" },
    note: { type: String, trim: true, maxlength: 1000, default: "" },
    deliveredAt: { type: Date, default: null },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const rewardCampaignSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },

    audience: { type: String, enum: ["artist", "listener"], required: true, index: true },

    // Key from utils/rewardMetrics.js, or "other" with metricText describing it
    metric: { type: String, required: true },
    metricText: { type: String, trim: true, maxlength: 300, default: "" },

    // top: the best N at the end win (rewards per place)
    // threshold: everyone who reaches targetValue wins (one reward each)
    winnerRule: { type: String, enum: ["top", "threshold"], required: true },
    targetValue: {
      type: Number,
      min: 0,
      required: function () {
        return this.winnerRule === "threshold";
      },
    },
    // Optional cap for threshold campaigns (first N to qualify). 0 = no cap.
    maxWinners: { type: Number, min: 0, default: 0 },

    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },

    rewards: { type: [rewardSchema], default: [] },

    // draft: only admins see it. published: runs on its dates. cancelled: stopped.
    // Scheduled / live / ended is worked out from the dates, never stored.
    status: { type: String, enum: ["draft", "published", "cancelled"], default: "draft", index: true },

    termsText: { type: String, trim: true, maxlength: 4000, default: "" },

    winners: { type: [winnerSchema], default: [] },
    winnersPickedAt: { type: Date, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  /*
    optimisticConcurrency: two saves from stale copies (a double click on
    "add winner") fail with a VersionError instead of both landing — without
    it, both could take the same place.
  */
  { timestamps: true, optimisticConcurrency: true }
);

rewardCampaignSchema.index({ startAt: -1 });

const RewardCampaign = mongoose.model("RewardCampaign", rewardCampaignSchema);

export default RewardCampaign;
