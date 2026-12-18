import express from "express";
import { signCode, signDecline, signDocument, signSubmit, signView } from "../../controllers/public/rightsSign.controller.js";

// No login: the single-use link token is the credential, plus an email code to sign
const router = express.Router();

router.get("/:token", signView);
router.get("/:token/document", signDocument);
router.post("/:token/code", signCode);
router.post("/:token", signSubmit);
router.post("/:token/decline", signDecline);

export default router;
