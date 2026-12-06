import React from "react";

export function GovEmblem({ className = "h-12 w-12" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Government of Karnataka Judicial Compliance Seal"
    >
      <circle cx="32" cy="32" r="30" fill="#0B3D91" stroke="#EAB308" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="24" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.45" />
      {/* Crown / Fortified Crest Silhouette */}
      <path
        d="M22 19L25 14L29 17L32 12L35 17L39 14L42 19H22Z"
        fill="#EAB308"
      />
      {/* Central Pillar & Scales of Justice */}
      <rect x="30.75" y="21" width="2.5" height="22" rx="1" fill="#FFFFFF" />
      <rect x="23" y="43" width="18" height="3" rx="1.5" fill="#EAB308" />
      <path d="M18 26H46" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      {/* Left Scale Pan */}
      <path d="M20 26L16 35H24L20 26Z" stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M15 35C15 37.5 25 37.5 25 35" stroke="#EAB308" strokeWidth="1.75" strokeLinecap="round" />
      {/* Right Scale Pan */}
      <path d="M44 26L40 35H48L44 26Z" stroke="#FFFFFF" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M39 35C39 37.5 49 37.5 49 35" stroke="#EAB308" strokeWidth="1.75" strokeLinecap="round" />
      {/* Base Ribbon */}
      <rect x="20" y="48" width="24" height="3" rx="1.5" fill="#B91C1C" />
    </svg>
  );
}
