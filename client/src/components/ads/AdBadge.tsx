import React from "react";
import { AdStatus, STATUS_LABEL, STATUS_STYLE } from "@/utils/ads";

export default function AdBadge({ status }: { status: AdStatus }) {
  return (
    <span className={`inline-block px-2.5 py-0.5 text-xs font-medium border whitespace-nowrap ${STATUS_STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}
