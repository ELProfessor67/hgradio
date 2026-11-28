import mongoose from "mongoose";

/*
  Single settings document for the BMI system.

  Tiers are data, not code: moving from Tier 1 to Tier 2 or 3 is a change of
  currentTier, and a future tier BMI offers can be added here without a rebuild.
*/
const tierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    fee: { type: Number, required: true },
    maxRevenue: { type: Number, required: true },
    maxHours: { type: Number, required: true },
  },
  { _id: false }
);

export const DEFAULT_TIERS = [
  { name: "Tier 1", fee: 385, maxRevenue: 18500, maxHours: 59000 },
  { name: "Tier 2", fee: 770, maxRevenue: 37000, maxHours: 118000 },
  { name: "Tier 3", fee: 1540, maxRevenue: 74000, maxHours: 236000 },
];

const bmiConfigSchema = new mongoose.Schema(
  {
    singleton: { type: String, default: "bmi", unique: true },

    tiers: { type: [tierSchema], default: DEFAULT_TIERS },
    currentTier: { type: Number, default: 0 }, // index into tiers

    // "rolling12" = trailing 12 months; "licenseYear" = from licenseStart
    periodMode: { type: String, enum: ["rolling12", "licenseYear"], default: "rolling12" },
    licenseStart: { type: Date, default: null },

    // Which listening counts toward the hours limit. "all" is the cautious
    // default: it warns earlier. "us_and_unknown" leaves out listeners known to
    // be outside the U.S.
    hoursBasis: { type: String, enum: ["all", "us_and_unknown"], default: "all" },

    warnAt: { type: [Number], default: [80, 90, 100] },
    // Extra addresses to email on a threshold (the admin feed always gets it)
    alertEmails: { type: [String], default: [] },

    // Highest threshold already announced, per metric, per period start
    alertState: {
      periodKey: { type: String, default: "" },
      revenue: { type: Number, default: 0 },
      hours: { type: Number, default: 0 },
    },

    lastCalc: { type: mongoose.Schema.Types.Mixed, default: null },
    lastCalcAt: { type: Date, default: null },

    // Collector health, shown on the dashboard
    collector: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, versionKey: false }
);

const BmiConfig = mongoose.model("BmiConfig", bmiConfigSchema);

export const getBmiConfig = async () => {
  let cfg = await BmiConfig.findOne({ singleton: "bmi" });
  if (!cfg) {
    try {
      cfg = await BmiConfig.create({ singleton: "bmi" });
    } catch {
      // Another instance created it first
      cfg = await BmiConfig.findOne({ singleton: "bmi" });
    }
  }
  return cfg;
};

export default BmiConfig;
