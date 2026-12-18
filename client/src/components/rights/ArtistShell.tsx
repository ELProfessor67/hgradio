"use client";

import React from "react";
import Link from "next/link";
import Breadcrum from "@/components/Breadcrum";
import bg2 from "@/assets/previous-show.jpg";

// The frame every artist dashboard page uses: breadcrumb, dark backdrop, title row
export default function ArtistShell({
  title,
  crumb,
  back,
  children,
}: {
  title: string;
  crumb: string;
  back?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <div>
      <Breadcrum mainTitle="Dashboard" subTitle={crumb} />
      <div className="relative z-20 min-h-screen bg-no-repeat bg-cover text-white" style={{ backgroundImage: `url(${bg2.src})` }}>
        <div className="absolute inset-0 bg-black/70 z-[-1]" />
        <div className="max-w-[1200px] mx-auto py-8 px-3">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-6">
            <h3 className="text-[1.5rem] text-second">{title}</h3>
            {back && (
              <Link href={back.href} className="bg-second text-black hover:bg-second/90 transition px-6 py-2">
                {back.label}
              </Link>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
