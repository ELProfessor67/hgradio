"use client";
import { PageLoading } from "@/utils/Loading";
import React, { useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { useData } from "@/context/Context";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { canOpenSection, isTeamMember, sectionOf } from "@/utils/adminPermissions";

export default function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ adminId: string }>;
}) {
  const { userData, logout } = useData();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const [adminId, setAdminId] = useState<string | null>(null);
  const [isOpenSidebar, setIsOpenSidebar] = useState(() => {
    if (typeof window !== "undefined" && window.innerWidth <= 1024) {
      return true;
    }
    return false;
  });

  useEffect(() => {
    params.then((res) => {
      setAdminId(res.adminId);
    });
  }, [params]);

  useEffect(() => {
    if (!userData || userData.role !== "Admin") {
      router.push("/admin-login");
      return;
    }
    // The profile refresh in Context picks up a team member being turned off;
    // sign them out rather than leave them on a panel that refuses every call.
    if (isTeamMember(userData) && userData.teamActive === false) {
      logout();
      router.push("/admin-login");
    }
    // logout is recreated every render; listing it would re-run this each time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData, router]);

  const allowed = canOpenSection(userData, sectionOf(pathname));

  if (!adminId) {
    return <PageLoading />;
  }

  return (
    <div className="min-h-[100vh]  bg-black flex">
      <Sidebar
        id={adminId}
        isOpenSidebar={isOpenSidebar}
        setIsOpenSidebar={setIsOpenSidebar}
      />
      <div className=" w-full  ">
        <TopBar
          isOpenSidebar={isOpenSidebar}
          setIsOpenSidebar={setIsOpenSidebar}
        />
        <div
          className={` ${
            isOpenSidebar ? "ml-[0px]" : "xl:ml-[300px]"
          } mt-[70px]  xl:px-10 px-3 md:px-5 pt-6 pb-[2rem] transition-all duration-300 ease-in-out `}
        >
          {allowed ? (
            children
          ) : (
            <div className="max-w-lg mx-auto mt-16 text-center text-white space-y-4">
              <h3 className="text-2xl font-semibold">You don&apos;t have access to this section</h3>
              <p className="text-gray-400">
                Your team account can only open the sections in the menu. Ask the admin if you need more access.
              </p>
              <Link
                href={`/admin-panel/${adminId}`}
                className="inline-block bg-second/20 text-second px-4 py-2 hover:bg-second/30"
              >
                Back to my dashboard
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
