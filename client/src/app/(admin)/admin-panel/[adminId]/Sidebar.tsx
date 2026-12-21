"use client";

import React, { ReactNode, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { IoIosArrowForward } from "react-icons/io";
import { BsLayoutSidebar } from "react-icons/bs";
import { PiStudentBold } from "react-icons/pi";
import { MdLogout } from "react-icons/md";
import { CgProfile } from "react-icons/cg";
import { LuBookOpen } from "react-icons/lu";
import { HiUsers } from "react-icons/hi2";
import { FiSettings } from "react-icons/fi";
import { useData } from "@/context/Context";
import { toast } from "sonner";
import { FaMoneyBillWave, FaCommentDots, FaGift, FaMoneyCheckAlt, FaPrayingHands, FaBalanceScale, FaFileImport, FaTrophy, FaFileSignature, FaBullhorn, FaChartBar } from "react-icons/fa";
import { MdOutlineLibraryMusic } from "react-icons/md";
import { IoNotificationsSharp } from "react-icons/io5";
import { RiTeamFill } from "react-icons/ri";
import { canOpenSection, isTeamMember, sectionOf } from "@/utils/adminPermissions";

interface SidebarProps {
  id: string;
  isOpenSidebar: boolean;
  setIsOpenSidebar: React.Dispatch<React.SetStateAction<boolean>>;
}

const Sidebar = ({ id, isOpenSidebar, setIsOpenSidebar }: SidebarProps) => {

  const { logout, userData } = useData()
  const router = useRouter()
  const currentPath = usePathname() ?? "";

  const items1 = [
    // {
    //   name: "Dashboard",
    //   icon: <FaHome />,
    //   path: `/admin-panel/${id}`,
    // },
    // {
    //   name: "My Profile",
    //   icon: <CgProfile />,
    //   path: `/admin-panel/${id}/profile`,
    // },
    {
      name: "Dashboard",
      icon: <CgProfile />,
      path: `/admin-panel/${id}`,
    },
    {
      name: "Analytics",
      icon: <FaChartBar />,
      path: `/admin-panel/${id}/analytics`,
    },
    {
      name: "Contact",
      icon: <LuBookOpen />,
      path: `/admin-panel/${id}/contact-list`,
    },
    // {
    //   name: "Buyers",
    //   icon: <LuBookOpen />,
    //   path: `/admin-panel/${id}/sponsor-list`,
    // },
    {
      name: "Love Gifts",
      icon: <FaGift />,
      path: `/admin-panel/${id}/love-gifts`,
    },
    {
      name: "Artist Payouts",
      icon: <FaMoneyCheckAlt />,
      path: `/admin-panel/${id}/payouts`,
    },
    {
      name: "Rewards & Campaigns",
      icon: <FaTrophy />,
      path: `/admin-panel/${id}/rewards`,
    },
    {
      name: "Music Authorizations",
      icon: <FaFileSignature />,
      path: `/admin-panel/${id}/rights`,
    },
    {
      name: "Ads Manager",
      icon: <FaBullhorn />,
      path: `/admin-panel/${id}/ads`,
    },
    {
      name: "BMI License",
      icon: <FaBalanceScale />,
      path: `/admin-panel/${id}/bmi`,
    },
    {
      name: "Widthraw Requests",
      icon: <FaMoneyBillWave />,
      path: `/admin-panel/${id}/widthraw-requests`,
    },
    {
      name: "All Users",
      icon: <HiUsers />,
      path: `/admin-panel/${id}/approved-users`,
    },
    {
      name: "Users Approval",
      icon: <PiStudentBold />,
      path: `/admin-panel/${id}/requested-users`,
    },
    {
      name: "Albums Approval",
      icon: <MdOutlineLibraryMusic />,
      path: `/admin-panel/${id}/albums-approval`,
    },
    {
      name: "Import from DJ panel",
      icon: <FaFileImport />,
      path: `/admin-panel/${id}/panel-import`,
    },
    {
      name: "Notifications",
      icon: <IoNotificationsSharp />,
      path: `/admin-panel/${id}/notifications`,
    },
    {
      name: "Testimonials",
      icon: <FaCommentDots />,
      path: `/admin-panel/${id}/testimonials`,
    },
    {
      name: "Prayer Requests",
      icon: <FaPrayingHands />,
      path: `/admin-panel/${id}/prayer-requests`,
    },
    {
      name: "Team",
      icon: <RiTeamFill />,
      path: `/admin-panel/${id}/team`,
    }
  ];

  // A team member sees only the sections they were given (plus the shared
  // ones); the super admin sees everything. The backend enforces the same.
  const visibleItems = items1.filter((item) => canOpenSection(userData, sectionOf(item.path)));

  const items2 = [
    {
      name: "Setting",
      icon: <FiSettings />,
      path: `/admin-panel/${id}/setting`,
    },
  ];

  return (
    <>
      <div
        className={`fixed inset-0 z-[59] ${!isOpenSidebar
          ? "xl:bg-transparent bg-black/20 xl:w-fit w-full"
          : "pointer-events-none"
          }`}
        onClick={() => {
          if (window.innerWidth < 1280) {
            // Tailwind's xl = 1280px
            setIsOpenSidebar(true);
          }
        }}
      >
        <div
          className={`bg-[#071126] h-screen w-[300px] flex flex-col overflow-hidden
    transform transition-transform duration-300 ease-in-out ${!isOpenSidebar ? "translate-x-0" : "-translate-x-full"
            }`}
          onClick={(e) => e.stopPropagation()} // Prevent click close
        >
          <div className=" shrink-0 text-second h-[70px] w-full border-b border-[#0c434d] px-4 lg:px-8 gap-2 flex items-center justify-between ">
              <div className=" flex items-center gap-1 font-poppins ">
                <div className=" text-second text-[1.8rem]  ">
                  <PiStudentBold />
                </div>
                <span className=" text-[1.5rem] font-medium ">{isTeamMember(userData) ? "Team Panel" : "Radio Station"}</span>
              </div>
              <div
                onClick={() => setIsOpenSidebar(!isOpenSidebar)}
                className=" text-[1.3rem] cursor-pointer xl:hidden flex "
              >
                <BsLayoutSidebar
                  className={` ${isOpenSidebar ? "rotate-180" : "rotate-0"
                    } transition-all duration-300 ease-in-out `}
                />
              </div>
          </div>

          <div className=" text-second flex-1 min-h-0 overflow-y-auto pb-6 [scrollbar-width:thin] [scrollbar-color:#0c434d_transparent] ">
            <div className=" px-4 pt-8 space-y-3 ">
              <div className=" text-second px-4 ">Main Menu</div>
              <div className=" space-y-2 ">
                {visibleItems.map((item, idx) => (
                  <Link
                    href={item.path}
                    onClick={() => {
                      if (
                        typeof window !== "undefined" &&
                        window.innerWidth < 1280
                      ) {
                        setIsOpenSidebar(true);
                      }
                    }}
                    key={idx}
                    className={` ${item.path === currentPath
                      ? "bg-second/20 text-second"
                      : " bg-transparent text-second "
                      } flex items-center gap-3 hover:bg-second/20 py-2 px-4  text-[1.1rem] group  `}
                  >
                    <div
                      className={` ${item.path === currentPath
                        ? "text-second"
                        : " text-second "
                        } group-hover:text-second `}
                    >
                      {item.icon}
                    </div>
                    <div
                      className={` ${item.path === currentPath
                        ? "text-second"
                        : " text-second"
                        } text-[1rem] group-hover:text-second `}
                    >
                      {item.name}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
            <div className=" px-4 pt-8 space-y-3 ">
              <div className=" text-second px-4 ">Account Setting</div>

              <Items items={items2} currentPath={currentPath} />
            </div>
          </div>

          <div className=" shrink-0 border-t border-[#0c434d] px-7 py-5 ">
            <div onClick={() => {
              logout()
              toast.success("Logout Successfully!!", {
                style: {
                  background: "green",
                  border: "none",
                  color: "white"
                },
              })
              router.push(`/admin-login`)
            }} className=" cursor-pointer flex items-center justify-between bg-second/20 px-3 py-2  text-second  ">
              <div>Sign Out</div>
              <MdLogout />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default Sidebar;

type ItemType = {
  name: string;
  icon: ReactNode;
  path: string;
  subItems?: ItemType[];
};

type ItemsProps = {
  items: ItemType[];
  currentPath: string;
};

const Items = ({ items, currentPath }: ItemsProps) => {
  const [isActive, setIsActive] = useState<number | null>(null);
  const handleToggle = (idx: number) => {
    setIsActive((prevIdx) => (prevIdx === idx ? null : idx));
  };

  return (
    <div className=" space-y-2 ">
      {items.map((item, idx) => (
        <div key={idx}>
          <Link
            onClick={() => handleToggle(idx)}
            href={item.subItems ? currentPath : item.path}
            className={` ${item.path === currentPath
              ? "bg-second/20 text-second"
              : " bg-transparent text-second "
              }  hover:bg-second/20 py-2 px-4  text-[1.1rem] group flex items-center justify-between `}
          >
            <div className=" flex items-center gap-3 ">
              <div
                className={` ${item.path === currentPath
                  ? "text-second"
                  : " text-second "
                  } group-hover:text-second `}
              >
                {item.icon}
              </div>
              <div
                className={` ${item.path === currentPath
                  ? "text-second"
                  : " text-second"
                  } text-[1rem] group-hover:text-second `}
              >
                {item.name}
              </div>
            </div>
            {item.subItems && (
              <div
                className={` ${item.path === currentPath
                  ? "text-second"
                  : " text-second"
                  } text-[1rem] group-hover:text-second `}
              >
                <IoIosArrowForward
                  className={` ${isActive === idx ? "rotate-90" : ""
                    } transition-all duration-300 ease-in-out `}
                />
              </div>
            )}
          </Link>

          <div
            className={`grid overflow-hidden transition-all duration-300 ease-in-out ${isActive === idx
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0"
              }`}
          >
            <div className="overflow-hidden *:cursor-pointer pl-4 ">
              {item.subItems?.map((sub, idx) => (
                <div
                  key={idx}
                  className="w-full flex items-center gap-2 border-l-4 py-3 pl-3 border-[#A6ABC8]/60 text-sm text-gray-400 transition-all duration-300 hover:border-[#0400ff] hover:bg-[#707FDD]/10 hover:text-second "
                >
                  {sub.icon}
                  {sub.name}
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

// const SwitchMode = () => {
//   const [toggle, setToggle] = useState(false);

//   return (
//     <div className=" px-8 flex items-center gap-2 ">
//       <button
//         onClick={() => setToggle((prev) => !prev)}
//         className={`flex h-5 w-12 items-center rounded-full border border-[#5A6ACF] p-1 ${
//           toggle ? "bg-[#5A6ACF]/50" : null
//         }`}
//       >
//         <div
//           className={`size-4 rounded-full bg-[#5A6ACF] duration-200 ${
//             toggle ? "translate-x-[1.45rem]" : "translate-x-0"
//           }`}
//         ></div>
//       </button>
//       <span>Dark Mode</span>
//     </div>
//   );
// };


