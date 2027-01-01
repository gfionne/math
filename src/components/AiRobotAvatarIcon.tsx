import React from 'react';

export const AiRobotAvatarIcon: React.FC<{className?: string}> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M14 3.5V6.5"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <circle cx="14" cy="3" r="1.6" fill="currentColor" />
    <rect
      x="5"
      y="7"
      width="18"
      height="15"
      rx="5"
      stroke="currentColor"
      strokeWidth="2.1"
    />
    <path
      d="M3 13V16"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path
      d="M25 13V16"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <circle cx="10.5" cy="13.2" r="1.5" fill="currentColor" />
    <circle cx="17.5" cy="13.2" r="1.5" fill="currentColor" />
    <path
      d="M10.5 17.3C11.4 18.3 12.6 18.7 14 18.7C15.4 18.7 16.6 18.3 17.5 17.3"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </svg>
);
