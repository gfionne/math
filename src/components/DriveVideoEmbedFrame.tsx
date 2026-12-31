import React, {useLayoutEffect, useRef, useState} from 'react';

interface DriveVideoEmbedFrameProps {
  src: string;
  title: string;
  loading?: 'lazy' | 'eager';
  onLoad?: () => void;
  style?: React.CSSProperties;
  className?: string;
  desktopWidth?: number;
  minScaleBreakpoint?: number;
}

/**
 * Renders a Google Drive `/preview` video iframe inside a desktop-width layout
 * viewport (default 760px) and proportionally scales it down on narrow mobile
 * screens so Google Drive uses its slim desktop control bar instead of huge
 * floating mobile HUD pills that obscure the bottom half of the video.
 */
export const DriveVideoEmbedFrame: React.FC<DriveVideoEmbedFrameProps> = ({
  src,
  title,
  loading = 'lazy',
  onLoad,
  style,
  className = 'w-full h-full',
  desktopWidth = 760,
  minScaleBreakpoint = 680,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{width: number; height: number}>({
    width: 0,
    height: 0,
  });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((prev) =>
          Math.abs(prev.width - rect.width) < 0.5 &&
          Math.abs(prev.height - rect.height) < 0.5
            ? prev
            : {width: rect.width, height: rect.height},
        );
      }
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const shouldScale =
    size.width > 40 &&
    size.height > 40 &&
    size.width < minScaleBreakpoint &&
    desktopWidth > size.width;
  const scale = shouldScale ? size.width / desktopWidth : 1;
  const scaledHeight = shouldScale ? Math.ceil(size.height / scale) : 0;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden bg-black ${className}`}
    >
      <iframe
        src={src}
        title={title}
        loading={loading}
        onLoad={onLoad}
        allow="autoplay; fullscreen"
        allowFullScreen
        style={
          shouldScale
            ? {
                ...style,
                width: `${desktopWidth}px`,
                height: `${scaledHeight}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                border: 0,
                display: 'block',
                backgroundColor: '#000',
              }
            : {
                ...style,
                width: '100%',
                height: '100%',
                border: 0,
                display: 'block',
                backgroundColor: '#000',
              }
        }
      />
    </div>
  );
};
