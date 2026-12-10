import express from "express";
import protect, { adminCheck } from "../../middlewares/auth.middleware.js";
import {
  getRewardMetrics,
  listCampaigns,
  getCampaign,
  createCampaign,
  updateCampaign,
  setCampaignStatus,
  deleteCampaign,
  getStandings,
  pickWinners,
  addWinner,
  updateWinner,
  removeWinner,
} from "../../controllers/admin/rewardCampaigns.controller.js";

const router = express.Router();

router.get("/metrics", protect, adminCheck, getRewardMetrics);
router.get("/", protect, adminCheck, listCampaigns);
router.post("/", protect, adminCheck, createCampaign);
router.get("/:id", protect, adminCheck, getCampaign);
router.put("/:id", protect, adminCheck, updateCampaign);
router.patch("/:id/status", protect, adminCheck, setCampaignStatus);
router.delete("/:id", protect, adminCheck, deleteCampaign);

router.get("/:id/standings", protect, adminCheck, getStandings);
router.post("/:id/winners/pick", protect, adminCheck, pickWinners);
router.post("/:id/winners", protect, adminCheck, addWinner);
router.patch("/:id/winners/:winnerId", protect, adminCheck, updateWinner);
router.delete("/:id/winners/:winnerId", protect, adminCheck, removeWinner);

export default router;
