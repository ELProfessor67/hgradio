import express from "express";
import protect, { requirePermission } from "../../middlewares/auth.middleware.js";
import {
  addEvent,
  adminResendLink,
  adminStatement,
  clearance,
  createAgency,
  deleteAgency,
  downloadDocument,
  getRecord,
  getSettings,
  listAgencies,
  listRecords,
  markSent,
  preparePackages,
  reinstate,
  finishSigning,
  adminCancelAmendment,
  releaseHold,
  returnToArtist,
  saveNote,
  saveSettings,
  statementArtists,
  summary,
  suspend,
  updateAgency,
  uploadDocument,
} from "../../controllers/admin/rights.controller.js";

const router = express.Router();
const admin = [protect, requirePermission("music_rights")];

// fixed paths before /:id
router.get("/", ...admin, listRecords);
router.get("/summary", ...admin, summary);
router.get("/agencies", ...admin, listAgencies);
router.post("/agencies", ...admin, createAgency);
router.put("/agencies/:agencyId", ...admin, updateAgency);
router.delete("/agencies/:agencyId", ...admin, deleteAgency);
router.get("/settings", ...admin, getSettings);
router.patch("/settings", ...admin, saveSettings);
router.get("/statements/artists", ...admin, statementArtists);
router.get("/statements", ...admin, adminStatement);
router.post("/albums/:albumId/release-hold", ...admin, releaseHold);

router.get("/:id", ...admin, getRecord);
router.patch("/:id/note", ...admin, saveNote);
router.post("/:id/return", ...admin, returnToArtist);
router.post("/:id/suspend", ...admin, suspend);
router.post("/:id/reinstate", ...admin, reinstate);
router.post("/:id/finish", ...admin, finishSigning);
router.post("/:id/cancel-amendment", ...admin, adminCancelAmendment);
router.post("/:id/clearance", ...admin, clearance);
router.post("/:id/signers/:sigId/link", ...admin, adminResendLink);
router.post("/:id/packages", ...admin, preparePackages);
router.patch("/:id/submissions/:subId/sent", ...admin, markSent);
router.post("/:id/submissions/:subId/events", ...admin, addEvent);
router.post("/:id/documents", ...admin, uploadDocument);
router.get("/:id/documents/:docId", ...admin, downloadDocument);

export default router;
