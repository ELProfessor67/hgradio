"use client";

import React from "react";

// A list or screen that didn't load: say so, rather than looking empty, and offer a retry
export default function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="text-sm" role="alert">
      <p className="text-red-300">This didn&apos;t load: {message || "the server didn't answer"}</p>
      <button type="button" className="mt-2 px-3 py-1.5 border border-white/20 text-white hover:bg-white/5" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
