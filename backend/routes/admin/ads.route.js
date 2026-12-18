import express from "express";
import protect, { requirePermission } from "../../middlewares/auth.middleware.js";
import {
  approveAd,
  createHouse,
  deleteHouse,
  endAd,
  getAd,
  getConfig,
  listAds,
  listHouse,
  pauseAd,
  recordRefund,
  rejectAd,
  results,
  resumeAd,
  saveConfig,
  settlePayment,
  summary,
  updateHouse,
} from "../../controllers/admin/ads.controller.js";

const router = express.Router();
const ads = [protect, requirePermission("ads")];

// Fixed paths before "/:id"
router.get("/summary", ...ads, summary);
router.get("/results", ...ads, results);
router.get("/config", ...ads, getConfig);
router.put("/config", ...ads, saveConfig);
router.get("/house", ...ads, listHouse);
router.post("/house", ...ads, createHouse);
router.put("/house/:id", ...ads, updateHouse);
router.delete("/house/:id", ...ads, deleteHouse);

router.get("/", ...ads, listAds);
router.get("/:id", ...ads, getAd);
router.post("/:id/approve", ...ads, approveAd);
router.post("/:id/reject", ...ads, rejectAd);
router.post("/:id/pause", ...ads, pauseAd);
router.post("/:id/resume", ...ads, resumeAd);
router.post("/:id/end", ...ads, endAd);
router.post("/:id/payment", ...ads, settlePayment);
router.post("/:id/refund", ...ads, recordRefund);

export default router;
