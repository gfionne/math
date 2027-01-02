import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Code2,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  MonitorPlay,
  MoreHorizontal,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  extractScratchProjectsFromTopic,
  formatScratchProjectsMarkdown,
  formatScratchProjectsToBulkInput,
  INTERACTIVE_TOPIC_CATEGORIES,
  isScratchOrTurboWarpUrl,
  normalizeInteractiveTopicEmbedUrl,
  parseBulkScratchLinesToProjects,
  parseInteractiveTopicList,
  prepareInteractiveHtmlSrcDoc,
  stripGeneratedScratchWallSection,
  SUGGESTED_INTERACTIVE_TOPIC_TAGS,
} from '../data/seedInteractiveTopics';
import {formatResourceGradeBand, RESOURCE_GRADE_BANDS} from '../data/seedResources';
import {
  DriveUploadResult,
  uploadImageToGoogleDrive,
} from '../services/driveUpload';
import {getAccessToken} from '../services/googleAuth';
import {MAX_INTERACTIVE_TOPIC_HTML_LENGTH} from '../services/interactiveTopicsDb';
import {InteractiveTopic, ResourceGradeBand} from '../types/journal';
import {
  extractGoogleDriveFileId,
  getDriveThumbnailFallbackUrl,
  handleJournalImageError,
  normalizeDriveImageUrl,
} from '../utils/postFormatting';
import {
  extractInlinePdfLinksFromLine,
  InlinePdfEmbed,
  isLikelyInlinePdfOrDocUrl,
  isSafeInlineDocumentUrl,
  resolveInlinePdfTarget,
} from './InlinePdfEmbed';
import {
  QUICK_TOPIC_FILTER_OPTIONS,
  QuickTopicFilterTag,
  matchesInteractiveTopicQuickTag,
} from '../utils/quickFilterTags';
import {XIMEN_CARDS} from '../utils/swipeDeckBuilder';
import {CoverImageFrame, resolveResourceCoverTheme} from './CoverImageFrame';
import {
  doesTextMatchQuery,
  extractMatchSnippet,
  HighlightedText,
} from './HighlightedText';
import {VerticalCardStream} from './VerticalCardStream';
import {XimenScratchTab} from './InteractiveEmbedModal';
import {
  ScratchShowcaseGrid,
  ScratchShowcaseItem,
} from './ScratchShowcaseGrid';
import {
  subscribeXimenCustomTabs,
  XimenCustomTab,
} from '../services/ximenCustomTabsDb';

interface InteractiveTopicsHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  topics: InteractiveTopic[];
  checkTopicLocked: (topic: InteractiveTopic) => boolean;
  hasRemoteTopicsTab: boolean;
  spreadsheetId: string;
  isSyncing: boolean;
  syncError: string | null;
  isTeacherAdmin: boolean;
  hasAccessToken: boolean;
  defaultAuthorName?: string;
  onRefreshSync?: () => void;
  onRequestSheetsAuth: () => void;
  onSyncSeedToSheet: () => Promise<void>;
  onSaveTopic: (topic: InteractiveTopic, isNew: boolean) => Promise<void>;
  onDeleteTopic: (topic: InteractiveTopic) => void;
  onUploadTopicFile?: (
    file: File,
    categoryFolder?: string,
  ) => Promise<DriveUploadResult>;
  onOpenTopicStage: (
    topic: InteractiveTopic,
    ximenTab?: XimenScratchTab,
  ) => void;
  onOpenShareQr: (url: string, title: string) => void;
  initialOpenTopic?: InteractiveTopic | null;
  onConsumeInitialTopic?: () => void;
  initialEditTopic?: InteractiveTopic | null;
  onConsumeInitialEditTopic?: () => void;
  customInteractiveTags?: string[];
  onSaveCustomInteractiveTags?: (
    nextTags: string[],
  ) => Promise<{success: boolean; message?: string} | void>;
  disableEscapeClose?: boolean;
}

type GradeFilter = '全部年段' | ResourceGradeBand;
type HubViewMode = 'cards' | 'directory' | 'scratch-wall';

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

function getShortGradeLabel(grade: ResourceGradeBand): string {
  if (grade === '低年級 (1-2)') return '低年級';
  if (grade === '中年級 (3-4)') return '中年級';
  if (grade === '高年級 (5-6)') return '高年級';
  return '跨年級通用';
}

function renderSafeInline(
  text: string,
  highlightQuery?: string,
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
        if (isScratchOrTurboWarpUrl(linkMatch[2])) {
          parts.push(
            <span
              key={`scratch-label-${keyCounter++}`}
              className="font-medium text-stone-800"
            >
              <HighlightedText text={linkMatch[1]} query={highlightQuery} />
            </span>,
          );
        } else {
          parts.push(
            <a
              key={`a-${keyCounter++}`}
              href={linkMatch[2]}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1E3A8A] underline underline-offset-2 hover:text-[#172554]"
            >
              <HighlightedText text={linkMatch[1]} query={highlightQuery} />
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
  hideInlineScratchEmbeds = false,
}: {
  content: string;
  highlightQuery?: string;
  hideInlineScratchEmbeds?: boolean;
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

  const flushList = () => {
    if (!listItems) return;
    flushSpacerIfNeeded();
    const Tag = listItems.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={`list-${keyIdx++}`}
        className={`my-2.5 pl-5 space-y-1.5 text-sm sm:text-[15px] text-stone-700 leading-relaxed ${
          listItems.ordered ? 'list-decimal' : 'list-disc'
        }`}
      >
        {listItems.items.map((item, i) => (
          <li key={i}>{renderSafeInline(item, highlightQuery)}</li>
        ))}
      </Tag>,
    );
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
          {renderSafeInline(line.slice(4), highlightQuery)}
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
          {renderSafeInline(headingText, highlightQuery)}
        </h3>,
      );
      continue;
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
    const standalonePdfLink = line.match(/^\[([^\]]+)\]\(([^)\n]+)\)$/);
    if (
      standalonePdfLink &&
      isSafeInlineDocumentUrl(standalonePdfLink[2]) &&
      isLikelyInlinePdfOrDocUrl(standalonePdfLink[2]) &&
      !(hideInlineScratchEmbeds && isScratchOrTurboWarpUrl(standalonePdfLink[2]))
    ) {
      blocks.push(
        <InlinePdfEmbed
          key={`pdf-standalone-${keyIdx++}`}
          url={standalonePdfLink[2].trim()}
          title={standalonePdfLink[1].trim()}
        />,
      );
      continue;
    }

    if (
      /^https?:\/\/\S+$/i.test(line) &&
      isLikelyInlinePdfOrDocUrl(line) &&
      !(hideInlineScratchEmbeds && isScratchOrTurboWarpUrl(line))
    ) {
      const resolved = resolveInlinePdfTarget(line);
      blocks.push(
        <InlinePdfEmbed
          key={`pdf-bare-${keyIdx++}`}
          url={line}
          title={resolved?.badge || '內嵌 PDF／雲端文件'}
        />,
      );
      continue;
    }

    const inlinePdfLinks = extractInlinePdfLinksFromLine(line).filter(
      (link) => !(hideInlineScratchEmbeds && isScratchOrTurboWarpUrl(link.url)),
    );
    blocks.push(
      <p
        key={`p-${keyIdx++}`}
        className="text-sm sm:text-[15px] text-stone-700 leading-relaxed my-1.5"
      >
        {renderSafeInline(line, highlightQuery)}
      </p>,
    );
    inlinePdfLinks.forEach((link) => {
      blocks.push(
        <InlinePdfEmbed
          key={`pdf-inline-${keyIdx++}`}
          url={link.url}
          title={link.title}
        />,
      );
    });
  }

  flushList();
  return <div>{blocks}</div>;
}

const createEmptyTopicForm = (
  defaultAuthor = 'PesMath 數學領域社群',
): InteractiveTopic => ({
  id: '',
  title: '',
  category: '跨領域 STEAM',
  tags: '',
  gradeBand: '跨年級通用',
  kicker: '互動操作 × 探究學習',
  summary: '',
  content: '',
  topicUrl: '',
  htmlCode: '',
  actionLabel: '開啟互動專題',
  coverImageUrl: '',
  author: defaultAuthor,
  publishedAt: new Date().toISOString().slice(0, 10),
  isPublic: true,
  isFeatured: false,
});

export const InteractiveTopicsHubModal: React.FC<
  InteractiveTopicsHubModalProps
> = ({
  isOpen,
  onClose,
  topics,
  checkTopicLocked,
  hasRemoteTopicsTab,
  spreadsheetId,
  isSyncing,
  syncError,
  isTeacherAdmin,
  hasAccessToken,
  defaultAuthorName,
  onRequestSheetsAuth,
  onSyncSeedToSheet,
  onSaveTopic,
  onDeleteTopic,
  onUploadTopicFile,
  onOpenTopicStage,
  onOpenShareQr,
  initialOpenTopic = null,
  onConsumeInitialTopic,
  initialEditTopic = null,
  onConsumeInitialEditTopic,
  customInteractiveTags,
  onSaveCustomInteractiveTags,
  disableEscapeClose = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('全部分類');
  const [selectedTag, setSelectedTag] = useState<string>('全部標籤');
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('全部年段');
  const [quickTagFilter, setQuickTagFilter] =
    useState<QuickTopicFilterTag | null>(null);
  const [viewMode, setViewMode] = useState<HubViewMode>('cards');

  const [readingTopic, setReadingTopic] = useState<InteractiveTopic | null>(
    null,
  );
  const [ximenCustomTabs, setXimenCustomTabs] = useState<XimenCustomTab[]>([]);
  const [editorState, setEditorState] = useState<{
    isOpen: boolean;
    isNew: boolean;
    draft: InteractiveTopic;
  }>({
    isOpen: false,
    isNew: true,
    draft: createEmptyTopicForm(defaultAuthorName),
  });
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [topicSourceMode, setTopicSourceMode] = useState<
    'url' | 'scratch-wall' | 'html'
  >('url');
  const [scratchBulkInput, setScratchBulkInput] = useState('');
  const [showHtmlPreview, setShowHtmlPreview] = useState(false);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverUploadMsg, setCoverUploadMsg] = useState<string | null>(null);
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [triedCoverFallback, setTriedCoverFallback] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSyncingSeedBatch, setIsSyncingSeedBatch] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isManagingTopicTags, setIsManagingTopicTags] = useState(false);
  const [newTopicTagInput, setNewTopicTagInput] = useState('');
  const [editingTagIndex, setEditingTagIndex] = useState<number | null>(null);
  const [editingTagValue, setEditingTagValue] = useState('');
  const [isSavingTopicTags, setIsSavingTopicTags] = useState(false);
  const [topicTagFeedbackMsg, setTopicTagFeedbackMsg] = useState<string | null>(
    null,
  );
  const [showHubBackToTop, setShowHubBackToTop] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setShowHubBackToTop(false);
  }, [viewMode, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setIsMobileMenuOpen(false);
      setIsMobileFiltersOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(event.target as Node)
      ) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (disableEscapeClose) return;
        if (editorState.isOpen) {
          setEditorState((prev) => ({...prev, isOpen: false}));
          return;
        }
        if (readingTopic) {
          setReadingTopic(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, disableEscapeClose, editorState.isOpen, readingTopic, onClose]);

  useEffect(() => {
    if (!isOpen || !initialOpenTopic) return;
    setReadingTopic(initialOpenTopic);
    onConsumeInitialTopic?.();
  }, [isOpen, initialOpenTopic, onConsumeInitialTopic]);

  useEffect(() => {
    if (!isOpen || !initialEditTopic || !isTeacherAdmin) return;
    setReadingTopic(null);
    handleOpenEditModal(initialEditTopic);
    onConsumeInitialEditTopic?.();
  }, [isOpen, initialEditTopic, isTeacherAdmin, onConsumeInitialEditTopic]);

  useEffect(() => {
    if (!isOpen || readingTopic?.builtInKind !== 'ximen-scratch') return;
    const unsubscribe = subscribeXimenCustomTabs(
      (tabs) => setXimenCustomTabs(tabs),
      () => {
        // Fallback cleanly to built-in modules if Firestore custom tabs are unavailable
      },
    );
    return unsubscribe;
  }, [isOpen, readingTopic?.builtInKind]);

  const visibleTopics = useMemo(() => {
    return topics
      .filter((t) => isTeacherAdmin || t.isPublic || t.isFeatured)
      .sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [topics, isTeacherAdmin]);

  const availableTopicTags = useMemo(
    () =>
      customInteractiveTags !== undefined
        ? customInteractiveTags
        : SUGGESTED_INTERACTIVE_TOPIC_TAGS,
    [customInteractiveTags],
  );

  const topicsAfterGradeAndSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleTopics.filter((t) => {
      if (gradeFilter !== '全部年段' && t.gradeBand !== gradeFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          t.title,
          t.category,
          t.tags || '',
          t.gradeBand,
          t.kicker,
          t.summary,
          t.content || '',
          t.author,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [visibleTopics, gradeFilter, searchQuery]);

  const quickTagCounts = useMemo(() => {
    const counts: Record<QuickTopicFilterTag, number> = {
      'ai-module': 0,
      steam: 0,
    };
    const pool = topicsAfterGradeAndSearch.filter((t) => {
      if (selectedCategory !== '全部分類') {
        const cats = parseInteractiveTopicList(t.category || '其他專題');
        if (!cats.includes(selectedCategory)) return false;
      }
      if (selectedTag !== '全部標籤') {
        const tags = parseInteractiveTopicList(t.tags);
        if (!tags.includes(selectedTag)) return false;
      }
      return true;
    });
    for (const topic of pool) {
      for (const opt of QUICK_TOPIC_FILTER_OPTIONS) {
        if (matchesInteractiveTopicQuickTag(topic, opt.id)) {
          counts[opt.id] += 1;
        }
      }
    }
    return counts;
  }, [topicsAfterGradeAndSearch, selectedCategory, selectedTag]);

  const topicsAfterQuickTag = useMemo(() => {
    if (!quickTagFilter) return topicsAfterGradeAndSearch;
    return topicsAfterGradeAndSearch.filter((t) =>
      matchesInteractiveTopicQuickTag(t, quickTagFilter),
    );
  }, [topicsAfterGradeAndSearch, quickTagFilter]);

  const topicsBeforeCategory = useMemo(() => {
    if (selectedTag === '全部標籤') return topicsAfterQuickTag;
    return topicsAfterQuickTag.filter((t) =>
      parseInteractiveTopicList(t.tags).includes(selectedTag),
    );
  }, [topicsAfterQuickTag, selectedTag]);

  const categoryOptions = useMemo(() => {
    const baseCounts = new Map<string, number>();
    for (const t of visibleTopics) {
      const cats = parseInteractiveTopicList(t.category);
      for (const cat of cats.length > 0 ? cats : ['其他專題']) {
        if (!baseCounts.has(cat)) baseCounts.set(cat, 0);
      }
    }
    for (const t of topicsBeforeCategory) {
      const cats = parseInteractiveTopicList(t.category);
      for (const cat of cats.length > 0 ? cats : ['其他專題']) {
        baseCounts.set(cat, (baseCounts.get(cat) ?? 0) + 1);
      }
    }
    return Array.from(baseCounts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
  }, [visibleTopics, topicsBeforeCategory]);

  const tagOptions = useMemo(() => {
    const baseCounts = new Map<string, number>();
    for (const t of visibleTopics) {
      for (const tag of parseInteractiveTopicList(t.tags)) {
        if (!baseCounts.has(tag)) baseCounts.set(tag, 0);
      }
    }
    const pool =
      selectedCategory === '全部分類'
        ? topicsAfterQuickTag
        : topicsAfterQuickTag.filter((t) =>
            parseInteractiveTopicList(t.category || '其他專題').includes(
              selectedCategory,
            ),
          );
    for (const t of pool) {
      for (const tag of parseInteractiveTopicList(t.tags)) {
        baseCounts.set(tag, (baseCounts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(baseCounts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
  }, [visibleTopics, topicsAfterQuickTag, selectedCategory]);

  const filteredTopics = useMemo(() => {
    if (selectedCategory === '全部分類') return topicsBeforeCategory;
    return topicsBeforeCategory.filter((t) =>
      parseInteractiveTopicList(t.category || '其他專題').includes(
        selectedCategory,
      ),
    );
  }, [topicsBeforeCategory, selectedCategory]);

  const groupedTopicSections = useMemo(() => {
    const map = new Map<string, InteractiveTopic[]>();
    for (const topic of filteredTopics) {
      const cats = parseInteractiveTopicList(topic.category);
      const secCat =
        selectedCategory !== '全部分類' && cats.includes(selectedCategory)
          ? selectedCategory
          : cats[0] || '其他專題';
      const list = map.get(secCat);
      if (list) list.push(topic);
      else map.set(secCat, [topic]);
    }
    return Array.from(map.entries()).map(([category, items]) => ({
      category,
      items,
    }));
  }, [filteredTopics, selectedCategory]);

  const scratchWallProjects = useMemo<ScratchShowcaseItem[]>(() => {
    const all: ScratchShowcaseItem[] = [];
    for (const topic of filteredTopics) {
      if (checkTopicLocked(topic)) continue;
      const extracted = extractScratchProjectsFromTopic(topic);
      all.push(...extracted);
    }
    return all;
  }, [filteredTopics, checkTopicLocked]);

  const parsedScratchBulkProjects = useMemo(
    () => parseBulkScratchLinesToProjects(scratchBulkInput),
    [scratchBulkInput],
  );

  if (!isOpen) return null;

  const hubShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${
          spreadsheetId
            ? `?sheet=${encodeURIComponent(spreadsheetId)}&tab=interactive`
            : '?tab=interactive'
        }`
      : '';

  const hasActiveFilters =
    selectedCategory !== '全部分類' ||
    selectedTag !== '全部標籤' ||
    gradeFilter !== '全部年段' ||
    quickTagFilter !== null ||
    searchQuery.trim() !== '';

  const resetAllFilters = () => {
    setSelectedCategory('全部分類');
    setSelectedTag('全部標籤');
    setGradeFilter('全部年段');
    setQuickTagFilter(null);
    setSearchQuery('');
    scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'});
  };

  const persistTopicTagPresets = async (
    rawList: string[],
    feedbackLabel: string,
  ) => {
    if (!onSaveCustomInteractiveTags) return;
    const normalized = Array.from(
      new Set(rawList.map((t) => t.trim().slice(0, 40)).filter(Boolean)),
    ).slice(0, 30);
    setIsSavingTopicTags(true);
    setTopicTagFeedbackMsg(null);
    try {
      const res = await onSaveCustomInteractiveTags(normalized);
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
    const additions = parseInteractiveTopicList(newTopicTagInput)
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
    const currentSelected = parseInteractiveTopicList(editorState.draft.tags);
    if (currentSelected.includes(oldName)) {
      const updatedSelected = Array.from(
        new Set(currentSelected.map((t) => (t === oldName ? nextName : t))),
      );
      setEditorState((prev) => ({
        ...prev,
        draft: {...prev.draft, tags: updatedSelected.join(', ')},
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
      [...SUGGESTED_INTERACTIVE_TOPIC_TAGS],
      '已恢復系統預設標籤',
    );
  };

  const handleToggleCategoryInDraft = (cat: string) => {
    const existing = parseInteractiveTopicList(editorState.draft.category);
    const exists = existing.includes(cat);
    const next = exists
      ? existing.filter((c) => c !== cat)
      : [...existing, cat];
    setEditorState((prev) => ({
      ...prev,
      draft: {...prev.draft, category: next.join(', ')},
    }));
  };

  const handleToggleTagInDraft = (tag: string) => {
    const existing = parseInteractiveTopicList(editorState.draft.tags);
    const exists = existing.includes(tag);
    const next = exists
      ? existing.filter((t) => t !== tag)
      : [...existing, tag];
    setEditorState((prev) => ({
      ...prev,
      draft: {...prev.draft, tags: next.join(', ')},
    }));
  };

  const handleOpenCreateModal = (
    initialSourceMode: 'url' | 'scratch-wall' = 'url',
  ) => {
    setFormError(null);
    setUploadNotice(null);
    setStagedFile(null);
    setCoverUploadMsg(null);
    setCoverImgFailed(false);
    setTriedCoverFallback(false);
    setTopicSourceMode(initialSourceMode);
    setScratchBulkInput('');
    setShowHtmlPreview(false);
    setShowAdvancedFields(false);
    setIsManagingTopicTags(false);
    setNewTopicTagInput('');
    setEditingTagIndex(null);
    setEditingTagValue('');
    setTopicTagFeedbackMsg(null);
    const baseDraft = createEmptyTopicForm(
      defaultAuthorName || '黃佩詩 老師 (PesMath)',
    );
    setEditorState({
      isOpen: true,
      isNew: true,
      draft:
        initialSourceMode === 'scratch-wall'
          ? {
              ...baseDraft,
              category: 'Scratch 程式專題',
              actionLabel: '開啟作品牆',
              kicker: 'Scratch 多作品展示 × 點擊綠旗即時互動',
            }
          : baseDraft,
    });
  };

  const handleOpenEditModal = (topic: InteractiveTopic) => {
    setFormError(null);
    setUploadNotice(null);
    setStagedFile(null);
    setCoverUploadMsg(null);
    setCoverImgFailed(false);
    setTriedCoverFallback(false);
    const extractedScratch = extractScratchProjectsFromTopic(topic);
    const isMultiScratchTopic =
      !topic.htmlCode?.trim() && extractedScratch.length >= 2;
    setTopicSourceMode(
      topic.htmlCode?.trim()
        ? 'html'
        : isMultiScratchTopic
          ? 'scratch-wall'
          : 'url',
    );
    setScratchBulkInput(
      isMultiScratchTopic
        ? formatScratchProjectsToBulkInput(extractedScratch)
        : '',
    );
    setShowHtmlPreview(false);
    setIsManagingTopicTags(false);
    setNewTopicTagInput('');
    setEditingTagIndex(null);
    setEditingTagValue('');
    setTopicTagFeedbackMsg(null);
    const cleanedRemainingNotes = isMultiScratchTopic
      ? stripGeneratedScratchWallSection(topic.content)
      : topic.content || '';
    setShowAdvancedFields(
      Boolean(
        cleanedRemainingNotes.trim() ||
          topic.coverImageUrl?.trim() ||
          (topic.actionLabel && topic.actionLabel !== '開啟互動專題'),
      ),
    );
    setEditorState({
      isOpen: true,
      isNew: false,
      draft: {
        ...topic,
        tags: topic.tags || '',
        htmlCode: topic.htmlCode || '',
      },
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
      if (onUploadTopicFile) {
        const uploaded = await onUploadTopicFile(file, 'Covers');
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

  const handleTopicFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFormError('檔案超過 50MB 上限，請改用網址連結或壓縮後再上傳。');
      return;
    }
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    setFormError(null);
    setStagedFile(file);
    setUploadNotice(
      `已選取「${file.name}」（${sizeMb} MB）— 按下「發布專題」將自動上傳至雲端硬碟並填入連結。`,
    );
    setEditorState((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        title: prev.draft.title.trim() ? prev.draft.title : cleanName,
      },
    }));
  };

  const handleImportHtmlFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setFormError('HTML 檔案超過 1MB，建議改切換至「網頁網址／雲端檔案」上傳至 Google Drive。');
      return;
    }
    try {
      const text = await file.text();
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      setFormError(null);
      setShowHtmlPreview(false);
      setEditorState((prev) => ({
        ...prev,
        draft: {
          ...prev.draft,
          title: prev.draft.title.trim() ? prev.draft.title : cleanName,
          htmlCode: text,
        },
      }));
    } catch {
      setFormError('讀取 HTML 檔案失敗，請確認檔案格式為 UTF-8 編碼的 .html 檔。');
    }
  };

  const handleSubmitTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanTitle = editorState.draft.title.trim();
    if (!cleanTitle) {
      setFormError('請輸入互動專題名稱。');
      return;
    }

    const cleanCover = (editorState.draft.coverImageUrl || '').trim();
    if (cleanCover && !isSafeExternalOrLocalUrl(cleanCover)) {
      setFormError('封面圖片網址須以 https://、http:// 或站內相對路徑（./）開頭。');
      return;
    }

    let finalUrl = '';
    let finalHtmlCode: string | undefined;
    let finalContent = editorState.draft.content?.trim() || undefined;

    if (topicSourceMode === 'html') {
      const cleanHtml = (editorState.draft.htmlCode || '').trim();
      if (!cleanHtml) {
        setFormError('請填入 HTML 網頁程式碼，或改切換至「網頁網址／雲端檔案」。');
        return;
      }
      if (cleanHtml.length > MAX_INTERACTIVE_TOPIC_HTML_LENGTH) {
        setFormError(
          `HTML 程式碼長度（${cleanHtml.length.toLocaleString()} 字元）超過試算表儲存上限（${MAX_INTERACTIVE_TOPIC_HTML_LENGTH.toLocaleString()} 字元），請精簡程式或切換至「網頁網址／雲端檔案」上傳 .html 檔。`,
        );
        return;
      }
      finalHtmlCode = cleanHtml;
      finalUrl = '';
    } else if (topicSourceMode === 'scratch-wall') {
      const bulkProjects = parseBulkScratchLinesToProjects(scratchBulkInput);
      if (bulkProjects.length === 0) {
        setFormError(
          '請至少貼上 1 個有效的 Scratch 作品網址（例如 https://scratch.mit.edu/projects/12345678）。',
        );
        return;
      }
      finalUrl = bulkProjects[0].embedUrl;
      finalHtmlCode = undefined;
      const wallMarkdown = formatScratchProjectsMarkdown(bulkProjects);
      const customNotes = stripGeneratedScratchWallSection(
        editorState.draft.content,
      );
      finalContent = customNotes
        ? `${wallMarkdown}\n\n${customNotes}`
        : wallMarkdown;
    } else {
      let cleanUrl = (editorState.draft.topicUrl || '').trim();
      if (!stagedFile && !cleanUrl) {
        setFormError('請填寫互動專題網址（如 Scratch / GeoGebra / 網站連結）或選取檔案上傳。');
        return;
      }
      if (cleanUrl && !isSafeExternalOrLocalUrl(cleanUrl)) {
        setFormError('專題網址須以 https://、http:// 或站內相對路徑（./）開頭。');
        return;
      }
      finalUrl = cleanUrl;
    }

    setIsSavingDraft(true);
    try {
      if (topicSourceMode === 'url' && stagedFile && onUploadTopicFile) {
        setIsUploadingFile(true);
        try {
          const uploaded = await onUploadTopicFile(stagedFile, '互動專題');
          finalUrl = uploaded.webViewLink;
          setStagedFile(null);
          setUploadNotice(null);
        } finally {
          setIsUploadingFile(false);
        }
      }

      const normalizedUrl =
        topicSourceMode === 'html'
          ? ''
          : finalUrl.includes('ximen-scratch.html')
            ? './ximen-scratch.html'
            : normalizeInteractiveTopicEmbedUrl(finalUrl);

      const normalizedCategories = parseInteractiveTopicList(
        editorState.draft.category,
      );
      const cleanCategory =
        normalizedCategories.length > 0
          ? normalizedCategories.join(', ')
          : topicSourceMode === 'scratch-wall'
            ? 'Scratch 程式專題'
            : '跨領域 STEAM';
      const normalizedTags = parseInteractiveTopicList(editorState.draft.tags);
      const cleanTags =
        normalizedTags.length > 0 ? normalizedTags.join(', ') : undefined;
      const cleanKicker =
        editorState.draft.kicker.trim() || `${cleanCategory} × 互動學習`;
      const cleanSummary =
        editorState.draft.summary.trim() ||
        `${formatResourceGradeBand(editorState.draft.gradeBand)}｜${cleanCategory}互動專題：${cleanTitle}`;
      const cleanId =
        editorState.draft.id.trim() || `topic-${Date.now().toString(36)}`;
      const isXimenBuiltIn =
        topicSourceMode === 'url' &&
        (editorState.draft.builtInKind === 'ximen-scratch' ||
          normalizedUrl.includes('ximen-scratch.html'));

      const payload: InteractiveTopic = {
        ...editorState.draft,
        id: cleanId,
        title: cleanTitle,
        category: cleanCategory,
        tags: cleanTags,
        kicker: cleanKicker,
        summary: cleanSummary,
        content: finalContent,
        topicUrl: normalizedUrl,
        ...(finalHtmlCode ? {htmlCode: finalHtmlCode} : {htmlCode: undefined}),
        actionLabel:
          editorState.draft.actionLabel?.trim() || '開啟互動專題',
        coverImageUrl: editorState.draft.coverImageUrl?.trim() || undefined,
        author: editorState.draft.author.trim() || 'PesMath 數學領域社群',
        publishedAt:
          editorState.draft.publishedAt ||
          new Date().toISOString().slice(0, 10),
        isPublic:
          editorState.draft.isPublic || Boolean(editorState.draft.isFeatured),
        isFeatured: Boolean(editorState.draft.isFeatured),
        ...(isXimenBuiltIn ? {builtInKind: 'ximen-scratch' as const} : {builtInKind: undefined}),
      };

      await onSaveTopic(payload, editorState.isNew);
      setStagedFile(null);
      setUploadNotice(null);
      setEditorState((prev) => ({...prev, isOpen: false}));
      if (readingTopic && readingTopic.id === payload.id) {
        setReadingTopic(payload);
      }
    } catch (err: any) {
      const rawMsg = String(err?.message || '').trim();
      setFormError(rawMsg || '儲存互動專題失敗，請稍後再試。');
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

  const resolveShareUrlForTopic = (topic: InteractiveTopic): string => {
    if (topic.builtInKind === 'ximen-scratch' && typeof window !== 'undefined') {
      return `${window.location.origin}${window.location.pathname}?ximen=map`;
    }
    const isScratchTopic =
      isScratchOrTurboWarpUrl(topic.topicUrl) ||
      extractScratchProjectsFromTopic(topic).length > 0;
    if (
      (isScratchTopic || (topic.htmlCode?.trim() && !topic.topicUrl)) &&
      typeof window !== 'undefined'
    ) {
      return `${window.location.origin}${window.location.pathname}${
        spreadsheetId
          ? `?sheet=${encodeURIComponent(spreadsheetId)}&tab=interactive&topic=${encodeURIComponent(topic.id)}`
          : `?tab=interactive&topic=${encodeURIComponent(topic.id)}`
      }`;
    }
    if (isSafeExternalOrLocalUrl(topic.topicUrl) && typeof window !== 'undefined') {
      return new URL(topic.topicUrl, window.location.href).toString();
    }
    return hubShareUrl;
  };

  const activeMobileFilterCount =
    (selectedCategory !== '全部分類' ? 1 : 0) +
    (selectedTag !== '全部標籤' ? 1 : 0) +
    (gradeFilter !== '全部年段' ? 1 : 0) +
    (quickTagFilter ? 1 : 0);

  const cycleViewMode = () => {
    setViewMode((prev) =>
      prev === 'directory'
        ? 'cards'
        : prev === 'cards'
          ? 'scratch-wall'
          : 'directory',
    );
  };

  const viewModeMeta: Record<
    'directory' | 'cards' | 'scratch-wall',
    {label: string; nextLabel: string}
  > = {
    directory: {label: '目錄檢視', nextLabel: '卡片檢視'},
    cards: {label: '卡片檢視', nextLabel: 'Scratch 作品牆'},
    'scratch-wall': {label: 'Scratch 作品牆', nextLabel: '目錄檢視'},
  };

  const hasSubModalOpen = Boolean(
    readingTopic || (editorState.isOpen && isTeacherAdmin),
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
        aria-labelledby="interactive-topics-hub-title"
      >
      {/* Top Bar */}
      <header className="bg-white border-b border-stone-200 px-3 sm:px-6 py-2 sm:py-3 shrink-0 z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="返回"
              className="min-h-[38px] min-w-[38px] sm:min-w-0 px-0 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 hover:text-stone-950 inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">返回</span>
            </button>
            <div className="min-w-0">
              <h1
                id="interactive-topics-hub-title"
                className="font-editorial text-base sm:text-xl font-bold text-stone-950 truncate"
              >
                互動專題專區
              </h1>
              <p className="text-xs text-stone-500 hidden sm:block truncate">
                收錄跨領域 STEAM、Scratch 互動學習網、GeoGebra 動態幾何與課程實作專題
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenShareQr(hubShareUrl, '互動專題專區')}
              className="hidden sm:inline-flex min-h-[36px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[#1E3A8A]/50 hover:text-[#1E3A8A] items-center gap-1.5 transition-colors whitespace-nowrap"
              title="產生互動專題專區 QR Code"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">專區 QR</span>
            </button>

            {isTeacherAdmin && (
              <button
                type="button"
                onClick={() =>
                  handleOpenCreateModal(
                    viewMode === 'scratch-wall' ? 'scratch-wall' : 'url',
                  )
                }
                className="min-h-[36px] px-2.5 sm:px-3 py-1 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1 sm:gap-1.5 transition-colors shadow-2xs whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">新增</span>
                <span className="hidden sm:inline">新增互動專題</span>
              </button>
            )}

            {isTeacherAdmin ? (
              <div ref={mobileMenuRef} className="relative sm:hidden">
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                  aria-label="更多操作"
                  aria-expanded={isMobileMenuOpen}
                  aria-haspopup="menu"
                  className="min-h-[36px] min-w-[36px] p-1.5 text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {isMobileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 w-44 bg-white border border-stone-200 rounded-xl shadow-lg py-1 z-40"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        onOpenShareQr(hubShareUrl, '互動專題專區');
                      }}
                      className="w-full px-3 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-[#F7F4EE] inline-flex items-center gap-2 transition-colors"
                    >
                      <QrCode className="w-4 h-4 text-stone-500 shrink-0" />
                      <span>專區 QR Code</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenShareQr(hubShareUrl, '互動專題專區')}
                className="sm:hidden min-h-[36px] min-w-[36px] p-1.5 text-stone-700 bg-white border border-stone-300 rounded-lg hover:border-[#1E3A8A]/50 hover:text-[#1E3A8A] inline-flex items-center justify-center transition-colors shrink-0"
                title="產生互動專題專區 QR Code"
                aria-label="產生互動專題專區 QR Code"
              >
                <QrCode className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg items-center justify-center transition-colors shrink-0"
              aria-label="關閉互動專題專區"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Compact Filter Bar (2 clean rows on mobile with collapsible drawer; full inline on desktop) */}
      <div className="shrink-0 bg-white border-b border-stone-200 px-3 sm:px-6 py-2 z-20">
        <div className="max-w-7xl mx-auto space-y-2">
          <div className="flex flex-col md:flex-row md:items-center gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`搜尋 ${visibleTopics.length} 個專題...`}
                  aria-label="搜尋互動專題"
                  className="w-full h-9 pl-8 pr-7 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="清除搜尋"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsMobileFiltersOpen((prev) => !prev)}
                aria-expanded={isMobileFiltersOpen}
                aria-label="展開或收合篩選條件"
                className={`md:hidden h-9 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap ${
                  isMobileFiltersOpen || activeMobileFilterCount > 0
                    ? 'bg-[var(--site-primary-soft)] border-[var(--site-primary-border)] text-[var(--site-primary)]'
                    : 'bg-[#FBF9F5] border-stone-300 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>篩選</span>
                {activeMobileFilterCount > 0 && (
                  <span className="font-mono-tabular text-[11px] min-w-[16px] h-4 px-1 rounded-full bg-[var(--site-primary)] text-white inline-flex items-center justify-center leading-none">
                    {activeMobileFilterCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={cycleViewMode}
                title={`目前：${viewModeMeta[viewMode].label}（點一下切換至${viewModeMeta[viewMode].nextLabel}）`}
                aria-label={`目前${viewModeMeta[viewMode].label}，切換至${viewModeMeta[viewMode].nextLabel}`}
                className="md:hidden h-9 w-9 text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center justify-center transition-colors shrink-0"
              >
                {viewMode === 'directory' ? (
                  <List className="w-4 h-4" />
                ) : viewMode === 'cards' ? (
                  <LayoutGrid className="w-4 h-4" />
                ) : (
                  <MonitorPlay className="w-4 h-4" />
                )}
              </button>
            </div>

            <div
              className={`${
                isMobileFiltersOpen
                  ? 'flex flex-col gap-2 pt-1.5 border-t border-stone-100'
                  : 'hidden'
              } md:flex md:flex-row md:items-center md:gap-1.5 md:pt-0 md:border-t-0 min-w-0`}
            >
              <div
                className="md:hidden grid grid-cols-3 bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 w-full"
                role="group"
                aria-label="切換瀏覽檢視模式"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('directory')}
                  className={`h-8 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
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
                  onClick={() => setViewMode('cards')}
                  className={`h-8 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    viewMode === 'cards'
                      ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>卡片</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('scratch-wall')}
                  className={`h-8 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    viewMode === 'scratch-wall'
                      ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                  <span>作品牆</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 w-full md:flex md:w-auto md:items-center min-w-0">
                <select
                  aria-label="篩選互動專題分類"
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedCategory(e.target.value);
                    scrollAreaRef.current?.scrollTo({
                      top: 0,
                      behavior: 'smooth',
                    });
                  }}
                  className={`${
                    tagOptions.length > 0 ? 'col-span-2 md:col-span-1' : ''
                  } w-full md:w-40 min-w-0 h-9 px-2.5 text-xs font-medium rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate border ${
                    selectedCategory !== '全部分類'
                      ? 'bg-[#EFF4FA] border-[#1E3A8A]/40 text-[#1E3A8A] font-semibold'
                      : 'bg-[#FBF9F5] border-stone-200 text-stone-800'
                  }`}
                >
                  <option value="全部分類">
                    全部分類 ({topicsBeforeCategory.length})
                  </option>
                  {categoryOptions.map(({name, count}) => (
                    <option key={name} value={name}>
                      {name} ({count})
                    </option>
                  ))}
                </select>

                {tagOptions.length > 0 && (
                  <select
                    aria-label="篩選專題標籤"
                    value={selectedTag}
                    onChange={(e) => {
                      setSelectedTag(e.target.value);
                      scrollAreaRef.current?.scrollTo({
                        top: 0,
                        behavior: 'smooth',
                      });
                    }}
                    className={`w-full md:w-36 min-w-0 h-9 px-2.5 text-xs font-medium rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate border ${
                      selectedTag !== '全部標籤'
                        ? 'bg-[#EFF4FA] border-[#1E3A8A]/40 text-[#1E3A8A] font-semibold'
                        : 'bg-[#FBF9F5] border-stone-200 text-stone-800'
                    }`}
                  >
                    <option value="全部標籤">全部標籤</option>
                    {tagOptions.map(({name, count}) => (
                      <option key={name} value={name}>
                        #{name} ({count})
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="篩選年段"
                  value={gradeFilter}
                  onChange={(e) => {
                    setGradeFilter(e.target.value as GradeFilter);
                    scrollAreaRef.current?.scrollTo({
                      top: 0,
                      behavior: 'smooth',
                    });
                  }}
                  className={`w-full md:w-28 min-w-0 h-9 px-2.5 text-xs font-medium rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] cursor-pointer truncate border ${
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
                      {grade === '全部年段'
                        ? '全部年段'
                        : getShortGradeLabel(grade)}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="hidden md:inline-flex h-9 px-2 text-xs font-semibold text-[var(--site-primary)] hover:underline items-center whitespace-nowrap shrink-0"
                >
                  重設
                </button>
              )}

              <div
                className="hidden md:inline-flex bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 shrink-0"
                role="group"
                aria-label="切換瀏覽檢視模式"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('directory')}
                  className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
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
                  onClick={() => setViewMode('cards')}
                  className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === 'cards'
                      ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>卡片</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('scratch-wall')}
                  className={`h-8 px-2.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === 'scratch-wall'
                      ? 'bg-white text-[var(--site-primary)] shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Scratch 作品牆
                    {scratchWallProjects.length > 0
                      ? ` (${scratchWallProjects.length})`
                      : ''}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div
            className={`${
              isMobileFiltersOpen ? 'flex' : 'hidden'
            } md:flex flex-wrap items-center justify-between gap-2 pt-0.5`}
            role="group"
            aria-label="快速篩選標籤"
          >
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-semibold text-stone-500 whitespace-nowrap mr-0.5">
                快速篩選
              </span>
              {QUICK_TOPIC_FILTER_OPTIONS.map((tag) => {
                const isActive = quickTagFilter === tag.id;
                const count = quickTagCounts[tag.id] ?? 0;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setQuickTagFilter((prev) =>
                        prev === tag.id ? null : tag.id,
                      );
                      scrollAreaRef.current?.scrollTo({
                        top: 0,
                        behavior: 'smooth',
                      });
                    }}
                    className={`h-7 sm:h-8 px-2.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-2xs'
                        : 'bg-[#FBF9F5] text-stone-700 border-stone-200 hover:border-[#1E3A8A]/45 hover:text-[#1E3A8A]'
                    }`}
                  >
                    {tag.id === 'ai-module' ? (
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{tag.label}</span>
                    <span
                      className={`font-mono-tabular text-[11px] ${
                        isActive ? 'text-white/85' : 'text-stone-500'
                      }`}
                    >
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="md:hidden text-xs font-semibold text-[var(--site-primary)] hover:underline whitespace-nowrap"
                >
                  重設篩選
                </button>
                <span className="text-[11px] font-mono-tabular text-stone-500 whitespace-nowrap">
                  顯示 {filteredTopics.length} / {visibleTopics.length} 個
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Workspace: Scrollable Directory OR Card Grid */}
      <div
        key={`topics-scroll-${viewMode}`}
        ref={scrollAreaRef}
        onScroll={(e) => {
          setShowHubBackToTop(e.currentTarget.scrollTop > 180);
        }}
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain ${
          (viewMode === 'cards' || viewMode === 'scratch-wall') && !hasSubModalOpen
            ? 'snap-y max-lg:snap-mandatory [@media(pointer:coarse)]:snap-mandatory lg:[@media(pointer:fine)]:snap-proximity scroll-pt-3 scroll-pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:scroll-pb-24'
            : ''
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-[calc(8.5rem+env(safe-area-inset-bottom))] sm:pb-36 space-y-6">
            {syncError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900">
                {syncError}
              </div>
            )}

            {isTeacherAdmin && !hasRemoteTopicsTab && (
              <div className="px-4 py-2.5 bg-[#F7F4EE] border border-stone-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-stone-700 snap-start scroll-mt-3">
                <span>
                  尚未建立試算表{' '}
                  <code className="font-mono-tabular bg-white px-1 py-0.5 rounded border border-stone-200">
                    InteractiveTopics
                  </code>{' '}
                  分頁，目前顯示預設與本機專題資料（可直接點右上角「新增互動專題」自動建立並儲存）。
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

            {viewMode === 'scratch-wall' ? (
              <ScratchShowcaseGrid
                projects={scratchWallProjects}
                canCreateWall={isTeacherAdmin}
                onRequestCreateWall={() => handleOpenCreateModal('scratch-wall')}
                hasActiveFilters={hasActiveFilters}
                onResetFilters={resetAllFilters}
              />
            ) : filteredTopics.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 max-w-lg mx-auto my-8">
                <MonitorPlay className="w-8 h-8 text-stone-400 mx-auto" />
                <div className="font-editorial text-lg font-semibold text-stone-900">
                  找不到符合條件的互動專題
                </div>
                <p className="text-sm text-stone-500 max-w-md mx-auto">
                  請試著清除篩選關鍵字，或點選右上角新增更多互動專題課程。
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] transition-colors"
                  >
                    顯示全部互動專題
                  </button>
                )}
              </div>
            ) : viewMode === 'cards' ? (
              <div className="space-y-6">
                {groupedTopicSections.map((sec) => (
                  <section key={sec.category} className="space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-300 snap-start snap-always scroll-mt-3">
                      <h2 className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate">
                        {sec.category}
                      </h2>
                      <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                        {sec.items.length} 個
                      </span>
                    </div>

                    <VerticalCardStream
                      items={sec.items}
                      getKey={(topic) => topic.id}
                      ariaLabel={`${sec.category}滑動卡片列表`}
                    renderCard={(topic) => {
                        const locked = checkTopicLocked(topic);
                        const topicCategories = parseInteractiveTopicList(
                          topic.category,
                        );
                        const displayCategoryText =
                          topicCategories.join(' · ') || '跨領域 STEAM';
                        const topicTagList = parseInteractiveTopicList(
                          topic.tags,
                        );
                        const topicScratchCount =
                          extractScratchProjectsFromTopic(topic).length;
                        return (
                          <article
                            onClick={() => setReadingTopic(topic)}
                            className="h-full rounded-2xl bg-white border-2 border-stone-400/80 shadow-[0_6px_18px_-4px_rgba(28,25,23,0.12)] hover:border-[var(--site-primary)] hover:shadow-[0_12px_24px_-6px_rgba(30,58,138,0.18)] flex flex-col justify-between overflow-hidden transition-all duration-200 cursor-pointer group"
                          >
                            <div>
                              <div className="h-1.5 w-full bg-[var(--site-primary)] shrink-0" />
                              <CoverImageFrame
                                src={topic.coverImageUrl}
                                alt={topic.title}
                                variant="card"
                                hoverZoom
                                fallbackCover={{
                                  title: topic.title,
                                  kicker: `${formatResourceGradeBand(topic.gradeBand)} · ${displayCategoryText}`,
                                  subtitle: topic.summary,
                                  footerLeft: topic.author,
                                  footerRight: topic.publishedAt,
                                  theme: resolveResourceCoverTheme({
                                    id: topic.id,
                                    resourceType:
                                      topicCategories[0] || topic.category,
                                    title: topic.title,
                                  }),
                                }}
                              />
                              <div className="p-5 pb-3 space-y-2.5">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] sm:text-xs font-medium text-stone-500">
                                  <span className="font-semibold text-[var(--site-primary)]">
                                    <HighlightedText
                                      text={displayCategoryText}
                                      query={searchQuery}
                                    />
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {formatResourceGradeBand(topic.gradeBand)}
                                  </span>
                                  {topicScratchCount > 1 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono-tabular font-semibold text-[#1E3A8A]">
                                        內含 {topicScratchCount} 件作品
                                      </span>
                                    </>
                                  )}
                                  {topic.isFeatured && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-[#9A3412] font-semibold">
                                        精選公開
                                      </span>
                                    </>
                                  )}
                                  {!topic.isPublic && !topic.isFeatured && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-amber-800 font-semibold">
                                        不公開
                                      </span>
                                    </>
                                  )}
                                  {locked && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-amber-800 font-semibold inline-flex items-center gap-1">
                                        <Lock className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                        已鎖定
                                      </span>
                                    </>
                                  )}
                                </div>

                                <h3 className="font-editorial text-[22px] sm:text-lg font-bold text-stone-950 leading-snug line-clamp-2 group-hover:text-[var(--site-primary)] transition-colors">
                                  <HighlightedText
                                    text={topic.title}
                                    query={searchQuery}
                                  />
                                </h3>

                                <p className="text-[16px] sm:text-sm text-stone-600 leading-relaxed line-clamp-3 whitespace-pre-line">
                                  <HighlightedText
                                    text={topic.summary}
                                    query={searchQuery}
                                  />
                                </p>

                                {topicTagList.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {topicTagList.map((tag) => (
                                      <button
                                        key={tag}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedTag((prev) =>
                                            prev === tag ? '全部標籤' : tag,
                                          );
                                          scrollAreaRef.current?.scrollTo({
                                            top: 0,
                                            behavior: 'smooth',
                                          });
                                        }}
                                        className={`px-1.5 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                          selectedTag === tag
                                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                            : 'bg-[#F7F4EE] text-stone-600 border-stone-200 hover:border-[#1E3A8A]/45 hover:text-[#1E3A8A]'
                                        }`}
                                      >
                                        #
                                        <HighlightedText
                                          text={tag}
                                          query={searchQuery}
                                        />
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {searchQuery.trim() !== '' &&
                                  !doesTextMatchQuery(
                                    [
                                      topic.title,
                                      topic.summary,
                                      topic.category,
                                      topic.tags || '',
                                      topic.author,
                                    ].join(' '),
                                    searchQuery,
                                  ) &&
                                  (() => {
                                    const snippet = extractMatchSnippet(
                                      topic.content || topic.kicker,
                                      searchQuery,
                                    );
                                    if (!snippet) return null;
                                    return (
                                      <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/75 border border-amber-200/80 text-xs text-stone-700 leading-snug line-clamp-2">
                                        <span className="font-semibold text-amber-900 mr-1">
                                          符合內文：
                                        </span>
                                        <HighlightedText
                                          text={snippet}
                                          query={searchQuery}
                                        />
                                      </div>
                                    );
                                  })()}
                              </div>
                            </div>

                            <div
                              className="px-5 pb-4 sm:pb-5 pt-3 border-t border-stone-200/80 space-y-2.5 sm:space-y-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-between gap-2 text-[13px] sm:text-xs text-stone-500">
                                <span className="truncate">
                                  <HighlightedText
                                    text={topic.author}
                                    query={searchQuery}
                                  />
                                </span>
                                <span className="font-mono-tabular shrink-0">
                                  {topic.publishedAt}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenTopicStage(topic)}
                                  className="min-h-[42px] sm:min-h-[38px] px-4 sm:px-3 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  {locked ? (
                                    <Lock className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                  ) : (
                                    <MonitorPlay className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                  )}
                                  <span>
                                    {locked
                                      ? '請登入觀看'
                                      : topic.actionLabel ||
                                        (topicScratchCount > 1
                                          ? '開啟作品牆'
                                          : '開啟互動專題')}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setReadingTopic(topic)}
                                  className="min-h-[42px] sm:min-h-[38px] px-3.5 sm:px-2.5 py-2 sm:py-1.5 text-[13px] sm:text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                >
                                  <FileText className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                  <span>導引</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenShareQr(
                                      resolveShareUrlForTopic(topic),
                                      topic.title,
                                    )
                                  }
                                  className="min-h-[42px] min-w-[42px] sm:min-h-[38px] sm:min-w-[38px] p-2 sm:p-1.5 text-stone-600 bg-white border border-stone-200 rounded-lg hover:text-[var(--site-primary)] hover:border-[var(--site-primary-border)] inline-flex items-center justify-center transition-colors"
                                  title="分享專題 QR Code"
                                  aria-label={`分享 ${topic.title} QR Code`}
                                >
                                  <QrCode className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                </button>

                                {isTeacherAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditModal(topic)}
                                      className="min-h-[42px] min-w-[42px] sm:min-h-[38px] sm:min-w-[38px] p-2 sm:p-1.5 text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center transition-colors"
                                      title="編輯互動專題"
                                      aria-label={`編輯 ${topic.title}`}
                                    >
                                      <Edit3 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteTopic(topic)}
                                      className="min-h-[42px] min-w-[42px] sm:min-h-[38px] sm:min-w-[38px] p-2 sm:p-1.5 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                                      title="刪除互動專題"
                                      aria-label={`刪除 ${topic.title}`}
                                    >
                                      <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      }}
                    />
                  </section>
                ))}
                <div aria-hidden="true" className="h-px snap-end" />
              </div>
            ) : (
              <div className="space-y-4">
                {groupedTopicSections.map((sec) => (
                  <section
                    key={sec.category}
                    className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-stone-200 bg-[#F7F4EE] flex items-center justify-between gap-2">
                      <h2 className="font-editorial text-sm sm:text-base font-bold text-stone-950 truncate">
                        {sec.category}
                      </h2>
                      <span className="text-xs font-mono-tabular font-semibold text-stone-600 shrink-0">
                        {sec.items.length} 個
                      </span>
                    </div>

                    <div className="divide-y divide-stone-100">
                      {sec.items.map((topic) => {
                        const locked = checkTopicLocked(topic);
                        const topicCategories = parseInteractiveTopicList(
                          topic.category,
                        );
                        const displayCategoryText =
                          topicCategories.join(' · ') || '跨領域 STEAM';
                        const topicTagList = parseInteractiveTopicList(
                          topic.tags,
                        );
                        return (
                          <div
                            key={topic.id}
                            onClick={() => setReadingTopic(topic)}
                            className="px-4 py-3.5 hover:bg-[#FBF9F5] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-xs font-semibold text-[var(--site-primary)] shrink-0">
                                  {getShortGradeLabel(topic.gradeBand)}
                                </span>
                                {topicCategories.length > 1 && (
                                  <>
                                    <span className="text-stone-300 text-xs">
                                      ·
                                    </span>
                                    <span className="text-xs font-medium text-stone-600 shrink-0">
                                      {displayCategoryText}
                                    </span>
                                  </>
                                )}
                                <span className="text-stone-300 text-xs">·</span>
                                <span className="text-xs font-mono-tabular text-stone-500 shrink-0">
                                  {topic.publishedAt}
                                </span>
                                {topic.isFeatured && (
                                  <span className="text-xs font-semibold text-[#9A3412] inline-flex items-center gap-0.5 shrink-0">
                                    <Sparkles className="w-3 h-3" />
                                    精選公開
                                  </span>
                                )}
                                {!topic.isPublic && !topic.isFeatured && (
                                  <span className="text-xs font-semibold text-amber-800 shrink-0">
                                    不公開
                                  </span>
                                )}
                                {locked && (
                                  <span className="text-xs font-semibold text-amber-800 inline-flex items-center gap-1 shrink-0">
                                    <Lock className="w-3 h-3" />
                                    已鎖定
                                  </span>
                                )}
                                <span className="font-editorial text-base sm:text-[17px] font-bold text-stone-950 group-hover:text-[var(--site-primary)] transition-colors leading-snug">
                                  <HighlightedText
                                    text={topic.title}
                                    query={searchQuery}
                                  />
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500">
                                <span className="line-clamp-1 text-stone-600">
                                  <HighlightedText
                                    text={topic.summary}
                                    query={searchQuery}
                                  />
                                </span>
                                <span className="hidden md:inline text-stone-300">
                                  |
                                </span>
                                <span className="hidden md:inline shrink-0">
                                  <HighlightedText
                                    text={topic.author}
                                    query={searchQuery}
                                  />
                                </span>
                                {topicTagList.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    {topicTagList.map((tag) => (
                                      <span
                                        key={tag}
                                        className="px-1.5 py-0.5 text-[11px] font-medium bg-[#F7F4EE] border border-stone-200 rounded text-stone-600"
                                      >
                                        #
                                        <HighlightedText
                                          text={tag}
                                          query={searchQuery}
                                        />
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div
                              className="flex flex-wrap items-center gap-1.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => onOpenTopicStage(topic)}
                                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                {locked ? (
                                  <Lock className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>
                                  {locked
                                    ? '請登入觀看'
                                    : topic.actionLabel || '開啟互動專題'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setReadingTopic(topic)}
                                className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span>導引</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  onOpenShareQr(
                                    resolveShareUrlForTopic(topic),
                                    topic.title,
                                  )
                                }
                                className="min-h-[36px] min-w-[36px] p-1.5 text-stone-600 bg-white border border-stone-200 rounded-lg hover:text-[var(--site-primary)] hover:border-[var(--site-primary-border)] inline-flex items-center justify-center transition-colors"
                                title="分享專題 QR Code"
                                aria-label={`分享 ${topic.title} QR Code`}
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>

                              {isTeacherAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(topic)}
                                    className="min-h-[36px] min-w-[36px] p-1.5 text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center justify-center transition-colors"
                                    title="編輯互動專題"
                                    aria-label={`編輯 ${topic.title}`}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTopic(topic)}
                                    className="min-h-[36px] min-w-[36px] p-1.5 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                                    title="刪除互動專題"
                                    aria-label={`刪除 ${topic.title}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Floating Light Frosted Back-to-Top Button for Cards View (Scratch Wall renders its own dock) */}
        {viewMode === 'cards' && !hasSubModalOpen && (
          <div
            aria-hidden={!showHubBackToTop}
            className={`pointer-events-none absolute bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-6 right-4 sm:right-6 z-30 transition-all duration-200 ease-out ${
              showHubBackToTop
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-3'
            }`}
          >
            <button
              type="button"
              tabIndex={showHubBackToTop ? 0 : -1}
              onClick={() =>
                scrollAreaRef.current?.scrollTo({top: 0, behavior: 'smooth'})
              }
              title="回到頁面頂端"
              aria-label="回到頁面頂端"
              className={`${
                showHubBackToTop ? 'pointer-events-auto' : 'pointer-events-none'
              } h-11 sm:h-12 px-3.5 sm:px-4 text-xs sm:text-sm font-semibold tracking-tight text-[var(--site-primary-text)] bg-[var(--site-surface)]/95 backdrop-blur-md hover:bg-[var(--site-primary-tint)] border border-[var(--site-primary-border)] hover:border-[var(--site-primary)] rounded-2xl inline-flex items-center justify-center gap-1.5 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap`}
            >
              <ArrowUp className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span>回頂端</span>
            </button>
          </div>
        )}
      </div>

      {/* Sub-Modal: Interactive Topic Guide & Built-in Module Shortcuts */}
      {readingTopic && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="topic-detail-title"
          onClick={() => setReadingTopic(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs font-medium text-stone-500 truncate">
                <span className="text-[#1E3A8A] font-semibold">
                  <HighlightedText
                    text={
                      parseInteractiveTopicList(readingTopic.category).join(
                        ' · ',
                      ) || '跨領域 STEAM'
                    }
                    query={searchQuery}
                  />
                </span>
                <span className="mx-1.5">·</span>
                <span>{formatResourceGradeBand(readingTopic.gradeBand)}</span>
                {readingTopic.isFeatured && (
                  <>
                    <span className="mx-1.5">·</span>
                    <span className="text-[#9A3412] font-semibold">
                      精選公開
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReadingTopic(null)}
                className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center"
                aria-label="關閉導引"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-4">
              <CoverImageFrame
                src={readingTopic.coverImageUrl}
                alt={readingTopic.title}
                variant="detail"
                fallbackCover={{
                  title: readingTopic.title,
                  kicker: `${formatResourceGradeBand(readingTopic.gradeBand)} · ${parseInteractiveTopicList(readingTopic.category).join(' · ') || '跨領域 STEAM'}`,
                  subtitle: readingTopic.summary,
                  footerLeft: readingTopic.author,
                  footerRight: readingTopic.publishedAt,
                  theme: resolveResourceCoverTheme({
                    id: readingTopic.id,
                    resourceType:
                      parseInteractiveTopicList(readingTopic.category)[0] ||
                      readingTopic.category,
                    title: readingTopic.title,
                  }),
                }}
              />

              <div className="space-y-1">
                <div className="text-xs font-medium text-stone-500">
                  <HighlightedText
                    text={readingTopic.kicker}
                    query={searchQuery}
                  />
                </div>
                <h2
                  id="topic-detail-title"
                  className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 leading-snug"
                >
                  <HighlightedText
                    text={readingTopic.title}
                    query={searchQuery}
                  />
                </h2>
              </div>

              <div className="text-xs text-stone-500 flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-3 border-b border-stone-100">
                <span>
                  設計者：
                  <HighlightedText
                    text={readingTopic.author}
                    query={searchQuery}
                  />
                </span>
                <span className="font-mono-tabular">
                  更新日期：{readingTopic.publishedAt}
                </span>
                {parseInteractiveTopicList(readingTopic.tags).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 w-full pt-0.5">
                    <Tag className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    {parseInteractiveTopicList(readingTopic.tags).map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 text-[11px] font-medium bg-[#F7F4EE] border border-stone-200 rounded text-stone-700"
                      >
                        #
                        <HighlightedText text={tag} query={searchQuery} />
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 bg-[#F7F4EE] border border-stone-200 rounded-xl text-sm text-stone-800 leading-relaxed whitespace-pre-line">
                <HighlightedText
                  text={readingTopic.summary}
                  query={searchQuery}
                />
              </div>

              {readingTopic.builtInKind === 'ximen-scratch' && (
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-bold text-stone-800">
                    快速進入功能模組
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(() => {
                      const hasCustomSupplement = ximenCustomTabs.some((t) =>
                        t.label.trim().includes('補充教材'),
                      );
                      const baseCards = hasCustomSupplement
                        ? XIMEN_CARDS.filter((c) => c.id !== 'supplement')
                        : XIMEN_CARDS;
                      const mergedItems: Array<{
                        id: string;
                        indexLabel: string;
                        title: string;
                      }> = [
                        ...baseCards.map((c) => ({
                          id: c.id,
                          indexLabel: c.indexLabel,
                          title: c.title,
                        })),
                        ...ximenCustomTabs.map((t, idx) => ({
                          id: t.id,
                          indexLabel: `${String(baseCards.length + idx + 1).padStart(2, '0')} · ${
                            t.label.trim().includes('補充教材')
                              ? '課程延伸'
                              : '教師補充頁籤'
                          }`,
                          title: t.label,
                        })),
                      ];
                      return mergedItems.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => {
                            const target = readingTopic;
                            setReadingTopic(null);
                            onOpenTopicStage(target, card.id);
                          }}
                          className="p-3 text-left bg-[#FBF9F5] border border-stone-200 rounded-xl hover:border-[#1E3A8A]/45 hover:bg-white transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono-tabular text-[#1E3A8A] font-semibold">
                              {card.indexLabel}
                            </div>
                            <div className="text-xs sm:text-sm font-bold text-stone-900 truncate">
                              {card.title}
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                        </button>
                      ));
                    })()}
                  </div>
                </div>
              )}

              {readingTopic.builtInKind !== 'ximen-scratch' &&
                !checkTopicLocked(readingTopic) &&
                (Boolean(readingTopic.htmlCode?.trim()) ||
                  isSafeExternalOrLocalUrl(readingTopic.topicUrl) ||
                  extractScratchProjectsFromTopic(readingTopic).length > 0) &&
                (() => {
                  const multiScratch =
                    extractScratchProjectsFromTopic(readingTopic);
                  if (multiScratch.length > 1) {
                    return (
                      <div className="rounded-xl border border-stone-200 bg-[#FBF9F5] overflow-hidden shadow-2xs">
                        <div className="px-3.5 py-2 bg-[#F7F4EE] border-b border-stone-200 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <MonitorPlay className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                            <span className="text-xs font-bold text-stone-900 truncate">
                              Scratch 互動作品牆（共 {multiScratch.length} 件，點綠旗直接玩）
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const target = readingTopic;
                              setReadingTopic(null);
                              onOpenTopicStage(target);
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>全螢幕作品牆</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="p-3 sm:p-4">
                          <ScratchShowcaseGrid
                            projects={multiScratch}
                            compact
                          />
                        </div>
                      </div>
                    );
                  }

                  const hasInlineHtml = Boolean(readingTopic.htmlCode?.trim());
                  const rawTopicUrl = (readingTopic.topicUrl || '').trim();
                  const resolvedStageUrl = hasInlineHtml
                    ? ''
                    : normalizeInteractiveTopicEmbedUrl(rawTopicUrl);
                  const isScratchUrl =
                    /(?:scratch\.mit\.edu\/projects\/\d+|turbowarp\.org\/\d+)/i.test(
                      resolvedStageUrl || rawTopicUrl,
                    );
                  const isWideInteractive =
                    /(?:geogebra\.org|docs\.google\.com\/presentation)/i.test(
                      resolvedStageUrl || rawTopicUrl,
                    );
                  return (
                    <div className="rounded-xl border border-stone-200 bg-[#FBF9F5] overflow-hidden shadow-2xs">
                      <div className="px-3.5 py-2 bg-[#F7F4EE] border-b border-stone-200 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <MonitorPlay className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                          <span className="text-xs font-bold text-stone-900 truncate">
                            {isScratchUrl
                              ? 'Scratch 互動舞台（可直接按綠旗操作）'
                              : hasInlineHtml
                                ? '即時互動網頁（可直接在框內操作）'
                                : '即時互動舞台（可直接在框內操作）'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const target = readingTopic;
                            setReadingTopic(null);
                            onOpenTopicStage(target);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-md inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>全螢幕操作</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                      <div
                        className={`w-full bg-white ${
                          isScratchUrl
                            ? 'aspect-[485/402]'
                            : isWideInteractive
                              ? 'aspect-[16/10]'
                              : 'h-[360px] sm:h-[440px]'
                        }`}
                      >
                        {hasInlineHtml ? (
                          <iframe
                            title={readingTopic.title}
                            srcDoc={prepareInteractiveHtmlSrcDoc(
                              readingTopic.htmlCode || '',
                            )}
                            sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
                            allow="autoplay; fullscreen"
                            className="w-full h-full border-0 bg-white block"
                          />
                        ) : (
                          <iframe
                            title={readingTopic.title}
                            src={resolvedStageUrl}
                            loading="lazy"
                            allow="autoplay; fullscreen"
                            className="w-full h-full border-0 bg-white block"
                          />
                        )}
                      </div>
                    </div>
                  );
                })()}

              {(() => {
                if (!readingTopic.content) return null;
                const hasMultiScratchGrid =
                  !checkTopicLocked(readingTopic) &&
                  extractScratchProjectsFromTopic(readingTopic).length > 1;
                const noteContent = hasMultiScratchGrid
                  ? stripGeneratedScratchWallSection(readingTopic.content)
                  : readingTopic.builtInKind === 'ximen-scratch' &&
                      readingTopic.content.includes('內含四大互動模組') &&
                      !readingTopic.content.includes('補充教材')
                    ? `${readingTopic.content.replace(
                        '內含四大互動模組',
                        '內含五大互動模組',
                      )}\n5. **補充教材**：彙整空間座標延伸概念、廣播接力除錯檢查卡與課堂分鏡構想參考。`
                    : readingTopic.content;
                if (!noteContent.trim()) return null;
                return (
                  <SafeMarkdownNotes
                    highlightQuery={searchQuery}
                    hideInlineScratchEmbeds={hasMultiScratchGrid}
                    content={noteContent}
                  />
                );
              })()}
            </div>

            <div className="px-5 py-3.5 bg-[#FBF9F5] border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = readingTopic;
                    setReadingTopic(null);
                    onOpenTopicStage(target);
                  }}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors"
                >
                  {checkTopicLocked(readingTopic) ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <MonitorPlay className="w-4 h-4" />
                  )}
                  <span>
                    {checkTopicLocked(readingTopic)
                      ? '請登入觀看'
                      : readingTopic.actionLabel || '開啟互動專題'}
                  </span>
                </button>

                {!checkTopicLocked(readingTopic) &&
                  isSafeExternalOrLocalUrl(readingTopic.topicUrl) &&
                  !isScratchOrTurboWarpUrl(readingTopic.topicUrl) &&
                  extractScratchProjectsFromTopic(readingTopic).length === 0 && (
                    <a
                      href={readingTopic.topicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>獨立分頁</span>
                    </a>
                  )}

                <button
                  type="button"
                  onClick={() =>
                    onOpenShareQr(
                      resolveShareUrlForTopic(readingTopic),
                      readingTopic.title,
                    )
                  }
                  className="min-h-[40px] px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5"
                >
                  <QrCode className="w-4 h-4" />
                  <span>QR 分享</span>
                </button>
              </div>

              {isTeacherAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const target = readingTopic;
                    setReadingTopic(null);
                    handleOpenEditModal(target);
                  }}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>編輯此專題</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal: Inline Add / Edit Interactive Topic */}
      {editorState.isOpen && isTeacherAdmin && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="interactive-topic-editor-title"
          onClick={() => setEditorState((prev) => ({...prev, isOpen: false}))}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="interactive-topic-editor-title"
                  className="font-editorial text-lg font-bold text-stone-950"
                >
                  {editorState.isNew ? '新增互動專題' : '編輯互動專題'}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  支援 Scratch、GeoGebra、Desmos、Google Slides、自製 HTML5 網頁或雲端檔案
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setEditorState((prev) => ({...prev, isOpen: false}))
                }
                className="min-h-[36px] min-w-[36px] p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center justify-center"
                aria-label="關閉編輯視窗"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitTopic}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-800 mb-1">
                  專題名稱 *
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
                  placeholder="例如：四年級角度測量互動實驗室"
                  className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-stone-800">
                    專題內容來源 *
                  </label>
                  <div
                    className="inline-flex flex-wrap bg-[#F7F4EE] border border-stone-200 rounded-lg p-0.5 gap-0.5"
                    role="group"
                    aria-label="選擇互動專題來源方式"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setTopicSourceMode('url');
                        setShowHtmlPreview(false);
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        topicSourceMode === 'url'
                          ? 'bg-white text-[#1E3A8A] shadow-2xs'
                          : 'text-stone-600 hover:text-stone-950'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span>單一網址／雲端檔</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTopicSourceMode('scratch-wall');
                        setShowHtmlPreview(false);
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        topicSourceMode === 'scratch-wall'
                          ? 'bg-white text-[#1E3A8A] shadow-2xs'
                          : 'text-stone-600 hover:text-stone-950'
                      }`}
                    >
                      <MonitorPlay className="w-3.5 h-3.5 shrink-0" />
                      <span>Scratch 多作品牆</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTopicSourceMode('html');
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        topicSourceMode === 'html'
                          ? 'bg-white text-[#1E3A8A] shadow-2xs'
                          : 'text-stone-600 hover:text-stone-950'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5 shrink-0" />
                      <span>HTML 程式</span>
                    </button>
                  </div>
                </div>

                {topicSourceMode === 'url' ? (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-medium text-stone-600">
                        互動專題網址 / 嵌入連結
                      </span>
                      {onUploadTopicFile && (
                        <>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".html,.htm,.pdf,.epub"
                            onChange={handleTopicFileChange}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="text-xs font-semibold text-[#1E3A8A] hover:underline inline-flex items-center gap-1"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>上傳檔案至雲端硬碟</span>
                          </button>
                        </>
                      )}
                    </div>
                    <div className="relative">
                      <Globe className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={editorState.draft.topicUrl}
                        onChange={(e) =>
                          setEditorState((prev) => ({
                            ...prev,
                            draft: {...prev.draft, topicUrl: e.target.value},
                          }))
                        }
                        placeholder="https://scratch.mit.edu/projects/... 或 GeoGebra / 網站連結"
                        className="w-full min-h-[40px] pl-10 pr-3.5 py-2 text-sm font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                    {uploadNotice && (
                      <div className="mt-1.5 text-[11px] text-emerald-900 font-medium">
                        {uploadNotice}
                      </div>
                    )}
                  </div>
                ) : topicSourceMode === 'scratch-wall' ? (
                  <div className="space-y-2.5 p-3 rounded-xl bg-[#FBF9F5] border border-stone-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-stone-700">
                        一行一個 Scratch / TurboWarp 連結，儲存後會排成一整頁等待按綠旗的舞台牆
                      </span>
                      <span className="font-mono-tabular text-[11px] font-bold text-[#1E3A8A] shrink-0">
                        已辨識 {parsedScratchBulkProjects.length} 件作品
                      </span>
                    </div>

                    <textarea
                      rows={6}
                      spellCheck={false}
                      value={scratchBulkInput}
                      onChange={(e) => setScratchBulkInput(e.target.value)}
                      placeholder={
                        '401 王小明・西門舞台秀 | https://scratch.mit.edu/projects/123456789\n402 陳小華・座標大冒險 | https://scratch.mit.edu/projects/987654321\nhttps://scratch.mit.edu/projects/112233445'
                      }
                      className="w-full px-3.5 py-2.5 text-xs font-mono-tabular leading-relaxed bg-white text-stone-900 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    />

                    <div className="text-[11px] text-stone-500">
                      支援格式：<code className="bg-white px-1 rounded border border-stone-200">作品標題 | 網址</code>、
                      <code className="bg-white px-1 rounded border border-stone-200">作品標題 網址</code> 或直接貼上 Scratch 網址。
                    </div>

                    {parsedScratchBulkProjects.length > 0 && (
                      <div className="max-h-36 overflow-y-auto rounded-lg bg-white border border-stone-200 divide-y divide-stone-100">
                        {parsedScratchBulkProjects.map((proj, idx) => (
                          <div
                            key={`${proj.id}-${idx}`}
                            className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="font-mono-tabular text-[11px] font-bold text-[#1E3A8A] shrink-0">
                                #{String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="font-medium text-stone-900 truncate">
                                {proj.title}
                              </span>
                            </div>
                            <span className="font-mono-tabular text-[11px] text-stone-500 shrink-0">
                              ID {proj.projectId}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-stone-600">
                        貼上完整單頁 HTML（含 CSS 與 JavaScript，將在安全沙盒中直接執行）
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          ref={htmlFileInputRef}
                          type="file"
                          accept=".html,.htm,text/html"
                          onChange={(e) => void handleImportHtmlFile(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => htmlFileInputRef.current?.click()}
                          className="px-2 py-1 text-[11px] font-semibold text-stone-700 bg-[#F7F4EE] border border-stone-200 rounded-md hover:bg-stone-200/70 inline-flex items-center gap-1"
                        >
                          <Upload className="w-3 h-3" />
                          <span>讀取本機 .html</span>
                        </button>
                        <button
                          type="button"
                          disabled={!(editorState.draft.htmlCode || '').trim()}
                          onClick={() => setShowHtmlPreview((v) => !v)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border inline-flex items-center gap-1 transition-colors disabled:opacity-45 ${
                            showHtmlPreview
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-[#1E3A8A] border-[#1E3A8A]/35 hover:bg-[#EFF4FA]'
                          }`}
                        >
                          {showHtmlPreview ? (
                            <>
                              <Code2 className="w-3 h-3" />
                              <span>回到程式碼</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" />
                              <span>預覽執行效果</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {showHtmlPreview ? (
                      <div className="rounded-xl border border-stone-300 overflow-hidden bg-white">
                        <div className="px-3 py-1.5 bg-[#F7F4EE] border-b border-stone-200 text-[11px] font-medium text-stone-600 flex items-center justify-between">
                          <span>安全沙盒即時預覽</span>
                          <span>實際執行與全螢幕開啟時相同</span>
                        </div>
                        <iframe
                          title="HTML 專題即時預覽"
                          srcDoc={prepareInteractiveHtmlSrcDoc(
                            editorState.draft.htmlCode || '',
                          )}
                          sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
                          className="w-full h-72 border-0 bg-white"
                        />
                      </div>
                    ) : (
                      <textarea
                        rows={10}
                        spellCheck={false}
                        value={editorState.draft.htmlCode || ''}
                        onChange={(e) =>
                          setEditorState((prev) => ({
                            ...prev,
                            draft: {...prev.draft, htmlCode: e.target.value},
                          }))
                        }
                        placeholder={
                          '<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n  <meta charset="utf-8" />\n  <title>我的互動小工具</title>\n</head>\n<body>\n  ...\n</body>\n</html>'
                        }
                        className="w-full px-3.5 py-2.5 text-xs font-mono-tabular leading-relaxed bg-[#FBF9F5] text-stone-900 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    )}

                    {(() => {
                      const charLen = (editorState.draft.htmlCode || '').length;
                      const isOverLimit =
                        charLen > MAX_INTERACTIVE_TOPIC_HTML_LENGTH;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span
                            className={
                              isOverLimit
                                ? 'text-red-700 font-semibold'
                                : 'text-stone-500'
                            }
                          >
                            {isOverLimit
                              ? '已超過試算表單格上限，請精簡程式或改切換左側「網頁網址／雲端檔案」上傳 .html 檔。'
                              : '可將 AI 產生的單頁 HTML 程式直接貼上，儲存後點選專題即可全螢幕執行。'}
                          </span>
                          <span
                            className={`font-mono-tabular shrink-0 ${
                              isOverLimit
                                ? 'text-red-700 font-bold'
                                : 'text-stone-500'
                            }`}
                          >
                            {charLen.toLocaleString()} /{' '}
                            {MAX_INTERACTIVE_TOPIC_HTML_LENGTH.toLocaleString()}{' '}
                            字元
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-800 mb-1.5">
                  專題分類 *（可複選，亦可自訂）
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {INTERACTIVE_TOPIC_CATEGORIES.map((cat) => {
                    const active = parseInteractiveTopicList(
                      editorState.draft.category,
                    ).includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleToggleCategoryInDraft(cat)}
                        className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                            : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {cat}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={editorState.draft.category}
                  onChange={(e) =>
                    setEditorState((prev) => ({
                      ...prev,
                      draft: {...prev.draft, category: e.target.value},
                    }))
                  }
                  placeholder="可複選多個分類或自行輸入，以逗號分隔"
                  className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-stone-800">
                    專題標籤（可複選，可自由新增或刪除選項）
                  </label>
                  {onSaveCustomInteractiveTags && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsManagingTopicTags((prev) => !prev);
                        setEditingTagIndex(null);
                        setTopicTagFeedbackMsg(null);
                      }}
                      className="text-[11px] font-semibold text-[#1E3A8A] hover:underline inline-flex items-center gap-1"
                    >
                      {isManagingTopicTags ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>完成</span>
                        </>
                      ) : (
                        <>
                          <Edit3 className="w-3 h-3" />
                          <span>編輯標籤</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={editorState.draft.tags || ''}
                  onChange={(e) =>
                    setEditorState((prev) => ({
                      ...prev,
                      draft: {...prev.draft, tags: e.target.value},
                    }))
                  }
                  placeholder="逗號分隔，例如：AI 輔助學習, 課堂投影操作"
                  className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />

                {isManagingTopicTags ? (
                  <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-3 space-y-2.5 mt-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newTopicTagInput}
                        onChange={(e) => setNewTopicTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddTopicTagPreset();
                          }
                        }}
                        placeholder="輸入新專題標籤名稱..."
                        maxLength={40}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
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
                                        void handleCommitRenameTopicTag(idx);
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
                                    onClick={() => setEditingTagIndex(null)}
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
                                        void handleDeleteTopicTagPreset(tag)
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
                        目前無快速專題標籤，可直接於上方新增
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-200/80 text-[11px]">
                      <button
                        type="button"
                        disabled={isSavingTopicTags}
                        onClick={() => void handleResetDefaultTopicTags()}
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
                        const selected = parseInteractiveTopicList(
                          editorState.draft.tags,
                        ).includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            aria-pressed={selected}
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
                        className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border transition-colors ${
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

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  專題簡介
                </label>
                <textarea
                  rows={2}
                  value={editorState.draft.summary}
                  onChange={(e) =>
                    setEditorState((prev) => ({
                      ...prev,
                      draft: {...prev.draft, summary: e.target.value},
                    }))
                  }
                  placeholder="簡述此互動專題的學習目標與操作方式"
                  className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              {/* Featured & Public visibility toggles */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 p-3 rounded-xl bg-[#F7F4EE] border border-stone-200 text-xs text-stone-800">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editorState.draft.isFeatured}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEditorState((prev) => ({
                        ...prev,
                        draft: {
                          ...prev.draft,
                          isFeatured: checked,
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
                    editorState.draft.isFeatured
                      ? 'text-stone-500 cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={
                      editorState.draft.isPublic || editorState.draft.isFeatured
                    }
                    disabled={editorState.draft.isFeatured}
                    onChange={(e) =>
                      setEditorState((prev) => ({
                        ...prev,
                        draft: {...prev.draft, isPublic: e.target.checked},
                      }))
                    }
                    className="w-4 h-4 accent-[#1E3A8A]"
                  />
                  <span>
                    {editorState.draft.isFeatured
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
                  <span>更多進階設定（副標、封面圖、按鈕文字、詳細課程導引）</span>
                </button>

                {showAdvancedFields && (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          副標題／關鍵亮點
                        </label>
                        <input
                          type="text"
                          value={editorState.draft.kicker}
                          onChange={(e) =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {...prev.draft, kicker: e.target.value},
                            }))
                          }
                          placeholder="例如：幾何探索 × 互動操作"
                          className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          啟動按鈕文字
                        </label>
                        <input
                          type="text"
                          value={editorState.draft.actionLabel || ''}
                          onChange={(e) =>
                            setEditorState((prev) => ({
                              ...prev,
                              draft: {
                                ...prev.draft,
                                actionLabel: e.target.value,
                              },
                            }))
                          }
                          placeholder="開啟互動專題"
                          className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    {/* Cover Image Upload & URL (consistent with PostEditorModal & TeachingResourcesHubModal) */}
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
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-medium text-stone-700">
                              專題封面圖（選填，可上傳圖片或貼上 Drive 連結）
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
                                className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg pr-8 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">
                          設計者／老師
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
                          className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg"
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
                          className="w-full min-h-[36px] px-3 py-1.5 text-xs font-mono-tabular border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">
                        詳細課程導引／教學說明（支援簡易 Markdown）
                      </label>
                      <textarea
                        rows={4}
                        value={editorState.draft.content || ''}
                        onChange={(e) =>
                          setEditorState((prev) => ({
                            ...prev,
                            draft: {...prev.draft, content: e.target.value},
                          }))
                        }
                        placeholder="## 課堂實作步驟..."
                        className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-stone-200 flex items-center justify-between gap-2">
                {!editorState.isNew ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = editorState.draft;
                      setEditorState((prev) => ({...prev, isOpen: false}));
                      onDeleteTopic(target);
                    }}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>刪除此專題</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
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
                    disabled={isSavingDraft || isUploadingCover}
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
                        <span>儲存同步中...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>
                          {editorState.isNew ? '立即發布專題' : '儲存變更'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
