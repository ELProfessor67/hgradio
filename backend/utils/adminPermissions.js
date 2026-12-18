/*
  What a team member can be given in the admin panel.

  The super admin (an Admin account without `isTeamMember`) has every one of
  these and more: anything not listed here (payouts, withdrawals, love gifts,
  BMI, settings, all users, the panel import, the team itself) stays
  super-admin only, because `adminCheck` refuses team members.

  The client keeps the same keys in client/src/utils/adminPermissions.ts.
  Add a key in both places, then open its routes with requirePermission().
*/
export const ADMIN_PERMISSIONS = [
  {
    key: "user_approvals",
    label: "Users approval",
    description: "Review seller/artist sign-up forms and approve or reject them.",
  },
  {
    key: "album_approvals",
    label: "Albums approval",
    description: "Review uploaded albums, approve, reject or remove them.",
  },
  {
    key: "rewards",
    label: "Rewards & campaigns",
    description: "Create reward campaigns, see standings and pick winners.",
  },
  {
    key: "music_rights",
    label: "Music authorizations",
    description: "Work the music rights authorization forms and agency submissions.",
  },
  {
    key: "testimonials",
    label: "Testimonials",
    description: "Approve or remove testimonials.",
  },
  {
    key: "prayer_requests",
    label: "Prayer requests",
    description: "Read prayer requests and approve public ones for the wall.",
  },
  {
    key: "ads",
    label: "Ads Manager",
    description: "Review and approve ads, pause running ads, set ad prices and house ads, see ad results.",
  },
];

export const PERMISSION_KEYS = ADMIN_PERMISSIONS.map((p) => p.key);

/* Which admin notifications each permission may see, by the notification's
   refModel. A team member's bell shows only these. */
export const NOTIFICATION_MODELS_BY_PERMISSION = {
  user_approvals: ["User"],
  album_approvals: ["Album"],
  testimonials: ["Testimonial"],
  music_rights: ["RightsApplication"],
  prayer_requests: ["PrayerRequest"],
  ads: ["Ad"],
};

export const isSuperAdmin = (user) =>
  Boolean(user) && user.role === "Admin" && !user.isTeamMember;

export const isActiveTeamMember = (user) =>
  Boolean(user) && user.role === "Admin" && Boolean(user.isTeamMember) && user.teamActive !== false;

/** Keep only known keys, once each. */
export const cleanPermissions = (list) =>
  Array.from(new Set((Array.isArray(list) ? list : []).map(String))).filter((k) =>
    PERMISSION_KEYS.includes(k)
  );
