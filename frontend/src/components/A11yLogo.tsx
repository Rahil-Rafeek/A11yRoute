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
      {/* Charcoal housing framed in solid Signal Yellow */}
      <rect width="40" height="40" fill="#121215" />
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        stroke="#FACC15"
        strokeWidth="2"
      />

      {/* Optical aperture rings */}
      <circle cx="24.5" cy="20" r="10" stroke="#FACC15" strokeWidth="1.5" />
      <circle
        cx="24.5"
        cy="20"
        r="5.5"
        stroke="#A1A1AA"
        strokeWidth="1.2"
        strokeDasharray="2.5 2.5"
      />

      {/* 3 sharp orthogonal adaptive traces */}
      <path
        d="M7 12H13L18.5 17.5M7 20H17.5M7 28H13L18.5 22.5"
        stroke="#FAFAFA"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
      <rect x="5.5" y="10.5" width="3" height="3" fill="#FACC15" />
      <rect x="5.5" y="18.5" width="3" height="3" fill="#FACC15" />
      <rect x="5.5" y="26.5" width="3" height="3" fill="#FACC15" />

      {/* Alert Red focal node */}
      <rect x="22.5" y="18" width="4" height="4" fill="#EF4444" />
    </svg>
  );
};
