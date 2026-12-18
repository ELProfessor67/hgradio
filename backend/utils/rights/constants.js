/*
  Shared vocabulary for the music rights authorization system.

  Everything a status or a use can be lives here, so the models, the PDFs and
  the controllers can't drift apart. Labels are what artists and admins read.
*/

export const HGC = {
  legalName: "Hallelujah Gospel Globally LLC",
  operatingName: "Hallelujah Gospel Choice Radio (HGC Radio)",
  shortName: "HGC Radio",
  website: "hgcradio.org",
};

// What a person in the application can be. Several per person.
export const HOLDER_ROLES = {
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

/*
  The rights a person can actually control on a track. A role alone (a
  musician's credit) never puts someone here: only these rows decide who has
  to sign, and for what.
*/
export const RIGHTS_TYPES = {
  composition: "Composition (song / lyrics)",
  publishing: "Publishing",
  master: "Master recording",
};

/*
  Uses are cleared one by one. A track can be cleared for broadcast and still
  not for paid downloads.
*/
export const USES = {
  broadcast: "Broadcast and streaming on HGC Radio",
  promotional: "Promotional clips and features",
  likeness: "Artist name, likeness, biography and artwork for promotion",
  store: "Listing in the HGC Radio music store",
  download: "Paid downloads and sales",
  rewards: "Rewards-program participation",
};

export const CLEARANCE_STATUSES = ["pending", "cleared", "blocked"];

// What a letter to an organization asks for. Never "released" by default.
export const REQUEST_TYPES = {
  notice: "Notice of authorization",
  acknowledgment: "Request for acknowledgment",
  consent: "Request for consent",
  direct_license: "Direct-license documentation",
  release: "Request for a formal release",
};

// How a letter reaches an organization
export const DELIVERY = {
  none: "Don't notify the organization",
  self: "Artist sends it",
  hgc: "HGC Radio sends it through the organization's accepted channel",
};

export const AGENCY_CATEGORIES = {
  composition_performance: "Performing rights in songs (compositions)",
  sound_recording: "Digital performance of recordings (masters)",
  mechanical: "Mechanical rights",
  sync: "Synchronization rights",
  administrator: "Publisher or rights administrator",
  other: "Other",
};

export const SUBMISSION_METHODS = {
  email: "Email",
  portal: "Online portal",
  mail: "Physical mail",
  form: "Organization's own form",
  unknown: "Not entered",
};

/*
  Agency correspondence. Delivery, acknowledgment, approval and release are
  separate events: only "approved" is an authorization, and only an admin with
  the written approval in hand can set it.
*/
export const SUBMISSION_STATUSES = {
  ready: "Ready to submit",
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

// The application as a whole
export const APPLICATION_STATUSES = {
  draft: "Draft",
  awaiting_signatures: "Awaiting signatures",
  needs_changes: "Returned to the artist",
  executed: "Signed by all required parties",
  suspended: "Suspended (dispute)",
  withdrawn: "Withdrawn by the artist",
};

export const SIGNATURE_STATUSES = ["pending", "viewed", "signed", "declined", "cancelled"];

export const SIGN_LINK_DAYS = 14;
export const MAX_UPLOAD_BYTES = 7 * 1024 * 1024; // sent as base64 JSON under the 10 MB body limit
export const MAX_SIGNATURE_IMAGE = 200 * 1024; // a drawn signature as a PNG data URL

export const keysOf = (obj) => Object.keys(obj);
