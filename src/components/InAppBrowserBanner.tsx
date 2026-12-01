import React, {useMemo, useState} from 'react';
import {Check, Copy, ExternalLink} from 'lucide-react';
import {copyCurrentPageUrl, detectInAppBrowser} from '../utils/inAppBrowser';

interface InAppBrowserBannerProps {
  showCheckinDeskTip?: boolean;
  className?: string;
}

export const InAppBrowserBanner: React.FC<InAppBrowserBannerProps> = ({
  showCheckinDeskTip = false,
  className = '',
}) => {
  const info = useMemo(() => detectInAppBrowser(), []);
  const [copied, setCopied] = useState(false);

  if (!info.isInApp) return null;

  const handleCopy = async () => {
    const ok = await copyCurrentPageUrl();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  return (
    <div
      role="status"
      className={`p-3.5 sm:p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2.5 text-left ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <ExternalLink className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-1 leading-relaxed">
          <div className="font-bold text-stone-950">
            偵測到您正在使用 {info.appName} 內建瀏覽器（Google 登入常會被阻擋）
          </div>
          <p className="text-amber-900">
            請點擊畫面右上或右下角「<strong>⋯</strong>」／分享圖示，選擇「
            <strong>
              {info.isIos
                ? '在 Safari 或預設瀏覽器開啟'
                : '以預設瀏覽器（Chrome）開啟'}
            </strong>
            」後再進行 Google 登入。
            {showCheckinDeskTip &&
              ' 若現場仍無法登入或未帶手機，請直接洽會議主辦教師使用現場平板為您代簽出席。'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-6">
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1.5 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-700" />
              <span>已複製網址，請貼到 Safari / Chrome 開啟</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>複製本頁網址（改用瀏覽器開啟）</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
