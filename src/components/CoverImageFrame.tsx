import React, {useEffect, useState} from 'react';
import {
  extractGoogleDriveFileId,
  getDriveThumbnailFallbackUrl,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';

interface CoverImageFrameProps {
  src?: string;
  alt: string;
  variant?: 'card' | 'detail';
  hoverZoom?: boolean;
  className?: string;
}

export const CoverImageFrame: React.FC<CoverImageFrameProps> = ({
  src,
  alt,
  variant = 'card',
  hoverZoom = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [triedThumbnail, setTriedThumbnail] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setTriedThumbnail(false);
  }, [src]);

  const driveId = extractGoogleDriveFileId(src);
  const normalizedCover = normalizeDriveImageUrl(src);
  if (!normalizedCover || imgFailed) {
    return null;
  }

  const currentImgSrc =
    triedThumbnail && driveId
      ? getDriveThumbnailFallbackUrl(driveId)
      : normalizedCover;

  const containerClass =
    variant === 'detail'
      ? `aspect-[16/9] w-full bg-stone-100 overflow-hidden rounded-xl border border-stone-200 shrink-0 ${className}`
      : `aspect-[16/9] w-full bg-stone-100 overflow-hidden border-b border-stone-200 shrink-0 ${className}`;

  return (
    <div className={containerClass}>
      <img
        src={currentImgSrc}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => {
          if (driveId && !triedThumbnail) {
            setTriedThumbnail(true);
          } else {
            setImgFailed(true);
          }
        }}
        className={`w-full h-full object-cover object-top ${
          hoverZoom
            ? 'transition-transform duration-300 group-hover:scale-[1.04]'
            : ''
        }`}
      />
    </div>
  );
};
