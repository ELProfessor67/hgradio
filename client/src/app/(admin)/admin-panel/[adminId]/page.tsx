"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import DashboardStats from "@/components/admin/DashboardStats";
import { useData } from "@/context/Context";
import { ADMIN_PERMISSIONS, isTeamMember, permissionsOf } from "@/utils/adminPermissions";

const Page = () => {
  const { userData } = useData();
  const base = (usePathname() ?? "").replace(/\/$/, "");

  // Site-wide analytics are super-admin only; a team member gets a home that
  // lists the sections they were given.
  if (isTeamMember(userData)) {
    const mine = ADMIN_PERMISSIONS.filter((p) => permissionsOf(userData).includes(p.key));
    return (
      <div className="text-white p-4">
        <div className="mb-8">
          <h3 className="text-3xl font-bold">Welcome{userData?.name ? `, ${userData.name}` : ""}</h3>
          <p className="text-gray-400 mt-2">These are the sections the admin has given you.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map((p) => (
            <Link
              key={p.key}
              href={`${base}/${p.section}`}
              className="block border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] p-5 transition-colors"
            >
              <div className="text-lg font-semibold text-second">{p.label}</div>
              <p className="text-sm text-gray-400 mt-1">{p.description}</p>
            </Link>
          ))}
          {mine.length === 0 && (
            <p className="text-gray-400">You have no sections yet. Ask the admin to give you access.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="text-white p-4">
      <div className="mb-8">
        <h3 className="text-3xl font-bold">Admin Dashboard</h3>
        <p className="text-gray-400 mt-2">Welcome to the analytics overview of your platform.</p>
      </div>

      <DashboardStats />
    </div>
  );
};

export default Page;
