import express from "express";
import protect, { adminCheck } from "../../middlewares/auth.middleware.js";
import {
  createTeamMember,
  listTeam,
  removeTeamMember,
  updateTeamMember,
} from "../../controllers/admin/team.controller.js";

const router = express.Router();

// Super admin only: team members can never manage the team.
router.use(protect, adminCheck);

router.get("/", listTeam);
router.post("/", createTeamMember);
router.patch("/:id", updateTeamMember);
router.delete("/:id", removeTeamMember);

export default router;
