"use client";

import React from "react";
import { FaChartBar } from "react-icons/fa";
import { useData } from "@/context/Context";
import AlbumAnalytics from "@/components/analytics/AlbumAnalytics";
import { BACKEND } from "@/utils/ads";

export default function AdminAnalyticsPage() {
  const { userData } = useData();
  return (
    <div className="text-white">
      <div className="mb-6">
        <h2 className="text-2xl font-semibold flex items-center gap-2"><FaChartBar className="text-second" /> Album Analytics</h2>
        <p className="text-sm text-gray-400 mt-1">Album views, song plays and sales. Ad views and clicks are in Ads Manager, under Results.</p>
      </div>
      <AlbumAnalytics url={`${BACKEND}/api/admin/analytics/albums`} token={userData.token} showArtist />
    </div>
  );
}
