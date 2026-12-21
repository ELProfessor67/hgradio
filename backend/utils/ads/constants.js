/*
  Ads Manager vocabulary. The client keeps the same lists in
  client/src/utils/ads.ts; change both together.
*/

export const TEMPLATES = ["banner", "video", "spotlight"];

export const BUTTON_LABELS = ["Visit", "Listen", "Donate", "Buy"];

// Where an ad can show, and which templates fit there
export const PLACEMENTS = ["web_strip", "web_home", "web_hero", "web_inline", "web_album", "app_home", "app_albums"];
export const PLACEMENT_TEMPLATES = {
  web_strip: ["banner", "video"],
  web_home: ["banner", "video"],
  web_hero: ["banner", "video"], // the boxes either side of the home page's opening screen
  web_inline: ["banner", "video"], // between sections as the listener scrolls
  web_album: ["banner", "video"], // opens over the page after an album is clicked
  app_home: ["spotlight"],
  app_albums: ["spotlight"],
};
export const PLACEMENT_CHANNEL = { web_strip: "web", web_home: "web", web_hero: "web", web_inline: "web", web_album: "web", app_home: "app", app_albums: "app" };
// How many ads one spot shows side by side at most
export const PLACEMENT_MAX_SLOTS = { web_strip: 3, web_home: 4, web_hero: 2, web_inline: 2, web_album: 1, app_home: 1, app_albums: 1 };

export const PACKAGES = ["starter", "standard", "custom"];
export const PACKAGE_DAYS = { starter: 7, standard: 30 };
export const CUSTOM_MIN_DAYS = 1;
export const CUSTOM_MAX_DAYS = 90;

export const AD_STATUSES = ["draft", "pending_review", "rejected", "approved", "paused", "ended"];

// Advertiser may change the ad only in these states (anything else has been
// reviewed or is waiting for review, and must not change under the reviewer)
export const EDITABLE_STATUSES = ["draft", "rejected"];

// Repeat views/clicks from one visitor on one ad inside this window count once
export const DEDUPE_MINUTES = 30;

// Ad media must come from the station's own Cloudinary account, so an approved
// ad can't be swapped for other content by changing what a URL points to.
export const MEDIA_URL_PREFIX = "https://res.cloudinary.com/dclbdddu7/";

export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS",
  "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC",
  "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
];

/*
  Paying. gatewayTimeoutMs: how long Authorize.Net gets to answer.
  PAY_LOCK_MS: how long saves are refused while a card is charged.
  stuckPaymentMs: a "pending" payment older than this was cut off (server
  stopped mid-charge) and goes to an admin to check. Each must be longer than
  the one before, so the two settings are clamped to keep that order.
  They are read when used, not here: backend/.env is loaded after this file.
*/
export const PAY_LOCK_MS = 10 * 60 * 1000;
export const gatewayTimeoutMs = () => Math.min(Number(process.env.ADS_GATEWAY_TIMEOUT_MS) || 45 * 1000, PAY_LOCK_MS / 2);
export const stuckPaymentMs = () => Math.max(Number(process.env.ADS_STUCK_PAYMENT_MS) || 15 * 60 * 1000, PAY_LOCK_MS + 60 * 1000);

// Card attempts: declined charges allowed per account per hour, and per ad in all
export const MAX_DECLINES_PER_HOUR = 5;
export const MAX_DECLINES_PER_AD = 20;
export const MAX_DECLINES_PER_IP_HOUR = 5; // one internet address, any number of accounts
export const MAX_DECLINES_SITE_HOUR = 50; // the whole station: card payments pause for the hour

// Listener view/click reports allowed per address per minute
export const EVENT_REQUESTS_PER_MINUTE = 60;
