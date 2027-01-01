import React, {useEffect, useState} from 'react';
import {ArrowUpRight, BookOpen, Edit3, Lock, Presentation} from 'lucide-react';
import {JournalPost} from '../types/journal';
import {resolvePostCoverImageUrl} from '../data/postDefaultCovers';
import {
  formatPostReadTimeLabel,
  isEmbeddedReaderDocumentUrl,
  PDF_READ_METRICS_UPDATED_EVENT,
} from '../utils/ebookToc';
import {
  formatCategoryDisplay,
  getCategoryAccent,
} from '../utils/postFormatting';
import {buildPostFallbackCover, CoverImageFrame} from './CoverImageFrame';

interface ArticleCardProps {
  post: JournalPost;
  onSelect: (post: JournalPost) => void;
  onOpenEbook?: (post: JournalPost) => void;
  hasStaticDeck?: boolean;
  hasPublicStaticDeck?: boolean;
  onOpenPresentation?: (post: JournalPost) => void;
  canEdit?: boolean;
  onEdit?: (post: JournalPost) => void;
  isLocked?: boolean;
  lockAudienceLabel?: string;
  spotlightMode?: boolean;
  isDarkTemplate?: boolean;
}

export const ArticleCard: React.FC<ArticleCardProps> = ({
  post,
  onSelect,
  onOpenEbook,
  hasStaticDeck = false,
  hasPublicStaticDeck = false,
  onOpenPresentation,
  canEdit = false,
  onEdit,
  isLocked = false,
  lockAudienceLabel,
  spotlightMode = false,
  isDarkTemplate = false,
}) => {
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
  const isEbookAttachment = Boolean(
    !isLocked &&
      post.embedUrl &&
      onOpenEbook &&
      isEmbeddedReaderDocumentUrl(post.embedUrl),
  );
  const readLabel = formatPostReadTimeLabel(post);
  const accent = getCategoryAccent(post.category);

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

      {/* Clear Image OR Abstract Cover with Title */}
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
      ) : (
        <CoverImageFrame
          src={resolvedCover}
          alt={post.title}
          variant="card"
          hoverZoom
          fallbackCover={buildPostFallbackCover(post)}
        />
      )}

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
            className={`text-[16px] sm:text-sm text-[var(--site-ink-secondary)] leading-[1.65] whitespace-pre-line ${
              !isLocked ? 'line-clamp-3' : 'line-clamp-4'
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
          <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(post);
                }}
                title="修改此篇文章"
                aria-label={`修改 ${post.title}`}
                className="px-2.5 py-1 rounded-md text-xs font-semibold text-[var(--site-primary-text)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] hover:bg-[var(--site-primary)] hover:text-[var(--site-primary-contrast)] hover:border-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>修改</span>
              </button>
            )}
            {onOpenPresentation &&
              ((!isLocked && hasStaticDeck) || hasPublicStaticDeck) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenPresentation(post);
                  }}
                  title={
                    hasPublicStaticDeck
                      ? '本篇簡報已開放前台演講（不需登入即可單獨投影報告）'
                      : '單獨放大此篇簡報，以靜態模式現場報告'
                  }
                  className="px-2.5 py-1 rounded-md font-semibold bg-[#3E6B5C] text-white hover:bg-[#2F574A] inline-flex items-center gap-1 whitespace-nowrap transition-colors shadow-2xs"
                >
                  <Presentation className="w-3.5 h-3.5 shrink-0" />
                  <span>{isLocked && hasPublicStaticDeck ? '簡報演講' : '簡報模式'}</span>
                </button>
              )}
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
