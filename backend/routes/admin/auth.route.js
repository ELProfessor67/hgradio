import express from "express";
import {
  deleteAdmin,
  getCurrentAdmin,
  loginAdmin,
  registerAdmin,
} from "../../controllers/admin/auth.controller.js";
import protect, { adminCheck } from "../../middlewares/auth.middleware.js";

const router = express.Router();

// Was open to anyone, with the role taken from the request body: anybody
// could make themselves an Admin. Now only a signed-in super admin can call
// it; team members are added from the Team page (/api/admin/team).
router.post("/register", protect, adminCheck, registerAdmin);
router.post("/login", loginAdmin);
router.get("/me/:adminId", protect, getCurrentAdmin);
router.delete("/:adminId/delete-account", protect, deleteAdmin);

export default router;
