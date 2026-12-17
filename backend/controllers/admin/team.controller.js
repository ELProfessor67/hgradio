import mongoose from "mongoose";
import User from "../../models/user.model.js";
import { ADMIN_PERMISSIONS, cleanPermissions } from "../../utils/adminPermissions.js";

/*
  The admin panel team. Only the super admin reaches these (adminCheck).

  A team member is an Admin account with `isTeamMember: true`. They sign in
  at the normal admin login and see only the sections in `permissions`.
  Turning a member off (teamActive: false) blocks them on their next request.
*/

const TEAM_FIELDS = "name email permissions teamActive teamAddedBy createdAt updatedAt";
const MIN_PASSWORD = 8;
const MAX_NAME = 80;

// Same rule as the admin login form (client/src/app/(admin)/admin-login),
// which refuses to send anything weaker: a password that passes here but
// fails there would leave the member unable to sign in.
const passwordProblem = (password) => {
  if (password.length < MIN_PASSWORD) return `The password must be at least ${MIN_PASSWORD} characters.`;
  if (!/[A-Z]/.test(password)) return "The password must include at least one uppercase letter.";
  if (!/\d/.test(password)) return "The password must include at least one number.";
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return "The password must include at least one special character, like ! or @.";
  return "";
};

const teamFilter = { role: "Admin", isTeamMember: true };

const shape = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  permissions: u.permissions || [],
  teamActive: u.teamActive !== false,
  addedBy: u.teamAddedBy && u.teamAddedBy.name ? u.teamAddedBy.name : null,
  createdAt: u.createdAt,
  updatedAt: u.updatedAt,
});

const bad = (res, message, status = 400) => res.status(status).json({ success: false, message });

// GET /api/admin/team
export const listTeam = async (req, res) => {
  try {
    const members = await User.find(teamFilter)
      .select(TEAM_FIELDS)
      .populate("teamAddedBy", "name")
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({
      success: true,
      permissions: ADMIN_PERMISSIONS,
      members: members.map(shape),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to load the team", error: error.message });
  }
};

// POST /api/admin/team  { name, email, password, permissions[] }
export const createTeamMember = async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");
    const permissions = cleanPermissions(req.body?.permissions);

    if (!name) return bad(res, "Enter the team member's name.");
    if (name.length > MAX_NAME) return bad(res, `The name can be at most ${MAX_NAME} characters.`);
    if (!/^\S+@\S+\.\S+$/.test(email)) return bad(res, "Enter a valid email address.");
    if (passwordProblem(password)) return bad(res, passwordProblem(password));
    if (permissions.length === 0) return bad(res, "Give the team member at least one permission.");

    const taken = await User.findOne({ email }).collation({ locale: "en", strength: 2 }).select("_id").lean();
    if (taken) return bad(res, "An account with this email already exists. Use a different email for the team member.", 409);

    const user = await User.create({
      name,
      email,
      password,
      role: "Admin",
      isTeamMember: true,
      permissions,
      teamActive: true,
      teamAddedBy: req.user.id,
    });

    const saved = await User.findById(user._id).select(TEAM_FIELDS).populate("teamAddedBy", "name").lean();
    return res.status(201).json({ success: true, member: shape(saved) });
  } catch (error) {
    // Two adds of the same email at once: the unique index catches the second
    if (error?.code === 11000) {
      return bad(res, "An account with this email already exists. Use a different email for the team member.", 409);
    }
    return res.status(500).json({ success: false, message: "Failed to add the team member", error: error.message });
  }
};

const findMember = async (id) => {
  if (!mongoose.isValidObjectId(id)) return null;
  return User.findOne({ _id: id, ...teamFilter });
};

// PATCH /api/admin/team/:id  { name?, permissions?, teamActive?, password? }
export const updateTeamMember = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return bad(res, "Team member not found.", 404);

    const body = req.body || {};

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) return bad(res, "The name can't be empty.");
      if (name.length > MAX_NAME) return bad(res, `The name can be at most ${MAX_NAME} characters.`);
      member.name = name;
    }
    if (body.permissions !== undefined) {
      const permissions = cleanPermissions(body.permissions);
      if (permissions.length === 0) {
        return bad(res, "Give the team member at least one permission, or turn their access off instead.");
      }
      member.permissions = permissions;
    }
    if (body.teamActive !== undefined) {
      member.teamActive = Boolean(body.teamActive);
    }
    if (body.password !== undefined && body.password !== "") {
      const password = String(body.password);
      if (passwordProblem(password)) return bad(res, passwordProblem(password));
      member.password = password; // hashed by the model's pre-save hook
    }

    await member.save();
    const saved = await User.findById(member._id).select(TEAM_FIELDS).populate("teamAddedBy", "name").lean();
    return res.status(200).json({ success: true, member: shape(saved) });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to update the team member", error: error.message });
  }
};

// DELETE /api/admin/team/:id
export const removeTeamMember = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return bad(res, "Team member not found.", 404);
    await User.deleteOne({ _id: member._id });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to remove the team member", error: error.message });
  }
};
