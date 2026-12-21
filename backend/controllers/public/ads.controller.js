import AdConfig from "../../models/ads/adConfig.model.js";
import { clientIp, pricesSet, handle, ipGroup, loadGeo, locate, pickAds, recordEvents, withinLimit } from "../../utils/ads/service.js";
import { EVENT_REQUESTS_PER_MINUTE } from "../../utils/ads/constants.js";

// Read the location data at startup, so no listener's request waits on it.
// After index.js has loaded .env (it runs after this import), so ADS_GEO there counts.
setImmediate(() => {
  if (process.env.ADS_GEO !== "lazy") loadGeo();
});

/*
  The two endpoints listeners' browsers and the app call, no login.

  GET  /api/ads/serve?placement=web_strip&count=3
  POST /api/ads/events   { events: [{ adId, placement, type: "view" | "click" }] }
*/

// GET /api/ads/info: what the public "Advertise with us" page shows before anyone signs in
export const adsInfo = handle(async (req, res) => {
  const c = await AdConfig.getGlobal();
  res.json({
    success: true,
    open: Boolean(c.open && pricesSet(c)),
    starterPrice: c.starterPrice,
    standardPrice: c.standardPrice,
    customPerDay: c.customPerDay,
    whoCanAdvertise: c.whoCanAdvertise,
    contentRules: c.contentRules,
  });
});

export const serveAds = handle(async (req, res) => {
  const where = await locate(clientIp(req));
  const ads = await pickAds({ placement: String(req.query.placement || ""), count: req.query.count, where });
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, ads });
});

/*
  Pages send events as text/plain: a "simple" request, so the browser needs no
  preflight and still sends it while a tab is closing.
*/
export const trackAds = handle(async (req, res) => {
  if (typeof req.body === "string") {
    try {
      req.body = JSON.parse(req.body);
    } catch {
      req.body = {};
    }
  }
  const ip = clientIp(req);
  // A page sends a few reports a minute; far more from one address is a script
  if (!withinLimit(`events:${ipGroup(ip)}`, EVENT_REQUESTS_PER_MINUTE, 60 * 1000))
    return res.status(429).json({ success: false, message: "Too many requests" });
  const counted = await recordEvents({
    events: req.body?.events,
    ip,
    ua: String(req.headers["user-agent"] || "").slice(0, 300),
  });
  res.json({ success: true, counted });
});
