import express from "express";
import protect, { adminCheck } from "../../middlewares/auth.middleware.js";
import { previewPanelImport, runPanelImport } from "../../controllers/admin/panelImport.controller.js";

const router = express.Router();

router.get("/preview", protect, adminCheck, previewPanelImport);
router.post("/", protect, adminCheck, runPanelImport);

export default router;
