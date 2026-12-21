import express from "express";
import { adsInfo, serveAds, trackAds } from "../../controllers/public/ads.controller.js";

const router = express.Router();

router.get("/info", adsInfo);
router.get("/serve", serveAds);
router.post("/events", express.text({ type: "text/plain", limit: "20kb" }), trackAds);

export default router;
