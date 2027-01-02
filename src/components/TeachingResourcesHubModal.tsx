import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  List,
  ListPlus,
  Loader2,
  Lock,
  Mic,
  MonitorPlay,
  Plus,
  Presentation,
  QrCode,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatResourceGradeBand,
  RESOURCE_GRADE_BANDS,
  RESOURCE_SOURCE_ORIGINS,
  RESOURCE_TYPES,
  SUGGESTED_TOPIC_TAGS,
} from '../data/seedResources';
import {resolvePostCoverImageUrl} from '../data/postDefaultCovers';
import {
  DriveUploadResult,
  extractDriveFolderIdFromInput,
  readCustomResourcesDriveFolderId,
  uploadImageToGoogleDrive,
  writeCustomResourcesDriveFolderId,
} from '../services/driveUpload';
import {getAccessToken} from '../services/googleAuth';
import {
  JournalPost,
  ResourceGradeBand,
  ResourceSourceOrigin,
  ResourceType,
  SavedArticleDeck,
  TeachingResource,
} from '../types/journal';
import {
  cleanMarkdownPlainText,
  cleanRawImageUrlInput,
  extractGoogleDriveFileId,
  formatCategoryDisplay,
  getDriveThumbnailFallbackUrl,
  handleJournalImageError,
  normalizeDriveImageUrl,
  parseCategories,
} from '../utils/postFormatting';
import {
  buildResourceDirectoryOverview,
  doesChapterGradeMatchBand,
  enrichTeachingResourceMetadata,
  formatPostReadTimeLabel,
  formatResourceReadTimeLabel,
  hasBuiltInStaticToc,
  isEmbeddedReaderDocumentUrl,
  isPdfOrDriveFileUrl,
  isResourceEbookReadable,
  PDF_READ_METRICS_UPDATED_EVENT,
  resolveBookTocMeta,
  stripGeneratedEbookTocSection,
  upsertGeneratedEbookTocSection,
} from '../utils/ebookToc';
import {
  buildPostFallbackCover,
  CoverImageFrame,
  resolveResourceCoverSrc,
  resolveResourceCoverTheme,
} from './CoverImageFrame';
import {EbookViewerModal} from './EbookViewerModal';
import {
  doesTextMatchQuery,
  extractMatchSnippet,
  HighlightedText,
} from './HighlightedText';
import {VerticalCardStream} from './VerticalCardStream';
import {
  extractInlinePdfLinksFromLine,
  InlinePdfEmbed,
} from './InlinePdfEmbed';
import {generateResourceEbookPdf} from '../utils/resourcePdfEbook';
import {analyzePdfAndBuildResourceGuide} from '../utils/pdfGuideGenerator';
import {buildResourceDeckPost} from '../utils/publicDecks';

interface TeachingResourcesHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  resources: TeachingResource[];
  posts: JournalPost[];
  checkPostLocked: (post: JournalPost) => boolean;
  hasRemoteResourcesTab: boolean;
  spreadsheetId: string;
  isSyncing: boolean;
  syncError: string | null;
  isTeacherAdmin: boolean;
  hasAccessToken: boolean;
  defaultAuthorName?: string;
  onRefreshSync?: () => void;
  onRequestSheetsAuth: () => void;
  onSyncSeedToSheet: () => Promise<void>;
  onSaveResource: (
    resource: TeachingResource,
    isNew: boolean,
  ) => Promise<void>;
  onDeleteResource: (resource: TeachingResource) => void;
  onUploadResourceFile?: (
    file: File,
    categoryFolder?: string,
  ) => Promise<DriveUploadResult>;
  onSyncResourcesToMyDrive?: (targets: TeachingResource[]) => Promise<{
    syncedCount: number;
    folderName: string;
    folderWebViewLink: string;
    updatedResources: TeachingResource[];
    warning?: string;
  }>;
  onOpenPost: (post: JournalPost) => void;
  onOpenEmbedStage: (url: string, title: string) => void;
  onOpenShareQr: (url: string, title: string) => void;
  initialOpenResource?: TeachingResource | null;
  onConsumeInitialResource?: () => void;
  initialEditResource?: TeachingResource | null;
  onConsumeInitialEditResource?: () => void;
  onOpenAudioOrganizer?: () => void;
  onOpenDeckForResource?: (resource: TeachingResource) => void;
  savedDecksBySlug?: Record<string, SavedArticleDeck>;
  onOpenArticleStaticPresentation?: (post: JournalPost) => void;
  externalAudioDraft?: {
    nonce: number;
    title: string;
    summary: string;
    contentMarkdown: string;
    topicTags: string;
    resourceType?: ResourceType;
  } | null;
  customTopicTags?: string[];
  onSaveCustomTopicTags?: (
    nextTags: string[],
  ) => Promise<{success: boolean; message?: string} | void> | void;
  disableEscapeClose?: boolean;
}

type GradeFilter = '全部年段' | ResourceGradeBand;
type TypeFilter = '全部類型' | ResourceType | '期刊教學資源';

type UnifiedResourceEntry =
  | {
      kind: 'resource';
      key: string;
      sortPinned: boolean;
      sortDate: string;
      resource: TeachingResource;
    }
  | {
      kind: 'journal';
      key: string;
      sortPinned: boolean;
      sortDate: string;
      post: JournalPost;
    };

function isSafeExternalOrLocalUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isInternalInteractiveHtmlUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  return (
    trimmed.includes('ximen-scratch.html') ||
    trimmed.includes('class-403.html')
  );
}

function parseTopicTags(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,，、;；|/]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function isLikelyPdfOrDriveUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return (
    isPdfOrDriveFileUrl(trimmed) ||
    isEmbeddedReaderDocumentUrl(trimmed) ||
    /\.pdf(?:[?#].*)?$/i.test(trimmed) ||
    /docs\.google\.com\/(?:document|presentation|spreadsheets|forms)\//i.test(
      trimmed,
    )
  );
}

function isLikelyImageUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return (
    /\.(png|jpe?g|webp|gif|svg|bmp|avif)(?:[?#].*)?$/i.test(trimmed) ||
    /lh3\.googleusercontent\.com\/(?:u\/\d+\/)?d\//i.test(trimmed) ||
    /drive\.google\.com\/thumbnail\?/i.test(trimmed)
  );
}

/**
 * Pure-React safe inline Markdown formatter (images, bold, inline code, safe links / PDFs) without raw HTML injection.
 */
function renderSafeInline(
  text: string,
  highlightQuery?: string,
  onOpenLinkedPdf?: (url: string, title: string) => void,
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex =
    /(!\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <HighlightedText
          key={`t-${keyCounter++}`}
          text={text.slice(lastIndex, match.index)}
          query={highlightQuery}
        />,
      );
    }
    const token = match[0];
    if (token.startsWith('![')) {
      const imgMatch = token.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch && isSafeExternalOrLocalUrl(imgMatch[2])) {
        const altLabel = imgMatch[1].trim() || '教學附圖';
        const resolvedImgUrl = normalizeDriveImageUrl(imgMatch[2]);
        parts.push(
          <span
            key={`img-${keyCounter++}`}
            className="block my-2.5 rounded-xl border border-stone-200 bg-[#FBF9F5] p-2 overflow-hidden"
          >
            <a
              href={resolvedImgUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block"
              title={`點擊開啟原圖：${altLabel}`}
            >
              <img
                src={resolvedImgUrl}
                alt={altLabel}
                referrerPolicy="no-referrer"
                onError={(e) => handleJournalImageError(e.currentTarget)}
                className="max-h-[380px] w-auto max-w-full mx-auto rounded-lg object-contain"
              />
            </a>
            {imgMatch[1].trim() && (
              <span className="block mt-1.5 text-center text-[11px] text-stone-500">
                {imgMatch[1].trim()}
              </span>
            )}
          </span>,
        );
      } else {
        parts.push(
          <HighlightedText
            key={`imge-${keyCounter++}`}
            text={token}
            query={highlightQuery}
          />,
        );
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyCounter++}`} className="font-semibold text-stone-950">
          <HighlightedText text={token.slice(2, -2)} query={highlightQuery} />
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyCounter++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[#F7F4EE] border border-stone-200 font-mono-tabular text-[0.9em] text-[#1E3A8A]"
        >
          <HighlightedText text={token.slice(1, -1)} query={highlightQuery} />
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeExternalOrLocalUrl(linkMatch[2])) {
        const linkLabel = linkMatch[1].trim();
        const linkHref = linkMatch[2].trim();
        if (isLikelyPdfOrDriveUrl(linkHref) && onOpenLinkedPdf) {
          parts.push(
            <button
              key={`pdf-btn-${keyCounter++}`}
              type="button"
              onClick={() => onOpenLinkedPdf(linkHref, linkLabel)}
              className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-[#1E3A8A]/8 border border-[#1E3A8A]/25 text-[#1E3A8A] font-semibold hover:bg-[#1E3A8A] hover:text-white transition-colors align-baseline"
              title="點擊於站內 PDF／文件閱讀器開啟"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>
                <HighlightedText text={linkLabel} query={highlightQuery} />
              </span>
            </button>,
          );
        } else {
          parts.push(
            <a
              key={`a-${keyCounter++}`}
              href={linkHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1E3A8A] underline underline-offset-2 hover:text-[#172554]"
            >
              <HighlightedText text={linkLabel} query={highlightQuery} />
            </a>,
          );
        }
      } else {
        parts.push(
          <HighlightedText
            key={`l-${keyCounter++}`}
            text={token}
            query={highlightQuery}
          />,
        );
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(
      <HighlightedText
        key={`e-${keyCounter++}`}
        text={text.slice(lastIndex)}
        query={highlightQuery}
      />,
    );
  }
  return parts;
}

function SafeMarkdownNotes({
  content,
  highlightQuery,
  onOpenLinkedPdf,
}: {
  content: string;
  highlightQuery?: string;
  onOpenLinkedPdf?: (url: string, title: string) => void;
}) {
  const normalized = content
    .replace(/\r\n|\r|\u2028|\u2029/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote)>\s*<(?:p|div|li|blockquote)[^>]*>/gi, '\n\n')
    .replace(/<\/?(?:p|div)[^>]*>/gi, '');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: {ordered: boolean; items: string[]} | null = null;
  let keyIdx = 0;
  let pendingEmptyLines = 0;

  const flushSpacerIfNeeded = () => {
    if (pendingEmptyLines > 0 && blocks.length > 0) {
      blocks.push(
        <div
          key={`sp-${keyIdx++}`}
          aria-hidden="true"
          className={pendingEmptyLines >= 2 ? 'h-4' : 'h-2'}
        />,
      );
    }
    pendingEmptyLines = 0;
  };

  const renderStandaloneImageFigure = (
    rawUrl: string,
    altLabel: string,
  ) => {
    const resolvedSrc = normalizeDriveImageUrl(rawUrl);
    return (
      <figure
        key={`fig-${keyIdx++}`}
        className="my-3 rounded-xl border border-stone-200 bg-[#FBF9F5] p-2.5 overflow-hidden"
      >
        <a
          href={resolvedSrc}
          target="_blank"
          rel="noopener noreferrer"
          className="block group/img"
          title={`點擊另開原圖：${altLabel}`}
        >
          <img
            src={resolvedSrc}
            alt={altLabel}
            referrerPolicy="no-referrer"
            onError={(e) => handleJournalImageError(e.currentTarget)}
            className="max-h-[420px] w-auto max-w-full mx-auto rounded-lg object-contain transition-transform group-hover/img:scale-[1.01]"
          />
        </a>
        {altLabel && altLabel !== '教學附圖' && (
          <figcaption className="mt-2 text-center text-xs text-stone-600">
            <HighlightedText text={altLabel} query={highlightQuery} />
          </figcaption>
        )}
      </figure>
    );
  };

  const renderStandalonePdfCard = (rawUrl: string, titleLabel: string) => {
    return (
      <InlinePdfEmbed
        key={`pdf-embed-${keyIdx++}`}
        url={rawUrl}
        title={titleLabel}
        onOpenReader={onOpenLinkedPdf}
      />
    );
  };

  const flushList = () => {
    if (!listItems) return;
    flushSpacerIfNeeded();
    const Tag = listItems.ordered ? 'ol' : 'ul';
    const embeddedLinks: Array<{url: string; title: string}> = [];
    const seenUrls = new Set<string>();
    listItems.items.forEach((item) => {
      extractInlinePdfLinksFromLine(item).forEach((link) => {
        if (!seenUrls.has(link.url)) {
          seenUrls.add(link.url);
          embeddedLinks.push(link);
        }
      });
    });
    blocks.push(
      <Tag
        key={`list-${keyIdx++}`}
        className={`my-2.5 pl-5 space-y-1.5 text-sm sm:text-[15px] text-stone-700 leading-relaxed ${
          listItems.ordered ? 'list-decimal' : 'list-disc'
        }`}
      >
        {listItems.items.map((item, i) => (
          <li key={i}>{renderSafeInline(item, highlightQuery, onOpenLinkedPdf)}</li>
        ))}
      </Tag>,
    );
    embeddedLinks.forEach((link) => {
      blocks.push(renderStandalonePdfCard(link.url, link.title));
    });
    listItems = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      pendingEmptyLines += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      flushList();
      flushSpacerIfNeeded();
      blocks.push(
        <h4
          key={`h4-${keyIdx++}`}
          className="font-editorial text-base font-bold text-stone-900 mt-5 mb-2"
        >
          {renderSafeInline(line.slice(4), highlightQuery, onOpenLinkedPdf)}
        </h4>,
      );
      continue;
    }

    if (line.startsWith('## ') || line.startsWith('# ')) {
      flushList();
      flushSpacerIfNeeded();
      const headingText = line.startsWith('## ') ? line.slice(3) : line.slice(2);
      blocks.push(
        <h3
          key={`h3-${keyIdx++}`}
          className="font-editorial text-lg font-bold text-stone-950 mt-6 mb-2.5 pb-1.5 border-b border-stone-200"
        >
          {renderSafeInline(headingText, highlightQuery, onOpenLinkedPdf)}
        </h3>,
      );
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushList();
      flushSpacerIfNeeded();
      blocks.push(<hr key={`hr-${keyIdx++}`} className="my-5 border-stone-200" />);
      continue;
    }

    if (line.startsWith('>')) {
      flushList();
      flushSpacerIfNeeded();
      blocks.push(
        <blockquote
          key={`q-${keyIdx++}`}
          className="my-3.5 px-4 py-3 bg-[#F7F4EE] border-l-4 border-[#1E3A8A] rounded-r-lg text-sm sm:text-[15px] text-stone-800 leading-relaxed"
        >
          {renderSafeInline(
            line.replace(/^>\s?/, ''),
            highlightQuery,
            onOpenLinkedPdf,
          )}
        </blockquote>,
      );
      continue;
    }

    const standaloneImgMatch = line.match(/^!\[([^\]]*)\]\(([^)\n]+)\)$/);
    if (standaloneImgMatch && isSafeExternalOrLocalUrl(standaloneImgMatch[2])) {
      flushList();
      flushSpacerIfNeeded();
      blocks.push(
        renderStandaloneImageFigure(
          standaloneImgMatch[2],
          standaloneImgMatch[1].trim() || '教學附圖',
        ),
      );
      continue;
    }

    const standaloneLinkMatch = line.match(/^\[([^\]]+)\]\(([^)\n]+)\)$/);
    if (standaloneLinkMatch && isSafeExternalOrLocalUrl(standaloneLinkMatch[2])) {
      const linkLabel = standaloneLinkMatch[1].trim();
      const linkHref = standaloneLinkMatch[2].trim();
      if (isLikelyImageUrl(linkHref)) {
        flushList();
        flushSpacerIfNeeded();
        blocks.push(renderStandaloneImageFigure(linkHref, linkLabel || '教學附圖'));
        continue;
      }
      if (isLikelyPdfOrDriveUrl(linkHref)) {
        flushList();
        flushSpacerIfNeeded();
        blocks.push(renderStandalonePdfCard(linkHref, linkLabel));
        continue;
      }
    }

    if (/^https?:\/\/\S+$/i.test(line) && isSafeExternalOrLocalUrl(line)) {
      if (isLikelyImageUrl(line)) {
        flushList();
        flushSpacerIfNeeded();
        blocks.push(renderStandaloneImageFigure(line, '教學附圖'));
        continue;
      }
      if (isLikelyPdfOrDriveUrl(line)) {
        flushList();
        flushSpacerIfNeeded();
        blocks.push(renderStandalonePdfCard(line, '串聯 PDF／雲端文件'));
        continue;
      }
    }

    const unorderedMatch = line.match(/^[-*•]\s+(.*)$/);
    if (unorderedMatch) {
      if (listItems && listItems.ordered) flushList();
      if (!listItems) {
        flushSpacerIfNeeded();
        listItems = {ordered: false, items: []};
      }
      listItems.items.push(unorderedMatch[1]);
      continue;
    }

    const orderedMatch = line.match(/^\d+\.\s+(.*)$/);
    if (orderedMatch) {
      if (listItems && !listItems.ordered) flushList();
      if (!listItems) {
        flushSpacerIfNeeded();
        listItems = {ordered: true, items: []};
      }
      listItems.items.push(orderedMatch[1]);
      continue;
    }

    flushList();
    flushSpacerIfNeeded();
    const inlinePdfLinks = extractInlinePdfLinksFromLine(line);
    blocks.push(
      <p
        key={`p-${keyIdx++}`}
        className="text-sm sm:text-[15px] text-stone-700 leading-relaxed my-1.5"
      >
        {renderSafeInline(line, highlightQuery, onOpenLinkedPdf)}
      </p>,
    );
    inlinePdfLinks.forEach((link) => {
      blocks.push(renderStandalonePdfCard(link.url, link.title));
    });
  }

  flushList();
  return <div>{blocks}</div>;
}

const createEmptyResourceForm = (defaultAuthor = 'PesMath 數學領域社群'): TeachingResource => ({
  id: '',
  title: '',
  gradeBand: '中年級 (3-4)',
  resourceType: '自製教案 / 學習單',
  sourceOrigin: '原創自製',
  topicTags: '',
  summary: '',
  content: '',
  resourceUrl: '',
  coverImageUrl: '',
  author: defaultAuthor,
  publishedAt: new Date().toISOString().slice(0, 10),
  isPublic: true,
  isPinned: false,
});

type HubViewMode = 'directory' | 'cards';

const CATEGORY_META: Array<{
  id: Exclude<TypeFilter, '全部類型'>;
  shortLabel: string;
  fullLabel: string;
}> = [
  {id: '自製教案 / 學習單', shortLabel: '教案學習單', fullLabel: '自製教案 / 學習單'},
  {id: '電子書', shortLabel: '電子書', fullLabel: '數位電子書'},
  {id: '數位互動工具', shortLabel: '互動工具', fullLabel: '數位互動工具'},
  {id: '研習心得筆記', shortLabel: '研習筆記', fullLabel: '研習心得筆記'},
  {id: '專題講座', shortLabel: '專題講座', fullLabel: '專題講座'},
  {id: '公開好站精選', shortLabel: '公開好站', fullLabel: '公開好站精選'},
  {id: '期刊教學資源', shortLabel: '領域社群', fullLabel: '領域社群教學資源'},
];

function getResourceContentTemplate(resourceType: ResourceType): string {
  switch (resourceType) {
    case '專題講座':
      return `## 專題講座資訊
* **講題**：
* **日期**：
* **對象**：
* **講者**：

## 簡報章節目錄導覽
1. **第 1 頁**：封面與講座引言
2. **第 2 頁**：講座大綱與核心議題
3. **第 3 頁**：教學策略／實作案例

## 核心教學重點摘要
* **重點一**：
* **重點二**：

### 參考影片與互動資源
* 相關連結：[資源名稱](https://...)`;
    case '研習心得筆記':
      return `## 研習整理說明
* **研習日期**：
* **主講／單位**：
* **核心主題**：

## 核心收穫與工具重點
* **重點一**：
* **重點二**：

## 課堂應用發想
* **適用單元與做法**：

### 延伸參考連結
* 參考資源：[資源名稱](https://...)`;
    case '電子書':
      return `## 電子書導讀建議
簡述本書適合年段、章節亮點與課堂搭配方式。

## 章節目錄
1. **第 1 頁**：導言與編排說明
2. **第 2 頁**：核心單元一
3. **第 3 頁**：核心單元二

## 教學使用提示
* **使用建議**：`;
    case '數位互動工具':
    case '公開好站精選':
      return `## 工具特色與適用單元
簡述此互動工具／網站的核心功能與適合搭配的數學單元。

## 課堂操作建議
* **大屏／平板引導**：
* **學生實作重點**：

### 延伸教學資源
* 補充連結：[資源名稱](https://...)`;
    case '自製教案 / 學習單':
    default:
      return `## 設計理念
簡述本教案／學習單想解決的學生迷思或教學核心概念。

## 教學目標與課堂流程
### 一、引起動機與情境導入
* **情境任務**：說明課堂開場提問或生活情境。

### 二、核心探究與實作活動
* **操作步驟**：記錄學生分組討論、畫圖表徵或學習單任務。

### 三、總結發表與評量檢核
* **檢核重點**：列出課堂收斂提問與檢核標準。

### 參考影片與附件資源
* 補充連結：[資源名稱](https://...)`;
  }
}

function getShortGradeLabel(grade: ResourceGradeBand): string {
  if (grade === '低年級 (1-2)') return '低年級';
  if (grade === '中年級 (3-4)') return '中年級';
  if (grade === '高年級 (5-6)') return '高年級';
  return '全部年段';
}

export const TeachingResourcesHubModal: React.FC<
  TeachingResourcesHubModalProps
> = ({
  isOpen,
  onClose,
  resources,
  posts,
  checkPostLocked,
  hasRemoteResourcesTab,
  spreadsheetId,
  isSyncing,
  syncError,
  isTeacherAdmin,
  hasAccessToken,
  defaultAuthorName,
  onRequestSheetsAuth,
  onSyncSeedToSheet,
  onSaveResource,
  onDeleteResource,
  onUploadResourceFile,
  onSyncResourcesToMyDrive,
  onOpenPost,
  onOpenEmbedStage,
  onOpenShareQr,
  initialOpenResource = null,
  onConsumeInitialResource,
  initialEditResource = null,
  onConsumeInitialEditResource,
  onOpenAudioOrganizer,
  onOpenDeckForResource,
  savedDecksBySlug,
  onOpenArticleStaticPresentation,
  externalAudioDraft = null,
  customTopicTags,
  onSaveCustomTopicTags,
  disableEscapeClose = false,
}) => {
  const lastAudioPatchNonceRef = useRef<number>(0);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('全部類型');
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('全部年段');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<HubViewMode>('cards');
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

  // Reader & Editor Sub-modals
  const [readingResource, setReadingResource] =
    useState<TeachingResource | null>(null);
  const [viewingEbook, setViewingEbook] = useState<TeachingResource | null>(
    null,
  );
  const [viewingEbookInitialPage, setViewingEbookInitialPage] = useState<
    number | null
  >(null);
  const [viewingEbookInitialTocTitle, setViewingEbookInitialTocTitle] =
    useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    isOpen: boolean;
    isNew: boolean;
    draft: TeachingResource;
  }>({
    isOpen: false,
    isNew: true,
    draft: createEmptyResourceForm(defaultAuthorName),
  });
  const [isManagingTopicTags, setIsManagingTopicTags] = useState(false);
  const [newTopicTagInput, setNewTopicTagInput] = useState('');
  const [editingTagIndex, setEditingTagIndex] = useState<number | null>(null);
  const [editingTagValue, setEditingTagValue] = useState('');
  const [isSavingTopicTags, setIsSavingTopicTags] = useState(false);
  const [topicTagFeedbackMsg, setTopicTagFeedbackMsg] = useState<string | null>(
    null,
  );
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [isDraggingModalDrop, setIsDraggingModalDrop] = useState(false);

  useEffect(() => {
    if (!stagedFile) {
      setStagedPreviewUrl(null);
      return;
    }
    const extMatch = stagedFile.name.match(/\.(pdf|epub|md|markdown)$/i);
    if (!extMatch?.[1]) {
      setStagedPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(stagedFile);
    setStagedPreviewUrl(`${objectUrl}#.${extMatch[1].toLowerCase()}`);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [stagedFile]);
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSyncingSeedBatch, setIsSyncingSeedBatch] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverUploadMsg, setCoverUploadMsg] = useState<string | null>(null);
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [triedCoverFallback, setTriedCoverFallback] = useState(false);
  const [isFolderConfigOpen, setIsFolderConfigOpen] = useState(false);
  const [customDriveFolderInput, setCustomDriveFolderInput] = useState(() =>
    readCustomResourcesDriveFolderId(),
  );
  const [savedCustomDriveFolderId, setSavedCustomDriveFolderId] = useState(() =>
    readCustomResourcesDriveFolderId(),
  );
  const [driveFolderNotice, setDriveFolderNotice] = useState<{
    text: string;
    isError?: boolean;
    folderUrl?: string;
  } | null>(null);
  const [isSyncingToMyDrive, setIsSyncingToMyDrive] = useState(false);
  const [syncingSingleResourceId, setSyncingSingleResourceId] = useState<
    string | null
  >(null);
  const [isGeneratingDraftPdf, setIsGeneratingDraftPdf] = useState(false);
  const [isGeneratingAiPdfGuide, setIsGeneratingAiPdfGuide] = useState(false);
  const [aiPdfGuideProgress, setAiPdfGuideProgress] = useState('');
  const [aiPdfGuideError, setAiPdfGuideError] = useState<string | null>(null);
  const [aiPdfGuideNotice, setAiPdfGuideNotice] = useState<string | null>(null);
  const [notesInsertMode, setNotesInsertMode] = useState<null | 'image' | 'pdf'>(
    null,
  );
  const [notesMediaUrlInput, setNotesMediaUrlInput] = useState('');
  const [notesMediaLabelInput, setNotesMediaLabelInput] = useState('');
  const [isUploadingNotesMedia, setIsUploadingNotesMedia] = useState(false);
  const [notesMediaError, setNotesMediaError] = useState<string | null>(null);
  const [notesMediaNotice, setNotesMediaNotice] = useState<string | null>(null);
  const [showNotesPreview, setShowNotesPreview] = useState(false);
  const resourceFileInputRef = useRef<HTMLInputElement | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const notesTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const notesImageFileInputRef = useRef<HTMLInputElement | null>(null);
  const notesPdfFileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  const insertSnippetIntoNotesDraft = useCallback((rawSnippet: string) => {
    const snippet = rawSnippet.trim();
    if (!snippet) return;
    const textarea = notesTextareaRef.current;
    setEditorState((prev) => {
      const current = prev.draft.content || '';
      if (textarea) {
        const start = textarea.selectionStart ?? current.length;
        const end = textarea.selectionEnd ?? current.length;
        const before = current.slice(0, start);
        const after = current.slice(end);
        const needLeadingBreak = before.length > 0 && !before.endsWith('\n');
        const needTrailingBreak = after.length > 0 && !after.startsWith('\n');
        const padded = `${needLeadingBreak ? '\n' : ''}${snippet}${needTrailingBreak ? '\n' : ''}`;
        const nextContent = `${before}${padded}${after}`;
        requestAnimationFrame(() => {
          textarea.focus();
          const nextCursor = before.length + padded.length;
          textarea.setSelectionRange(nextCursor, nextCursor);
        });
        return {
          ...prev,
          draft: {...prev.draft, content: nextContent},
        };
      }
      const nextContent = current.trim() ? `${current.trimEnd()}\n${snippet}` : snippet;
      return {
        ...prev,
        draft: {...prev.draft, content: nextContent},
      };
    });
  }, []);

  const handleOpenLinkedNotesPdf = useCallback(
    (
      url: string,
      title: string,
      baseResource?: TeachingResource | null,
    ) => {
      const cleanUrl = url.trim();
      if (!isSafeExternalOrLocalUrl(cleanUrl)) return;
      const source = baseResource || readingResource || viewingEbook;
      const linkedResource: TeachingResource = {
        id: `${source?.id || 'notes'}-pdf-${cleanUrl.length}`,
        title: title.trim() || '串聯 PDF 資源',
        gradeBand: source?.gradeBand || '跨年級通用',
        resourceType: '電子書',
        sourceOrigin: source?.sourceOrigin || '原創自製',
        topicTags: source?.topicTags || '',
        summary: source?.title ? `來自「${source.title}」教學筆記串聯之 PDF／文件資源` : '',
        content: '',
        resourceUrl: cleanUrl,
        coverImageUrl: source?.coverImageUrl,
        author: source?.author || 'PesMath 數學領域社群',
        publishedAt: source?.publishedAt || new Date().toISOString().slice(0, 10),
        isPublic: true,
        isPinned: false,
      };
      setViewingEbookInitialPage(null);
      setViewingEbookInitialTocTitle(null);
      setViewingEbook(linkedResource);
    },
    [readingResource, viewingEbook],
  );

  const handleInsertNotesImageFromUrl = () => {
    setNotesMediaError(null);
    setNotesMediaNotice(null);
    const cleaned = cleanRawImageUrlInput(notesMediaUrlInput);
    if (!cleaned || !isSafeExternalOrLocalUrl(cleaned)) {
      setNotesMediaError('請貼上有效的圖片網址（https:// 或 Google Drive 分享連結）。');
      return;
    }
    const normalized = normalizeDriveImageUrl(cleaned);
    const label = notesMediaLabelInput.trim() || '教學附圖';
    insertSnippetIntoNotesDraft(`![${label}](${normalized})`);
    setNotesMediaUrlInput('');
    setNotesMediaLabelInput('');
    setNotesInsertMode(null);
    setNotesMediaNotice('已將圖片插入教學筆記中。');
  };

  const handleInsertNotesPdfFromUrl = () => {
    setNotesMediaError(null);
    setNotesMediaNotice(null);
    const trimmedUrl = notesMediaUrlInput.trim();
    if (!trimmedUrl || !isSafeExternalOrLocalUrl(trimmedUrl)) {
      setNotesMediaError('請貼上有效的 PDF 網址或 Google Drive 檔案分享連結。');
      return;
    }
    const label = notesMediaLabelInput.trim() || '教學 PDF 附件';
    insertSnippetIntoNotesDraft(`[${label}](${trimmedUrl})`);
    setNotesMediaUrlInput('');
    setNotesMediaLabelInput('');
    setNotesInsertMode(null);
    setNotesMediaNotice('已將 PDF／雲端文件內嵌至教學筆記中（閱讀文章時將直接展開預覽）。');
  };

  const handleUploadNotesImage = async (file: File) => {
    const lower = file.name.toLowerCase();
    const isImageFile =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|svg)$/i.test(lower);
    if (!isImageFile) {
      setNotesMediaError('請選擇圖片檔案（JPG、PNG、WebP 或 SVG）。');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setNotesMediaError('圖片檔案請勿超過 15MB。');
      return;
    }
    setNotesMediaError(null);
    setNotesMediaNotice(null);
    setIsUploadingNotesMedia(true);
    try {
      let directUrl = '';
      if (onUploadResourceFile) {
        const uploaded = await onUploadResourceFile(file, 'NotesImages');
        directUrl = uploaded.directImageUrl;
      } else {
        const token = getAccessToken();
        if (!token) {
          throw new Error('請先登入 Google 帳號並授權雲端硬碟存取，或改貼公開圖片連結。');
        }
        const uploaded = await uploadImageToGoogleDrive(file, token);
        directUrl = uploaded.directImageUrl;
      }
      const altLabel =
        notesMediaLabelInput.trim() ||
        file.name.replace(/\.[^.]+$/, '') ||
        '教學附圖';
      insertSnippetIntoNotesDraft(`![${altLabel}](${directUrl})`);
      setNotesMediaUrlInput('');
      setNotesMediaLabelInput('');
      setNotesInsertMode(null);
      setNotesMediaNotice('已上傳圖片並插入教學筆記中。');
    } catch (err: any) {
      setNotesMediaError(err?.message || '上傳圖片至 Google Drive 失敗。');
    } finally {
      setIsUploadingNotesMedia(false);
    }
  };

  const handleUploadNotesPdf = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      setNotesMediaError('PDF／文件檔案請勿超過 50MB。');
      return;
    }
    if (!onUploadResourceFile) {
      setNotesMediaError('目前尚未連結 Google Drive 上傳功能，請先貼上 Google Drive 或 PDF 連結。');
      return;
    }
    setNotesMediaError(null);
    setNotesMediaNotice(null);
    setIsUploadingNotesMedia(true);
    try {
      const uploaded = await onUploadResourceFile(file, '教學筆記附件');
      const linkLabel =
        notesMediaLabelInput.trim() ||
        file.name.replace(/\.[^.]+$/, '') ||
        '教學 PDF 附件';
      insertSnippetIntoNotesDraft(`[${linkLabel}](${uploaded.webViewLink})`);
      setNotesMediaUrlInput('');
      setNotesMediaLabelInput('');
      setNotesInsertMode(null);
      setNotesMediaNotice(`已上傳「${file.name}」並內嵌至教學筆記中（閱讀時直接顯示）。`);
    } catch (err: any) {
      setNotesMediaError(err?.message || '上傳 PDF 檔案失敗。');
    } finally {
      setIsUploadingNotesMedia(false);
    }
  };

  const isResourceNeedingDriveSync = useCallback(
    (res: TeachingResource): boolean => {
      if (!isTeacherAdmin || !onSyncResourcesToMyDrive) return false;
      const hasLocalDoc = Boolean(
        res.resourceUrl &&
          /^\.?\/(?:src\/)?assets\//i.test(res.resourceUrl.trim()) &&
          !/\.html(?:[?#].*)?$/i.test(res.resourceUrl.trim()),
      );
      const hasLocalCover = Boolean(
        res.coverImageUrl &&
          /^\.?\/(?:src\/)?assets\//i.test(res.coverImageUrl.trim()),
      );
      const unsyncedToSheet = hasRemoteResourcesTab && !res.rowIndex;
      return hasLocalDoc || hasLocalCover || unsyncedToSheet;
    },
    [isTeacherAdmin, onSyncResourcesToMyDrive, hasRemoteResourcesTab],
  );

  const localOrUnsyncedResources = useMemo(() => {
    if (!isTeacherAdmin) return [];
    return resources.filter((res) => isResourceNeedingDriveSync(res));
  }, [isTeacherAdmin, resources, isResourceNeedingDriveSync]);

  const handleSaveCustomDriveFolder = () => {
    const raw = customDriveFolderInput.trim();
    if (!raw) {
      writeCustomResourcesDriveFolderId('');
      setSavedCustomDriveFolderId('');
      setDriveFolderNotice({
        text: '已重設為自動偵測／建立 Google Drive「教學資源」資料夾。',
      });
      setIsFolderConfigOpen(false);
      return;
    }
    const extracted = extractDriveFolderIdFromInput(raw);
    if (!extracted) {
      setDriveFolderNotice({
        text: '請貼上有效的 Google Drive 資料夾分享連結或資料夾 ID。',
        isError: true,
      });
      return;
    }
    writeCustomResourcesDriveFolderId(extracted);
    setSavedCustomDriveFolderId(extracted);
    setCustomDriveFolderInput(extracted);
    setDriveFolderNotice({
      text: `已綁定自訂 Google Drive 資料夾（${extracted.slice(0, 12)}…），後續上傳與同步將優先寫入此資料夾。`,
      folderUrl: `https://drive.google.com/drive/folders/${encodeURIComponent(extracted)}`,
    });
    setIsFolderConfigOpen(false);
  };

  const handleBatchSyncToMyDrive = async () => {
    if (!onSyncResourcesToMyDrive || localOrUnsyncedResources.length === 0) {
      return;
    }
    setIsSyncingToMyDrive(true);
    setDriveFolderNotice(null);
    try {
      const result = await onSyncResourcesToMyDrive(localOrUnsyncedResources);
      setDriveFolderNotice({
        text: result.warning
          ? `已將 ${result.syncedCount} 筆資源存入「${result.folderName}」並同步至試算表。（${result.warning}）`
          : `已成功將 ${result.syncedCount} 筆教學資源的檔案與封面存入您的 Google Drive「${result.folderName}」資料夾，並同步至 Google 試算表！`,
        folderUrl: result.folderWebViewLink,
      });
    } catch (err: any) {
      setDriveFolderNotice({
        text: err?.message || '同步至 Google Drive「教學資源」資料夾失敗。',
        isError: true,
      });
    } finally {
      setIsSyncingToMyDrive(false);
    }
  };

  const handleSingleSyncToMyDrive = async (target: TeachingResource) => {
    if (!onSyncResourcesToMyDrive) return;
    setSyncingSingleResourceId(target.id);
    setDriveFolderNotice(null);
    try {
      const result = await onSyncResourcesToMyDrive([target]);
      const updated = result.updatedResources.find((u) => u.id === target.id);
      if (updated && readingResource?.id === target.id) {
        setReadingResource(updated);
      }
      setDriveFolderNotice({
        text: result.warning
          ? `「${target.title}」已存入「${result.folderName}」與試算表。（${result.warning}）`
          : `「${target.title}」的 PDF／封面已存入您的 Google Drive「${result.folderName}」資料夾並同步至試算表！`,
        folderUrl: result.folderWebViewLink,
      });
    } catch (err: any) {
      setDriveFolderNotice({
        text: err?.message || '存進 Google Drive「教學資源」資料夾失敗。',
        isError: true,
      });
    } finally {
      setSyncingSingleResourceId(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (disableEscapeClose) return;
        if (viewingEbook) {
          setViewingEbook(null);
          return;
        }
        if (editorState.isOpen) {
          setEditorState((prev) => ({...prev, isOpen: false}));
          return;
        }
        if (readingResource) {
          setReadingResource(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    disableEscapeClose,
    editorState.isOpen,
    viewingEbook,
    readingResource,
    onClose,
  ]);

  useEffect(() => {
    if (!isOpen || !initialOpenResource) return;
    const enriched = enrichTeachingResourceMetadata(initialOpenResource);
    const isPdfOrEbook = isResourceEbookReadable(enriched);
    if (isPdfOrEbook) {
      setReadingResource(null);
      setViewingEbookInitialPage(null);
      setViewingEbookInitialTocTitle(null);
      setViewingEbook(enriched);
    } else {
      setViewingEbook(null);
      setReadingResource(enriched);
    }
    onConsumeInitialResource?.();
  }, [isOpen, initialOpenResource, onConsumeInitialResource]);

  useEffect(() => {
    if (!isOpen || !initialEditResource || !isTeacherAdmin) return;
    setReadingResource(null);
    setViewingEbook(null);
    handleOpenEditModal(enrichTeachingResourceMetadata(initialEditResource));
    onConsumeInitialEditResource?.();
  }, [isOpen, initialEditResource, isTeacherAdmin, onConsumeInitialEditResource]);

  useEffect(() => {
    if (!isOpen || !externalAudioDraft) return;
    if (externalAudioDraft.nonce === lastAudioPatchNonceRef.current) return;
    lastAudioPatchNonceRef.current = externalAudioDraft.nonce;

    setFormError(null);
    setUploadNotice(null);
    setShowAdvancedFields(true);
    setEditorState((prev) => {
      if (prev.isOpen) {
        const incomingBody = externalAudioDraft.contentMarkdown.trim();
        const existingBody = (prev.draft.content || '').trim();
        const mergedContent =
          existingBody && incomingBody
            ? `${existingBody}\n\n---\n\n${incomingBody}`
            : incomingBody || existingBody;
        return {
          ...prev,
          draft: {
            ...prev.draft,
            title: prev.draft.title.trim() || externalAudioDraft.title,
            summary: prev.draft.summary.trim() || externalAudioDraft.summary,
            topicTags:
              prev.draft.topicTags.trim() || externalAudioDraft.topicTags,
            content: mergedContent,
          },
        };
      }

      const emptyDraft = createEmptyResourceForm(defaultAuthorName);
      return {
        isOpen: true,
        isNew: true,
        draft: {
          ...emptyDraft,
          title: externalAudioDraft.title,
          resourceType: externalAudioDraft.resourceType || '研習心得筆記',
          gradeBand: '跨年級通用',
          sourceOrigin:
            externalAudioDraft.resourceType === '自製教案 / 學習單'
              ? '原創自製'
              : '研習筆記',
          summary: externalAudioDraft.summary,
          content: externalAudioDraft.contentMarkdown,
          topicTags: externalAudioDraft.topicTags,
          isPublic: true,
        },
      };
    });
  }, [isOpen, externalAudioDraft, defaultAuthorName]);

  // Filter journal posts belonging to Teaching Resources category
  const journalTeachingPosts = useMemo(() => {
    return posts.filter((p) => {
      if (!isTeacherAdmin && p.status === 'Draft') return false;
      const cats = parseCategories(p.category);
      return cats.some(
        (c) => c === '教學資源' || c === '教學資源類' || c.includes('教學資源'),
      );
    });
  }, [posts, isTeacherAdmin]);

  // Visible custom resources (public or featured for visitors; drafts also visible to admin)
  const visibleCustomResources = useMemo(() => {
    return resources
      .filter((r) => isTeacherAdmin || r.isPublic || r.isPinned)
      .map((r) => enrichTeachingResourceMetadata(r));
  }, [resources, isTeacherAdmin]);

  // Per-category counts for single-click category tabs
  const typeCounts = useMemo(() => {
    const counts: Record<TypeFilter, number> = {
      全部類型: visibleCustomResources.length + journalTeachingPosts.length,
      '自製教案 / 學習單': 0,
      數位互動工具: 0,
      電子書: 0,
      研習心得筆記: 0,
      專題講座: 0,
      公開好站精選: 0,
      期刊教學資源: journalTeachingPosts.length,
    };
    for (const r of visibleCustomResources) {
      counts[r.resourceType] = (counts[r.resourceType] ?? 0) + 1;
    }
    return counts;
  }, [visibleCustomResources, journalTeachingPosts.length]);

  // Build unified entries after search & grade filter
  const entriesAfterGradeAndSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: UnifiedResourceEntry[] = [];

    for (const r of visibleCustomResources) {
      const tocMeta = resolveBookTocMeta(r, []);
      if (gradeFilter !== '全部年段' && r.gradeBand !== gradeFilter) {
        const matchesChapterGrade =
          tocMeta.entries.length > 0 &&
          tocMeta.entries.some((ch) =>
            doesChapterGradeMatchBand(ch.grade, gradeFilter),
          );
        if (!matchesChapterGrade) continue;
      }
      if (q) {
        const chapterHaystack =
          tocMeta.entries.length > 0
            ? tocMeta.entries
                .map((ch) =>
                  [
                    ch.order || '',
                    ch.category || '',
                    ch.grade || '',
                    ch.title,
                    ch.designer || '',
                    ch.resourceKind || '',
                    ch.pageNote || '',
                    ch.bookPageNote || '',
                  ].join(' '),
                )
                .join(' ')
            : '';
        const haystack = [
          r.title,
          r.summary,
          r.topicTags,
          r.author,
          r.gradeBand,
          r.resourceType,
          r.sourceOrigin,
          r.content || '',
          chapterHaystack,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      list.push({
        kind: 'resource',
        key: `res:${r.id}`,
        sortPinned: r.isPinned,
        sortDate: r.publishedAt || '1970-01-01',
        resource: r,
      });
    }

    for (const post of journalTeachingPosts) {
      if (gradeFilter !== '全部年段') {
        if (gradeFilter === '低年級 (1-2)') {
          const text = `${post.title} ${post.summary}`;
          if (!/[低一二]年級|1-2|小一|小二/.test(text)) continue;
        } else if (gradeFilter === '中年級 (3-4)') {
          const text = `${post.title} ${post.summary}`;
          if (!/[中三四]年級|3-4|401|402|403|404/.test(text)) continue;
        } else if (gradeFilter === '高年級 (5-6)') {
          const text = `${post.title} ${post.summary}`;
          if (!/[高五六]年級|5-6|小五|小六/.test(text)) continue;
        }
      }
      if (q) {
        const locked = checkPostLocked(post);
        const haystack = (
          locked
            ? [post.title, post.author, post.category, post.academicYear]
            : [
                post.title,
                post.summary,
                post.content,
                post.author,
                post.category,
                post.academicYear,
              ]
        )
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      list.push({
        kind: 'journal',
        key: `post:${post.slug}`,
        sortPinned: post.isFeatured,
        sortDate: post.publishedAt || '1970-01-01',
        post,
      });
    }

    return list.sort((a, b) => {
      if (a.sortPinned !== b.sortPinned) return a.sortPinned ? -1 : 1;
      return b.sortDate.localeCompare(a.sortDate);
    });
  }, [
    gradeFilter,
    searchQuery,
    visibleCustomResources,
    journalTeachingPosts,
    checkPostLocked,
  ]);

  const filteredEntries = entriesAfterGradeAndSearch;

  // Per-category counts after search & grade filter (for compact category select)
  const filteredTypeCounts = useMemo(() => {
    const counts: Record<Exclude<TypeFilter, '全部類型'>, number> = {
      '自製教案 / 學習單': 0,
      數位互動工具: 0,
      電子書: 0,
      研習心得筆記: 0,
      專題講座: 0,
      公開好站精選: 0,
      期刊教學資源: 0,
    };
    for (const entry of filteredEntries) {
      const catId: Exclude<TypeFilter, '全部類型'> =
        entry.kind === 'journal'
          ? '期刊教學資源'
          : entry.resource.resourceType;
      counts[catId] = (counts[catId] ?? 0) + 1;
    }
    return counts;
  }, [filteredEntries]);

  // Apply selected category filter
  const visibleEntries = useMemo(() => {
    if (typeFilter === '全部類型') return filteredEntries;
    return filteredEntries.filter((entry) => {
      const catId: Exclude<TypeFilter, '全部類型'> =
        entry.kind === 'journal'
          ? '期刊教學資源'
          : entry.resource.resourceType;
      return catId === typeFilter;
    });
  }, [filteredEntries, typeFilter]);

  // Group filtered entries by category for directory & flat card sections
  const groupedDirectorySections = useMemo(() => {
    const bucketMap = new Map<
      Exclude<TypeFilter, '全部類型'>,
      UnifiedResourceEntry[]
    >();
    for (const meta of CATEGORY_META) {
      bucketMap.set(meta.id, []);
    }
    for (const entry of visibleEntries) {
      const catId: Exclude<TypeFilter, '全部類型'> =
        entry.kind === 'journal'
          ? '期刊教學資源'
          : entry.resource.resourceType;
      const list = bucketMap.get(catId);
      if (list) {
        list.push(entry);
      } else {
        bucketMap.set(catId, [entry]);
      }
    }
    return CATEGORY_META.map((meta) => ({
      ...meta,
      entries: bucketMap.get(meta.id) || [],
    })).filter((sec) => sec.entries.length > 0);
  }, [visibleEntries]);

  const handleChangeViewMode = useCallback(
    (nextMode: HubViewMode) => {
      if (nextMode === viewMode) return;
      setViewMode(nextMode);
    },
    [viewMode],
  );

  const resetAllFilters = useCallback(() => {
    setTypeFilter('全部類型');
    setGradeFilter('全部年段');
    setSearchQuery('');
    scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  if (!isOpen) return null;

  const hubShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${
          spreadsheetId
            ? `?sheet=${encodeURIComponent(spreadsheetId)}&tab=resources`
            : '?tab=resources'
        }`
      : '';

  const hasActiveFilters =
    typeFilter !== '全部類型' ||
    gradeFilter !== '全部年段' ||
    searchQuery.trim() !== '';

  const stageSelectedFileIntoDraft = (file: File) => {
    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFormError('檔案超過 50MB 上限，請壓縮後再上傳或改用 Google Drive 分享連結。');
      return false;
    }
    const lower = file.name.toLowerCase();
    const cleanNameWithoutExt = file.name.replace(/\.[^.]+$/, '');
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    const inferredType: ResourceType = lower.endsWith('.epub')
      ? '電子書'
      : lower.endsWith('.html') || lower.endsWith('.htm')
        ? '數位互動工具'
        : lower.endsWith('.md') || lower.endsWith('.markdown')
          ? '研習心得筆記'
          : '自製教案 / 學習單';

    setFormError(null);
    setStagedFile(file);
    setUploadNotice(
      `已選取「${file.name}」（${sizeMb} MB）— 選好分類與年段後按「一鍵上傳並發布」即可完成！`,
    );
    setEditorState((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        title: prev.draft.title.trim() ? prev.draft.title : cleanNameWithoutExt,
        resourceType: prev.isNew ? inferredType : prev.draft.resourceType,
      },
    }));
    return true;
  };

  const handleOpenCreateModal = (initialFile?: File) => {
    setFormError(null);
    setUploadNotice(null);
    setCoverUploadMsg(null);
    setCoverImgFailed(false);
    setTriedCoverFallback(false);
    setStagedFile(null);
    setShowAdvancedFields(false);
    const baseDraft = createEmptyResourceForm(
      defaultAuthorName || '黃佩詩 老師',
    );
    if (initialFile) {
      const maxBytes = 50 * 1024 * 1024;
      if (initialFile.size > maxBytes) {
        setFormError(
          '檔案超過 50MB 上限，請壓縮後再上傳或改用 Google Drive 分享連結。',
        );
      } else {
        const lower = initialFile.name.toLowerCase();
        const cleanNameWithoutExt = initialFile.name.replace(/\.[^.]+$/, '');
        const sizeMb = (initialFile.size / (1024 * 1024)).toFixed(1);
        baseDraft.title = cleanNameWithoutExt;
        baseDraft.resourceType = lower.endsWith('.epub')
          ? '電子書'
          : lower.endsWith('.html') || lower.endsWith('.htm')
            ? '數位互動工具'
            : lower.endsWith('.md') || lower.endsWith('.markdown')
              ? '研習心得筆記'
              : '自製教案 / 學習單';
        setStagedFile(initialFile);
        setUploadNotice(
          `已選取「${initialFile.name}」（${sizeMb} MB）— 請點選下方分類與年段，再按「一鍵上傳並發布」。`,
        );
      }
    }
    setIsManagingTopicTags(false);
    setNewTopicTagInput('');
    setEditingTagIndex(null);
    setEditingTagValue('');
    setTopicTagFeedbackMsg(null);
    setEditorState({
      isOpen: true,
      isNew: true,
      draft: baseDraft,
    });
  };

  const handleOpenEditModal = (res: TeachingResource) => {
    setFormError(null);
    setUploadNotice(null);
    setCoverUploadMsg(null);
    setCoverImgFailed(false);
    setTriedCoverFallback(false);
    setStagedFile(null);
    setNotesInsertMode(null);
    setNotesMediaUrlInput('');
    setNotesMediaLabelInput('');
    setNotesMediaError(null);
    setNotesMediaNotice(null);
    setShowNotesPreview(false);
    setIsManagingTopicTags(false);
    setNewTopicTagInput('');
    setEditingTagIndex(null);
    setEditingTagValue('');
    setTopicTagFeedbackMsg(null);
    setShowAdvancedFields(
      Boolean(res.content?.trim() || res.topicTags?.trim()),
    );
    setEditorState({
      isOpen: true,
      isNew: false,
      draft: {...res},
    });
  };

  const handleUploadCoverToDrive = async (file: File) => {
    const lower = file.name.toLowerCase();
    const isImageFile =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|svg)$/i.test(lower);
    if (!isImageFile) {
      setFormError('請選取圖片檔案（JPG、PNG、WebP 或 SVG）作為封面圖。');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setFormError('封面圖片請勿超過 15MB。');
      return;
    }

    setFormError(null);
    setIsUploadingCover(true);
    setCoverUploadMsg('正在上傳封面圖片至 Google Drive...');
    setCoverImgFailed(false);
    setTriedCoverFallback(false);
    try {
      let directImageUrl = '';
      if (onUploadResourceFile) {
        const uploaded = await onUploadResourceFile(file, 'Covers');
        directImageUrl = uploaded.directImageUrl;
      } else {
        const token = getAccessToken();
        if (!token) {
          throw new Error(
            '上傳封面至 Google Drive 需要先登入並取得 Google 雲端授權。',
          );
        }
        const uploaded = await uploadImageToGoogleDrive(file, token);
        directImageUrl = uploaded.directImageUrl;
      }
      setEditorState((prev) => ({
        ...prev,
        draft: {...prev.draft, coverImageUrl: directImageUrl},
      }));
      setCoverUploadMsg('封面圖片已上傳並設為公開檢視。');
    } catch (err: any) {
      setFormError(err?.message || '封面圖片上傳失敗。');
      setCoverUploadMsg(null);
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleResourceFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stageSelectedFileIntoDraft(file);
  };

  const availableTopicTags = useMemo(
    () =>
      customTopicTags !== undefined ? customTopicTags : SUGGESTED_TOPIC_TAGS,
    [customTopicTags],
  );

  const persistTopicTagPresets = async (
    rawList: string[],
    feedbackLabel: string,
  ) => {
    if (!onSaveCustomTopicTags) return;
    const normalized = Array.from(
      new Set(rawList.map((t) => t.trim().slice(0, 40)).filter(Boolean)),
    ).slice(0, 30);
    setIsSavingTopicTags(true);
    setTopicTagFeedbackMsg(null);
    try {
      const res = await onSaveCustomTopicTags(normalized);
      if (res && typeof res === 'object' && res.success === false) {
        setTopicTagFeedbackMsg(res.message || '儲存標籤選項失敗');
      } else {
        setTopicTagFeedbackMsg(feedbackLabel);
      }
    } catch (err: any) {
      setTopicTagFeedbackMsg(err?.message || '儲存標籤選項失敗');
    } finally {
      setIsSavingTopicTags(false);
    }
  };

  const handleAddTopicTagPreset = async () => {
    const additions = parseTopicTags(newTopicTagInput)
      .map((t) => t.trim().slice(0, 40))
      .filter(Boolean);
    if (additions.length === 0) return;
    const nextList = Array.from(new Set([...availableTopicTags, ...additions]));
    setNewTopicTagInput('');
    await persistTopicTagPresets(nextList, `已新增「${additions.join('、')}」`);
  };

  const handleCommitRenameTopicTag = async (idx: number) => {
    const oldName = availableTopicTags[idx];
    const nextName = editingTagValue.trim().slice(0, 40);
    setEditingTagIndex(null);
    setEditingTagValue('');
    if (!oldName || !nextName || nextName === oldName) return;

    const nextList = availableTopicTags.map((item, i) =>
      i === idx ? nextName : item,
    );
    const currentSelected = parseTopicTags(editorState.draft.topicTags);
    if (currentSelected.includes(oldName)) {
      const updatedSelected = Array.from(
        new Set(currentSelected.map((t) => (t === oldName ? nextName : t))),
      );
      setEditorState((prev) => ({
        ...prev,
        draft: {...prev.draft, topicTags: updatedSelected.join(', ')},
      }));
    }
    await persistTopicTagPresets(nextList, `已更名為「${nextName}」`);
  };

  const handleDeleteTopicTagPreset = async (targetTag: string) => {
    const nextList = availableTopicTags.filter((t) => t !== targetTag);
    await persistTopicTagPresets(nextList, `已移除「${targetTag}」`);
  };

  const handleResetDefaultTopicTags = async () => {
    setEditingTagIndex(null);
    setEditingTagValue('');
    await persistTopicTagPresets(
      [...SUGGESTED_TOPIC_TAGS],
      '已恢復系統預設標籤',
    );
  };

  const handleToggleTagInDraft = (tag: string) => {
    const existing = parseTopicTags(editorState.draft.topicTags);
    const exists = existing.includes(tag);
    const next = exists
      ? existing.filter((t) => t !== tag)
      : [...existing, tag];
    setEditorState((prev) => ({
      ...prev,
      draft: {...prev.draft, topicTags: next.join(', ')},
    }));
  };

  const handleSubmitResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = editorState.draft.title.trim();
    if (!cleanTitle) {
      setFormError('請填寫資源標題（或直接選取 PDF 檔案自動帶入檔名）。');
      return;
    }

    let cleanUrl = (editorState.draft.resourceUrl || '').trim();
    if (cleanUrl && !isSafeExternalOrLocalUrl(cleanUrl)) {
      setFormError('資源連結網址須以 https://、http:// 或站內相對路徑（./）開頭。');
      return;
    }

    const rawCover = (editorState.draft.coverImageUrl || '').trim();
    if (rawCover && !isSafeExternalOrLocalUrl(rawCover)) {
      setFormError('封面圖片網址須以 https://、http:// 或站內相對路徑（./）開頭。');
      return;
    }
    const cleanCover = rawCover ? normalizeDriveImageUrl(rawCover) : '';

    setIsSavingDraft(true);
    try {
      if (stagedFile && onUploadResourceFile) {
        setIsUploadingFile(true);
        try {
          const folderLabel = editorState.draft.gradeBand || '教學資源';
          const uploaded = await onUploadResourceFile(stagedFile, folderLabel);
          cleanUrl = uploaded.webViewLink;
          setStagedFile(null);
          setUploadNotice(null);
          setEditorState((prev) => ({
            ...prev,
            draft: {...prev.draft, resourceUrl: cleanUrl},
          }));
        } finally {
          setIsUploadingFile(false);
        }
      }

      const fallbackSummary = `${formatResourceGradeBand(editorState.draft.gradeBand)}｜${editorState.draft.resourceType}：${cleanTitle}`;
      const cleanSummary =
        editorState.draft.summary.trim() || fallbackSummary;

      const cleanId =
        editorState.draft.id.trim() || `res-${Date.now().toString(36)}`;

      const payload: TeachingResource = {
        ...editorState.draft,
        id: cleanId,
        title: cleanTitle,
        summary: cleanSummary,
        content: editorState.draft.content?.trim() || '',
        resourceUrl: cleanUrl || '',
        coverImageUrl: cleanCover,
        author: editorState.draft.author.trim() || 'PesMath 數學領域社群',
        topicTags: parseTopicTags(editorState.draft.topicTags).join(', '),
        isPublic: editorState.draft.isPublic || Boolean(editorState.draft.isPinned),
      };

      await onSaveResource(payload, editorState.isNew);
      setStagedFile(null);
      setUploadNotice(null);
      setEditorState((prev) => ({...prev, isOpen: false}));
      if (readingResource && readingResource.id === payload.id) {
        setReadingResource(payload);
      }
      if (viewingEbook && viewingEbook.id === payload.id) {
        setViewingEbook(payload);
      }
    } catch (err: any) {
      const rawMsg = String(err?.message || '').trim();
      const friendlyMsg =
        rawMsg.toLowerCase() === 'failed to fetch' ||
        rawMsg.toLowerCase().includes('load failed')
          ? '連線至 Google 雲端服務失敗（Failed to fetch），請確認網路連線正常或關閉阻擋連線的擴充套件後，再按一次發布按鈕。'
          : rawMsg || '儲存教學資源失敗，請再試一次。';
      setFormError(friendlyMsg);
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleTriggerSeedSync = async () => {
    setIsSyncingSeedBatch(true);
    try {
      await onSyncSeedToSheet();
    } finally {
      setIsSyncingSeedBatch(false);
    }
  };

  const handleGeneratePdfFromDraftNotes = async () => {
    const draft = editorState.draft;
    const rawBody = stripGeneratedEbookTocSection(draft.content || '');
    if (!rawBody && !draft.summary?.trim()) {
      setFormError('請先填寫詳細教學說明或筆記內容，再生成 PDF 電子書。');
      return;
    }
    setFormError(null);
    setNotesMediaError(null);
    setIsGeneratingDraftPdf(true);
    try {
      const preparedDraft: TeachingResource = {
        ...draft,
        title: draft.title.trim() || '教學資源電子書',
        author:
          draft.author.trim() || defaultAuthorName || 'PesMath 數學領域社群',
        content: rawBody,
      };
      const generated = await generateResourceEbookPdf(preparedDraft);
      const nextContentWithToc = rawBody
        ? upsertGeneratedEbookTocSection(rawBody, generated.tocEntries)
        : draft.content || '';
      const chapterTitles = generated.tocEntries
        .filter((e) => {
          const t = e.title.replace(/\*\*/g, '').trim();
          return (
            e.id !== 'ebook-cover' &&
            t.length > 0 &&
            t !== '封面與內容提要' &&
            t !== '電子書章節目錄'
          );
        })
        .map((e) => e.title.replace(/\*\*/g, '').trim());
      const nextSummary = draft.summary.trim()
        ? draft.summary
        : chapterTitles.length > 0
          ? `收錄「${chapterTitles.slice(0, 3).join('」、「')}」${
              chapterTitles.length > 3
                ? `等 ${chapterTitles.length} 個章節／頁面`
                : ''
            }（共 ${generated.pageCount} 頁），支援站內電子書分頁閱讀與章節跳頁。`
          : `已由內文排版轉換為 PDF 電子書（共 ${generated.pageCount} 頁），支援站內分頁閱讀。`;

      setStagedFile(generated.file);
      const tocCount = generated.tocEntries.filter((e) => e.startPage > 0).length;
      const doneMsg = `已排版為 PDF 電子書（共 ${generated.pageCount} 頁 · ${(
        generated.file.size /
        (1024 * 1024)
      ).toFixed(2)} MB），並自動整理 ${tocCount} 筆章節目錄${
        !draft.summary.trim() ? '與簡介' : ''
      }！按下方「一鍵上傳並發布」即可上架。`;
      setUploadNotice(doneMsg);
      setNotesMediaNotice(doneMsg);
      setEditorState((prev) => ({
        ...prev,
        draft: {
          ...prev.draft,
          title: preparedDraft.title,
          summary: nextSummary,
          content: nextContentWithToc,
          resourceType: prev.draft.resourceType || '電子書',
        },
      }));
    } catch (err: any) {
      setFormError(err?.message || '生成 PDF 電子書失敗，請稍後再試。');
    } finally {
      setIsGeneratingDraftPdf(false);
    }
  };

  const handleGenerateAiGuideInEditor = async () => {
    const rawUrl = (editorState.draft.resourceUrl || '').trim();
    if (!stagedFile && !isPdfOrDriveFileUrl(rawUrl)) {
      setNotesMediaError('請先選取 PDF 檔案或填入有效的 PDF／Google Drive 連結。');
      return;
    }
    setIsGeneratingAiPdfGuide(true);
    setAiPdfGuideError(null);
    setAiPdfGuideNotice(null);
    setNotesMediaError(null);
    setNotesMediaNotice(null);
    setAiPdfGuideProgress('準備讀取 PDF 並以 AI 分析...');
    try {
      const result = await analyzePdfAndBuildResourceGuide({
        resource: {
          title: editorState.draft.title || stagedFile?.name || '未命名資源',
          resourceType: editorState.draft.resourceType,
          gradeBand: editorState.draft.gradeBand,
          author: editorState.draft.author || defaultAuthorName || '',
          publishedAt: editorState.draft.publishedAt,
          summary: editorState.draft.summary,
        },
        pdfFile: stagedFile,
        pdfUrl: stagedFile ? null : rawUrl,
        onProgress: (msg) => setAiPdfGuideProgress(msg),
      });
      setEditorState((prev) => ({
        ...prev,
        draft: {
          ...prev.draft,
          summary: result.summary || prev.draft.summary,
          content: result.contentMarkdown || prev.draft.content,
          topicTags:
            (prev.draft.topicTags || '').trim() || result.suggestedTags,
        },
      }));
      setShowNotesPreview(false);
      setNotesMediaNotice(
        `已由 AI 辨識共 ${result.totalPages} 頁並整理好「摘要、基本資訊、逐頁目錄導覽（${result.pageEntries.length} 頁）與重點摘要」，確認後即可儲存！`,
      );
    } catch (err: unknown) {
      setNotesMediaError(
        err instanceof Error ? err.message : 'AI 讀取 PDF 建立目錄失敗，請稍後再試。',
      );
    } finally {
      setIsGeneratingAiPdfGuide(false);
      setAiPdfGuideProgress('');
    }
  };

  const handleGenerateAiGuideForReadingResource = async (
    target: TeachingResource,
  ) => {
    const rawUrl = (target.resourceUrl || '').trim();
    if (!isPdfOrDriveFileUrl(rawUrl)) {
      setAiPdfGuideError('此資源目前沒有可直接分析的 PDF 檔案連結。');
      return;
    }
    setIsGeneratingAiPdfGuide(true);
    setAiPdfGuideError(null);
    setAiPdfGuideNotice(null);
    setAiPdfGuideProgress('準備讀取 PDF 並以 AI 分析...');
    try {
      const result = await analyzePdfAndBuildResourceGuide({
        resource: target,
        pdfUrl: rawUrl,
        onProgress: (msg) => setAiPdfGuideProgress(msg),
      });
      const updated: TeachingResource = enrichTeachingResourceMetadata({
        ...target,
        summary: result.summary || target.summary,
        content: result.contentMarkdown || target.content,
        topicTags: (target.topicTags || '').trim() || result.suggestedTags,
      });
      await onSaveResource(updated, false);
      setReadingResource(updated);
      setAiPdfGuideNotice(
        `已自動建立 ${result.pageEntries.length} 頁導讀目錄、摘要與重點說明！`,
      );
    } catch (err: unknown) {
      setAiPdfGuideError(
        err instanceof Error ? err.message : 'AI 整理說明與目錄失敗，請稍後再試。',
      );
    } finally {
      setIsGeneratingAiPdfGuide(false);
      setAiPdfGuideProgress('');
    }
  };

  const renderDirectoryRow = (entry: UnifiedResourceEntry) => {
    if (entry.kind === 'resource') {
      const res = entry.resource;
      const hasValidUrl = isSafeExternalOrLocalUrl(res.resourceUrl);
      const isInteractive = isInternalInteractiveHtmlUrl(res.resourceUrl);
      const isEbook = res.resourceType === '電子書';
      const isPdfFile = isPdfOrDriveFileUrl(res.resourceUrl);
      const openInEbookReader = isResourceEbookReadable(res);
      const resolvedShareUrl =
        hasValidUrl && !isInteractive && typeof window !== 'undefined'
          ? new URL(res.resourceUrl!, window.location.href).toString()
          : hubShareUrl;
      const formatTag = isPdfFile
        ? 'PDF'
        : isEbook
          ? '電子書'
          : isInteractive
            ? '互動'
            : res.resourceType === '公開好站精選'
              ? '網站'
              : res.resourceType === '研習心得筆記'
                ? '筆記'
                : res.resourceType === '專題講座'
                  ? '講座'
                  : '教案';

      const handleOpenDetailOrPrimary = () => {
        setReadingResource(res);
      };

      return (
        <div
          key={entry.key}
          onClick={handleOpenDetailOrPrimary}
          className="px-4 py-3.5 hover:bg-[#FBF9F5] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 text-[11px] font-bold rounded border shrink-0 ${
                  isPdfFile || isEbook
                    ? 'bg-[#1E3A8A]/8 text-[#1E3A8A] border-[#1E3A8A]/25'
                    : isInteractive
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : res.resourceType === '專題講座'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-stone-100 text-stone-700 border-stone-200'
                }`}
              >
                {formatTag}
              </span>
              <span className="text-xs font-semibold text-stone-700 shrink-0">
                {getShortGradeLabel(res.gradeBand)}
              </span>
              {res.isPinned && (
                <span className="text-xs font-semibold text-[#9A3412] inline-flex items-center gap-0.5 shrink-0">
                  <Sparkles className="w-3 h-3" />
                  精選
                </span>
              )}
              {!res.isPublic && (
                <span className="text-xs font-semibold text-amber-800 shrink-0">
                  草稿
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenDetailOrPrimary();
                }}
                className="text-left font-editorial text-base sm:text-[17px] font-bold text-stone-950 group-hover:text-[#1E3A8A] hover:text-[#1E3A8A] transition-colors leading-snug"
              >
                <HighlightedText text={res.title} query={searchQuery} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-500">
              <span className="line-clamp-1 text-stone-600">
                <HighlightedText
                  text={cleanMarkdownPlainText(res.summary)}
                  query={searchQuery}
                />
              </span>
              <span className="hidden md:inline text-stone-300">|</span>
              <span className="hidden md:inline shrink-0">
                <HighlightedText text={res.author} query={searchQuery} />
              </span>
              <span className="hidden md:inline font-mono-tabular shrink-0">
                {res.publishedAt}
              </span>
              {(() => {
                const dirReadLabel = formatResourceReadTimeLabel(res);
                if (!dirReadLabel) return null;
                return (
                  <>
                    <span className="hidden md:inline text-stone-300">·</span>
                    <span className="hidden md:inline shrink-0">{dirReadLabel}</span>
                  </>
                );
              })()}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {openInEbookReader ? (
              <button
                type="button"
                onClick={() => setViewingEbook(res)}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>閱讀電子書</span>
              </button>
            ) : (
              hasValidUrl &&
              (isInteractive ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenEmbedStage(res.resourceUrl!, res.title)
                  }
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                  <span>進入互動工具</span>
                </button>
              ) : (
                <a
                  href={res.resourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>開啟連結</span>
                </a>
              ))
            )}

            {res.content && (
              <button
                type="button"
                onClick={() => setReadingResource(res)}
                className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>說明</span>
              </button>
            )}

            {Boolean(savedDecksBySlug?.[`resource-${res.id}`]?.isPublic) &&
              onOpenArticleStaticPresentation && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenArticleStaticPresentation(buildResourceDeckPost(res))
                  }
                  title="本場講座簡報已開放前台演講（免登入即可單獨投影）"
                  className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] rounded-lg hover:bg-[#2F574A] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Presentation className="w-3.5 h-3.5 shrink-0" />
                  <span>簡報演講</span>
                </button>
              )}

            {isTeacherAdmin &&
              res.resourceType === '專題講座' &&
              res.isPublic &&
              onOpenDeckForResource && (
                <button
                  type="button"
                  onClick={() => onOpenDeckForResource(res)}
                  title="利用 AI 整理此場專題講座重點生成投影簡報"
                  className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] border border-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Presentation className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" />
                  <span>AI 簡報</span>
                </button>
              )}

            <button
              type="button"
              onClick={() => onOpenShareQr(resolvedShareUrl, res.title)}
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-600 bg-white border border-stone-200 rounded-lg hover:text-[#1E3A8A] hover:border-[#1E3A8A]/40 inline-flex items-center justify-center transition-colors"
              title="分享此資源 QR Code"
              aria-label={`分享 ${res.title} QR Code`}
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>

            {isTeacherAdmin && (
              <>
                {isResourceNeedingDriveSync(res) && (
                  <button
                    type="button"
                    disabled={syncingSingleResourceId === res.id}
                    onClick={() => void handleSingleSyncToMyDrive(res)}
                    className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-[#EFF4FA] border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A] hover:text-white disabled:opacity-60 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                    title="將此資源 PDF 與封面存進我的 Google Drive「教學資源」資料夾"
                  >
                    {syncingSingleResourceId === res.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {syncingSingleResourceId === res.id
                        ? '存入中...'
                        : '存進我的「教學資源」'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenEditModal(res)}
                  className="min-h-[36px] min-w-[36px] p-1.5 text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center transition-colors"
                  title="編輯此資源"
                  aria-label={`編輯 ${res.title}`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteResource(res)}
                  className="min-h-[36px] min-w-[36px] p-1.5 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                  title="刪除此資源"
                  aria-label={`刪除 ${res.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      );
    }

    const post = entry.post;
    const locked = checkPostLocked(post);
    const hasEmbed = isSafeExternalOrLocalUrl(post.embedUrl);
    const isInteractivePost = isInternalInteractiveHtmlUrl(post.embedUrl);

    return (
      <div
        key={entry.key}
        onClick={() => onOpenPost(post)}
        className="px-4 py-3.5 hover:bg-[#FBF9F5] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 text-[11px] font-bold rounded border bg-[#14532D]/8 text-[#14532D] border-[#14532D]/25 shrink-0">
              領域社群
            </span>
            <span className="text-xs font-semibold text-stone-700 shrink-0">
              {post.academicYear}
            </span>
            {post.isFeatured && (
              <span className="text-xs font-semibold text-[#9A3412] shrink-0">
                精選
              </span>
            )}
            {locked && (
              <span className="text-xs font-semibold text-amber-800 inline-flex items-center gap-1 shrink-0">
                <Lock className="w-3 h-3" />
                已鎖定 · 限校內教師
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPost(post);
              }}
              className="text-left font-editorial text-base sm:text-[17px] font-bold text-stone-950 group-hover:text-[#1E3A8A] hover:text-[#1E3A8A] transition-colors leading-snug"
            >
              <HighlightedText text={post.title} query={searchQuery} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-500">
            <span className="line-clamp-1 text-stone-600">
              {locked ? (
                '此內容已鎖定，限校內教師觀看，請先登入教師帳號。'
              ) : (
                <HighlightedText text={post.summary} query={searchQuery} />
              )}
            </span>
            <span className="hidden md:inline text-stone-300">|</span>
            <span className="hidden md:inline shrink-0">
              <HighlightedText text={post.author} query={searchQuery} />
            </span>
            <span className="hidden md:inline font-mono-tabular shrink-0">
              {post.publishedAt}
            </span>
            {!locked && (
              <>
                <span className="hidden md:inline text-stone-300">·</span>
                <span className="hidden md:inline shrink-0">
                  {formatPostReadTimeLabel(post)}
                </span>
              </>
            )}
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {Boolean(savedDecksBySlug?.[post.slug]?.isPublic) &&
            onOpenArticleStaticPresentation && (
              <button
                type="button"
                onClick={() => onOpenArticleStaticPresentation(post)}
                title="本篇簡報已開放前台演講（不需登入即可單獨投影報告）"
                className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] rounded-lg hover:bg-[#2F574A] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Presentation className="w-3.5 h-3.5 shrink-0" />
                <span>簡報演講</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => onOpenPost(post)}
            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {locked ? (
              <Lock className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{locked ? '請登入觀看' : '閱讀全文'}</span>
          </button>

          {!locked &&
            hasEmbed &&
            (isInteractivePost ? (
              <button
                type="button"
                onClick={() => onOpenEmbedStage(post.embedUrl!, post.title)}
                className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                <span>互動舞台</span>
              </button>
            ) : isEmbeddedReaderDocumentUrl(post.embedUrl) ? (
              <button
                type="button"
                onClick={() =>
                  setViewingEbook({
                    id: post.slug,
                    title: post.title,
                    gradeBand: '跨年級通用',
                    resourceType: '自製教案 / 學習單',
                    sourceOrigin: '原創自製',
                    topicTags: post.category,
                    summary: post.summary,
                    content: post.content || '',
                    resourceUrl: post.embedUrl || '',
                    author: post.author,
                    publishedAt: post.publishedAt,
                    isPinned: Boolean(post.isFeatured),
                    isPublic: post.status === 'Published',
                  })
                }
                className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>閱讀電子書</span>
              </button>
            ) : (
              <a
                href={post.embedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>附件</span>
              </a>
            ))}
        </div>
      </div>
    );
  };

  const renderCardArticle = (
    entry: UnifiedResourceEntry,
    _isCardFocused: boolean,
  ) => {
    const cardFocusClasses =
      'bg-white border-2 border-stone-400/80 shadow-[0_6px_18px_-4px_rgba(28,25,23,0.12)] hover:border-[#1E3A8A] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.18)]';

    if (entry.kind === 'resource') {
      const res = entry.resource;
      const tags = parseTopicTags(res.topicTags);
      const hasValidUrl = isSafeExternalOrLocalUrl(res.resourceUrl);
      const isInteractive = isInternalInteractiveHtmlUrl(res.resourceUrl);
      const openInEbookReader = isResourceEbookReadable(res);
      const coverTheme = resolveResourceCoverTheme(res);
      const readLabel = formatResourceReadTimeLabel(res);
      const resolvedShareUrl =
        hasValidUrl && !isInteractive && typeof window !== 'undefined'
          ? new URL(res.resourceUrl!, window.location.href).toString()
          : hubShareUrl;

      return (
        <article
          key={entry.key}
          onClick={() => setReadingResource(res)}
          className={`h-full w-full rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 cursor-pointer group ${cardFocusClasses}`}
        >
          <div className="flex-1 flex flex-col">
            <div className={`h-1.5 w-full shrink-0 ${coverTheme.topBarGradient}`} />
            <CoverImageFrame
              src={resolveResourceCoverSrc(res)}
              alt={res.title}
              variant="card"
              hoverZoom
              fallbackCover={{
                title: res.title,
                kicker: `${formatResourceGradeBand(res.gradeBand)} · ${res.resourceType}`,
                subtitle: res.summary,
                footerLeft: res.author,
                footerRight: res.publishedAt,
                theme: coverTheme,
              }}
            />
            <div className="px-3.5 pt-2.5 pb-0 sm:p-5 sm:pb-0 space-y-1.5 sm:space-y-2.5">
              <div className="flex flex-wrap max-md:flex-nowrap max-md:overflow-x-auto max-md:no-scrollbar max-md:whitespace-nowrap items-center gap-x-2 gap-y-1 text-[12px] sm:text-xs font-medium text-stone-500">
                <span className="text-[#1E3A8A] font-semibold">
                  {formatResourceGradeBand(res.gradeBand)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <HighlightedText text={res.resourceType} query={searchQuery} />
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <HighlightedText text={res.sourceOrigin} query={searchQuery} />
                </span>
                {readLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{readLabel}</span>
                  </>
                )}
                {res.isPinned && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#9A3412] font-semibold inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      <span>精選</span>
                    </span>
                  </>
                )}
                {!res.isPublic && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-800 font-semibold">
                      草稿（僅管理員可見）
                    </span>
                  </>
                )}
              </div>

              <h3 className="font-editorial text-[20px] sm:text-lg font-bold text-stone-950 leading-snug line-clamp-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setReadingResource(res);
                  }}
                  className="text-left group-hover:text-[#1E3A8A] hover:text-[#1E3A8A] transition-colors"
                >
                  <HighlightedText text={res.title} query={searchQuery} />
                </button>
              </h3>

              <p className="text-[15px] sm:text-sm text-stone-600 leading-relaxed max-md:line-clamp-2 line-clamp-3 whitespace-pre-line">
                <HighlightedText
                  text={cleanMarkdownPlainText(res.summary)}
                  query={searchQuery}
                />
              </p>

              {(() => {
                const activeSearch = searchQuery.trim();
                if (!activeSearch) return null;
                const tocMeta = resolveBookTocMeta(res, []);
                const matchedChapters = tocMeta.entries.filter((ch) =>
                  doesTextMatchQuery(
                    [
                      ch.order || '',
                      ch.category || '',
                      ch.grade || '',
                      ch.title,
                      ch.designer || '',
                    ].join(' '),
                    activeSearch,
                  ),
                );
                if (matchedChapters.length > 0) {
                  return (
                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/75 border border-amber-200/80 text-xs text-stone-700 leading-snug">
                      <span className="font-semibold text-amber-900 mr-1">
                        符合章節：
                      </span>
                      {matchedChapters.slice(0, 2).map((ch, idx) => (
                        <React.Fragment key={ch.id}>
                          {idx > 0 && <span className="mx-1 text-stone-400">·</span>}
                          <HighlightedText
                            text={ch.order ? `${ch.order} ${ch.title}` : ch.title}
                            query={activeSearch}
                          />
                        </React.Fragment>
                      ))}
                      {matchedChapters.length > 2 && (
                        <span className="ml-1 text-[11px] text-amber-800">
                          等 {matchedChapters.length} 個章節
                        </span>
                      )}
                    </div>
                  );
                }
                const plainSummary = cleanMarkdownPlainText(res.summary);
                const visibleFieldsMatched = doesTextMatchQuery(
                  [
                    res.title,
                    plainSummary,
                    res.topicTags,
                    res.author,
                    res.resourceType,
                    res.sourceOrigin,
                  ].join(' '),
                  activeSearch,
                );
                if (!visibleFieldsMatched && res.content) {
                  const snippet = extractMatchSnippet(
                    cleanMarkdownPlainText(res.content),
                    activeSearch,
                  );
                  if (snippet) {
                    return (
                      <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/75 border border-amber-200/80 text-xs text-stone-700 leading-snug line-clamp-2">
                        <span className="font-semibold text-amber-900 mr-1">
                          符合內文：
                        </span>
                        <HighlightedText text={snippet} query={activeSearch} />
                      </div>
                    );
                  }
                }
                return null;
              })()}

              {tags.length > 0 && (
                <div className="text-[13px] sm:text-xs text-stone-500 flex flex-wrap gap-x-2.5 gap-y-1 pt-0.5 max-md:flex-nowrap max-md:overflow-x-auto max-md:no-scrollbar max-md:whitespace-nowrap">
                  {tags.map((tag) => (
                    <span key={tag} className="shrink-0">
                      #<HighlightedText text={tag} query={searchQuery} />
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="px-3.5 pb-3 pt-2 mt-2 sm:px-5 sm:pb-5 sm:pt-3 sm:mt-4 border-t border-stone-100 space-y-1.5 sm:space-y-3">
            <div className="flex items-center justify-between gap-2 text-[12px] sm:text-xs text-stone-500">
              <span className="truncate">
                <HighlightedText text={res.author} query={searchQuery} />
              </span>
              <span className="font-mono-tabular shrink-0">{res.publishedAt}</span>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5 sm:gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {Boolean(res.content || res.summary) && (
                <button
                  type="button"
                  onClick={() => setReadingResource(res)}
                  className="min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">說明</span>
                  <span className="hidden sm:inline">說明／目錄</span>
                </button>
              )}

              {openInEbookReader ? (
                <button
                  type="button"
                  onClick={() => setViewingEbook(res)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>閱讀電子書</span>
                </button>
              ) : (
                hasValidUrl &&
                (isInteractive ? (
                  <button
                    type="button"
                    onClick={() => onOpenEmbedStage(res.resourceUrl!, res.title)}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                    <span>進入互動工具</span>
                  </button>
                ) : (
                  <a
                    href={res.resourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>開啟資源連結</span>
                  </a>
                ))
              )}

              <button
                type="button"
                onClick={() => onOpenShareQr(resolvedShareUrl, res.title)}
                className="min-h-[38px] min-w-[38px] p-1.5 text-xs font-medium text-stone-600 bg-white border border-stone-200 rounded-lg hover:text-[#1E3A8A] hover:border-[#1E3A8A]/40 inline-flex items-center justify-center transition-colors shrink-0"
                title="分享此資源 QR Code"
                aria-label={`分享 ${res.title} QR Code`}
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>

              {Boolean(savedDecksBySlug?.[`resource-${res.id}`]?.isPublic) &&
                onOpenArticleStaticPresentation && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenArticleStaticPresentation(buildResourceDeckPost(res))
                    }
                    title="本場講座簡報已開放前台演講（免登入即可單獨投影）"
                    className="min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] rounded-lg hover:bg-[#2F574A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs shrink-0"
                  >
                    <Presentation className="w-3.5 h-3.5 shrink-0" />
                    <span>簡報演講</span>
                  </button>
                )}

              {isTeacherAdmin && (
                <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 min-w-0 max-w-full">
                  {res.resourceType === '專題講座' &&
                    res.isPublic &&
                    onOpenDeckForResource && (
                      <button
                        type="button"
                        onClick={() => onOpenDeckForResource(res)}
                        title="利用 AI 整理此場專題講座重點生成投影簡報"
                        className="min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] border border-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs"
                      >
                        <Presentation className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" />
                        <span>AI 簡報</span>
                      </button>
                    )}
                  {isResourceNeedingDriveSync(res) && (
                    <button
                      type="button"
                      disabled={syncingSingleResourceId === res.id}
                      onClick={() => void handleSingleSyncToMyDrive(res)}
                      className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-[#EFF4FA] border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A] hover:text-white disabled:opacity-60 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                      title="將此資源 PDF 與封面存進我的 Google Drive「教學資源」資料夾"
                    >
                      {syncingSingleResourceId === res.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {syncingSingleResourceId === res.id
                          ? '存入中...'
                          : '存進「教學資源」'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(res)}
                    className="min-h-[38px] min-w-[38px] sm:min-w-0 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                    title="編輯此資源"
                    aria-label={`編輯 ${res.title}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">編輯</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteResource(res)}
                    className="min-h-[38px] min-w-[38px] p-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                    title="刪除此資源"
                    aria-label={`刪除 ${res.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </article>
      );
    }

    const post = entry.post;
    const locked = checkPostLocked(post);
    const hasEmbed = isSafeExternalOrLocalUrl(post.embedUrl);
    const isInteractivePost = isInternalInteractiveHtmlUrl(post.embedUrl);

    return (
      <article
        key={entry.key}
        onClick={() => onOpenPost(post)}
        className={`h-full w-full rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 cursor-pointer group ${cardFocusClasses}`}
      >
        <div className="flex-1 flex flex-col">
          <div className="h-1.5 w-full bg-[#14532D] shrink-0" />
          {!locked && (
            <CoverImageFrame
              src={resolvePostCoverImageUrl(post)}
              alt={post.title}
              variant="card"
              hoverZoom
              fallbackCover={buildPostFallbackCover(post)}
            />
          )}
          <div className="p-5 pb-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] sm:text-xs font-medium text-stone-500">
              <span className="text-[#14532D] font-semibold">
                領域社群教學資源文章
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <HighlightedText text={post.academicYear} query={searchQuery} />
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <HighlightedText
                  text={formatCategoryDisplay(post.category)}
                  query={searchQuery}
                />
              </span>
              {!locked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatPostReadTimeLabel(post)}</span>
                </>
              )}
              {post.isFeatured && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#9A3412] font-semibold">精選</span>
                </>
              )}
              {locked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-800 font-semibold inline-flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    已鎖定 · 限校內教師觀看
                  </span>
                </>
              )}
            </div>

            <h3 className="font-editorial text-[22px] sm:text-lg font-bold text-stone-950 leading-snug">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPost(post);
                }}
                className="text-left group-hover:text-[#1E3A8A] hover:text-[#1E3A8A] transition-colors"
              >
                <HighlightedText text={post.title} query={searchQuery} />
              </button>
            </h3>

            <p className="text-[16px] sm:text-sm text-stone-600 leading-relaxed line-clamp-3">
              {locked ? (
                '此內容已鎖定，限校內教師才能觀看，請先登入教師帳號解鎖。'
              ) : (
                <HighlightedText text={post.summary} query={searchQuery} />
              )}
            </p>
            {!locked &&
              searchQuery.trim() !== '' &&
              !doesTextMatchQuery(
                [post.title, post.summary, post.category, post.author, post.academicYear].join(
                  ' ',
                ),
                searchQuery,
              ) &&
              (() => {
                const snippet = extractMatchSnippet(
                  cleanMarkdownPlainText(post.content),
                  searchQuery,
                );
                if (!snippet) return null;
                return (
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/75 border border-amber-200/80 text-xs text-stone-700 leading-snug line-clamp-2">
                    <span className="font-semibold text-amber-900 mr-1">
                      符合內文：
                    </span>
                    <HighlightedText text={snippet} query={searchQuery} />
                  </div>
                );
              })()}
          </div>
        </div>

        <div className="px-5 pb-4 sm:pb-5 pt-3 mt-3 sm:mt-4 border-t border-stone-100 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2 text-[13px] sm:text-xs text-stone-500">
            <span className="truncate">
              <HighlightedText text={post.author} query={searchQuery} />
            </span>
            <span className="font-mono-tabular shrink-0">{post.publishedAt}</span>
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {Boolean(savedDecksBySlug?.[post.slug]?.isPublic) &&
              onOpenArticleStaticPresentation && (
                <button
                  type="button"
                  onClick={() => onOpenArticleStaticPresentation(post)}
                  title="本篇簡報已開放前台演講（不需登入即可單獨投影報告）"
                  className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] rounded-lg hover:bg-[#2F574A] inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                >
                  <Presentation className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span>簡報演講</span>
                </button>
              )}
            <button
              type="button"
              onClick={() => onOpenPost(post)}
              className="min-h-[42px] sm:min-h-[38px] px-4 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors"
            >
              {locked ? (
                <Lock className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              ) : (
                <BookOpen className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              )}
              <span>{locked ? '請登入觀看' : '閱讀期刊全文'}</span>
            </button>

            {!locked &&
              hasEmbed &&
              (isInteractivePost ? (
                <button
                  type="button"
                  onClick={() => onOpenEmbedStage(post.embedUrl!, post.title)}
                  className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors"
                >
                  <MonitorPlay className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span>開啟互動舞台</span>
                </button>
              ) : isEmbeddedReaderDocumentUrl(post.embedUrl) ? (
                <button
                  type="button"
                  onClick={() =>
                    setViewingEbook({
                      id: post.slug,
                      title: post.title,
                      gradeBand: '跨年級通用',
                      resourceType: '自製教案 / 學習單',
                      sourceOrigin: '原創自製',
                      topicTags: post.category,
                      summary: post.summary,
                      content: post.content || '',
                      resourceUrl: post.embedUrl || '',
                      author: post.author,
                      publishedAt: post.publishedAt,
                      isPinned: Boolean(post.isFeatured),
                      isPublic: post.status === 'Published',
                    })
                  }
                  className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors"
                >
                  <BookOpen className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span>閱讀電子書</span>
                </button>
              ) : (
                <a
                  href={post.embedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span>附件資源</span>
                </a>
              ))}
          </div>
        </div>
      </article>
    );
  };

  const hasSubModalOpen = Boolean(
    readingResource || viewingEbook || (editorState.isOpen && isTeacherAdmin),
  );

  return (
    <>
      <div
        className={`fixed inset-0 z-[45] bg-[#FBF9F5] flex flex-col overflow-hidden ${
          hasSubModalOpen ? 'pointer-events-none' : ''
        }`}
        role="dialog"
        aria-modal="true"
        aria-hidden={hasSubModalOpen}
        aria-labelledby="resources-hub-title"
      >
      {/* Top Bar */}
      <header className="bg-white border-b border-stone-200 px-3 sm:px-6 py-2 sm:py-3 shrink-0">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-2 sm:px-3 py-1 text-xs sm:text-sm font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 hover:text-stone-950 inline-flex items-center gap-1 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">返回</span>
            </button>
            <div className="min-w-0">
              <h1
                id="resources-hub-title"
                className="font-editorial text-[15px] sm:text-xl font-bold text-stone-950 truncate"
              >
                國小數學教學資源平台
              </h1>
              <p className="text-xs text-stone-500 hidden sm:block truncate">
                公開免登入瀏覽 · 整合自製教案、數位互動工具、研習心得筆記與領域社群教學資源
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onOpenShareQr(hubShareUrl, '國小數學教學資源平台')
              }
              className="min-h-[36px] min-w-[36px] px-2 sm:px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[#1E3A8A]/50 hover:text-[#1E3A8A] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              title="產生本平台專屬 QR Code 供老師掃碼使用"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">平台 QR</span>
            </button>

            {isTeacherAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal()}
                  className="min-h-[36px] px-2.5 sm:px-3 py-1 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1 sm:gap-1.5 transition-colors shadow-2xs whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">新增</span>
                  <span className="hidden sm:inline">新增 / 傳 PDF</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center transition-colors"
              aria-label="關閉教學資源平台"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Single-Row Compact Filter Bar + Quick Topic Filter Tags */}
      <div className="shrink-0 bg-white border-b border-stone-200 px-3 sm:px-6 py-1.5 sm:py-2 z-20">
        <div className="max-w-7xl mx-auto space-y-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div className="relative flex-1 min-w-[78px]">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2 sm:left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`搜尋 (${typeCounts['全部類型']})...`}
                aria-label="搜尋教學資源"
                className="w-full h-9 pl-7 sm:pl-8 pr-6 sm:pr-7 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋"
                  className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="篩選教學資源分類"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as TypeFilter);
                scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className={`w-[100px] sm:w-36 md:w-44 shrink-0 h-9 px-1.5 sm:px-2.5 text-[11px] sm:text-xs font-medium rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate border ${
                typeFilter !== '全部類型'
                  ? 'bg-[#EFF4FA] border-[#1E3A8A]/40 text-[#1E3A8A] font-semibold'
                  : 'bg-[#FBF9F5] border-stone-200 text-stone-800'
              }`}
            >
              <option value="全部類型">
                分類 ({filteredEntries.length})
              </option>
              {CATEGORY_META.filter(
                (meta) =>
                  (typeCounts[meta.id] ?? 0) > 0 ||
                  (filteredTypeCounts[meta.id] ?? 0) > 0 ||
                  typeFilter === meta.id,
              ).map((meta) => (
                <option key={meta.id} value={meta.id}>
                  {meta.shortLabel} ({filteredTypeCounts[meta.id] ?? 0})
                </option>
              ))}
            </select>

            <select
              aria-label="篩選年段"
              value={gradeFilter}
              onChange={(e) => {
                setGradeFilter(e.target.value as GradeFilter);
                scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className={`w-[76px] sm:w-28 md:w-36 shrink-0 h-9 px-1.5 sm:px-2.5 text-[11px] sm:text-xs font-medium rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate border ${
                gradeFilter !== '全部年段'
                  ? 'bg-[#EFF4FA] border-[#1E3A8A]/40 text-[#1E3A8A] font-semibold'
                  : 'bg-[#FBF9F5] border-stone-200 text-stone-800'
              }`}
            >
              {(
                [
                  '全部年段',
                  ...RESOURCE_GRADE_BANDS.filter((g) => g !== '跨年級通用'),
                ] as GradeFilter[]
              ).map((grade) => (
                <option key={grade} value={grade}>
                  {grade === '全部年段' ? '年段' : getShortGradeLabel(grade)}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="hidden sm:inline-flex h-9 px-2 items-center text-xs font-semibold text-[var(--site-primary)] hover:underline whitespace-nowrap shrink-0"
              >
                重設
              </button>
            )}

            {/* Mobile single-tap view switcher */}
            <button
              type="button"
              onClick={() =>
                handleChangeViewMode(viewMode === 'cards' ? 'directory' : 'cards')
              }
              aria-label={
                viewMode === 'cards' ? '切換為目錄檢視' : '切換為卡片檢視'
              }
              title={viewMode === 'cards' ? '切換為目錄列表' : '切換為大卡片'}
              className="md:hidden h-9 px-2 text-[11px] font-semibold text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:text-[var(--site-primary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {viewMode === 'cards' ? (
                <>
                  <List className="w-3.5 h-3.5 shrink-0" />
                  <span>目錄</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>卡片</span>
                </>
              )}
            </button>

            <div
              className="hidden md:inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
              role="group"
              aria-label="切換瀏覽檢視模式"
            >
              <button
                type="button"
                onClick={() => handleChangeViewMode('directory')}
                className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  viewMode === 'directory'
                    ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>目錄</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('cards')}
                className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  viewMode === 'cards'
                    ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>卡片</span>
              </button>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-mono-tabular text-stone-500 whitespace-nowrap">
                顯示 {visibleEntries.length} / {typeCounts['全部類型']} 筆
              </span>
              <button
                type="button"
                onClick={resetAllFilters}
                className="sm:hidden h-7 px-2 text-xs font-semibold text-[var(--site-primary)] hover:underline whitespace-nowrap"
              >
                重設
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Pinned Admin Google Drive Sync Bar (always visible without scrolling when items need saving) */}
      {isTeacherAdmin &&
        (localOrUnsyncedResources.length > 0 ||
          isFolderConfigOpen ||
          Boolean(driveFolderNotice)) && (
          <div className="shrink-0 bg-[#EFF4FA] border-b border-[#1E3A8A]/20 px-3.5 sm:px-6 py-2 z-10 text-xs">
            <div className="max-w-7xl mx-auto space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FolderOpen className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span className="font-semibold text-stone-900 truncate">
                    {localOrUnsyncedResources.length > 0
                      ? `有 ${localOrUnsyncedResources.length} 筆站內資源尚未存進 Google Drive「教學資源」`
                      : savedCustomDriveFolderId
                        ? `雲端存放資料夾：${savedCustomDriveFolderId.slice(0, 14)}…`
                        : '雲端存放位置：Google Drive「教學資源」資料夾'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsFolderConfigOpen((prev) => !prev)}
                    className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[#1E3A8A]/50 hover:text-[#1E3A8A] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {savedCustomDriveFolderId
                        ? '變更 Drive 資料夾'
                        : '指定 Drive 資料夾'}
                    </span>
                  </button>

                  {onSyncResourcesToMyDrive &&
                    localOrUnsyncedResources.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleBatchSyncToMyDrive()}
                        disabled={isSyncingToMyDrive || isSyncing}
                        className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs"
                      >
                        {isSyncingToMyDrive ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isSyncingToMyDrive
                            ? '上傳與同步中...'
                            : `存進我的「教學資源」(${localOrUnsyncedResources.length})`}
                        </span>
                      </button>
                    )}
                </div>
              </div>

              {isFolderConfigOpen && (
                <div className="pt-2 border-t border-[#1E3A8A]/15 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={customDriveFolderInput}
                    onChange={(e) => setCustomDriveFolderInput(e.target.value)}
                    placeholder="貼上 Google Drive「教學資源」資料夾網址或 ID（留空則自動偵測）"
                    className="flex-1 min-h-[36px] px-3 py-1 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleSaveCustomDriveFolder}
                      className="min-h-[36px] px-3 py-1 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>套用</span>
                    </button>
                    {savedCustomDriveFolderId && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomDriveFolderInput('');
                          writeCustomResourcesDriveFolderId('');
                          setSavedCustomDriveFolderId('');
                          setIsFolderConfigOpen(false);
                          setDriveFolderNotice({
                            text: '已恢復為自動偵測「教學資源」資料夾。',
                          });
                        }}
                        className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-600 bg-white border border-stone-200 rounded-lg hover:bg-stone-100"
                      >
                        清除設定
                      </button>
                    )}
                  </div>
                </div>
              )}

              {driveFolderNotice && (
                <div
                  className={`px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                    driveFolderNotice.isError
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span>{driveFolderNotice.text}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {driveFolderNotice.folderUrl && (
                      <a
                        href={driveFolderNotice.folderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#1E3A8A] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>開啟 Drive 資料夾</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setDriveFolderNotice(null)}
                      aria-label="關閉通知"
                      className="p-0.5 text-stone-500 hover:text-stone-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      {/* Main Workspace: Scrollable Grouped Directory OR Card Grid */}
      <div
        key={`hub-scroll-${viewMode}`}
        ref={scrollAreaRef}
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain ${
          viewMode === 'cards' && !hasSubModalOpen
            ? 'snap-y max-lg:snap-mandatory [@media(pointer:coarse)]:snap-mandatory lg:[@media(pointer:fine)]:snap-proximity scroll-pt-3 scroll-pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:scroll-pb-24'
            : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-[calc(8.5rem+env(safe-area-inset-bottom))] sm:pb-36 space-y-6">
            {/* Compact Admin Notices & Errors */}
            {syncError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900">
                {syncError}
              </div>
            )}

            {isTeacherAdmin && !hasRemoteResourcesTab && (
              <div className="px-4 py-2.5 bg-[#F7F4EE] border border-stone-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-stone-700 snap-start scroll-mt-3">
                <span>
                  尚未建立試算表 <code className="font-mono-tabular bg-white px-1 py-0.5 rounded border border-stone-200">Resources</code> 分頁，目前使用精選與本機資料。
                </span>
                {Boolean(spreadsheetId) && (
                  <button
                    type="button"
                    onClick={handleTriggerSeedSync}
                    disabled={isSyncingSeedBatch || isSyncing}
                    className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isSyncingSeedBatch ? '建立同步中...' : '一鍵建立並同步'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Resources Listing: Grouped Directory or Empty State */}
            <div>
              {groupedDirectorySections.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 max-w-lg mx-auto my-8">
                  <FolderOpen className="w-8 h-8 text-stone-400 mx-auto" />
                  <div className="font-editorial text-lg font-semibold text-stone-900">
                    找不到符合條件的教學資源
                  </div>
                  <p className="text-sm text-stone-500 max-w-md mx-auto">
                    請試著放寬分類或年段篩選條件，或清除搜尋關鍵字查看全部公開教案與研習筆記。
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                    >
                      顯示全部教學資源
                    </button>
                  )}
                </div>
              ) : viewMode === 'cards' ? (
                <div className="space-y-6">
                  {groupedDirectorySections.map((section) => (
                    <section key={section.id} id={`hub-sec-${section.id}`} className="space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-300 snap-start snap-always scroll-mt-3">
                        <h2 className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate">
                          {section.fullLabel}
                        </h2>
                        <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                          {section.entries.length} 筆
                        </span>
                      </div>
                      <VerticalCardStream
                        items={section.entries}
                        getKey={(entry) => entry.key}
                        ariaLabel={`${section.fullLabel}滑動卡片列表`}
                        renderCard={(entry) => renderCardArticle(entry, false)}
                      />
                    </section>
                  ))}
                  <div aria-hidden="true" className="h-px snap-end" />
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedDirectorySections.map((section) => (
                    <section
                      key={section.id}
                      id={`hub-sec-${section.id}`}
                      className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                    >
                      <div className="px-4 py-2.5 border-b border-stone-200 bg-[#F7F4EE] flex items-center justify-between gap-2">
                        <h2 className="font-editorial text-sm sm:text-base font-bold text-stone-950 truncate">
                          {section.fullLabel}
                        </h2>
                        <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                          {section.entries.length} 筆
                        </span>
                      </div>
                      <div className="divide-y divide-stone-100">
                        {section.entries.map((entry) => renderDirectoryRow(entry))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Modal: Resource Detail / Reflection Reader */}
      {readingResource && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resource-detail-title"
          onClick={() => setReadingResource(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs font-medium text-stone-500 truncate">
                <span className="text-[#1E3A8A] font-semibold">
                  {formatResourceGradeBand(readingResource.gradeBand)}
                </span>
                <span className="mx-1.5">·</span>
                <span>
                  <HighlightedText
                    text={readingResource.resourceType}
                    query={searchQuery}
                  />
                </span>
                <span className="mx-1.5">·</span>
                <span>
                  <HighlightedText
                    text={readingResource.sourceOrigin}
                    query={searchQuery}
                  />
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReadingResource(null);
                }}
                className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center"
                aria-label="關閉詳情"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-4">
              <h2
                id="resource-detail-title"
                className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 leading-snug"
              >
                <HighlightedText text={readingResource.title} query={searchQuery} />
              </h2>

              <div className="text-xs text-stone-500 flex flex-wrap items-center gap-x-3 gap-y-1 pb-3 border-b border-stone-100">
                <span>
                  提供者：
                  <HighlightedText
                    text={readingResource.author}
                    query={searchQuery}
                  />
                </span>
                <span className="font-mono-tabular">
                  更新日期：{readingResource.publishedAt}
                </span>
                {(() => {
                  const detailReadLabel =
                    formatResourceReadTimeLabel(readingResource);
                  if (!detailReadLabel) return null;
                  return <span>{detailReadLabel}</span>;
                })()}
                {parseTopicTags(readingResource.topicTags).length > 0 && (
                  <span>
                    單元標籤：
                    <HighlightedText
                      text={parseTopicTags(readingResource.topicTags)
                        .map((t) => `#${t}`)
                        .join(' ')}
                      query={searchQuery}
                    />
                  </span>
                )}
              </div>

              <CoverImageFrame
                src={resolveResourceCoverSrc(readingResource)}
                alt={readingResource.title}
                variant="detail"
                fallbackCover={{
                  title: readingResource.title,
                  kicker: `${formatResourceGradeBand(readingResource.gradeBand)} · ${readingResource.resourceType}`,
                  subtitle: readingResource.summary,
                  footerLeft: readingResource.author,
                  footerRight: readingResource.publishedAt,
                  theme: resolveResourceCoverTheme(readingResource),
                }}
              />

              {(() => {
                const directoryMeta =
                  buildResourceDirectoryOverview(readingResource);
                const autoOverviewFallback =
                  directoryMeta.entries.length > 0
                    ? `收錄「${directoryMeta.entries
                        .slice(0, 3)
                        .map((e) => e.title.replace(/\*\*/g, '').trim())
                        .filter(Boolean)
                        .join('」、「')}」${
                        directoryMeta.entries.length > 3
                          ? `等 ${directoryMeta.entries.length} 個章節／頁面`
                          : ''
                      }，點選下方章節或「閱讀電子書」即可瀏覽完整內容。`
                    : '';
                const displaySummary =
                  cleanMarkdownPlainText(readingResource.summary) ||
                  autoOverviewFallback;
                const cleanNotesBody = stripGeneratedEbookTocSection(
                  readingResource.content || '',
                );
                return (
                  <div className="p-4 bg-[#F7F4EE] border border-stone-200 rounded-xl text-sm text-stone-800 leading-relaxed whitespace-pre-line">
                    <HighlightedText
                      text={
                        displaySummary ||
                        cleanMarkdownPlainText(cleanNotesBody).slice(0, 220)
                      }
                      query={searchQuery}
                    />
                  </div>
                );
              })()}

              {(() => {
                const directoryMeta =
                  buildResourceDirectoryOverview(readingResource);
                const isBuiltInBook = hasBuiltInStaticToc(readingResource);
                const canOpenEbook = isResourceEbookReadable(readingResource);
                const cleanNotesBody = stripGeneratedEbookTocSection(
                  readingResource.content || '',
                );
                if (directoryMeta.entries.length === 0) {
                  return (
                    <div className="space-y-3">
                      {cleanNotesBody ? (
                        canOpenEbook ? (
                          <details className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                            <summary className="px-4 py-2.5 text-xs font-semibold text-stone-700 bg-[#FBF9F5] cursor-pointer hover:bg-stone-100 transition-colors select-none">
                              檢視原始導讀與備註（已可於電子書完整閱覽）
                            </summary>
                            <div className="p-4 border-t border-stone-200">
                              <SafeMarkdownNotes
                                content={cleanNotesBody}
                                highlightQuery={searchQuery}
                                onOpenLinkedPdf={(url, title) =>
                                  handleOpenLinkedNotesPdf(url, title, readingResource)
                                }
                              />
                            </div>
                          </details>
                        ) : (
                          <div className="p-4 rounded-xl border border-stone-200 bg-white">
                            <SafeMarkdownNotes
                              content={cleanNotesBody}
                              highlightQuery={searchQuery}
                              onOpenLinkedPdf={(url, title) =>
                                handleOpenLinkedNotesPdf(url, title, readingResource)
                              }
                            />
                          </div>
                        )
                      ) : null}
                      <div className="px-4 py-3 rounded-xl border border-stone-200 bg-[#FBF9F5] text-xs text-stone-600 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <BookOpen className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                          <span>
                            {canOpenEbook
                              ? '完整全書章節與詳細內容請點擊下方「閱讀電子書」瀏覽。'
                              : '完整內容請點擊下方主要連結開啟瀏覽。'}
                          </span>
                        </div>
                        {isTeacherAdmin &&
                          !(
                            typeof window !== 'undefined' &&
                            window.location.hostname.endsWith('.github.io')
                          ) &&
                          isPdfOrDriveFileUrl(readingResource.resourceUrl) && (
                            <button
                              type="button"
                              disabled={isGeneratingAiPdfGuide}
                              onClick={() =>
                                void handleGenerateAiGuideForReadingResource(
                                  readingResource,
                                )
                              }
                              className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-[#0F766E]/35 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/15 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors shrink-0"
                            >
                              {isGeneratingAiPdfGuide ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isGeneratingAiPdfGuide
                                  ? aiPdfGuideProgress || 'AI 分析中...'
                                  : 'AI 整理說明與逐頁目錄'}
                              </span>
                            </button>
                          )}
                      </div>
                      {aiPdfGuideError && (
                        <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-700">
                          {aiPdfGuideError}
                        </div>
                      )}
                      {aiPdfGuideNotice && (
                        <div className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-700">
                          {aiPdfGuideNotice}
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <div className="space-y-3">
                  <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                    <div className="px-4 py-3 bg-[#FBF9F5] border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <List className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                        <span className="text-sm font-bold text-stone-900">
                          資源目錄
                        </span>
                        <span className="text-xs font-medium text-stone-500">
                          · {directoryMeta.sourceLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isTeacherAdmin &&
                          !isBuiltInBook &&
                          !(
                            typeof window !== 'undefined' &&
                            window.location.hostname.endsWith('.github.io')
                          ) &&
                          isPdfOrDriveFileUrl(readingResource.resourceUrl) && (
                            <button
                              type="button"
                              disabled={isGeneratingAiPdfGuide}
                              onClick={() =>
                                void handleGenerateAiGuideForReadingResource(
                                  readingResource,
                                )
                              }
                              className="px-2 py-1 text-[11px] font-semibold rounded-md border border-[#0F766E]/35 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/15 disabled:opacity-60 inline-flex items-center gap-1 transition-colors"
                            >
                              {isGeneratingAiPdfGuide ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              <span>
                                {isGeneratingAiPdfGuide
                                  ? aiPdfGuideProgress || 'AI 分析中...'
                                  : 'AI 重整說明與目錄'}
                              </span>
                            </button>
                          )}
                        <span className="text-[11px] font-medium text-[#1E3A8A]">
                          {canOpenEbook
                            ? '詳細內文請點選章節或下方「閱讀電子書」'
                            : '完整內容請見下方主資源連結'}
                        </span>
                      </div>
                    </div>
                    {aiPdfGuideError && (
                      <div className="px-4 py-2 border-b border-rose-200 bg-rose-50 text-xs text-rose-700">
                        {aiPdfGuideError}
                      </div>
                    )}
                    {aiPdfGuideNotice && (
                      <div className="px-4 py-2 border-b border-emerald-200 bg-emerald-50 text-xs text-emerald-700">
                        {aiPdfGuideNotice}
                      </div>
                    )}

                    <div className="divide-y divide-stone-100">
                      {directoryMeta.entries.map((entry) => {
                        const isSub = entry.level === 2;
                        const rowBody = (
                          <>
                            <div
                              className={`flex items-start gap-2.5 min-w-0 flex-1 ${
                                isSub ? 'pl-6 sm:pl-8' : ''
                              }`}
                            >
                              {!isSub && entry.order ? (
                                <span className="mt-0.5 px-1.5 py-0.5 text-[11px] font-mono-tabular font-bold rounded bg-[#1E3A8A]/10 text-[#1E3A8A] shrink-0">
                                  <HighlightedText
                                    text={entry.order}
                                    query={searchQuery}
                                  />
                                </span>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="mt-2 w-1.5 h-1.5 rounded-full bg-stone-400 shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-sm leading-snug ${
                                    isSub
                                      ? 'font-medium text-stone-700'
                                      : 'font-semibold text-stone-900'
                                  }`}
                                >
                                  <HighlightedText
                                    text={entry.title}
                                    query={searchQuery}
                                  />
                                </div>
                                {(entry.category ||
                                  (entry.grade && entry.grade !== '通用') ||
                                  (entry.designer &&
                                    entry.designer !== '—')) && (
                                  <div className="text-[11px] text-stone-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    {entry.category && (
                                      <span>
                                        <HighlightedText
                                          text={entry.category}
                                          query={searchQuery}
                                        />
                                      </span>
                                    )}
                                    {entry.grade && entry.grade !== '通用' && (
                                      <span>
                                        <HighlightedText
                                          text={entry.grade}
                                          query={searchQuery}
                                        />
                                      </span>
                                    )}
                                    {entry.designer &&
                                      entry.designer !== '—' && (
                                        <span>
                                          <HighlightedText
                                            text={entry.designer}
                                            query={searchQuery}
                                          />
                                        </span>
                                      )}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {entry.startPage > 0 && (
                                <span className="text-[11px] font-mono-tabular font-medium text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                                  第 {entry.pageNote || entry.startPage} 頁
                                </span>
                              )}
                              {canOpenEbook && (
                                <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A]/70 group-hover/toc:text-[#1E3A8A] shrink-0" />
                              )}
                            </div>
                          </>
                        );

                        if (canOpenEbook) {
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => {
                                const target = readingResource;
                                setViewingEbookInitialPage(
                                  entry.startPage > 0 ? entry.startPage : null,
                                );
                                setViewingEbookInitialTocTitle(entry.title);
                                setReadingResource(null);
                                setViewingEbook(target);
                              }}
                              className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F7F4EE] transition-colors group/toc"
                            >
                              {rowBody}
                            </button>
                          );
                        }

                        return (
                          <div
                            key={entry.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3"
                          >
                            {rowBody}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {cleanNotesBody ? (
                    isBuiltInBook || canOpenEbook ? (
                      <details className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                        <summary className="px-4 py-2.5 text-xs font-semibold text-stone-700 bg-[#FBF9F5] cursor-pointer hover:bg-stone-100 transition-colors select-none">
                          {isBuiltInBook
                            ? '檢視原始導讀與備註'
                            : '檢視原始內文與備註（已可於電子書完整閱覽）'}
                        </summary>
                        <div className="p-4 border-t border-stone-200">
                          <SafeMarkdownNotes
                            content={cleanNotesBody}
                            highlightQuery={searchQuery}
                            onOpenLinkedPdf={(url, title) =>
                              handleOpenLinkedNotesPdf(url, title, readingResource)
                            }
                          />
                        </div>
                      </details>
                    ) : (
                      <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                        <div className="px-4 py-2.5 bg-[#FBF9F5] border-b border-stone-200 flex items-center gap-2">
                          <FileText className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                          <span className="text-sm font-bold text-stone-900">
                            詳細內容與說明
                          </span>
                        </div>
                        <div className="p-4">
                          <SafeMarkdownNotes
                            content={cleanNotesBody}
                            highlightQuery={searchQuery}
                            onOpenLinkedPdf={(url, title) =>
                              handleOpenLinkedNotesPdf(url, title, readingResource)
                            }
                          />
                        </div>
                      </div>
                    )
                  ) : null}
                  </div>
                );
              })()}
            </div>

            <div className="px-5 py-3.5 bg-[#FBF9F5] border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {isResourceEbookReadable(readingResource) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = readingResource;
                      setViewingEbookInitialPage(null);
                      setViewingEbookInitialTocTitle(null);
                      setReadingResource(null);
                      setViewingEbook(target);
                    }}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>閱讀電子書</span>
                  </button>
                ) : (
                  isSafeExternalOrLocalUrl(readingResource.resourceUrl) &&
                  (isInternalInteractiveHtmlUrl(readingResource.resourceUrl) ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = readingResource;
                        setReadingResource(null);
                        onOpenEmbedStage(target.resourceUrl!, target.title);
                      }}
                      className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <MonitorPlay className="w-4 h-4" />
                      <span>進入互動工具</span>
                    </button>
                  ) : (
                    <a
                      href={readingResource.resourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>開啟資源連結</span>
                    </a>
                  ))
                )}

                <button
                  type="button"
                  onClick={() =>
                    onOpenShareQr(
                      isSafeExternalOrLocalUrl(readingResource.resourceUrl) &&
                        !isInternalInteractiveHtmlUrl(
                          readingResource.resourceUrl,
                        ) &&
                        typeof window !== 'undefined'
                        ? new URL(
                            readingResource.resourceUrl!,
                            window.location.href,
                          ).toString()
                        : hubShareUrl,
                      readingResource.title,
                    )
                  }
                  className="min-h-[40px] px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5"
                >
                  <QrCode className="w-4 h-4" />
                  <span>QR 分享</span>
                </button>
              </div>

              {Boolean(savedDecksBySlug?.[`resource-${readingResource.id}`]?.isPublic) &&
                onOpenArticleStaticPresentation && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenArticleStaticPresentation(
                        buildResourceDeckPost(readingResource),
                      )
                    }
                    title="本場講座簡報已開放前台演講（免登入即可單獨投影）"
                    className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] rounded-lg hover:bg-[#2F574A] inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <Presentation className="w-4 h-4 shrink-0" />
                    <span>簡報演講</span>
                  </button>
                )}

              {isTeacherAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  {readingResource.resourceType === '專題講座' &&
                    readingResource.isPublic &&
                    onOpenDeckForResource && (
                      <button
                        type="button"
                        onClick={() => onOpenDeckForResource(readingResource)}
                        title="利用 AI 整理此場專題講座重點生成投影簡報"
                        className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#1E3A8A] border border-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                      >
                        <Presentation className="w-4 h-4 text-[#FDE68A]" />
                        <span>AI 簡報</span>
                      </button>
                    )}
                  {isResourceNeedingDriveSync(readingResource) && (
                      <button
                        type="button"
                        disabled={syncingSingleResourceId === readingResource.id}
                        onClick={() =>
                          void handleSingleSyncToMyDrive(readingResource)
                        }
                        className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] bg-[#EFF4FA] border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A] hover:text-white disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors"
                      >
                        {syncingSingleResourceId === readingResource.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CloudUpload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {syncingSingleResourceId === readingResource.id
                            ? '存入中...'
                            : '存進我的「教學資源」'}
                        </span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => {
                      const target = readingResource;
                      setReadingResource(null);
                      handleOpenEditModal(target);
                    }}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>編輯此資源</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal: Streamlined Admin Add / Edit Resource & Quick PDF Upload */}
      {editorState.isOpen && isTeacherAdmin && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resource-editor-title"
          onClick={() => setEditorState((prev) => ({...prev, isOpen: false}))}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="resource-editor-title"
                  className="font-editorial text-lg font-bold text-stone-950"
                >
                  {editorState.isNew
                    ? '快速上架教學資源 / PDF'
                    : '編輯教學資源內容'}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {!spreadsheetId
                    ? '尚未連結試算表，將儲存於本機瀏覽器'
                    : hasAccessToken
                      ? '發布後將自動上傳檔案（若有）並寫入雲端「Resources」分頁'
                      : '按下「發布」時將先引導您授權 Google 帳號，一次完成上傳與寫入'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenAudioOrganizer && (
                  <button
                    type="button"
                    disabled={isSavingDraft}
                    onClick={onOpenAudioOrganizer}
                    className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/35 rounded-lg hover:bg-[#EDF2FA] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                    <span>錄音整理</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setEditorState((prev) => ({...prev, isOpen: false}))
                  }
                  className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center"
                  aria-label="關閉表單"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSubmitResource}
              className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4"
            >
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
                  {formError}
                </div>
              )}

              {/* Step 1: Drop / Select File or Paste URL */}
              {onUploadResourceFile && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingModalDrop(true);
                  }}
                  onDragLeave={() => setIsDraggingModalDrop(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingModalDrop(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) stageSelectedFileIntoDraft(f);
                  }}
                  className={`p-3.5 rounded-xl border-2 border-dashed transition-colors space-y-2 ${
                    isDraggingModalDrop
                      ? 'bg-[#1E3A8A]/8 border-[#1E3A8A]'
                      : stagedFile
                        ? 'bg-emerald-50/70 border-emerald-400'
                        : 'bg-[#F7F4EE] border-stone-300'
                  }`}
                >
                  <input
                    ref={resourceFileInputRef}
                    type="file"
                    accept=".pdf,.epub,.md,.markdown,.html,.htm"
                    onChange={handleResourceFileChange}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="w-full sm:w-auto sm:min-w-[220px] sm:flex-1 break-words">
                      <div className="text-xs font-bold text-stone-900">
                        {stagedFile
                          ? `已選檔案：${stagedFile.name}`
                          : isEmbeddedReaderDocumentUrl(
                                editorState.draft.resourceUrl,
                              )
                            ? '目前已連結／上傳電子書檔案（列表將顯示「閱讀電子書」）'
                            : '第 1 步：選取或拖曳 PDF / EPUB 檔案（支援 10MB+）'}
                      </div>
                      <div className="text-[11px] text-stone-600 mt-0.5">
                        {stagedFile
                          ? `${(stagedFile.size / (1024 * 1024)).toFixed(1)} MB · 發布時將上傳至雲端並統一顯示「閱讀電子書」`
                          : isEmbeddedReaderDocumentUrl(
                                editorState.draft.resourceUrl,
                              )
                            ? '點按「閱讀電子書」預覽，或選擇新檔案覆蓋更新'
                            : '選好檔案即自動帶入標題，發布後不論分類皆統一顯示「閱讀電子書」'}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto max-w-full">
                      {((stagedFile && stagedPreviewUrl) ||
                        (!stagedFile &&
                          isEmbeddedReaderDocumentUrl(
                            editorState.draft.resourceUrl,
                          ))) && (
                          <button
                            type="button"
                            onClick={() => {
                              setViewingEbook(
                                stagedFile && stagedPreviewUrl
                                  ? {
                                      ...editorState.draft,
                                      resourceUrl: stagedPreviewUrl,
                                    }
                                  : {...editorState.draft},
                              );
                            }}
                            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A]/5 inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {stagedFile ? '預覽新電子書' : '閱讀電子書'}
                            </span>
                          </button>
                        )}
                      {stagedFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setStagedFile(null);
                            setUploadNotice(null);
                          }}
                          className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                        >
                          取消選檔
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => resourceFileInputRef.current?.click()}
                        disabled={isUploadingFile || isSavingDraft}
                        className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {stagedFile ||
                          isEmbeddedReaderDocumentUrl(
                            editorState.draft.resourceUrl,
                          )
                            ? '更換檔案'
                            : '選擇檔案'}
                        </span>
                      </button>
                    </div>
                  </div>
                  {uploadNotice && (
                    <div className="text-[11px] text-emerald-900 font-medium">
                      {uploadNotice}
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: One-Tap Category & Grade Chips */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1.5">
                    第 2 步：選擇分類 *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {RESOURCE_TYPES.map((t) => {
                      const active = editorState.draft.resourceType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {...prev.draft, resourceType: t},
                            }))
                          }
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            active
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1.5">
                    適用年段 *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {RESOURCE_GRADE_BANDS.map((g) => {
                      const active = editorState.draft.gradeBand === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {...prev.draft, gradeBand: g},
                            }))
                          }
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            active
                              ? 'bg-stone-900 text-white border-stone-900'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                          }`}
                        >
                          {formatResourceGradeBand(g)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Step 3: Title & Link */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-800 mb-1">
                    第 3 步：資源標題 *
                  </label>
                  <input
                    type="text"
                    required
                    value={editorState.draft.title}
                    onChange={(e) =>
                      setEditorState((prev) => ({
                        ...prev,
                        draft: {...prev.draft, title: e.target.value},
                      }))
                    }
                    placeholder="選檔後自動帶入檔名，亦可自行修改"
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>

                {!stagedFile && (
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      外部網址或雲端連結（若未選擇上方本地檔案，可貼網址）
                    </label>
                    <div className="relative">
                      <Globe className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={editorState.draft.resourceUrl || ''}
                        onChange={(e) =>
                          setEditorState((prev) => ({
                            ...prev,
                            draft: {...prev.draft, resourceUrl: e.target.value},
                          }))
                        }
                        placeholder="https://drive.google.com/... 或 GeoGebra / .epub 連結"
                        className="w-full min-h-[38px] pl-10 pr-3.5 py-1.5 text-sm font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    一句話簡介（選填，留白將自動由分類與標題產生）
                  </label>
                  <input
                    type="text"
                    value={editorState.draft.summary}
                    onChange={(e) =>
                      setEditorState((prev) => ({
                        ...prev,
                        draft: {...prev.draft, summary: e.target.value},
                      }))
                    }
                    placeholder="例如：四年級分數大小比較課堂學習單與解答"
                    className="w-full min-h-[38px] px-3.5 py-1.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>

                {/* Cover Image Upload & URL (mirrors PostEditorModal) */}
                {(() => {
                  const coverUrl = editorState.draft.coverImageUrl || '';
                  const coverDriveId = extractGoogleDriveFileId(coverUrl);
                  const normalizedCover = normalizeDriveImageUrl(coverUrl);
                  const displayCoverUrl =
                    triedCoverFallback && coverDriveId
                      ? getDriveThumbnailFallbackUrl(coverDriveId)
                      : normalizedCover;
                  return (
                    <div className="p-3 rounded-xl bg-[#FBF9F5] border border-stone-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          資源封面圖（選填，可上傳圖片或貼上 Drive 連結）
                        </label>
                        <input
                          ref={coverFileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadCoverToDrive(f);
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={isUploadingCover || isSavingDraft}
                          onClick={() => coverFileInputRef.current?.click()}
                          className="px-2.5 py-1 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-100 disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          {isUploadingCover ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A8A]" />
                          ) : (
                            <Upload className="w-3.5 h-3.5 text-[#1E3A8A]" />
                          )}
                          <span>
                            {isUploadingCover ? '上傳中...' : '上傳封面圖'}
                          </span>
                        </button>
                      </div>

                      {coverUploadMsg && (
                        <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
                          {coverUploadMsg}
                        </div>
                      )}

                      <div className="flex items-center gap-2.5">
                        {coverUrl ? (
                          <div className="w-16 h-10 rounded-lg border border-stone-200 overflow-hidden shrink-0 bg-stone-100">
                            {!coverImgFailed ? (
                              <img
                                src={displayCoverUrl}
                                alt="封面預覽"
                                referrerPolicy="no-referrer"
                                onError={() => {
                                  if (coverDriveId && !triedCoverFallback) {
                                    setTriedCoverFallback(true);
                                  } else {
                                    setCoverImgFailed(true);
                                  }
                                }}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full bg-amber-50 flex items-center justify-center text-amber-700">
                                <AlertTriangle className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="w-16 h-10 rounded-lg border border-dashed border-stone-300 bg-white flex items-center justify-center shrink-0 text-stone-300">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                        )}

                        <div className="flex-1 min-w-0 relative flex items-center">
                          <input
                            type="text"
                            value={coverUrl}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setEditorState((prev) => ({
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  coverImageUrl: nextVal,
                                },
                              }));
                              setCoverImgFailed(false);
                              setTriedCoverFallback(false);
                            }}
                            placeholder="封面圖片網址（支援 Google Drive 分享連結）"
                            className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg pr-8 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                          />
                          {coverUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditorState((prev) => ({
                                  ...prev,
                                  draft: {...prev.draft, coverImageUrl: ''},
                                }));
                                setCoverImgFailed(false);
                                setTriedCoverFallback(false);
                                setCoverUploadMsg(null);
                              }}
                              className="absolute right-2 text-stone-400 hover:text-stone-700 p-0.5"
                              title="清除封面圖"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {coverImgFailed && coverDriveId && (
                        <div className="p-2.5 bg-white border border-stone-200 rounded-lg text-[11px] text-stone-700 space-y-1">
                          <div>
                            封面圖片無法於站內顯示，請確認 Google Drive 已設為「知道連結的任何人均可查看」。
                          </div>
                          <a
                            href={`https://drive.google.com/file/d/${coverDriveId}/view`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#1E3A8A] hover:underline"
                          >
                            <span>開啟 Drive 檢查權限</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Primary Visibility & Featured Spotlight Toggles (always visible) */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 p-3 rounded-xl bg-[#F7F4EE] border border-stone-200 text-xs text-stone-800">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editorState.draft.isPinned}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEditorState((prev) => ({
                        ...prev,
                        draft: {
                          ...prev.draft,
                          isPinned: checked,
                          isPublic: checked ? true : prev.draft.isPublic,
                        },
                      }));
                    }}
                    className="w-4 h-4 accent-[#1E3A8A]"
                  />
                  <span>
                    加入「全部精選」（勾選即開放公開免登入觀看，不用鎖住）
                  </span>
                </label>

                <label
                  className={`inline-flex items-center gap-2 ${
                    editorState.draft.isPinned
                      ? 'text-stone-500 cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={
                      editorState.draft.isPublic || editorState.draft.isPinned
                    }
                    disabled={editorState.draft.isPinned}
                    onChange={(e) =>
                      setEditorState((prev) => ({
                        ...prev,
                        draft: {...prev.draft, isPublic: e.target.checked},
                      }))
                    }
                    className="w-4 h-4 accent-[#1E3A8A]"
                  />
                  <span>
                    {editorState.draft.isPinned
                      ? '已自動開放公開免登入瀏覽'
                      : '公開免登入瀏覽'}
                  </span>
                </label>
              </div>

              {/* Collapsible Advanced Options */}
              <div className="border-t border-stone-200 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFields((v) => !v)}
                  className="text-xs font-semibold text-stone-600 hover:text-stone-950 inline-flex items-center gap-1"
                >
                  {showAdvancedFields ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                  <span>更多進階設定（主題標籤、大綱範本與詳細說明、來源屬性）</span>
                </button>

                {showAdvancedFields && (
                  <div className="mt-3 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          資源來源屬性
                        </label>
                        <select
                          value={editorState.draft.sourceOrigin}
                          onChange={(e) =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {
                                ...prev.draft,
                                sourceOrigin: e.target
                                  .value as ResourceSourceOrigin,
                              },
                            }))
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                        >
                          {RESOURCE_SOURCE_ORIGINS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          作者／整理者
                        </label>
                        <input
                          type="text"
                          value={editorState.draft.author}
                          onChange={(e) =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {...prev.draft, author: e.target.value},
                            }))
                          }
                          className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          發布日期
                        </label>
                        <input
                          type="date"
                          value={editorState.draft.publishedAt}
                          onChange={(e) =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {
                                ...prev.draft,
                                publishedAt: e.target.value,
                              },
                            }))
                          }
                          className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono-tabular border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-medium text-stone-700">
                          數學單元標籤
                        </label>
                        {onSaveCustomTopicTags && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsManagingTopicTags((v) => !v);
                              setEditingTagIndex(null);
                              setEditingTagValue('');
                              setTopicTagFeedbackMsg(null);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                          >
                            {isManagingTopicTags ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>完成</span>
                              </>
                            ) : (
                              <>
                                <Edit3 className="w-3 h-3" />
                                <span>編輯選項</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={editorState.draft.topicTags}
                        onChange={(e) =>
                          setEditorState((prev) => ({
                            ...prev,
                            draft: {...prev.draft, topicTags: e.target.value},
                          }))
                        }
                        placeholder="逗號分隔，例如：分數與小數, 學習單"
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg"
                      />

                      {isManagingTopicTags ? (
                        <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-3 space-y-2.5 mt-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={newTopicTagInput}
                              onChange={(e) =>
                                setNewTopicTagInput(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleAddTopicTagPreset();
                                }
                              }}
                              placeholder="輸入新單元標籤名稱..."
                              maxLength={40}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                            />
                            <button
                              type="button"
                              disabled={
                                isSavingTopicTags || !newTopicTagInput.trim()
                              }
                              onClick={() => void handleAddTopicTagPreset()}
                              className="px-2.5 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>新增</span>
                            </button>
                          </div>

                          {availableTopicTags.length > 0 ? (
                            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                              {availableTopicTags.map((tag, idx) => {
                                const isEditingRow = editingTagIndex === idx;
                                return (
                                  <div
                                    key={`${idx}-${tag}`}
                                    className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                                  >
                                    {isEditingRow ? (
                                      <>
                                        <input
                                          type="text"
                                          autoFocus
                                          value={editingTagValue}
                                          onChange={(e) =>
                                            setEditingTagValue(e.target.value)
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleCommitRenameTopicTag(
                                                idx,
                                              );
                                            } else if (e.key === 'Escape') {
                                              e.stopPropagation();
                                              setEditingTagIndex(null);
                                            }
                                          }}
                                          maxLength={40}
                                          className="flex-1 min-w-0 px-2 py-1 text-xs border border-[#1E3A8A] rounded focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleCommitRenameTopicTag(idx)
                                          }
                                          className="px-2 py-1 rounded bg-[#1E3A8A] text-white text-[11px] font-semibold shrink-0"
                                        >
                                          套用
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditingTagIndex(null)
                                          }
                                          className="p-1 text-stone-400 hover:text-stone-700 shrink-0"
                                          aria-label="取消改名"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <span className="text-xs font-medium text-stone-800 truncate">
                                          {tag}
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            disabled={isSavingTopicTags}
                                            onClick={() => {
                                              setEditingTagIndex(idx);
                                              setEditingTagValue(tag);
                                            }}
                                            title="重新命名"
                                            className="p-1 text-stone-500 hover:text-[#1E3A8A] rounded"
                                            aria-label={`重新命名 ${tag}`}
                                          >
                                            <Edit3 className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isSavingTopicTags}
                                            onClick={() =>
                                              void handleDeleteTopicTagPreset(
                                                tag,
                                              )
                                            }
                                            title="移除此標籤選項"
                                            className="p-1 text-stone-400 hover:text-rose-600 rounded"
                                            aria-label={`移除 ${tag}`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-xs text-stone-500 py-2 text-center">
                              目前無快速單元標籤，可直接於上方新增
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-200/80 text-[11px]">
                            <button
                              type="button"
                              disabled={isSavingTopicTags}
                              onClick={() =>
                                void handleResetDefaultTopicTags()
                              }
                              className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-900 font-medium"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>恢復系統預設</span>
                            </button>
                            {isSavingTopicTags ? (
                              <span className="inline-flex items-center gap-1 text-[#1E3A8A]">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>同步中...</span>
                              </span>
                            ) : (
                              topicTagFeedbackMsg && (
                                <span className="text-emerald-700 font-medium truncate">
                                  {topicTagFeedbackMsg}
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      ) : (
                        availableTopicTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {availableTopicTags.map((tag) => {
                              const selected = parseTopicTags(
                                editorState.draft.topicTags,
                              ).includes(tag);
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => handleToggleTagInDraft(tag)}
                                  className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                                    selected
                                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                      : 'bg-[#F7F4EE] text-stone-700 border-stone-200 hover:border-stone-400'
                                  }`}
                                >
                                  {selected ? '✓ ' : '+ '}
                                  {tag}
                                </button>
                              );
                            })}
                          </div>
                        )
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          詳細教學說明／筆記（支援簡易 Markdown、內嵌 PDF 與圖片）
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const template = getResourceContentTemplate(
                                editorState.draft.resourceType,
                              );
                              setEditorState((prev) => {
                                const existing = (
                                  prev.draft.content || ''
                                ).trim();
                                return {
                                  ...prev,
                                  draft: {
                                    ...prev.draft,
                                    content: existing
                                      ? `${existing}\n\n---\n\n${template}`
                                      : template,
                                  },
                                };
                              });
                              setShowNotesPreview(false);
                              setNotesMediaError(null);
                              setNotesMediaNotice(
                                `已套用「${editorState.draft.resourceType}」大綱範本，可直接修改文字與頁碼。`,
                              );
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#1E3A8A]/30 bg-[#EFF4FA] text-[#1E3A8A] hover:bg-[#E2EBF8] inline-flex items-center gap-1 transition-colors"
                          >
                            <ListPlus className="w-3.5 h-3.5" />
                            <span>套用範本</span>
                          </button>
                          {!(
                            typeof window !== 'undefined' &&
                            window.location.hostname.endsWith('.github.io')
                          ) &&
                            Boolean(
                              stagedFile ||
                                isPdfOrDriveFileUrl(editorState.draft.resourceUrl),
                            ) && (
                            <button
                              type="button"
                              disabled={
                                isGeneratingAiPdfGuide ||
                                isGeneratingDraftPdf ||
                                isUploadingFile ||
                                isSavingDraft
                              }
                              onClick={() =>
                                void handleGenerateAiGuideInEditor()
                              }
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-amber-700/35 bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:opacity-50 inline-flex items-center gap-1 transition-colors"
                              title="以 AI 閱讀 PDF 各頁畫面（含純圖片簡報），自動生成摘要、資訊、逐頁目錄導覽與重點"
                            >
                              {isGeneratingAiPdfGuide ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isGeneratingAiPdfGuide
                                  ? aiPdfGuideProgress || 'AI 辨識中...'
                                  : 'AI 讀 PDF 建目錄'}
                              </span>
                            </button>
                          )}
                          {Boolean(editorState.draft.content?.trim()) && (
                            <button
                              type="button"
                              disabled={
                                isGeneratingDraftPdf ||
                                isGeneratingAiPdfGuide ||
                                isUploadingFile ||
                                isSavingDraft
                              }
                              onClick={() =>
                                void handleGeneratePdfFromDraftNotes()
                              }
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[#0F766E]/35 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/15 disabled:opacity-50 inline-flex items-center gap-1 transition-colors"
                              title="將目前內文自動排版為 PDF 電子書，並同步產生含真實頁碼的章節目錄與摘要"
                            >
                              {isGeneratingDraftPdf ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isGeneratingDraftPdf
                                  ? '排版生成中...'
                                  : '一鍵轉電子書'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setNotesMediaError(null);
                              setNotesMediaNotice(null);
                              setNotesInsertMode((prev) =>
                                prev === 'image' ? null : 'image',
                              );
                            }}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors ${
                              notesInsertMode === 'image'
                                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                            }`}
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>插入圖片</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNotesMediaError(null);
                              setNotesMediaNotice(null);
                              setNotesInsertMode((prev) =>
                                prev === 'pdf' ? null : 'pdf',
                              );
                            }}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors ${
                              notesInsertMode === 'pdf'
                                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>內嵌 PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowNotesPreview((v) => !v)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors ${
                              showNotesPreview
                                ? 'bg-stone-900 text-white border-stone-900'
                                : 'bg-[#FBF9F5] text-stone-700 border-stone-300 hover:bg-stone-100'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{showNotesPreview ? '返回編輯' : '預覽排版'}</span>
                          </button>
                        </div>
                      </div>

                      <input
                        ref={notesImageFileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadNotesImage(f);
                        }}
                        className="hidden"
                      />
                      <input
                        ref={notesPdfFileInputRef}
                        type="file"
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.html,.htm,.md"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadNotesPdf(f);
                        }}
                        className="hidden"
                      />

                      {notesInsertMode && (
                        <div className="p-3 rounded-xl border border-[#1E3A8A]/25 bg-[#F7F4EE] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#1E3A8A] inline-flex items-center gap-1.5">
                              {notesInsertMode === 'image' ? (
                                <>
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>插入圖片（上傳圖檔或貼圖片連結）</span>
                                </>
                              ) : (
                                <>
                                  <Link2 className="w-3.5 h-3.5" />
                                  <span>內嵌 PDF／雲端文件（直接嵌入文中顯示）</span>
                                </>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setNotesInsertMode(null);
                                setNotesMediaError(null);
                              }}
                              className="p-1 text-stone-400 hover:text-stone-700"
                              aria-label="關閉插入面板"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={notesMediaLabelInput}
                              onChange={(e) =>
                                setNotesMediaLabelInput(e.target.value)
                              }
                              placeholder={
                                notesInsertMode === 'image'
                                  ? '圖片說明（選填，例：方塊拼接示意圖）'
                                  : '內嵌文件標題（例：課堂學習單 PDF）'
                              }
                              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                            />
                            <input
                              type="text"
                              value={notesMediaUrlInput}
                              onChange={(e) =>
                                setNotesMediaUrlInput(e.target.value)
                              }
                              placeholder={
                                notesInsertMode === 'image'
                                  ? '貼上圖片網址或 Google Drive 圖片連結...'
                                  : '貼上 PDF 網址或 Google Drive 檔案連結...'
                              }
                              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              disabled={isUploadingNotesMedia}
                              onClick={() =>
                                notesInsertMode === 'image'
                                  ? notesImageFileInputRef.current?.click()
                                  : notesPdfFileInputRef.current?.click()
                              }
                              className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-100 disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                              {isUploadingNotesMedia ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A8A]" />
                              ) : (
                                <Upload className="w-3.5 h-3.5 text-[#1E3A8A]" />
                              )}
                              <span>
                                {isUploadingNotesMedia
                                  ? '上傳中...'
                                  : notesInsertMode === 'image'
                                    ? '選擇本機圖片上傳'
                                    : '上傳本機 PDF 並內嵌'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={
                                isUploadingNotesMedia ||
                                !notesMediaUrlInput.trim()
                              }
                              onClick={() =>
                                notesInsertMode === 'image'
                                  ? handleInsertNotesImageFromUrl()
                                  : handleInsertNotesPdfFromUrl()
                              }
                              className="min-h-[34px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {notesInsertMode === 'image'
                                  ? '插入圖片語法'
                                  : '內嵌至筆記中'}
                              </span>
                            </button>
                          </div>

                          {notesMediaError && (
                            <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                              {notesMediaError}
                            </div>
                          )}
                        </div>
                      )}

                      {notesMediaNotice && !notesInsertMode && (
                        <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          {notesMediaNotice}
                        </div>
                      )}

                      {showNotesPreview ? (
                        <div className="p-3.5 rounded-xl border border-stone-300 bg-white min-h-[160px] max-h-[360px] overflow-y-auto">
                          {editorState.draft.content?.trim() ? (
                            <SafeMarkdownNotes
                              content={editorState.draft.content}
                              onOpenLinkedPdf={(url, title) =>
                                handleOpenLinkedNotesPdf(
                                  url,
                                  title,
                                  editorState.draft,
                                )
                              }
                            />
                          ) : (
                            <div className="text-xs text-stone-400 py-8 text-center">
                              尚未輸入教學說明／筆記內容
                            </div>
                          )}
                        </div>
                      ) : (
                        <textarea
                          ref={notesTextareaRef}
                          rows={7}
                          value={editorState.draft.content || ''}
                          onChange={(e) =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {...prev.draft, content: e.target.value},
                            }))
                          }
                          placeholder="可輸入分點說明、貼上圖片或 PDF 連結（亦支援 ![圖說](圖片網址) 與 [PDF名稱](PDF網址)）..."
                          className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg leading-relaxed"
                        />
                      )}
                    </div>

                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditorState((prev) => ({...prev, isOpen: false}))
                  }
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={isSavingDraft}
                  className="min-h-[40px] px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-400 inline-flex items-center gap-1.5 transition-colors"
                >
                  {isUploadingFile ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>檔案上傳雲端中...</span>
                    </>
                  ) : isSavingDraft ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>寫入目錄中...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {stagedFile
                          ? '一鍵上傳並發布'
                          : editorState.isNew
                            ? '立即發布資源'
                            : '儲存變更'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Sub-Modal: Embedded Lightweight PDF / HTML5 Ebook Viewer */}
      {viewingEbook && (
        <EbookViewerModal
          resource={viewingEbook}
          initialPage={viewingEbookInitialPage}
          initialTocTitle={viewingEbookInitialTocTitle}
          isTeacherAdmin={isTeacherAdmin}
          onSaveResourceGuide={
            isTeacherAdmin
              ? async (updated) => {
                  const enriched = enrichTeachingResourceMetadata(updated);
                  await onSaveResource(enriched, false);
                  setReadingResource((prev) =>
                    prev && prev.id === enriched.id ? enriched : prev,
                  );
                  setViewingEbook((prev) =>
                    prev && prev.id === enriched.id ? enriched : prev,
                  );
                  setEditorState((prev) =>
                    prev.isOpen && prev.draft.id === enriched.id
                      ? {...prev, draft: enriched}
                      : prev,
                  );
                }
              : undefined
          }
          onClose={() => {
            setViewingEbook(null);
            setViewingEbookInitialPage(null);
            setViewingEbookInitialTocTitle(null);
          }}
          onOpenShareQr={onOpenShareQr}
          hubShareUrl={hubShareUrl}
          onRequestSchoolSignIn={onRequestSheetsAuth}
          renderNotes={(content) => (
            <SafeMarkdownNotes
              content={content}
              onOpenLinkedPdf={(url, title) =>
                handleOpenLinkedNotesPdf(url, title, viewingEbook)
              }
            />
          )}
        />
      )}
    </>
  );
};
