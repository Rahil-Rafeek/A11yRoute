import React from "react";

interface A11yLogoProps {
  className?: string;
}

export const A11yLogo: React.FC<A11yLogoProps> = ({ className = "h-9 w-9" }) => {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Elevated Charcoal housing with subtle spatial border */}
      <rect width="40" height="40" rx="10" fill="#11131A" />
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="9.25"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />

      {/* Optical aperture rings */}
      <circle cx="24.5" cy="20" r="9.5" stroke="#10B981" strokeWidth="1.6" />
      <circle
        cx="24.5"
        cy="20"
        r="5.5"
        stroke="#94A3B8"
        strokeWidth="1.2"
        strokeDasharray="2.5 2.5"
      />

      {/* Adaptive multi-path traces */}
      <path
        d="M7.5 12H13L18.5 17.5M7.5 20H17.5M7.5 28H13L18.5 22.5"
        stroke="#F8FAFC"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="7.5" cy="12" r="1.75" fill="#10B981" />
      <circle cx="7.5" cy="20" r="1.75" fill="#F59E0B" />
      <circle cx="7.5" cy="28" r="1.75" fill="#F43F5E" />

      {/* Coral Red focal sensor */}
      <circle cx="24.5" cy="20" r="2.25" fill="#F43F5E" />
    </svg>
  );
};
