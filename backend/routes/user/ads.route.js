import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import {
  createMine,
  deleteMine,
  getConfig,
  getMine,
  listMine,
  payMine,
  resubmitMine,
  saveMine,
} from "../../controllers/user/ads.controller.js";

const router = express.Router();

router.get("/config", protect, getConfig);
router.get("/", protect, listMine);
router.post("/", protect, createMine);
router.get("/:id", protect, getMine);
router.put("/:id", protect, saveMine);
router.delete("/:id", protect, deleteMine);
router.post("/:id/pay", protect, payMine);
router.post("/:id/resubmit", protect, resubmitMine);

export default router;
