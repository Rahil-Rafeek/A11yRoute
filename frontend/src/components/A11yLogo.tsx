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
      {/* Braun / Dieter Rams-inspired Deep Carbon housing */}
      <rect x="0.5" y="0.5" width="39" height="39" rx="9" fill="#141413" />

      {/* Concentric precision camera iris ring */}
      <circle cx="24.5" cy="20" r="10.5" stroke="#F6F5F0" strokeWidth="1.6" />
      <circle
        cx="24.5"
        cy="20"
        r="6.2"
        stroke="#8A867E"
        strokeWidth="1.2"
        strokeDasharray="2.5 2.5"
      />

      {/* 3 precision routing nodes converging into optical aperture */}
      <path
        d="M7.5 12H13L18.5 17.5M7.5 20H17.5M7.5 28H13L18.5 22.5"
        stroke="#F6F5F0"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="7.5" cy="12" r="2" fill="#F6F5F0" />
      <circle cx="7.5" cy="20" r="2" fill="#F6F5F0" />
      <circle cx="7.5" cy="28" r="2" fill="#F6F5F0" />

      {/* Single Signal Vermilion focal dot */}
      <circle cx="24.5" cy="20" r="3.1" fill="#E84A27" />
    </svg>
  );
};
