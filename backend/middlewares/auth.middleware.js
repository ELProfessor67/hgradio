import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import { isActiveTeamMember, isSuperAdmin, PERMISSION_KEYS } from "../utils/adminPermissions.js";

const protect = (req, res, next) => {
  let token;
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    try {
      token = req.headers.authorization.split(" ")[1];

      // console.log(token);
      
      
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      req.user = decoded;
      // console.log(decoded);
      
      next();
    } catch (error) {
      console.log("Token verification failed:", error);
      res
        .status(401)
        .send({ success: false, message: "Unauthorized, token failed" });
    }
  } else {
    res
      .status(401)
      .send({ success: false, message: "Unauthorized, no token provided" });
  }
};

export default protect;


/*
  Admin access, in three strengths. Each one reads the account fresh from the
  database, so removing a permission or disabling a team member takes effect
  on their next request, not when their 30-day token runs out.

  adminCheck            super admin only. Team members are refused, so any
                        route not opened on purpose stays closed to them.
  requirePermission(k)  super admin, or an active team member holding any of
                        the listed permission keys.
  staffCheck            super admin or any active team member (the shared
                        bits of the panel, like the notification bell).

  All three leave the account's access on req.staff:
  { isSuper, permissions }.
*/
const loadStaff = async (req, res) => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, message: "Unauthorized: No user ID found" });
    return null;
  }
  const user = await User.findById(userId).select("role isTeamMember permissions teamActive").lean();
  if (!user || user.role !== "Admin") {
    res.status(403).json({ success: false, message: "Forbidden: Admin access only" });
    return null;
  }
  const isSuper = isSuperAdmin(user);
  if (!isSuper && !isActiveTeamMember(user)) {
    res.status(403).json({ success: false, message: "Your team access has been turned off. Ask the admin to turn it back on." });
    return null;
  }
  req.staff = { isSuper, permissions: isSuper ? PERMISSION_KEYS : user.permissions || [] };
  return req.staff;
};

const guard = (allow) => async (req, res, next) => {
  try {
    const staff = await loadStaff(req, res);
    if (!staff) return;
    if (!allow(staff)) {
      return res.status(403).json({
        success: false,
        message: "You don't have permission for this section. Ask the admin to give you access.",
      });
    }
    next();
  } catch (err) {
    console.error("admin access check error:", err);
    res.status(500).json({ success: false, message: "Server error during admin check" });
  }
};

export const adminCheck = guard((staff) => staff.isSuper);

export const staffCheck = guard(() => true);

export const requirePermission = (...keys) =>
  guard((staff) => staff.isSuper || keys.some((k) => staff.permissions.includes(k)));