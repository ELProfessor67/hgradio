import Notification from "../../models/notification.model.js";
import { NOTIFICATION_MODELS_BY_PERMISSION } from "../../utils/adminPermissions.js";

// The admin feed is only notifications addressed to no one in particular.
// Anything with a recipient belongs to that artist and must never appear here.
const ADMIN_SCOPE = { recipient: null };

/* A team member sees only notifications about the sections they were given
   (staffCheck/requirePermission put their access on req.staff). The super
   admin sees the whole admin feed. */
const scopeFor = (req) => {
  if (req.staff?.isSuper) return { ...ADMIN_SCOPE };
  const models = (req.staff?.permissions || []).flatMap((k) => NOTIFICATION_MODELS_BY_PERMISSION[k] || []);
  return { ...ADMIN_SCOPE, refModel: { $in: models } };
};

// GET /api/admin/notifications?page=1&limit=20&view=all|unread|pending
export const adminListNotifications = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    // `unreadOnly` kept for backwards compatibility with older clients
    const view = req.query.unreadOnly === "true" ? "unread" : String(req.query.view || "all");

    const scope = scopeFor(req);
    const pendingFilter = { ...scope, requiresAction: true, resolvedAt: null };
    let filter = scope;
    if (view === "unread") filter = { ...scope, isRead: false };
    else if (view === "pending") filter = pendingFilter;

    const [total, notifications, unreadCount, pendingCount] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Notification.countDocuments({ ...scope, isRead: false }),
      Notification.countDocuments(pendingFilter),
    ]);

    return res.status(200).json({
      success: true,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      unreadCount,
      pendingCount,
      notifications,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch notifications", error: error.message });
  }
};

// PATCH /api/admin/notifications/:id/read
export const markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    const scope = scopeFor(req);
    await Notification.updateOne({ _id: id, ...scope }, { isRead: true });
    const unreadCount = await Notification.countDocuments({ ...scope, isRead: false });
    return res.status(200).json({ success: true, unreadCount });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to mark read", error: error.message });
  }
};

// PATCH /api/admin/notifications/read-all
export const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany({ ...scopeFor(req), isRead: false }, { isRead: true });
    return res.status(200).json({ success: true, unreadCount: 0 });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to mark all as read", error: error.message });
  }
};

// DELETE /api/admin/notifications/:id
export const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    await Notification.deleteOne({ _id: id, ...ADMIN_SCOPE });
    const unreadCount = await Notification.countDocuments({ ...ADMIN_SCOPE, isRead: false });
    return res.status(200).json({ success: true, unreadCount });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to delete notification", error: error.message });
  }
};

// DELETE /api/admin/notifications/clear-all
export const clearAllNotifications = async (req, res) => {
  try {
    await Notification.deleteMany({ ...ADMIN_SCOPE });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to clear notifications", error: error.message });
  }
};
