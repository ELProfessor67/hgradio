/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from "sonner";

/*
  Shared vocabulary for music rights authorizations, mirroring
  backend/utils/rights/constants.js. Used by the artist pages, the co-signer
  page and the admin panel.
*/

export const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL;
export const USER_API = `${BACKEND}/api/user/rights`;
export const ADMIN_API = `${BACKEND}/api/admin/rights`;
export const SIGN_API = `${BACKEND}/api/rights/sign`;

export const HOLDER_ROLES: Record<string, string> = {
  recording_artist: "Recording artist",
  songwriter: "Songwriter",
  composer: "Composer",
  publisher: "Publisher",
  producer: "Producer",
  musician: "Session musician",
  studio_owner: "Studio owner",
  label: "Record label",
  master_owner: "Master recording owner",
  authorized_rep: "Authorized representative",
};

export const RIGHTS_TYPES: Record<RightsType, string> = {
  composition: "Composition (song / lyrics)",
  publishing: "Publishing",
  master: "Master recording",
};

export const USES: Record<UseKey, string> = {
  broadcast: "Broadcast and streaming on HGC Radio",
  promotional: "Promotional clips and features",
  likeness: "Artist name, likeness, biography and artwork for promotion",
  store: "Listing in the HGC Radio music store",
  download: "Paid downloads and sales",
  rewards: "Rewards-program participation",
};
export const USE_KEYS = Object.keys(USES) as UseKey[];
// column headings
export const USE_SHORT: Record<UseKey, string> = {
  broadcast: "Broadcast",
  promotional: "Promotion",
  likeness: "Name & artwork",
  store: "Store",
  download: "Downloads",
  rewards: "Rewards",
};

export const REQUEST_TYPES: Record<string, string> = {
  notice: "Notice of authorization",
  acknowledgment: "Request for acknowledgment",
  consent: "Request for consent",
  direct_license: "Direct-license documentation",
  release: "Request for a formal release",
};

export const DELIVERY: Record<Delivery, string> = {
  none: "Don't notify them",
  self: "I'll send it myself",
  hgc: "HGC Radio sends it",
};

export const AGENCY_CATEGORIES: Record<string, string> = {
  composition_performance: "Performing rights in songs (compositions)",
  sound_recording: "Digital performance of recordings (masters)",
  mechanical: "Mechanical rights",
  sync: "Synchronization rights",
  administrator: "Publisher or rights administrator",
  other: "Other",
};

export const SUBMISSION_METHODS: Record<string, string> = {
  email: "Email",
  portal: "Online portal",
  mail: "Physical mail",
  form: "Organization's own form",
  unknown: "Not entered",
};

export const SUBMISSION_STATUSES: Record<string, string> = {
  ready: "Ready to send",
  submitted: "Submitted",
  delivery_confirmed: "Delivery confirmed",
  under_review: "Under review",
  info_requested: "More information requested",
  acknowledged: "Acknowledged (not an approval)",
  approved: "Approved / released in writing",
  disputed: "Disputed",
  rejected: "Rejected",
  expired: "Expired",
};

export const APPLICATION_STATUSES: Record<AppStatus, string> = {
  draft: "Draft",
  awaiting_signatures: "Awaiting signatures",
  needs_changes: "Needs changes",
  executed: "Signed by everyone",
  suspended: "Suspended (dispute)",
  withdrawn: "Withdrawn",
};

export const STATUS_STYLE: Record<string, string> = {
  draft: "bg-white/10 border-white/20 text-gray-300",
  awaiting_signatures: "bg-amber-500/15 border-amber-400/30 text-amber-300",
  needs_changes: "bg-orange-500/15 border-orange-400/30 text-orange-300",
  executed: "bg-green-500/15 border-green-400/30 text-green-300",
  suspended: "bg-red-500/15 border-red-400/30 text-red-300",
  withdrawn: "bg-white/5 border-white/10 text-gray-400",
  // signatures
  pending: "bg-white/10 border-white/20 text-gray-300",
  viewed: "bg-sky-500/15 border-sky-400/30 text-sky-300",
  signed: "bg-green-500/15 border-green-400/30 text-green-300",
  declined: "bg-red-500/15 border-red-400/30 text-red-300",
  cancelled: "bg-white/5 border-white/10 text-gray-500",
  expired: "bg-white/5 border-white/10 text-gray-500",
  // submissions
  ready: "bg-amber-500/15 border-amber-400/30 text-amber-300",
  submitted: "bg-sky-500/15 border-sky-400/30 text-sky-300",
  delivery_confirmed: "bg-sky-500/15 border-sky-400/30 text-sky-300",
  under_review: "bg-sky-500/15 border-sky-400/30 text-sky-300",
  info_requested: "bg-orange-500/15 border-orange-400/30 text-orange-300",
  acknowledged: "bg-purple-500/15 border-purple-400/30 text-purple-300",
  approved: "bg-green-500/15 border-green-400/30 text-green-300",
  disputed: "bg-red-500/15 border-red-400/30 text-red-300",
  rejected: "bg-red-500/15 border-red-400/30 text-red-300",
  // clearance
  cleared: "bg-green-500/15 border-green-400/30 text-green-300",
  blocked: "bg-red-500/15 border-red-400/30 text-red-300",
};

export const DOC_KINDS: Record<string, string> = {
  agreement: "Agreement to sign",
  executed: "Signed agreement",
  agency_letter: "Organization letter",
  agency_package: "Organization package",
  authority: "Proof of authority",
  agency_response: "Organization response",
  delivery_evidence: "Proof of sending",
  other: "Other",
};

export type RightsType = "composition" | "publishing" | "master";
export type UseKey = "broadcast" | "promotional" | "likeness" | "store" | "download" | "rewards";
export type Delivery = "none" | "self" | "hgc";
export type AppStatus = "draft" | "awaiting_signatures" | "needs_changes" | "executed" | "suspended" | "withdrawn";

export interface Holder {
  _id: string;
  legalName: string;
  email: string;
  phone?: string;
  entityType?: "person" | "company";
  roles: string[];
  pro?: string;
  memberNumber?: string;
  publisherAccount?: string;
  authorityNote?: string;
  authorityDocumentIds?: string[];
  isApplicant?: boolean;
}

export interface RightRow {
  holderId: string;
  rightsType: RightsType;
  share: number;
}

export interface Clearance {
  use: UseKey;
  status: "pending" | "cleared" | "blocked";
  territory?: string;
  term?: string;
  evidenceDocumentId?: string | null;
  evidenceSubmissionId?: string | null;
  note?: string;
  updatedAt?: string;
  updatedByName?: string;
}

export interface Track {
  _id?: string;
  trackNo: number;
  title: string;
  isrc: string;
  source?: "album" | "airplay" | "manual";
  passportNo?: string;
  producers: string[];
  musicians: string[];
  rights: RightRow[];
  clearance?: Clearance[];
}

export interface AgencySelection {
  agency: string;
  agencyName?: string;
  requestType: string;
  delivery: Delivery;
  memberName?: string;
  memberNumber?: string;
  publisherAccount?: string;
  titlesAdministered?: string;
  authorityNote?: string;
}

export interface Application {
  _id: string;
  passportNo: string;
  album: string;
  artistUser: string;
  albumTitle: string;
  albumArtist: string;
  releaseYear?: number;
  coverImg?: string;
  genre?: string;
  applicant: {
    legalName: string;
    stageName: string;
    company: string;
    email: string;
    phone: string;
    address: { line1: string; line2: string; city: string; state: string; zip: string; country: string };
    roles: string[];
    pro: string;
    memberNumber: string;
    biography: string;
    repName: string;
    repTitle: string;
    repEmail: string;
  };
  holders: Holder[];
  tracks: Track[];
  uses: Record<UseKey, boolean>;
  territory: string;
  term: string;
  limitations: string;
  agencies: AgencySelection[];
  explanationAcceptedAt?: string | null;
  accuracyConfirmedAt?: string | null;
  status: AppStatus;
  open: boolean;
  version: number;
  agreementDocument?: string | null;
  executedDocument?: string | null;
  submittedAt?: string | null;
  executedAt?: string | null;
  returnReason?: string;
  amendmentOf?: number | null;
  inForce?: { version: number; uses: Record<string, boolean>; tracks: { _id: string; trackNo: number; title: string; clearance?: any[] }[] } | null;
  adminNote?: string;
  suspendedReason?: string;
  withdrawnAt?: string | null;
  withdrawReason?: string;
  history: { at: string; actorType: string; actorName?: string; action: string; detail?: string; ip?: string }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Signature {
  _id: string;
  version: number;
  holderId: string;
  name: string;
  email: string;
  isApplicant: boolean;
  scope: string;
  status: "pending" | "viewed" | "signed" | "declined" | "cancelled";
  expiresAt?: string | null;
  inviteSentAt?: string | null;
  inviteCount?: number;
  inviteDelivered?: boolean;
  viewedAt?: string | null;
  signedAt?: string | null;
  signedName?: string;
  signatureType?: string;
  emailVerifiedAt?: string | null;
  declinedAt?: string | null;
  declineReason?: string;
  ip?: string;
  userAgent?: string;
  documentHash?: string;
}

export interface RDocument {
  _id: string;
  kind: string;
  version: number;
  agency?: string | null;
  submission?: string | null;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  note?: string;
  createdByType?: string;
  createdByName?: string;
  superseded?: boolean;
  createdAt: string;
}

export interface Submission {
  _id: string;
  application: string;
  agency: string;
  agencyName: string;
  requestType: string;
  sentBy: "artist" | "hgc";
  version: number;
  letterDocument?: string | null;
  packageDocument?: string | null;
  method: string;
  recipient: string;
  sentAt?: string | null;
  sentByName?: string;
  copiedTo?: string;
  reference?: string;
  status: string;
  followUpAt?: string | null;
  events: { _id?: string; at: string; status: string; note?: string; documentId?: string | null; byType?: string; byName?: string }[];
}

export interface Agency {
  _id: string;
  name: string;
  category: string;
  handles?: string;
  department?: string;
  email?: string;
  portalUrl?: string;
  mailingAddress?: string;
  website?: string;
  submissionMethod: string;
  instructions?: string;
  requirements?: string;
  requiredForms?: string;
  verified?: boolean;
  verifiedAt?: string | null;
  verifiedByName?: string;
  showToArtists?: boolean;
  sortOrder?: number;
  hgcCanSend?: boolean;
  usedBy?: number;
}

export interface Validation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface RightsRecord {
  application: Application;
  requiredSigners: { holderId: string; name: string; email: string; isApplicant: boolean; scope: string }[];
  signatures: Signature[];
  documents: RDocument[];
  submissions: Submission[];
  agencies: Agency[];
  validation: Validation;
  declaration?: { ownership: string; note: string; signedName: string } | null;
}

export interface StatementLine {
  at: string;
  type: "sale" | "payout" | "reward" | "withdrawal";
  description: string;
  gross: number;
  fees: number;
  net: number;
  reference: string;
}

export interface Statement {
  artist: { _id: string; name: string; email: string };
  from: string;
  to: string;
  lines: StatementLine[];
  totals: {
    salesGross: number;
    salesCount: number;
    payoutsGross: number;
    payoutFees: number;
    payoutsNet: number;
    rewards: number;
    withdrawn: number;
  };
  account: { balance: number; totalEarnings: number; totalWithdrawn: number };
}

export const ok = (msg: string) => toast.success(msg, { style: { background: "green", color: "white" } });
export const fail = (msg: string) => toast.error(msg, { style: { background: "red", color: "white" } });

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
export const fmtDay = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";
export const money = (n?: number | null) =>
  `${(n ?? 0) < 0 ? "-" : ""}$${Math.abs(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fileSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/*
  One JSON request with the user's token. Throws an Error carrying the
  server's message, and on a 422 its validation errors as `details`.
*/
export class ApiError extends Error {
  status: number;
  details?: Validation;
  constructor(message: string, status: number, details?: Validation) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const api = async <T = any>(url: string, token: string | undefined, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  const res = await fetch(url, {
    method: init.method || "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const details = data.details?.errors ? { ok: false, errors: data.details.errors, warnings: data.details.warnings || [] } : undefined;
    throw new ApiError(data.message || `Request failed (${res.status})`, res.status, details);
  }
  return data as T;
};

// Downloads a stored document with the token (a plain link can't send it)
export const downloadDoc = async (url: string, token: string | undefined, filename: string) => {
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || "Could not download the document");
  }
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
};

// Reads a chosen file into the { filename, contentType, dataBase64 } the API takes
export const MAX_UPLOAD = 7 * 1024 * 1024;
export const ACCEPT_UPLOAD = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx";
export const readFileForUpload = (file: File): Promise<{ filename: string; contentType: string; dataBase64: string }> =>
  new Promise((resolve, reject) => {
    if (file.size > MAX_UPLOAD) return reject(new Error("Files can be up to 7 MB."));
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || "");
      resolve({ filename: file.name, contentType: file.type || "application/octet-stream", dataBase64: s.slice(s.indexOf(",") + 1) });
    };
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
