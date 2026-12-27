import React from "react";

export function DefaultLogoSvg({ size = 38 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="48" height="48" rx="10" fill="#0F2942" />
      <path
        d="M8 28h10l4-10 6 16 5-12 3 6h4"
        stroke="#D97706"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="8" y="11" width="32" height="3.5" rx="1.75" fill="#E2E8F0" />
      <rect x="8" y="34" width="32" height="3.5" rx="1.75" fill="#64748B" />
    </svg>
  );
}
