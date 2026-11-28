import express from "express";
import protect, { adminCheck } from "../../middlewares/auth.middleware.js";
import {
  getStatus, getConfig, updateConfig, runJob,
  getListening, listSessions,
  listPlays,
  listWorks, updateWork, addWorkDocument,
  listSpoken, createSpoken, updateSpoken, deleteSpoken,
  listRevenue, createRevenue, updateRevenue, deleteRevenue,
  listRecords, createRecord,
  listReports, downloadReport,
  listAudit,
} from "../../controllers/admin/bmi.controller.js";

// Everything here is admin-only
const router = express.Router();
router.use(protect, adminCheck);

router.get("/status", getStatus);
router.get("/config", getConfig);
router.patch("/config", updateConfig);
router.post("/run/:job", runJob);

router.get("/listening", getListening);
router.get("/sessions", listSessions);

router.get("/plays", listPlays);

router.get("/works", listWorks);
router.patch("/works/:id", updateWork);
router.post("/works/:id/documents", addWorkDocument);

router.get("/spoken", listSpoken);
router.post("/spoken", createSpoken);
router.patch("/spoken/:id", updateSpoken);
router.delete("/spoken/:id", deleteSpoken);

router.get("/revenue", listRevenue);
router.post("/revenue", createRevenue);
router.patch("/revenue/:id", updateRevenue);
router.delete("/revenue/:id", deleteRevenue);

router.get("/records", listRecords);
router.post("/records", createRecord);

router.get("/reports", listReports);
router.get("/reports/:type", downloadReport);

router.get("/audit", listAudit);

export default router;
