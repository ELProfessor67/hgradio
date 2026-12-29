import mongoose from "mongoose";

/*
  "Have we counted this visitor on this album or song recently?" One
  short-lived document per (visitor, thing, kind); Mongo's TTL index drops it
  after the window. The unique index makes check-and-insert one atomic step.
  The model keeps its first name, AdSeen, so the existing collection stays in use.
*/
const adSeenSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  n: { type: Number, default: 0 }, // per-address counter keys only
  expiresAt: { type: Date, required: true },
});
adSeenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("AdSeen", adSeenSchema);
