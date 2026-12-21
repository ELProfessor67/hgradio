import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import cookieParser from "cookie-parser";
import dbConnect from "./utils/dbConnect.js";
import userAuthRoutes from "./routes/user/auth.route.js"
import userRoutes from "./routes/user/user.route.js"
import adminAuthRoutes from "./routes/admin/auth.route.js"
import adminWithdrawRoutes from "./routes/admin/withdraw.route.js";
import adminSellerRequestsRoutes from "./routes/admin/sellerRequests.route.js";
import adminAnalyticsRoutes from "./routes/admin/analytics.route.js";
import adminAlbumRoutes from "./routes/admin/albums.route.js";
import adminUserRoutes from "./routes/admin/users.route.js";
import adminNotificationRoutes from "./routes/admin/notifications.route.js";
import adminLoveGiftRoutes from "./routes/admin/loveGifts.route.js";
import adminPayoutRoutes from "./routes/admin/payouts.route.js";
import adminSettingsRoutes from "./routes/admin/settings.route.js";
import loveGiftRoutes from "./routes/public/loveGift.route.js";
import userContactRoutes from "./routes/public/contact.route.js";
import SponsorRoutes from "./routes/public/sponsor.route.js";
import publicAlbumRoutes from "./routes/public/album.route.js";
import commentRoutes from "./routes/comment/comment.route.js";
import userWithdrawRoutes from "./routes/user/withdraw.route.js";
import playlistRoutes from "./routes/user/playlist.route.js";
import adminBmiRoutes from "./routes/admin/bmi.route.js";
import adminPanelImportRoutes from "./routes/admin/panelImport.route.js";
import adminRewardCampaignRoutes from "./routes/admin/rewardCampaigns.route.js";
import adminRightsRoutes from "./routes/admin/rights.route.js";
import adminTeamRoutes from "./routes/admin/team.route.js";
import userRightsRoutes from "./routes/user/rights.route.js";
import rightsSignRoutes from "./routes/public/rightsSign.route.js";
import { startBmiCollector } from "./utils/bmi/collector.js";
import adminAdsRoutes from "./routes/admin/ads.route.js";
import userAdsRoutes from "./routes/user/ads.route.js";
import publicAdsRoutes from "./routes/public/ads.route.js";
import userAlbumAnalyticsRoutes from "./routes/user/albumAnalytics.route.js";
import publicRewardsRoutes from "./routes/public/rewards.route.js";
import { startEndNotices } from "./utils/ads/endNotices.js";
const app = express();
dotenv.config();


dbConnect();
const corsOptions = {
  // 3001 as well as 3000: Next falls back to the next free port whenever 3000
  // is taken, and a dev server that silently can't reach the API is a
  // confusing half-hour to debug.
  origin: [
    "http://localhost:3000",
    "http://localhost:3001",
    "https://radio-station-ten.vercel.app",
    "https://hgcradio.org",
  ],
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};

app.use(cors(corsOptions));
// app.options("*", cors(corsOptions));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

app.use(cookieParser());

app.get("/", (req, res) => {
  res.status(200).send({
    success: true,
    message: "Server is running",
  });
});

import adminTestimonialRoutes from "./routes/admin/testimonial.route.js";
import publicTestimonialRoutes from "./routes/public/testimonial.route.js";
import adminPrayerRoutes from "./routes/admin/prayer.route.js";
import publicPrayerRoutes from "./routes/public/prayer.route.js";

app.use("/api/admin/auth", adminAuthRoutes);
app.use("/api/admin/withdraw", adminWithdrawRoutes);
app.use("/api/admin/seller-requests", adminSellerRequestsRoutes);
app.use("/api/admin/analytics", adminAnalyticsRoutes);
app.use("/api/admin/albums", adminAlbumRoutes);
app.use("/api/admin/users", adminUserRoutes);
app.use("/api/admin/notifications", adminNotificationRoutes);
app.use("/api/admin/love-gifts", adminLoveGiftRoutes);
app.use("/api/admin/payouts", adminPayoutRoutes);
app.use("/api/admin/settings", adminSettingsRoutes);
app.use("/api/admin/testimonials", adminTestimonialRoutes);
app.use("/api/admin/prayer-requests", adminPrayerRoutes);
app.use("/api/admin/bmi", adminBmiRoutes);
app.use("/api/admin/panel-import", adminPanelImportRoutes);
app.use("/api/admin/reward-campaigns", adminRewardCampaignRoutes);
app.use("/api/admin/rights", adminRightsRoutes);
app.use("/api/admin/team", adminTeamRoutes);
app.use("/api/admin/ads", adminAdsRoutes);
app.use("/api/user/ads", userAdsRoutes);
app.use("/api/ads", publicAdsRoutes);
app.use("/api/user/rights", userRightsRoutes);
app.use("/api/rights/sign", rightsSignRoutes);
app.use("/api/user/auth", userAuthRoutes);
app.use("/api/user/album-analytics", userAlbumAnalyticsRoutes);
app.use("/api/user/", userRoutes);
app.use("/api/user/withdraw-requests", userWithdrawRoutes);
app.use("/api/playlist", playlistRoutes);

// New Added
app.use("/api/contact", userContactRoutes);
app.use("/api/sponsor", SponsorRoutes);
app.use("/api/love-gift", loveGiftRoutes);

app.use("/api/public/album", publicAlbumRoutes)
app.use("/api/public/rewards", publicRewardsRoutes)
app.use("/api/public/testimonials", publicTestimonialRoutes)
app.use("/api/public/prayer-requests", publicPrayerRoutes)
app.use("/api/comment", commentRoutes)

const PORT = process.env.PORT || 7501;

// if (process.env.NODE_ENV !== "production") {
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  startBmiCollector();
  startEndNotices();
});
// }

export default app;
