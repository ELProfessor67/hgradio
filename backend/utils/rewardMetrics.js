/*
  What a reward campaign can measure. One list, used to validate campaigns;
  the admin page keeps the same keys and labels.

  tracked: false means the site does not record this per person yet, so a
  campaign on it needs winners picked by hand until tracking is added.
*/

export const REWARD_METRICS = {
  artist: {
    album_sales: { label: "Albums sold", unit: "sales", tracked: true },
    album_revenue: { label: "Sales revenue earned", unit: "USD", tracked: true },
    airplay: { label: "Times played on the radio", unit: "plays", tracked: true },
    // Summed per play: one person tuned in for three plays counts three times
    listeners_reached: { label: "Listeners tuned in during their plays (added up per play)", unit: "listeners", tracked: true },
    other: { label: "Other (describe it)", unit: "", tracked: false },
  },
  listener: {
    albums_purchased: { label: "Albums purchased", unit: "albums", tracked: true },
    amount_spent: { label: "Amount spent on albums", unit: "USD", tracked: true },
    love_gifts: { label: "Love gifts given", unit: "USD", tracked: true },
    listening_time: { label: "Time spent listening", unit: "hours", tracked: false },
    other: { label: "Other (describe it)", unit: "", tracked: false },
  },
};

export const isValidMetric = (audience, metric) => Boolean(REWARD_METRICS[audience]?.[metric]);
