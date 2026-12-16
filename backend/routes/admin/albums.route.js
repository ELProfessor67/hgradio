import express from "express";
import protect, { requirePermission } from "../../middlewares/auth.middleware.js";
import {
  adminListAlbums,
  adminGetAlbumById,
  adminApproveAlbum,
  adminRejectAlbum,
  adminDeleteAlbum,
  adminSyncAlbumsToHGDJ,
} from "../../controllers/admin/albums.controller.js";

const router = express.Router();

router.get("/", protect, requirePermission("album_approvals"), adminListAlbums);
// Must precede "/:albumId" so "sync-hgdj" is not read as an album id.
router.post("/sync-hgdj", protect, requirePermission("album_approvals"), adminSyncAlbumsToHGDJ);
router.get("/:albumId", protect, requirePermission("album_approvals"), adminGetAlbumById);
router.patch("/:albumId/approve", protect, requirePermission("album_approvals"), adminApproveAlbum);
router.patch("/:albumId/reject", protect, requirePermission("album_approvals"), adminRejectAlbum);
router.delete("/:albumId", protect, requirePermission("album_approvals"), adminDeleteAlbum);
router.post("/:albumId/sync-hgdj", protect, requirePermission("album_approvals"), adminSyncAlbumsToHGDJ);

export default router;
