/*
  The ads shown on this site. They are made, paid for, approved and counted in
  Ads Manager, a separate project; this site only draws them.
  Placement names must match backend/utils/constants.js there.
*/

const ADS_SERVER = process.env.NEXT_PUBLIC_ADS_API_URL || "";
// Empty when no ad server is set: every spot then shows what the page has of its own
export const PUBLIC_ADS_API = ADS_SERVER && `${ADS_SERVER}/api/ads`;
// Where advertisers go. Empty: the "Advertise" links are left out.
export const ADS_MANAGER_URL = process.env.NEXT_PUBLIC_ADS_MANAGER_URL || "";

export type Template = "banner" | "video" | "spotlight";
export type Placement = "web_strip" | "web_home" | "web_hero" | "web_inline" | "web_album";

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
