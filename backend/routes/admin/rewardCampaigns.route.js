import express from "express";
import protect, { requirePermission } from "../../middlewares/auth.middleware.js";
import {
  getRewardMetrics,
  searchRewardUsers,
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

router.get("/metrics", protect, requirePermission("rewards"), getRewardMetrics);
// Must precede "/:id" so "user-search" is not read as a campaign id.
router.get("/user-search", protect, requirePermission("rewards"), searchRewardUsers);
router.get("/", protect, requirePermission("rewards"), listCampaigns);
router.post("/", protect, requirePermission("rewards"), createCampaign);
router.get("/:id", protect, requirePermission("rewards"), getCampaign);
router.put("/:id", protect, requirePermission("rewards"), updateCampaign);
router.patch("/:id/status", protect, requirePermission("rewards"), setCampaignStatus);
router.delete("/:id", protect, requirePermission("rewards"), deleteCampaign);

router.get("/:id/standings", protect, requirePermission("rewards"), getStandings);
router.post("/:id/winners/pick", protect, requirePermission("rewards"), pickWinners);
router.post("/:id/winners", protect, requirePermission("rewards"), addWinner);
router.patch("/:id/winners/:winnerId", protect, requirePermission("rewards"), updateWinner);
router.delete("/:id/winners/:winnerId", protect, requirePermission("rewards"), removeWinner);

export default router;
