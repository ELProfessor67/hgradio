/*
  Admin panel team permissions, client side.

  Keys match backend/utils/adminPermissions.js; the backend is what actually
  enforces them. Here they only decide what the sidebar shows and which pages
  a team member is turned away from.

  `section` is the admin-panel folder the permission opens
  (/admin-panel/<id>/<section>).
*/

export type PermissionKey =
  | "user_approvals"
  | "album_approvals"
  | "rewards"
  | "music_rights"
  | "testimonials"
  | "prayer_requests"
  | "ads";

export interface AdminPermission {
  key: PermissionKey;
  label: string;
  description: string;
  section: string;
}

export const ADMIN_PERMISSIONS: AdminPermission[] = [
  {
    key: "user_approvals",
    label: "Users approval",
    description: "Review seller/artist sign-up forms and approve or reject them.",
    section: "requested-users",
  },
  {
    key: "album_approvals",
    label: "Albums approval",
    description: "Review uploaded albums, approve, reject or remove them.",
    section: "albums-approval",
  },
  {
    key: "rewards",
    label: "Rewards & campaigns",
    description: "Create reward campaigns, see standings and pick winners.",
    section: "rewards",
  },
  {
    key: "music_rights",
    label: "Music authorizations",
    description: "Work the music rights authorization forms and agency submissions.",
    section: "rights",
  },
  {
    key: "testimonials",
    label: "Testimonials",
    description: "Approve or remove testimonials.",
    section: "testimonials",
  },
  {
    key: "prayer_requests",
    label: "Prayer requests",
    description: "Read prayer requests and approve public ones for the wall.",
    section: "prayer-requests",
  },
  {
    key: "ads",
    label: "Ads Manager",
    description: "Review and approve ads, pause running ads, set ad prices and house ads, see ad results.",
    section: "ads",
  },
];

/* Sections every active team member may open, whatever their permissions. */
const SHARED_SECTIONS = ["", "notifications", "setting", "profile"];

type MaybeStaff = {
  role?: unknown;
  isTeamMember?: unknown;
  permissions?: unknown;
  teamActive?: unknown;
} | null | undefined;

export const isTeamMember = (u: MaybeStaff) => Boolean(u?.isTeamMember);

export const isSuperAdmin = (u: MaybeStaff) => u?.role === "Admin" && !u?.isTeamMember;

export const permissionsOf = (u: MaybeStaff): PermissionKey[] =>
  Array.isArray(u?.permissions) ? (u!.permissions as PermissionKey[]) : [];

export const hasPermission = (u: MaybeStaff, key: PermissionKey) =>
  isSuperAdmin(u) || (isTeamMember(u) && u?.teamActive !== false && permissionsOf(u).includes(key));

/** The admin-panel section a path is in: "/admin-panel/abc/rewards/x" -> "rewards". */
export const sectionOf = (pathname: string) => {
  const parts = pathname.split("/").filter(Boolean);
  const i = parts.indexOf("admin-panel");
  return i >= 0 ? parts[i + 2] ?? "" : "";
};

/** Whether this account may open that admin-panel section. */
export const canOpenSection = (u: MaybeStaff, section: string) => {
  if (isSuperAdmin(u)) return true;
  if (!isTeamMember(u) || u?.teamActive === false) return false;
  if (SHARED_SECTIONS.includes(section)) return true;
  const perm = ADMIN_PERMISSIONS.find((p) => p.section === section);
  return Boolean(perm && permissionsOf(u).includes(perm.key));
};
