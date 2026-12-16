import express from "express";
import protect, { adminCheck, staffCheck } from "../../middlewares/auth.middleware.js";
import {
  adminListNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  clearAllNotifications,
} from "../../controllers/admin/notifications.controller.js";

const router = express.Router();

router.get("/", protect, staffCheck, adminListNotifications);
router.patch("/read-all", protect, staffCheck, markAllNotificationsRead);
router.patch("/:id/read", protect, staffCheck, markNotificationRead);
router.delete("/clear-all", protect, adminCheck, clearAllNotifications);
router.delete("/:id", protect, adminCheck, deleteNotification);

export default router;
