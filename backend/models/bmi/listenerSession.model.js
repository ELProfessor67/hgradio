import mongoose from "mongoose";

/*
  One listening session: one connection from one device, start to finish.

  A person who leaves and comes back is two sessions, and two devices on the same
  network are two sessions — an IP address is never treated as one listener.

  The raw IP is never stored. ipHash lets repeat sessions from the same address
  be grouped for analysis without keeping personal data.
*/
const listenerSessionSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ["icecast", "livekit"], required: true },
    // Icecast client id or LiveKit participant sid — unique per connection
    clientKey: { type: String, required: true },

    startedAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    durationSec: { type: Number, default: 0 },

    country: { type: String, default: "unknown" }, // ISO code or "unknown"
    ipHash: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    identity: { type: String, default: "" }, // LiveKit identity
  },
  { timestamps: true, versionKey: false }
);

listenerSessionSchema.index({ source: 1, clientKey: 1 }, { unique: true });
listenerSessionSchema.index({ startedAt: -1 });
listenerSessionSchema.index({ endedAt: 1 });

const ListenerSession = mongoose.model("BmiListenerSession", listenerSessionSchema);
export default ListenerSession;
