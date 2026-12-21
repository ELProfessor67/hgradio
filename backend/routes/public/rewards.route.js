import express from "express";
import { listPublicRewards } from "../../controllers/public/rewards.controller.js";

const router = express.Router();
router.get("/", listPublicRewards);

export default router;
