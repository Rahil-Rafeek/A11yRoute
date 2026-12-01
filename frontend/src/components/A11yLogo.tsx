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
      {/* Sharp architectural Deep Newsprint Ink housing */}
      <rect width="40" height="40" fill="#181816" />

      {/* Optical aperture rings */}
      <circle cx="24.5" cy="20" r="10.5" stroke="#F4F1EA" strokeWidth="1.5" />
      <circle
        cx="24.5"
        cy="20"
        r="6"
        stroke="#6B6860"
        strokeWidth="1.2"
        strokeDasharray="2.5 2.5"
      />

      {/* 3 sharp orthogonal routing traces */}
      <path
        d="M7 12H13L18.5 17.5M7 20H17.5M7 28H13L18.5 22.5"
        stroke="#F4F1EA"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
      <rect x="5.5" y="10.5" width="3" height="3" fill="#F4F1EA" />
      <rect x="5.5" y="18.5" width="3" height="3" fill="#F4F1EA" />
      <rect x="5.5" y="26.5" width="3" height="3" fill="#F4F1EA" />

      {/* International Vermilion focal marker */}
      <rect x="22.5" y="18" width="4" height="4" fill="#D9381E" />
    </svg>
  );
};
