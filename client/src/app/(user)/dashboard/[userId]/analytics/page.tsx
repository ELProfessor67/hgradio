"use client";

import React, { useEffect, useState } from "react";
import { useData } from "@/context/Context";
import { PageLoading } from "@/utils/Loading";
import ArtistShell from "@/components/rights/ArtistShell";
import AlbumAnalytics from "@/components/analytics/AlbumAnalytics";
import { BACKEND } from "@/utils/ads";

// The artist's own albums: views, plays and sales
export default function MyAnalyticsPage() {
  const { userData } = useData();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) return <PageLoading />;
  if (!userData?.token || !userData?._id)
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-center px-4">
        <p className="text-gray-300">Please log in to see your analytics.</p>
        <a href="/login" className="px-4 py-2 bg-second text-black font-semibold">Log in</a>
      </div>
    );
  return (
    <ArtistShell title="Analytics" crumb="Analytics" back={{ href: `/dashboard/${userData._id}`, label: "Back to dashboard" }}>
      <AlbumAnalytics url={`${BACKEND}/api/user/album-analytics`} token={userData.token} showArtist={false} />
    </ArtistShell>
  );
}
