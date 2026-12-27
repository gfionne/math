import React from 'react';

interface PesMathBrandMarkProps {
  className?: string;
}

/**
 * 雙圓環 Sigma 網站標誌（與瀏覽器書籤／動態 Favicon 視覺一致），
 * 預設跟隨全站主題主色 (`var(--site-primary, #1E3A8A)`)。
 */
export const PesMathBrandMark: React.FC<PesMathBrandMarkProps> = ({
  className = 'w-7 h-7 sm:w-8 sm:h-8',
}) => {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`text-[var(--site-primary,#1E3A8A)] shrink-0 ${className}`}
    >
      <circle cx="32" cy="32" r="30" fill="currentColor" />
      <circle
        cx="32"
        cy="32"
        r="24.5"
        stroke="#FFFFFF"
        strokeWidth="3.2"
      />
      <path
        d="M42.5 18.5H21.5L32.2 32L21.5 45.5H42.5"
        stroke="#FFFFFF"
        strokeWidth="4.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M42.5 18.5V22.5M42.5 45.5V41.5"
        stroke="#FFFFFF"
        strokeWidth="4"
        strokeLinecap="square"
      />
    </svg>
  );
};
