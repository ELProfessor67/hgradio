import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import {
  downloadMine,
  getMine,
  listAgenciesForArtist,
  listMine,
  markSelfSent,
  myStatement,
  reopenMine,
  resendLink,
  saveMine,
  sendMyCode,
  signMine,
  startForAlbum,
  submitMine,
  uploadMine,
  validateMine,
  withdrawMine,
  cancelAmendmentMine,
} from "../../controllers/user/rights.controller.js";

const router = express.Router();

router.get("/", protect, listMine);
router.get("/agencies", protect, listAgenciesForArtist);
router.get("/statement", protect, myStatement);
router.post("/albums/:albumId", protect, startForAlbum);
router.get("/:id", protect, getMine);
router.put("/:id", protect, saveMine);
router.post("/:id/validate", protect, validateMine);
router.post("/:id/submit", protect, submitMine);
router.post("/:id/sign/code", protect, sendMyCode);
router.post("/:id/sign", protect, signMine);
router.post("/:id/signers/:sigId/link", protect, resendLink);
router.post("/:id/reopen", protect, reopenMine);
router.post("/:id/withdraw", protect, withdrawMine);
router.post("/:id/cancel-amendment", protect, cancelAmendmentMine);
router.post("/:id/documents", protect, uploadMine);
router.get("/:id/documents/:docId", protect, downloadMine);
router.post("/:id/submissions/:subId/sent", protect, markSelfSent);

export default router;
