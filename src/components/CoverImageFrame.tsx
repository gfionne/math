import React, {useEffect, useState} from 'react';
import {
  extractGoogleDriveFileId,
  getDriveThumbnailFallbackUrl,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';

export interface ResourceCoverTheme {
  id: string;
  gradientClass: string;
  topBarGradient: string;
  kickerColor: string;
  subtitleColor: string;
  strokeColor: string;
  motif: 'compass' | 'cube' | 'grid' | 'bars' | 'prism';
  isLight?: boolean;
}

const RESOURCE_COLOR_THEMES: ResourceCoverTheme[] = [
  {
    id: 'terracotta',
    gradientClass: 'bg-gradient-to-br from-[#8A2D15] via-[#6B1F0E] to-[#380E06]',
    topBarGradient: 'bg-gradient-to-r from-[#FDBA74] via-[#F97316] to-[#EA580C]',
    kickerColor: 'text-[#FED7AA]',
    subtitleColor: 'text-[#FFEDD5]',
    strokeColor: '#FDBA74',
    motif: 'cube',
  },
  {
    id: 'emerald',
    gradientClass: 'bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#022C22]',
    topBarGradient: 'bg-gradient-to-r from-[#FBBF24] via-[#34D399] to-[#059669]',
    kickerColor: 'text-[#FDE68A]',
    subtitleColor: 'text-[#D1FAE5]',
    strokeColor: '#6EE7B7',
    motif: 'compass',
  },
  {
    id: 'sand',
    gradientClass: 'bg-gradient-to-br from-[#FBF6EC] via-[#F4EBD9] to-[#EADBC2]',
    topBarGradient: 'bg-gradient-to-r from-[#C2410C] via-[#D97706] to-[#0F766E]',
    kickerColor: 'text-[#9A3412]',
    subtitleColor: 'text-[#44403C]',
    strokeColor: '#0F766E',
    motif: 'grid',
    isLight: true,
  },
  {
    id: 'plum',
    gradientClass: 'bg-gradient-to-br from-[#4C1D95] via-[#3B1578] to-[#1E0B3D]',
    topBarGradient: 'bg-gradient-to-r from-[#F472B6] via-[#A78BFA] to-[#6D28D9]',
    kickerColor: 'text-[#DDD6FE]',
    subtitleColor: 'text-[#EDE9FE]',
    strokeColor: '#C4B5FD',
    motif: 'prism',
  },
  {
    id: 'ochre',
    gradientClass: 'bg-gradient-to-br from-[#78350F] via-[#5C280B] to-[#2F1304]',
    topBarGradient: 'bg-gradient-to-r from-[#FDE047] via-[#F59E0B] to-[#B45309]',
    kickerColor: 'text-[#FDE68A]',
    subtitleColor: 'text-[#FEF3C7]',
    strokeColor: '#FCD34D',
    motif: 'bars',
  },
  {
    id: 'sagePaper',
    gradientClass: 'bg-gradient-to-br from-[#F3F8F5] via-[#E6F0EB] to-[#D6E6DD]',
    topBarGradient: 'bg-gradient-to-r from-[#0F766E] via-[#059669] to-[#D97706]',
    kickerColor: 'text-[#065F46]',
    subtitleColor: 'text-[#374151]',
    strokeColor: '#0F766E',
    motif: 'compass',
    isLight: true,
  },
];

export function resolveResourceCoverTheme(resource: {
  id: string;
  resourceType?: string;
  title?: string;
}): ResourceCoverTheme {
  const id = resource.id || '';
  const title = resource.title || '';
  if (
    id === 'res-steam-science-programming-2026' ||
    (title.includes('科學實驗') && title.includes('程式設計'))
  ) {
    return RESOURCE_COLOR_THEMES[2]; // warm ivory sand
  }
  if (id === 'res-aigc-to-xr-steam-2026' || title.includes('點亮課堂的跨域魔法')) {
    return RESOURCE_COLOR_THEMES[0]; // terracotta
  }
  if (id === 'res-steam-teaching-methods-2026' || title.includes('STEAM教學方法')) {
    return RESOURCE_COLOR_THEMES[1]; // emerald
  }
  if (id === 'res-ximen-scratch-tool') {
    return RESOURCE_COLOR_THEMES[5]; // sagePaper
  }
  if (id === 'res-steam-math-ebook') {
    return RESOURCE_COLOR_THEMES[0]; // terracotta
  }
  if (id === 'res-constructed-response-math-ebook') {
    return RESOURCE_COLOR_THEMES[3]; // plum
  }
  if (id === 'res-fraction-division-worksheet') {
    return RESOURCE_COLOR_THEMES[4]; // ochre
  }
  if (id === 'res-ai-prompt-workshop-note') {
    return RESOURCE_COLOR_THEMES[3]; // plum
  }
  if (id === 'res-geogebra-elementary-collection') {
    return RESOURCE_COLOR_THEMES[5]; // sagePaper
  }
  if (id === 'res-low-grade-clock-boardgame') {
    return RESOURCE_COLOR_THEMES[4]; // ochre
  }
  if (id === 'res-junyi-elementary-diagnostics') {
    return RESOURCE_COLOR_THEMES[1]; // emerald
  }

  let hash = 0;
  const seed = `${id}:${resource.resourceType || ''}:${title}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return RESOURCE_COLOR_THEMES[hash % RESOURCE_COLOR_THEMES.length];
}

export function resolveResourceCoverSrc(resource: {
  coverImageUrl?: string;
  resourceUrl?: string;
}): string {
  return resource.coverImageUrl?.trim() || '';
}

export interface FallbackCoverSpec {
  title: string;
  kicker?: string;
  subtitle?: string;
  footerLeft?: string;
  footerRight?: string;
  theme: ResourceCoverTheme;
}

interface CoverImageFrameProps {
  src?: string;
  alt: string;
  variant?: 'card' | 'detail';
  hoverZoom?: boolean;
  className?: string;
  fallbackCover?: FallbackCoverSpec;
}

export const GeometricMotifSvg: React.FC<{
  motif: ResourceCoverTheme['motif'];
  strokeColor: string;
}> = ({motif, strokeColor}) => {
  if (motif === 'grid') {
    return (
      <svg
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        className="w-full h-full"
      >
        <path
          d="M20 60 H220 M20 120 H220 M20 180 H220 M60 20 V220 M120 20 V220 M180 20 V220"
          stroke={strokeColor}
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <polyline
          points="45,175 95,95 145,135 205,55"
          stroke={strokeColor}
          strokeOpacity="0.55"
          strokeWidth="2.2"
          fill="none"
        />
        <circle cx="95" cy="95" r="4.5" fill={strokeColor} fillOpacity="0.7" />
        <circle cx="145" cy="135" r="4.5" fill={strokeColor} fillOpacity="0.7" />
        <circle cx="205" cy="55" r="5" fill={strokeColor} fillOpacity="0.85" />
      </svg>
    );
  }
  if (motif === 'cube') {
    return (
      <svg
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        className="w-full h-full"
      >
        <polygon
          points="130,35 205,78 205,164 130,207 55,164 55,78"
          stroke={strokeColor}
          strokeOpacity="0.34"
          strokeWidth="1.8"
          fill={strokeColor}
          fillOpacity="0.06"
        />
        <polyline
          points="55,78 130,121 205,78"
          stroke={strokeColor}
          strokeOpacity="0.45"
          strokeWidth="1.6"
        />
        <line
          x1="130"
          y1="121"
          x2="130"
          y2="207"
          stroke={strokeColor}
          strokeOpacity="0.45"
          strokeWidth="1.6"
        />
        <circle cx="130" cy="121" r="4.5" fill={strokeColor} fillOpacity="0.75" />
      </svg>
    );
  }
  if (motif === 'bars') {
    return (
      <svg
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        className="w-full h-full"
      >
        <rect
          x="36"
          y="48"
          width="168"
          height="32"
          rx="4"
          stroke={strokeColor}
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <rect
          x="36"
          y="48"
          width="112"
          height="32"
          rx="4"
          fill={strokeColor}
          fillOpacity="0.16"
        />
        <rect
          x="36"
          y="98"
          width="168"
          height="32"
          rx="4"
          stroke={strokeColor}
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <rect
          x="36"
          y="98"
          width="74"
          height="32"
          rx="4"
          fill={strokeColor}
          fillOpacity="0.24"
        />
        <rect
          x="36"
          y="148"
          width="168"
          height="32"
          rx="4"
          stroke={strokeColor}
          strokeOpacity="0.3"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
      </svg>
    );
  }
  if (motif === 'prism') {
    return (
      <svg
        viewBox="0 0 240 240"
        fill="none"
        aria-hidden="true"
        className="w-full h-full"
      >
        <polygon
          points="125,36 208,184 42,184"
          stroke={strokeColor}
          strokeOpacity="0.38"
          strokeWidth="1.8"
          fill={strokeColor}
          fillOpacity="0.06"
        />
        <polygon
          points="125,78 175,168 75,168"
          stroke={strokeColor}
          strokeOpacity="0.45"
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />
        <circle cx="125" cy="36" r="4.5" fill={strokeColor} fillOpacity="0.8" />
        <circle cx="125" cy="136" r="4" fill={strokeColor} fillOpacity="0.6" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      aria-hidden="true"
      className="w-full h-full"
    >
      <circle
        cx="145"
        cy="115"
        r="82"
        stroke={strokeColor}
        strokeOpacity="0.24"
        strokeWidth="1.4"
        strokeDasharray="5 5"
      />
      <circle
        cx="145"
        cy="115"
        r="56"
        stroke={strokeColor}
        strokeOpacity="0.4"
        strokeWidth="1.8"
      />
      <circle
        cx="145"
        cy="115"
        r="28"
        fill={strokeColor}
        fillOpacity="0.12"
        stroke={strokeColor}
        strokeOpacity="0.5"
        strokeWidth="1.4"
      />
      <path
        d="M65 185 L145 55 L205 160 Z"
        stroke={strokeColor}
        strokeOpacity="0.28"
        strokeWidth="1.4"
      />
    </svg>
  );
};

const AbstractCoverArtwork: React.FC<{
  motif: ResourceCoverTheme['motif'];
  strokeColor: string;
  isLight?: boolean;
}> = ({motif, strokeColor, isLight = false}) => {
  const accentAlpha = isLight ? 0.14 : 0.18;
  const lineAlpha = isLight ? 0.42 : 0.48;
  const softLineAlpha = isLight ? 0.18 : 0.22;

  return (
    <svg
      viewBox="0 0 640 360"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="w-full h-full"
    >
      {/* Subtle architectural framing ticks */}
      <path
        d="M28 42 V28 H42 M598 28 H612 V42 M28 318 V332 H42 M598 332 H612 V318"
        stroke={strokeColor}
        strokeOpacity={softLineAlpha * 1.4}
        strokeWidth="1.5"
      />
      <circle
        cx="500"
        cy="120"
        r="190"
        fill={strokeColor}
        fillOpacity={accentAlpha * 0.45}
      />
      <circle
        cx="130"
        cy="290"
        r="140"
        fill={strokeColor}
        fillOpacity={accentAlpha * 0.35}
      />

      {motif === 'grid' && (
        <>
          <path
            d="M40 90 H600 M40 180 H600 M40 270 H600 M120 30 V330 M240 30 V330 M360 30 V330 M480 30 V330"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha}
            strokeWidth="1.1"
          />
          <path
            d="M70 285 C155 270 205 140 305 165 C405 190 455 75 565 88"
            stroke={strokeColor}
            strokeOpacity={lineAlpha * 1.35}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M70 285 L180 185 L315 225 L445 105 L565 88"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha * 1.3}
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <circle cx="180" cy="185" r="7" fill={strokeColor} fillOpacity="0.65" />
          <circle cx="305" cy="165" r="9" fill={strokeColor} fillOpacity="0.85" />
          <circle cx="445" cy="105" r="7" fill={strokeColor} fillOpacity="0.7" />
          <circle cx="565" cy="88" r="10" fill={strokeColor} fillOpacity="0.9" />
        </>
      )}

      {motif === 'cube' && (
        <>
          <line
            x1="40"
            y1="305"
            x2="600"
            y2="55"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha}
            strokeWidth="1.4"
            strokeDasharray="6 6"
          />
          <polygon
            points="320,46 432,110 432,238 320,302 208,238 208,110"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="2.4"
            fill={strokeColor}
            fillOpacity={accentAlpha * 0.7}
          />
          <polyline
            points="208,110 320,174 432,110"
            stroke={strokeColor}
            strokeOpacity={lineAlpha * 1.2}
            strokeWidth="2"
          />
          <line
            x1="320"
            y1="174"
            x2="320"
            y2="302"
            stroke={strokeColor}
            strokeOpacity={lineAlpha * 1.2}
            strokeWidth="2"
          />
          <polygon
            points="146,162 208,126 208,198 146,234"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha * 1.6}
            strokeWidth="1.5"
            fill={strokeColor}
            fillOpacity={accentAlpha * 0.6}
          />
          <polygon
            points="432,130 502,170 502,250 432,210"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha * 1.6}
            strokeWidth="1.5"
            fill={strokeColor}
            fillOpacity={accentAlpha * 0.8}
          />
          <circle cx="320" cy="174" r="7" fill={strokeColor} fillOpacity="0.9" />
          <circle cx="320" cy="46" r="5" fill={strokeColor} fillOpacity="0.7" />
        </>
      )}

      {motif === 'bars' && (
        <>
          <rect
            x="92"
            y="74"
            width="456"
            height="46"
            rx="10"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="1.8"
          />
          <rect
            x="92"
            y="74"
            width="290"
            height="46"
            rx="10"
            fill={strokeColor}
            fillOpacity={accentAlpha * 1.25}
          />
          <rect
            x="92"
            y="148"
            width="456"
            height="46"
            rx="10"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="1.8"
          />
          <rect
            x="92"
            y="148"
            width="184"
            height="46"
            rx="10"
            fill={strokeColor}
            fillOpacity={accentAlpha * 1.7}
          />
          <rect
            x="306"
            y="148"
            width="124"
            height="46"
            rx="10"
            fill={strokeColor}
            fillOpacity={accentAlpha * 0.9}
          />
          <rect
            x="92"
            y="222"
            width="456"
            height="46"
            rx="10"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha * 1.5}
            strokeWidth="1.8"
            strokeDasharray="7 5"
          />
          <circle cx="510" cy="97" r="7" fill={strokeColor} fillOpacity="0.75" />
          <circle cx="480" cy="171" r="7" fill={strokeColor} fillOpacity="0.75" />
          <circle cx="240" cy="245" r="7" fill={strokeColor} fillOpacity="0.65" />
        </>
      )}

      {motif === 'prism' && (
        <>
          <line
            x1="70"
            y1="210"
            x2="260"
            y2="165"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="2.2"
          />
          <path
            d="M365 145 L560 92 M378 175 L572 175 M368 205 L560 258"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <polygon
            points="320,48 452,282 188,282"
            stroke={strokeColor}
            strokeOpacity={lineAlpha * 1.15}
            strokeWidth="2.4"
            fill={strokeColor}
            fillOpacity={accentAlpha * 0.75}
          />
          <polygon
            points="320,104 402,250 238,250"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="1.6"
            strokeDasharray="6 5"
          />
          <circle cx="320" cy="48" r="7" fill={strokeColor} fillOpacity="0.88" />
          <circle cx="320" cy="186" r="6" fill={strokeColor} fillOpacity="0.72" />
        </>
      )}

      {motif === 'compass' && (
        <>
          <circle
            cx="330"
            cy="180"
            r="134"
            stroke={strokeColor}
            strokeOpacity={softLineAlpha * 1.4}
            strokeWidth="1.8"
            strokeDasharray="7 6"
          />
          <circle
            cx="330"
            cy="180"
            r="92"
            stroke={strokeColor}
            strokeOpacity={lineAlpha}
            strokeWidth="2.2"
          />
          <circle
            cx="330"
            cy="180"
            r="46"
            fill={strokeColor}
            fillOpacity={accentAlpha * 1.1}
            stroke={strokeColor}
            strokeOpacity={lineAlpha * 1.2}
            strokeWidth="1.8"
          />
          <path
            d="M170 288 L330 74 L486 264 Z"
            stroke={strokeColor}
            strokeOpacity={lineAlpha * 0.9}
            strokeWidth="1.8"
          />
          <circle cx="330" cy="74" r="6" fill={strokeColor} fillOpacity="0.85" />
          <circle cx="170" cy="288" r="6" fill={strokeColor} fillOpacity="0.75" />
          <circle cx="486" cy="264" r="6" fill={strokeColor} fillOpacity="0.75" />
        </>
      )}
    </svg>
  );
};

export const CoverImageFrame: React.FC<CoverImageFrameProps> = ({
  src,
  alt,
  variant = 'card',
  hoverZoom = false,
  className = '',
  fallbackCover,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [triedThumbnail, setTriedThumbnail] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setTriedThumbnail(false);
  }, [src]);

  const driveId = extractGoogleDriveFileId(src);
  const normalizedCover = normalizeDriveImageUrl(src);

  const containerClass =
    variant === 'detail'
      ? `relative aspect-[16/9] w-full bg-stone-100 overflow-hidden rounded-xl border border-stone-200 shrink-0 ${className}`
      : `relative max-md:aspect-[2/1] md:aspect-[16/9] w-full bg-stone-100 overflow-hidden border-b border-stone-200 shrink-0 ${className}`;

  if (!normalizedCover || imgFailed) {
    if (!fallbackCover) return null;
    const {theme} = fallbackCover;
    const isLight = Boolean(theme.isLight);
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${containerClass} ${theme.gradientClass} select-none`}
      >
        <div
          className={`absolute top-0 inset-x-0 h-1.5 z-20 ${theme.topBarGradient}`}
        />
        <div
          className={`absolute inset-0 pointer-events-none ${
            hoverZoom
              ? 'transition-transform duration-500 ease-out group-hover:scale-[1.04]'
              : ''
          }`}
        >
          <AbstractCoverArtwork
            motif={theme.motif}
            strokeColor={theme.strokeColor}
            isLight={isLight}
          />
        </div>
      </div>
    );
  }

  const isAlreadyThumbnail = Boolean(
    src && /drive\.google\.com\/thumbnail/i.test(src),
  );
  const currentImgSrc =
    triedThumbnail && driveId
      ? getDriveThumbnailFallbackUrl(driveId)
      : normalizedCover;

  return (
    <div className={containerClass}>
      <img
        src={currentImgSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-80 pointer-events-none select-none"
      />
      <img
        src={currentImgSrc}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => {
          if (driveId && !triedThumbnail && !isAlreadyThumbnail) {
            setTriedThumbnail(true);
          } else {
            setImgFailed(true);
          }
        }}
        className={`relative z-10 w-full h-full object-contain object-center ${
          hoverZoom
            ? 'transition-transform duration-300 group-hover:scale-[1.03]'
            : ''
        }`}
      />
    </div>
  );
};
