import express from "express";
import protect, { requirePermission } from "../../middlewares/auth.middleware.js";
import {
  adminApproveSeller,
  adminGetSellerRequestById,
  adminListSellerRequests,
  adminRejectSeller,
} from "../../controllers/admin/sellerRequests.controller.js";

const router = express.Router();

router.get("/", protect, requirePermission("user_approvals"), adminListSellerRequests);
router.get("/:userId", protect, requirePermission("user_approvals"), adminGetSellerRequestById);
router.patch("/:userId/approve", protect, requirePermission("user_approvals"), adminApproveSeller);
router.patch("/:userId/reject", protect, requirePermission("user_approvals"), adminRejectSeller);

export default router;


