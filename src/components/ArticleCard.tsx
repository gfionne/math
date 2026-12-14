import React, {useEffect, useState} from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  FileText,
  Lock,
  MonitorPlay,
  Table2,
  Video,
} from 'lucide-react';
import {JournalPost} from '../types/journal';
import {resolvePostCoverImageUrl} from '../data/postDefaultCovers';
import {inferEmbedProvider} from '../services/sheetsDb';
import {
  formatPostReadTimeLabel,
  isEmbeddedReaderDocumentUrl,
  PDF_READ_METRICS_UPDATED_EVENT,
} from '../utils/ebookToc';
import {
  extractGoogleDriveFileId,
  formatCategoryDisplay,
  getCategoryAccent,
  getDriveThumbnailFallbackUrl,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';

interface ArticleCardProps {
  post: JournalPost;
  onSelect: (post: JournalPost) => void;
  onOpenEbook?: (post: JournalPost) => void;
  isLocked?: boolean;
  lockAudienceLabel?: string;
  spotlightMode?: boolean;
  isDarkTemplate?: boolean;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  post,
  onSelect,
  onOpenEbook,
  isLocked = false,
  lockAudienceLabel,
  spotlightMode = false,
  isDarkTemplate = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [triedThumbnail, setTriedThumbnail] = useState(false);
  const [, setPdfMetricsVersion] = useState(0);

  useEffect(() => {
    const handleMetricsUpdate = () => setPdfMetricsVersion((v) => v + 1);
    window.addEventListener(PDF_READ_METRICS_UPDATED_EVENT, handleMetricsUpdate);
    return () => {
      window.removeEventListener(
        PDF_READ_METRICS_UPDATED_EVENT,
        handleMetricsUpdate,
      );
    };
  }, []);

  const resolvedCover = resolvePostCoverImageUrl(post);
  const driveId = extractGoogleDriveFileId(resolvedCover);
  const normalizedCover = normalizeDriveImageUrl(resolvedCover);
  const currentImgSrc =
    triedThumbnail && driveId
      ? getDriveThumbnailFallbackUrl(driveId)
      : normalizedCover;

  const embedMeta = post.embedUrl ? inferEmbedProvider(post.embedUrl) : null;
  const isEbookAttachment = Boolean(
    !isLocked &&
      post.embedUrl &&
      onOpenEbook &&
      isEmbeddedReaderDocumentUrl(post.embedUrl),
  );
  const readLabel = formatPostReadTimeLabel(post);
  const hasCover = Boolean(!isLocked && normalizedCover && !imgFailed);
  const accent = getCategoryAccent(post.category);

  const renderEmbedIcon = () => {
    if (!embedMeta) return <FileText className="w-4 h-4 text-[var(--site-primary-text)]" />;
    if (embedMeta.provider === '站內互動網頁') {
      return <MonitorPlay className="w-4 h-4 text-[var(--site-primary-text)]" />;
    }
    if (embedMeta.provider === 'Google Meet') {
      return <Video className="w-4 h-4 text-[var(--site-primary-text)]" />;
    }
    if (embedMeta.provider === 'Google Sheets') {
      return <Table2 className="w-4 h-4 text-[var(--site-primary-text)]" />;
    }
    return <FileText className="w-4 h-4 text-[var(--site-primary-text)]" />;
  };

  return (
    <article
      onClick={() => onSelect(post)}
      style={{
        borderRadius: 'var(--site-card-radius)',
        boxShadow: 'var(--site-card-shadow)',
      }}
      className={`group h-full cursor-pointer bg-[var(--site-surface)] overflow-hidden flex flex-col transition-all duration-200 ease-out hover:-translate-y-1 active:translate-y-0 active:scale-[0.99] ${
        spotlightMode
          ? 'border-2 border-[var(--site-primary-border)] hover:border-[var(--site-primary)]'
          : 'border-2 border-[var(--site-card-border)] hover:border-[var(--site-primary)]'
      }`}
    >
      {/* Top Category / Soft Curatorial Accent Rule */}
      <div
        style={{height: 'var(--site-card-accent-h, 6px)'}}
        className={`w-full shrink-0 transition-all duration-200 ${
          spotlightMode
            ? 'bg-gradient-to-r from-[var(--site-primary)] via-[#7E9FD9] to-[#D4A373]'
            : isDarkTemplate
              ? 'bg-[var(--site-primary)]'
              : accent.barClass
        }`}
      />

      {/* Clear Image OR Attachment Slot */}
      {isLocked ? (
        <div className="w-full shrink-0 bg-[var(--site-surface-alt)] border-b border-[var(--site-border)] px-5 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[var(--site-surface)] border border-amber-400/50 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-amber-600 font-semibold">
              {lockAudienceLabel || '已鎖定 · 限登入教師觀看'}
            </div>
            <div className="text-sm font-semibold text-[var(--site-ink)] truncate mt-0.5">
              {lockAudienceLabel
                ? '請登入 @hmes.tp.edu.tw 西門教師帳號觀看'
                : '請登入 Google 教師帳號觀看'}
            </div>
          </div>
        </div>
      ) : hasCover ? (
        <div className="relative aspect-[16/9] w-full bg-[var(--site-surface-alt)] overflow-hidden border-b border-[var(--site-border)] shrink-0">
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
            alt={post.title}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => {
              if (driveId && !triedThumbnail) {
                setTriedThumbnail(true);
              } else {
                setImgFailed(true);
              }
            }}
            className="relative z-10 w-full h-full object-contain object-center transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </div>
      ) : post.embedUrl && embedMeta ? (
        <div
          onClick={(e) => {
            if (isEbookAttachment && onOpenEbook) {
              e.stopPropagation();
              onOpenEbook(post);
            }
          }}
          className="w-full shrink-0 bg-[var(--site-surface-alt)] border-b border-[var(--site-border)] px-5 py-4 flex items-center gap-3 group-hover:bg-[var(--site-surface-hover)] transition-colors"
        >
          <div className="w-10 h-10 rounded-lg bg-[var(--site-surface)] border border-[var(--site-border)] group-hover:border-[var(--site-primary-border)] flex items-center justify-center shrink-0 transition-colors">
            {isEbookAttachment ? (
              <BookOpen className="w-4 h-4 text-[var(--site-primary-text)]" />
            ) : (
              renderEmbedIcon()
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--site-ink-muted)]">
              {isEbookAttachment ? `${embedMeta.provider} · 電子書` : embedMeta.provider}
            </div>
            <div className="text-sm font-semibold text-[var(--site-ink)] group-hover:text-[var(--site-primary-text)] truncate mt-0.5 transition-colors">
              {post.embedLabel || (isEbookAttachment ? '點擊開啟電子書閱讀' : '檢視雲端教案與附件')}
            </div>
          </div>
          {isEbookAttachment ? (
            <BookOpen className="w-4 h-4 text-[var(--site-primary-text)] shrink-0" />
          ) : (
            <ExternalLink className="w-4 h-4 text-[var(--site-ink-muted)] group-hover:text-[var(--site-primary-text)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0 transition-all" />
          )}
        </div>
      ) : null}

      {/* Card Body: Sharp Category Kicker + Crisp Headline + High-Legibility Excerpt */}
      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2.5">
          {/* Unboxed High-Contrast Category & Metadata Row */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pb-2 border-b border-[var(--site-divider)] text-[13px] sm:text-xs min-w-0">
            <span
              className={`font-bold tracking-wide truncate min-w-0 ${
                isDarkTemplate ? 'text-[var(--site-primary-text)]' : accent.textClass
              }`}
            >
              {formatCategoryDisplay(post.category)}
            </span>
            <div className="flex items-center gap-1.5 text-[var(--site-ink-muted)] font-mono-tabular whitespace-nowrap shrink-0">
              {isLocked && (
                <>
                  <span className="font-sans font-semibold text-amber-600 inline-flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    <span>已鎖定</span>
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {post.isFeatured && (
                <>
                  <span className="font-sans font-semibold text-[var(--site-primary-text)]">精選</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {post.status === 'Draft' && (
                <>
                  <span className="font-sans font-semibold text-amber-600">草稿</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{post.academicYear}</span>
              {!isLocked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{readLabel}</span>
                </>
              )}
            </div>
          </div>

          <h3
            className={`font-editorial font-bold text-[var(--site-ink)] leading-[1.35] text-balance line-clamp-2 ${
              spotlightMode ? 'text-[22px] sm:text-xl' : 'text-[22px] sm:text-[19px]'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(post);
              }}
              className="text-left group-hover:text-[var(--site-primary-text)] transition-colors focus-visible:outline-none focus-visible:underline"
            >
              {post.title}
            </button>
          </h3>

          <p
            className={`text-[16px] sm:text-sm text-[var(--site-ink-secondary)] leading-[1.65] ${
              hasCover ? 'line-clamp-3' : 'line-clamp-5'
            }`}
          >
            {isLocked
              ? lockAudienceLabel
                ? '此內容屬於西門國小「領域社群」專區，請登入 @hmes.tp.edu.tw 西門教師 Google 帳號後即可檢視完整內文與雲端資源。'
                : '此內容已鎖定，請登入教師 Google 帳號後即可檢視完整內文與雲端資源。'
              : post.summary || '點擊「閱讀全文」檢視完整教案與社群會議紀錄。'}
          </p>
        </div>

        <div className="pt-3.5 border-t border-[var(--site-border)] flex items-center justify-between gap-2 text-[13px] sm:text-xs">
          <div className="text-[var(--site-ink-muted)] truncate min-w-0">
            <span className="font-medium text-[var(--site-ink-secondary)]">{post.author}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono-tabular">{post.publishedAt}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isEbookAttachment && onOpenEbook && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenEbook(post);
                }}
                className="px-2.5 py-1 rounded-md font-semibold bg-[var(--site-primary)] text-[var(--site-primary-contrast)] hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1 whitespace-nowrap transition-colors shadow-2xs"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>電子書</span>
              </button>
            )}
            <span
              className={`font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all duration-200 ${
                spotlightMode
                  ? 'px-3 py-1 rounded-lg bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] group-hover:border-[var(--site-primary)]'
                  : 'text-[var(--site-primary-text)] px-2 py-1 -mr-2 rounded-md group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)]'
              }`}
            >
              {isLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>請登入觀看</span>
                </>
              ) : (
                <>
                  <span>{spotlightMode ? '閱讀本期焦點' : '閱讀全文'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </>
              )}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
};
