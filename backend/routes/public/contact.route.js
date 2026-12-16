import express from "express";
import {
  createContact,
  deleteContact,
  getAllContact,
  processPayment,
} from "../../controllers/public/contact.controller.js";
import protect, { requirePermission } from "../../middlewares/auth.middleware.js";

const router = express.Router();

// Anyone can send a message; only staff can read or delete them. These were
// open to the whole internet (the guards were commented out). The super admin
// sees every message (Contact List); a team member with the Testimonials
// permission sees and deletes only testimony messages (see the controller).
router.post("/", createContact);
router.get("/", protect, requirePermission("testimonials"), getAllContact);
router.delete("/:id", protect, requirePermission("testimonials"), deleteContact);
router.post("/process-payment", processPayment);
export default router;
