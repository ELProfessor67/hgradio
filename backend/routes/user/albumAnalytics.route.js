import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import { myAlbumAnalytics } from "../../controllers/albumAnalytics.controller.js";

const router = express.Router();
router.get("/", protect, myAlbumAnalytics);

export default router;
