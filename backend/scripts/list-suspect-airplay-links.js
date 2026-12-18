// READ-ONLY. Lists BMI airplay files that the old airplay collector tied to an
// artist account by song title alone: the name the station played the song
// under is not one of that account's names. Reward standings now ignore these
// links, but the files still say who owns them.
//
// It changes nothing. Run on the server from the backend folder:
//   node scripts/list-suspect-airplay-links.js            (summary table)
//   node scripts/list-suspect-airplay-links.js --json     (full list, JSON)
//
// Review the list. Unlinking (clearing album/artistUser on these files) is a
// separate, deliberate step.
import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import MusicWork from "../models/bmi/musicWork.model.js";
import Album from "../models/album.model.js";
import MusicPlay from "../models/bmi/musicPlay.model.js";
import { sameArtist } from "../utils/bmi/common.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set");
  process.exit(1);
}
await mongoose.connect(uri, { readPreference: "secondaryPreferred" });

const works = await MusicWork.find({ artistUser: { $ne: null }, artist: { $nin: [null, ""] }, key: { $not: /\|album:/ } })
  .select("title artist album artistUser agreementSigned lastPlayedAt")
  .lean();
const userIds = [...new Set(works.map((w) => String(w.artistUser)))];
const users = await User.find({ _id: { $in: userIds } })
  .select("name username email digitalDistributionStageName digitalDistributionArtistName copyrightOwnerName")
  .lean();
const byId = new Map(users.map((u) => [String(u._id), u]));
const albumIds = [...new Set(works.filter((w) => w.album).map((w) => String(w.album)))];
const albums = new Map((await Album.find({ _id: { $in: albumIds } }).select("title approvalStatus").lean()).map((a) => [String(a._id), a]));

const suspect = [];
for (const w of works) {
  const u = byId.get(String(w.artistUser));
  const names = u ? [u.name, u.username, u.digitalDistributionStageName, u.digitalDistributionArtistName, u.copyrightOwnerName].filter(Boolean) : [];
  if (names.some((n) => sameArtist(n, w.artist))) continue;
  const al = w.album ? albums.get(String(w.album)) : null;
  suspect.push({
    workId: String(w._id),
    title: w.title,
    playedAs: w.artist,
    linkedAccount: u ? `${u.name || u.username || ""} <${u.email || ""}>` : `missing account ${w.artistUser}`,
    accountNames: names.join(" / "),
    album: al ? `${al.title} (${al.approvalStatus})` : w.album ? `missing album ${w.album}` : "",
    agreementSigned: !!w.agreementSigned,
    plays: 0,
    lastPlayedAt: w.lastPlayedAt ? new Date(w.lastPlayedAt).toISOString().slice(0, 10) : "",
  });
}

const counts = new Map(
  (await MusicPlay.aggregate([{ $match: { work: { $in: suspect.map((x) => new mongoose.Types.ObjectId(x.workId)) } } }, { $group: { _id: "$work", n: { $sum: 1 } } }]))
    .map((r) => [String(r._id), r.n])
);
for (const x of suspect) x.plays = counts.get(x.workId) || 0;

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(suspect, null, 2));
} else {
  console.log(`${works.length} airplay files are linked to an artist account; ${suspect.length} were played under a name that isn't the account's.\n`);
  if (suspect.length) console.table(suspect.map(({ workId, ...rest }) => ({ ...rest, workId })));
}
await mongoose.disconnect();
