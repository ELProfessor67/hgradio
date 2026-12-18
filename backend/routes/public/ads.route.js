import express from "express";
import { serveAds, trackAds } from "../../controllers/public/ads.controller.js";

const router = express.Router();

router.get("/serve", serveAds);
router.post("/events", express.text({ type: "text/plain", limit: "20kb" }), trackAds);

export default router;
