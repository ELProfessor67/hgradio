import Album from "../../models/album.model.js";
import UserModel from "../../models/user.model.js";

/*
  The one thing every public album query has to carry.

  None of them filtered on approval before, so the Albums Approval screen was
  decorative as far as the storefront went: an album went on sale the moment
  it was uploaded, an admin pressing Reject did not take it down, and a
  rejected record ("Born to Worship", $14) was on sale for a year after being
  turned down. Approval has to mean the album is not public until a person
  says so, and stops being public when they say otherwise.

  Explicitly "approved" rather than `{ $ne: "rejected" }`: the model defaults
  new albums to "pending", and pending must mean "nobody has looked at this
  yet", never "show it".
*/
// rightsHold: a withdrawn or disputed rights authorization keeps it off the site
const PUBLIC_FILTER = { approvalStatus: "approved", rightsHold: { $ne: true } };

export const getAllAlbums = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || "";

    // console.log("hello");

    if (page < 1 || limit < 1) {
      return res
        .status(400)
        .json({ message: "Page and limit must be positive integers." });
    }

    const skip = (page - 1) * limit;

    // // search by title, artist name, artist email


    const artistFilter = search ? {
      $or: [
        { name: { $regex: search, $options: "i" } }
      ]
    } : {};

    const artist = await UserModel.find(artistFilter);

    const filter = search ? {
      ...PUBLIC_FILTER,
      $or: [
        { title: { $regex: search, $options: "i" } },
        ...artist.map(artist => ({ "artist": artist._id })),
      ]
    } : { ...PUBLIC_FILTER };

    const totalAlbums = await Album.countDocuments(filter).populate("artist", "_id name profileImg");
    const totalPages = Math.ceil(totalAlbums / limit);

    const albums = await Album.find(filter)
      .populate("artist", "_id name profileImg")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select("-songs");;

    // console.log(albums);




    res.status(200).json({
      success: true,
      page,
      limit,
      totalPages,
      totalAlbums,
      albums,
    });
  } catch (error) {
    console.error("Error fetching all albums:", error);
    res
      .status(500)
      .json({ success: false, message: "Server error while fetching albums." });
  }
};



export const getAlbumById = async (req, res) => {
  try {
    const albumId = req.params.albumId;

    // Scoped to approved: filtering only the listing would leave a rejected
    // album reachable by anyone holding its link, which is exactly how the
    // old $14 duplicate stayed buyable.
    const album = await Album.findOne({ _id: albumId, ...PUBLIC_FILTER })
      .populate('artist', '_id name profileImg');


    if (!album) {
      return res.status(404).json({ message: "Album not found" });
    }

    res.status(200).json(album);
  } catch (error) {
    console.error("Error fetching album by ID:", error);
    res.status(500).json({ message: "Server error" });
  }
};

export const getTopSoldAlbums = async (req, res) => {
  try {
    const limitRaw = req.query.limit;
    const parsed = Number.parseInt(String(limitRaw ?? "10"), 10);
    const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 50) : 10;


    const albums = await Album.aggregate([
      { $match: PUBLIC_FILTER },
      {
        $addFields: {

          totalPlays: {
            $sum: {
              $map: {
                input: { $ifNull: ["$songs", []] },
                as: "song",
                in: { $ifNull: ["$$song.views", 0] },
              },
            },
          },
          salesCount: { $ifNull: ["$salesCount", 0] },
          totalRevenue: { $ifNull: ["$totalRevenue", 0] },
        },
      },
      // Drop the songs array as soon as totalPlays is computed: the sort below
      // is blocking and unindexable (it orders on a computed field), so there
      // is no reason to carry every track's name/url/duration through it.
      { $unset: "songs" },
      {
        $sort: {
          salesCount: -1,
          totalPlays: -1,
          totalRevenue: -1,
          lastSaleAt: -1,
          createdAt: -1,
        },
      },

      { $limit: limit },
      {
        $lookup: {
          from: "users",
          localField: "artist",
          foreignField: "_id",
          as: "artistInfo",
        },
      },
      { $unwind: { path: "$artistInfo", preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          artist: {
            $cond: [
              { $ifNull: ["$artistInfo._id", false] },
              {
                _id: "$artistInfo._id",
                name: "$artistInfo.name",
                profileImg: "$artistInfo.profileImg",
              },
              null,
            ],
          },
        },
      },
      { $project: { artistInfo: 0 } },
    ]);

    return res.status(200).json({
      success: true,
      limit,
      albums,
    });
  } catch (error) {
    console.error("Error fetching top sold albums:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching top sold albums.",
    });
  }
};

// Increment song view count
export const incrementSongView = async (req, res) => {
  try {
    const { albumId, songId } = req.params;

    // An atomic $inc, not album.save(): save() re-validates the whole album, and
    // albums uploaded before the legal-agreement fields became required failed that
    // check, so their plays were never counted. It also stops concurrent plays from
    // overwriting each other's increments. A view is not an edit, so leave updatedAt.
    const album = await Album.findOneAndUpdate(
      { _id: albumId, "songs._id": songId },
      { $inc: { "songs.$.views": 1 } },
      // $elemMatch, not "songs.$": Mongo rejects a positional projection with new: true.
      { new: true, projection: { songs: { $elemMatch: { _id: songId } } }, timestamps: false }
    );

    if (!album) {
      const albumExists = await Album.exists({ _id: albumId });
      return res.status(404).json({
        success: false,
        message: albumExists ? "Song not found" : "Album not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Song view incremented",
      views: album.songs[0]?.views ?? 0,
    });
  } catch (error) {
    console.error("Error incrementing song view:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while incrementing song view.",
    });
  }
};

// Get top songs by views
export const getTopSongs = async (req, res) => {
  try {
    const limitRaw = req.query.limit;
    const parsed = Number.parseInt(String(limitRaw ?? "10"), 10);
    const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 50) : 10;

    // Aggregate to get all songs from all albums with their views
    const topSongs = await Album.aggregate([
      // Before the unwind, so tracks belonging to an unapproved album never
      // reach the chart.
      { $match: PUBLIC_FILTER },

      // Unwind the songs array to get individual songs
      { $unwind: "$songs" },

      // Filter out songs with 0 or null views
      {
        $match: {
          "songs.views": { $gt: 0 }
        }
      },

      // Lookup artist information
      {
        $lookup: {
          from: "users",
          localField: "artist",
          foreignField: "_id",
          as: "artistInfo",
        },
      },

      // Unwind artist info
      { $unwind: { path: "$artistInfo", preserveNullAndEmptyArrays: true } },

      // Project the fields we need
      {
        $project: {
          songId: "$songs._id",
          songName: "$songs.name",
          songUrl: "$songs.url",
          songDuration: "$songs.duration",
          views: { $ifNull: ["$songs.views", 0] },
          albumTitle: "$title",
          albumCover: "$coverImg",
          albumId: "$_id",
          artistName: "$artistInfo.name",
          artistId: "$artistInfo._id",
        },
      },

      // Sort by views descending
      { $sort: { views: -1 } },

      // Limit results
      { $limit: limit },
    ]);

    return res.status(200).json({
      success: true,
      limit,
      totalSongs: topSongs.length,
      songs: topSongs,
    });
  } catch (error) {
    console.error("Error fetching top songs:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching top songs.",
    });
  }
};