import mongoose from "mongoose";

/*
  The gross revenue ledger — money received, not profit.

  Love gifts, sponsor gifts and album sales are imported automatically from the
  site's own records (sourceModel + sourceId, so each is imported once). Ads,
  commissions, barter and anything else received off-site are entered by hand.

  Every entry starts as "connected with the radio service" and NOT charitable.
  BMI excludes only contributions genuinely collected for remittance to a
  501(c)(3) or other bona fide charity, and an admin must mark those one by one —
  contributions are never excluded automatically.
*/
export const REVENUE_CATEGORIES = [
  "advertising",
  "sponsorship",
  "ad_commission",
  "referral",
  "music_promotion",
  "subscription",
  "kingdom_partner",
  "donation",
  "music_sales",
  "other_service",
  "barter",
];

const revenueEntrySchema = new mongoose.Schema(
  {
    receivedAt: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 }, // USD, gross
    category: { type: String, enum: REVENUE_CATEGORIES, required: true },
    payer: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },

    radioConnected: { type: Boolean, default: true },
    charitableRemittance: { type: Boolean, default: false },
    charityName: { type: String, default: "" },

    // For barter / non-cash: how the fair value was arrived at
    noncashValuation: { type: String, default: "" },

    // Imported rows point back at their origin; manual rows have "manual"
    sourceModel: { type: String, enum: ["manual", "LoveGift", "Sponsor", "AlbumSale"], default: "manual" },
    sourceId: { type: String, default: "" },
    transactionId: { type: String, default: "" },
    supportingDoc: { type: String, default: "" },

    createdByName: { type: String, default: "" },
    updatedByName: { type: String, default: "" },
  },
  { timestamps: true, versionKey: false }
);

revenueEntrySchema.index({ receivedAt: -1 });
// Imported rows are unique per origin; manual rows have no sourceId
revenueEntrySchema.index(
  { sourceModel: 1, sourceId: 1 },
  { unique: true, partialFilterExpression: { sourceId: { $gt: "" } } }
);

const RevenueEntry = mongoose.model("BmiRevenueEntry", revenueEntrySchema);
export default RevenueEntry;
