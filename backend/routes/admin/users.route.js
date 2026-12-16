import express from "express";
import protect, { adminCheck } from "../../middlewares/auth.middleware.js";
import {
  adminListUsers,
  adminDeleteUser,
} from "../../controllers/admin/users.controller.js";

const router = express.Router();

// Full user records (balances, purchases, contracts): super admin only. The
// rewards winner picker uses /api/admin/reward-campaigns/user-search instead.
router.get("/", protect, adminCheck, adminListUsers);
router.delete("/:userId", protect, adminCheck, adminDeleteUser);

export default router;
