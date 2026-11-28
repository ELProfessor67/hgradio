import mongoose from "mongoose";

/*
  One document per UTC minute: how many people were listening in that minute.

  This is the raw material for BMI "Aggregate Streaming Hours". Listening time is
  cumulative (one person listening twice for an hour = 2 hours), so summing
  listener-minutes and dividing by 60 is exactly the figure BMI asks for.

  Kept per minute rather than rolled up so that spoken-word programmes entered
  after the fact still get excluded correctly when totals are recalculated.

  Writes use $max keyed on `minute`, so two backend instances collecting at the
  same time never double-count.
*/
const listenerMinuteSchema = new mongoose.Schema(
  {
    minute: { type: Date, required: true, unique: true }, // UTC, seconds zeroed

    // Concurrent listeners seen on each path in this minute
    icecast: { type: Number, default: 0 }, // Auto DJ stream
    livekit: { type: Number, default: 0 }, // live shows
    total: { type: Number, default: 0 },

    // Where the listeners were, when the source can tell us.
    // Keys are ISO country codes, plus "unknown".
    byCountry: { type: Map, of: Number, default: {} },

    // Whether the per-listener feed was available for each path this minute.
    // false = count only (country unknown).
    icecastDetailed: { type: Boolean, default: false },
    livekitCovered: { type: Boolean, default: false },
  },
  { timestamps: false, versionKey: false }
);

const ListenerMinute = mongoose.model("BmiListenerMinute", listenerMinuteSchema);
export default ListenerMinute;
