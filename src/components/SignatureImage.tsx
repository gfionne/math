import React, {useEffect, useState} from 'react';
import {fetchDriveFileAsDataUrl} from '../services/driveUpload';
import {getAccessToken} from '../services/googleAuth';
import {extractDriveFileIdFromSignatureUrl} from '../services/meetingCheckinDb';
import {resolveSheetSignaturesMap} from '../services/signatureStorage';

interface SignatureImageProps {
  src: string;
  alt: string;
  className?: string;
  resolvedSrc?: string;
}

/**
 * 統一簽名預覽元件：支援內嵌 Base64、Google 雲端硬碟公開圖檔（含授權/縮圖備援）、
 * 以及 `sheet://` Google Sheet 簽名圖檔分頁索引解析。
 */
export const SignatureImage: React.FC<SignatureImageProps> = ({
  src,
  alt,
  className = '',
  resolvedSrc,
}) => {
  const isSheetRef = Boolean(src && src.startsWith('sheet://'));
  const [displaySrc, setDisplaySrc] = useState<string>(() => {
    if (resolvedSrc) return resolvedSrc;
    if (!isSheetRef) return src;
    return '';
  });
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadFailed(false);

    if (resolvedSrc) {
      setDisplaySrc(resolvedSrc);
      return () => {
        active = false;
      };
    }

    if (!src) {
      setDisplaySrc('');
      return () => {
        active = false;
      };
    }

    if (!src.startsWith('sheet://')) {
      setDisplaySrc(src);
      return () => {
        active = false;
      };
    }

    setDisplaySrc('');
    void resolveSheetSignaturesMap([src], getAccessToken()).then((map) => {
      if (!active) return;
      if (map[src]) {
        setDisplaySrc(map[src]);
      } else {
        setLoadFailed(true);
      }
    });

    return () => {
      active = false;
    };
  }, [src, resolvedSrc]);

  const handleImgError = () => {
    const driveId = extractDriveFileIdFromSignatureUrl(displaySrc || src);
    if (driveId && !displaySrc.startsWith('data:')) {
      void fetchDriveFileAsDataUrl(driveId, getAccessToken()).then((dataUrl) => {
        if (dataUrl) {
          setDisplaySrc(dataUrl);
          setLoadFailed(false);
        } else {
          setLoadFailed(true);
        }
      });
      return;
    }
    setLoadFailed(true);
  };

  if (loadFailed) {
    return (
      <span className="inline-block text-[11px] text-stone-500">
        {isSheetRef ? '（已存於 Google Sheet 分頁）' : '（簽名圖檔無法顯示）'}
      </span>
    );
  }

  if (!displaySrc) {
    return (
      <span className="inline-block text-[11px] text-stone-400">
        讀取簽名中...
      </span>
    );
  }

  return (
    <img
      src={displaySrc}
      alt={alt}
      className={className}
      onError={handleImgError}
    />
  );
};
