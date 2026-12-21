/* eslint-disable @typescript-eslint/no-explicit-any */

/*
  Ads Manager vocabulary, mirroring backend/utils/ads/constants.js.
  Change both together.
*/

export const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL;
export const USER_ADS_API = `${BACKEND}/api/user/ads`;
export const ADMIN_ADS_API = `${BACKEND}/api/admin/ads`;
export const PUBLIC_ADS_API = `${BACKEND}/api/ads`;

export type Template = "banner" | "video" | "spotlight";
export type Placement = "web_strip" | "web_home" | "web_hero" | "web_inline" | "web_album" | "app_home" | "app_albums";
export type Pkg = "starter" | "standard" | "custom";
export type AdStatus = "draft" | "pending_review" | "rejected" | "approved" | "running" | "paused" | "ended";

export const TEMPLATES: Record<Template, { label: string; about: string }> = {
  banner: { label: "Banner", about: "Image, headline and a button, in a wide strip on the website." },
  video: { label: "Video", about: "A short video (up to 30 seconds, muted, looping), optional button. Website." },
  spotlight: { label: "Spotlight card", about: "Square image, title, 2 lines of text and a button. Made for the app." },
};

export const BUTTON_LABELS = ["Visit", "Listen", "Donate", "Buy"] as const;

export const PLACEMENTS: Record<Placement, { label: string; where: string; templates: Template[] }> = {
  web_strip: { label: "Website page strip", where: "The ad row on About, Albums, album pages, Schedule, History and other pages", templates: ["banner", "video"] },
  web_home: { label: "Website home", where: "The ad row on the home page", templates: ["banner", "video"] },
  web_hero: { label: "Home page opening", where: "The boxes that slide in either side when the home page opens", templates: ["banner", "video"] },
  web_inline: { label: "Between sections", where: "Shows as listeners scroll down the home page and album pages", templates: ["banner", "video"] },
  web_album: { label: "When an album is opened", where: "Opens over the page after a listener clicks an album", templates: ["banner", "video"] },
  app_home: { label: "App home", where: "A card on the app's Home tab", templates: ["spotlight"] },
  app_albums: { label: "App albums", where: "A card in the app's Albums list", templates: ["spotlight"] },
};

export const PACKAGES: Record<Pkg, { label: string; days?: number }> = {
  starter: { label: "Starter", days: 7 },
  standard: { label: "Standard", days: 30 },
  custom: { label: "Custom" },
};

export const STATUS_LABEL: Record<AdStatus, string> = {
  draft: "Draft",
  pending_review: "Pending review",
  rejected: "Needs changes",
  approved: "Approved (starts soon)",
  running: "Running",
  paused: "Paused",
  ended: "Ended",
};

export const STATUS_STYLE: Record<AdStatus, string> = {
  draft: "bg-white/10 border-white/20 text-gray-300",
  pending_review: "bg-amber-500/15 border-amber-400/30 text-amber-300",
  rejected: "bg-red-500/15 border-red-400/30 text-red-300",
  approved: "bg-sky-500/15 border-sky-400/30 text-sky-300",
  running: "bg-green-500/15 border-green-400/30 text-green-300",
  paused: "bg-orange-500/15 border-orange-400/30 text-orange-300",
  ended: "bg-white/5 border-white/10 text-gray-400",
};

export const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Not paid",
  paid: "Paid",
  held: "Payment held",
  refunded: "Refunded",
};

export const MEDIA_PREFIX = "https://res.cloudinary.com/dclbdddu7/";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 30;

export interface Totals { views: number; clicks: number; ctr: number }

export interface Ad {
  _id: string;
  isHouse: boolean;
  name: string;
  advertiser?: string | null;
  advertiserName?: string;
  advertiserEmail?: string;
  template: Template;
  mediaUrl: string;
  mediaType: "image" | "video" | "";
  headline: string;
  body: string;
  buttonLabel: string;
  link: string;
  countries: string[];
  states: string[];
  placements: Placement[];
  package: Pkg | "";
  days: number;
  startAt: string | null;
  endAt: string | null;
  price: number;
  status: Exclude<AdStatus, "running">;
  effectiveStatus: AdStatus;
  rejectReason: string;
  pausedReason: string;
  paymentStatus: "unpaid" | "paid" | "held" | "refunded";
  payments: { amount: number; status: string; transactionId: string; invoice?: string; error?: string; cardLast4: string; refunded?: number; at: string }[];
  paymentPending?: boolean; // advertiser view: a charge whose result is being checked
  refund?: { at: string | null; amount: number; note: string; byName?: string };
  houseActive?: boolean;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewedByName?: string;
  history: { at: string; byType: string; byName: string; action: string; note: string }[];
  createdAt: string;
  totals?: Totals;
}

export interface Results extends Totals {
  daysLeft: number;
  daily: { day: string; views: number; clicks: number }[];
  byCountry: { country: string; views: number; clicks: number }[];
  byChannel: { channel: "web" | "app"; views: number; clicks: number }[];
}

export interface AdsConfig {
  open: boolean;
  starterPrice: number | null;
  standardPrice: number | null;
  customPerDay: number | null;
  whoCanAdvertise: "anyone" | "approved_sellers";
  contentRules: string[];
}

// What a listener's page gets from /api/ads/serve
export interface ServedAd {
  id: string;
  template: Template;
  mediaUrl: string;
  mediaType: "image" | "video" | "";
  headline: string;
  body: string;
  buttonLabel: string;
  link: string;
  sponsored: boolean;
}

/* ───────────────────────── dates and money ───────────────────────── */

export const money = (n?: number | null) => (n == null ? "—" : `$${Number(n).toFixed(2)}`);
// Ad dates are whole UTC days
export const fmtUtcDay = (iso?: string | null) =>
  iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
// endAt is the midnight after the last day
// A bad or empty date never throws (toISOString does on an invalid date)
const validIso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString() : null);
export const lastDay = (endAt?: string | null) => (endAt ? validIso(new Date(endAt).getTime() - 1) : null);
export const isoDay = (iso?: string | null) => (iso ? (validIso(new Date(iso).getTime()) || "").slice(0, 10) : "");
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const addDaysIso = (day: string, n: number) => (validIso(Date.parse(`${day}T00:00:00Z`) + n * 86400000) || "").slice(0, 10);

/* ───────────────────────── places ───────────────────────── */

const COUNTRY_CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");

let regionNames: Intl.DisplayNames | null = null;
export const countryName = (code: string) => {
  if (code === "unknown") return "Unknown";
  try {
    regionNames = regionNames || new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
};

export const COUNTRIES = () =>
  COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));

export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

export const audienceText = (ad: Pick<Ad, "countries" | "states">) => {
  if (!ad.countries.length && !ad.states.length) return "Everywhere";
  const parts = ad.countries.map((c) =>
    c === "US" && ad.states.length ? `United States (${ad.states.map((s) => US_STATES[s] || s).join(", ")})` : countryName(c)
  );
  return parts.join(", ");
};

/* ───────────────────────── requests ───────────────────────── */

export const adsApi = async <T = any>(url: string, token: string | undefined, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  const res = await fetch(url, {
    method: init.method || "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  // The reply rides along on the error, for callers that need its fields
  if (!res.ok || data.success === false)
    throw Object.assign(new Error(data.message || `Request failed (${res.status})`), { data, status: res.status });
  return data as T;
};

/*
  Props that let a clickable table row open with the keyboard too
  (Tab to it, then Enter or Space).
*/
// A mouse click anywhere on a row opens it. Keyboard and screen-reader users
// get a real button in the row's first cell (rowButton), so the row itself
// isn't a focus stop with no role.
export const rowOpener = (open: () => void) => ({ onClick: open });
export const rowButton = (open: () => void, id: string) => ({
  type: "button" as const,
  "data-ad-row": id,
  onClick: (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    open();
  },
  className: "text-left hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-second",
});

/*
  Views and clicks are batched and sent with keepalive, so a click that opens
  the advertiser's site in the same tab is still recorded. Whatever is still
  waiting goes out when the tab is hidden or closed.
*/
type AdEvent = { adId: string; placement: Placement; type: "view" | "click" };
const queue: AdEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let hooked = false;
const flush = () => {
  if (timer) clearTimeout(timer);
  timer = null;
  // all at once: after pagehide no timer would run
  while (queue.length) {
    const events = queue.splice(0, 20);
    fetch(`${PUBLIC_ADS_API}/events`, {
      method: "POST",
      // text/plain is a "simple" request: no preflight, so it still goes out as a tab closes
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ events }),
      keepalive: true,
    }).catch(() => {});
  }
};
export const trackAd = (e: AdEvent, now = false) => {
  queue.push(e);
  if (!hooked && typeof window !== "undefined") {
    hooked = true;
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
  if (now) return flush();
  if (!timer) timer = setTimeout(flush, 1500);
};
