"use client";

import React, { useState } from "react";
import { FaBalanceScale } from "react-icons/fa";
import Dashboard from "@/components/admin/bmi/Dashboard";
import Listening from "@/components/admin/bmi/Listening";
import Plays from "@/components/admin/bmi/Plays";
import Works from "@/components/admin/bmi/Works";
import Spoken from "@/components/admin/bmi/Spoken";
import Revenue from "@/components/admin/bmi/Revenue";
import Reports from "@/components/admin/bmi/Reports";
import Settings from "@/components/admin/bmi/Settings";

const TABS = [
  ["dashboard", "Dashboard"],
  ["listening", "Listening hours"],
  ["plays", "Music plays"],
  ["works", "Rights files"],
  ["spoken", "Spoken word"],
  ["revenue", "Revenue"],
  ["reports", "Reports & records"],
  ["settings", "Settings"],
] as const;

type Tab = (typeof TABS)[number][0];

const BmiPage = () => {
  const [tab, setTab] = useState<Tab>("dashboard");

  return (
    <div className="text-white space-y-6">
      <div>
        <div className="flex items-center gap-2 text-[#66FCF1]">
          <FaBalanceScale size={20} />
          <h1 className="text-2xl font-bold">BMI License</h1>
        </div>
        <p className="text-sm text-gray-400 mt-1">
          Listening hours, music plays, rights files and gross revenue — tracked against the BMI tier limits.
        </p>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-white/10 [scrollbar-width:thin]">
        {TABS.map(([key, name]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
              tab === key ? "border-[#66FCF1] text-[#66FCF1]" : "border-transparent text-gray-400 hover:text-white"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {tab === "dashboard" && <Dashboard onGo={(t) => setTab(t as Tab)} />}
      {tab === "listening" && <Listening />}
      {tab === "plays" && <Plays />}
      {tab === "works" && <Works />}
      {tab === "spoken" && <Spoken />}
      {tab === "revenue" && <Revenue />}
      {tab === "reports" && <Reports />}
      {tab === "settings" && <Settings />}
    </div>
  );
};

export default BmiPage;
