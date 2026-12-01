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
      <defs>
        <linearGradient
          id="a11yroute-iris-grad"
          x1="4"
          y1="4"
          x2="36"
          y2="36"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#06B6D4" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
        <radialGradient id="a11yroute-core-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#06B6D4" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="10"
        fill="#070D19"
        stroke="url(#a11yroute-iris-grad)"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <circle cx="24" cy="20" r="13" fill="url(#a11yroute-core-glow)" />

      {/* Optical iris arc */}
      <path
        d="M24 8.5A11.5 11.5 0 1 1 12.5 20"
        stroke="url(#a11yroute-iris-grad)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M17.5 11.8A9 9 0 0 1 31.5 14.5"
        stroke="#22D3EE"
        strokeWidth="1.3"
        strokeOpacity="0.55"
        strokeLinecap="round"
      />

      {/* 3 branching neural pathways converging into adaptive core */}
      <path
        d="M7.5 11.5H13.5L19.5 18.2M7.5 20H19M7.5 28.5H13.5L19.5 21.8"
        stroke="url(#a11yroute-iris-grad)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="7.5" cy="11.5" r="2.1" fill="#06B6D4" />
      <circle cx="7.5" cy="20" r="2.1" fill="#22D3EE" />
      <circle cx="7.5" cy="28.5" r="2.1" fill="#10B981" />

      {/* Central adaptive optical core */}
      <circle
        cx="24"
        cy="20"
        r="4.8"
        fill="#0A1324"
        stroke="url(#a11yroute-iris-grad)"
        strokeWidth="1.9"
      />
      <circle cx="24" cy="20" r="2.1" fill="#10B981" />
    </svg>
  );
};
