import express from "express";
import {
  getAlbumById,
  getAllAlbums,
  getTopSoldAlbums,
  incrementAlbumView,
  incrementSongView,
  getTopSongs,
} from "../../controllers/public/album.controller.js";

const router = express.Router();


router.get("/", getAllAlbums);
router.get("/top-sold", getTopSoldAlbums);
router.get("/top-songs", getTopSongs);
router.post("/:albumId/view", incrementAlbumView);
router.post("/:albumId/song/:songId/view", incrementSongView);
router.get("/:albumId", getAlbumById);


export default router;
