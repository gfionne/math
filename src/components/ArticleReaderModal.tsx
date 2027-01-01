import React, {useMemo, useRef, useState} from 'react';
import {marked} from 'marked';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Loader2,
  Lock,
  Maximize2,
  MonitorPlay,
  Presentation,
  QrCode,
  ScrollText,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {JournalPost, SavedArticleDeck} from '../types/journal';
import {resolvePostCoverImageUrl} from '../data/postDefaultCovers';
import {findPresetDeckForPost} from '../config/presetDecks';
import {ArticleFlipBook} from './ArticleFlipBook';
import {inferEmbedProvider} from '../services/sheetsDb';
import {
  extractGoogleDriveFileId,
  formatCategoryDisplay,
  handleJournalImageError,
  normalizeDriveImageUrl,
  normalizeMarkdownDriveImages,
} from '../utils/postFormatting';
import {isEmbeddedReaderDocumentUrl} from '../utils/ebookToc';
import {
  InlinePdfEmbed,
  isLikelyInlinePdfOrDocUrl,
  isSafeInlineDocumentUrl,
  resolveInlinePdfTarget,
} from './InlinePdfEmbed';

interface ArticleReaderModalProps {
  post: JournalPost | null;
  allPosts: JournalPost[];
  canEdit: boolean;
  isLocked?: boolean;
  requireXimenLock?: boolean;
  isSchoolAuthorized?: boolean;
  savedDeck?: SavedArticleDeck | null;
  onRequestSchoolSignIn?: () => void;
  onOpenMeetingCheckin?: (linkedPostSlug?: string) => void;
  onClose: () => void;
  onSelectPost: (post: JournalPost) => void;
  onEditPost: (post: JournalPost) => void;
  onDeletePost?: (post: JournalPost) => void;
  onOpenFullEmbed?: (url: string, title: string, initialTab?: 'map' | 'gallery') => void;
  onOpenPostEbook?: (post: JournalPost) => void;
  onOpenShareQr?: () => void;
  onGenerateDeck?: (post: JournalPost) => void;
  onOpenStaticPresentation?: (post: JournalPost) => void;
  onToggleDeckPublic?: (
    post: JournalPost,
    nextIsPublic: boolean,
  ) => Promise<SavedArticleDeck | void>;
  onExportMeetingMinutes?: (post: JournalPost) => void;
  disableEscapeClose?: boolean;
}

function isGoogleCloudHost(urlStr: string): boolean {
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(urlStr.trim(), base);
    return (
      parsed.hostname.includes('drive.google.com') ||
      parsed.hostname.includes('docs.google.com') ||
      parsed.hostname.includes('meet.google.com')
    );
  } catch {
    return false;
  }
}

function buildLockNoticeElement(
  doc: Document,
  allowSignInButton: boolean,
): HTMLDivElement {
  const notice = doc.createElement('div');
  notice.setAttribute(
    'class',
    'my-4 rounded-xl border border-stone-200 bg-[#F7F4EE] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-stone-700',
  );

  const infoWrap = doc.createElement('div');
  infoWrap.setAttribute('class', 'min-w-0 space-y-1');

  const titleEl = doc.createElement('div');
  titleEl.setAttribute(
    'class',
    'font-semibold text-[var(--site-primary)] text-xs sm:text-sm leading-snug',
  );
  titleEl.textContent = '已鎖定 · 限登入教師觀看';

  const descEl = doc.createElement('div');
  descEl.setAttribute('class', 'text-xs text-stone-600 leading-relaxed');
  descEl.textContent = '此內嵌雲端內容需登入教師 Google 帳號才能觀看，請先登入。';

  infoWrap.appendChild(titleEl);
  infoWrap.appendChild(descEl);
  notice.appendChild(infoWrap);

  if (allowSignInButton) {
    const signInBtn = doc.createElement('button');
    signInBtn.setAttribute('type', 'button');
    signInBtn.setAttribute('data-school-signin-btn', 'true');
    signInBtn.setAttribute(
      'class',
      'px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer',
    );
    const svgNs = 'http://www.w3.org/2000/svg';
    const iconSvg = doc.createElementNS(svgNs, 'svg');
    iconSvg.setAttribute('viewBox', '0 0 24 24');
    iconSvg.setAttribute('fill', 'none');
    iconSvg.setAttribute('stroke', 'currentColor');
    iconSvg.setAttribute('stroke-width', '2');
    iconSvg.setAttribute('stroke-linecap', 'round');
    iconSvg.setAttribute('stroke-linejoin', 'round');
    iconSvg.setAttribute('class', 'w-3.5 h-3.5 shrink-0');
    iconSvg.setAttribute('aria-hidden', 'true');
    const rect = doc.createElementNS(svgNs, 'rect');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '11');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '11');
    rect.setAttribute('rx', '2');
    rect.setAttribute('ry', '2');
    const path = doc.createElementNS(svgNs, 'path');
    path.setAttribute('d', 'M7 11V7a5 5 0 0 1 10 0v4');
    iconSvg.appendChild(rect);
    iconSvg.appendChild(path);

    const btnLabel = doc.createElement('span');
    btnLabel.textContent = '登入教師帳號';
    signInBtn.appendChild(iconSvg);
    signInBtn.appendChild(btnLabel);
    notice.appendChild(signInBtn);
  }

  return notice;
}

function buildInlinePdfReplacementNode(
  doc: Document,
  pdfUrl: string,
  pdfTitle: string,
  allowGoogleCloudEmbeds: boolean,
  allowSignInButton: boolean,
  upgradePdfLinksToSlot: boolean,
): Node | null {
  const cleanUrl = pdfUrl.trim();
  if (!isSafeInlineDocumentUrl(cleanUrl)) return null;
  if (!allowGoogleCloudEmbeds && isGoogleCloudHost(cleanUrl)) {
    return buildLockNoticeElement(doc, allowSignInButton);
  }
  const cleanTitle = (pdfTitle || '').trim() || '內嵌 PDF／雲端文件';
  if (upgradePdfLinksToSlot) {
    const payload = encodeURIComponent(
      JSON.stringify({url: cleanUrl, title: cleanTitle}),
    );
    return doc.createComment(`INLINE_PDF_SLOT:${payload}`);
  }
  const target = resolveInlinePdfTarget(cleanUrl);
  if (!target) return null;

  const box = doc.createElement('div');
  box.setAttribute(
    'class',
    'my-4 rounded-xl border border-stone-200 bg-[#FBF9F5] overflow-hidden',
  );
  const header = doc.createElement('div');
  header.setAttribute(
    'class',
    'px-3 py-2 bg-[#F7F4EE] border-b border-stone-200 flex items-center justify-between gap-2 text-xs',
  );
  const titleSpan = doc.createElement('span');
  titleSpan.setAttribute('class', 'font-semibold text-stone-900 truncate');
  titleSpan.textContent = cleanTitle;
  header.appendChild(titleSpan);
  if (!/(?:scratch\.mit\.edu|turbowarp\.org)/i.test(target.iframeUrl)) {
    const extLink = doc.createElement('a');
    extLink.setAttribute('href', cleanUrl);
    extLink.setAttribute('target', '_blank');
    extLink.setAttribute('rel', 'noopener noreferrer');
    extLink.setAttribute('class', 'text-[11px] font-medium text-[#1E3A8A] underline shrink-0');
    extLink.textContent = '另開檔案';
    header.appendChild(extLink);
  }

  const frameWrap = doc.createElement('div');
  frameWrap.setAttribute('class', 'journal-embed-frame');
  frameWrap.style.margin = '0';
  frameWrap.style.border = '0';
  frameWrap.style.borderRadius = '0';
  const iframe = doc.createElement('iframe');
  iframe.setAttribute('src', target.iframeUrl);
  iframe.setAttribute('title', cleanTitle);
  iframe.setAttribute('loading', 'lazy');
  iframe.setAttribute('allow', 'autoplay; fullscreen');
  frameWrap.appendChild(iframe);

  box.appendChild(header);
  box.appendChild(frameWrap);
  return box;
}

function sanitizeHtml(
  html: string,
  allowGoogleCloudEmbeds = true,
  allowSignInButton = true,
  upgradePdfLinksToSlot = true,
): string {
  const basicClean = html
    .replace(/<!--\s*INLINE_PDF_SLOT:[\s\S]*?-->/gi, '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');

  if (typeof DOMParser === 'undefined') {
    return basicClean;
  }

  try {
    const doc = new DOMParser().parseFromString(basicClean, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());

    doc.querySelectorAll('img').forEach((img) => {
      const rawSrc = img.getAttribute('src') || '';
      const normalizedSrc = normalizeDriveImageUrl(rawSrc);
      if (normalizedSrc) {
        img.setAttribute('src', normalizedSrc);
      }
      img.removeAttribute('width');
      img.removeAttribute('height');
      img.removeAttribute('style');
      img.setAttribute('referrerpolicy', 'no-referrer');
    });

    // Upgrade explicit inline PDF embed containers from RichFormatEditor
    doc.querySelectorAll('[data-inline-pdf-embed="true"]').forEach((box) => {
      const rawUrl =
        box.getAttribute('data-pdf-url') ||
        box.querySelector('a')?.getAttribute('href') ||
        box.querySelector('iframe')?.getAttribute('src') ||
        '';
      const rawTitle =
        box.getAttribute('data-pdf-title') ||
        box.querySelector('span')?.textContent?.replace(/^📄\s*/, '') ||
        '內嵌 PDF 文件';
      const replacement = buildInlinePdfReplacementNode(
        doc,
        rawUrl,
        rawTitle,
        allowGoogleCloudEmbeds,
        allowSignInButton,
        upgradePdfLinksToSlot,
      );
      if (replacement) {
        box.parentNode?.replaceChild(replacement, box);
      } else {
        box.remove();
      }
    });

    // Upgrade legacy link-only Drive file cards into inline PDF embeds
    Array.from(doc.querySelectorAll('div')).forEach((div) => {
      if (div.querySelector('iframe')) return;
      const cls = div.getAttribute('class') || '';
      if (!cls.includes('rounded-xl') || !cls.includes('my-6')) return;
      const anchors = Array.from(div.querySelectorAll('a'));
      if (anchors.length !== 1) return;
      const href = (anchors[0].getAttribute('href') || '').trim();
      if (!isLikelyInlinePdfOrDocUrl(href)) return;
      const titleCandidate =
        div.querySelector('.font-semibold')?.textContent?.replace(/^📄\s*/, '').trim() ||
        anchors[0].textContent?.trim() ||
        resolveInlinePdfTarget(href)?.badge ||
        '內嵌 PDF／雲端文件';
      const replacement = buildInlinePdfReplacementNode(
        doc,
        href,
        titleCandidate,
        allowGoogleCloudEmbeds,
        allowSignInButton,
        upgradePdfLinksToSlot,
      );
      if (replacement) {
        div.parentNode?.replaceChild(replacement, div);
      }
    });

    // Upgrade standalone <p><a href="...pdf / drive">...</a></p> or paragraphs/lists mentioning PDF links
    Array.from(doc.querySelectorAll('p, ul, ol')).forEach((blockEl) => {
      if (blockEl.closest('[data-inline-pdf-embed="true"], .journal-embed-frame')) {
        return;
      }
      if (blockEl.tagName.toLowerCase() === 'p') {
        const anchors = Array.from(blockEl.querySelectorAll('a'));
        if (anchors.length === 1) {
          const anchor = anchors[0];
          const href = (anchor.getAttribute('href') || '').trim();
          const wholeText = (blockEl.textContent || '').trim();
          const anchorText = (anchor.textContent || '').trim();
          if (wholeText === anchorText && isLikelyInlinePdfOrDocUrl(href)) {
            const replacement = buildInlinePdfReplacementNode(
              doc,
              href,
              anchorText && !/^https?:\/\//i.test(anchorText)
                ? anchorText
                : resolveInlinePdfTarget(href)?.badge || '內嵌 PDF／雲端文件',
              allowGoogleCloudEmbeds,
              allowSignInButton,
              upgradePdfLinksToSlot,
            );
            if (replacement) {
              blockEl.parentNode?.replaceChild(replacement, blockEl);
              return;
            }
          }
        }
      }

      const inlinePdfAnchors: Array<{url: string; title: string}> = [];
      const seen = new Set<string>();
      Array.from(blockEl.querySelectorAll('a')).forEach((a) => {
        const href = (a.getAttribute('href') || '').trim();
        if (isLikelyInlinePdfOrDocUrl(href) && !seen.has(href)) {
          seen.add(href);
          const label = (a.textContent || '').trim();
          inlinePdfAnchors.push({
            url: href,
            title:
              label && !/^https?:\/\//i.test(label)
                ? label
                : resolveInlinePdfTarget(href)?.badge || '內嵌 PDF／雲端文件',
          });
        }
      });

      if (inlinePdfAnchors.length > 0 && blockEl.parentNode) {
        for (let i = inlinePdfAnchors.length - 1; i >= 0; i--) {
          const item = inlinePdfAnchors[i];
          const node = buildInlinePdfReplacementNode(
            doc,
            item.url,
            item.title,
            allowGoogleCloudEmbeds,
            allowSignInButton,
            upgradePdfLinksToSlot,
          );
          if (node) {
            blockEl.parentNode.insertBefore(node, blockEl.nextSibling);
          }
        }
      }
    });

    doc.querySelectorAll('iframe, video, embed, object').forEach((el) => {
      const iframeSrc = el.getAttribute('src') || '';
      if (
        el.tagName.toLowerCase() === 'iframe' &&
        !allowGoogleCloudEmbeds &&
        isGoogleCloudHost(iframeSrc)
      ) {
        const notice = buildLockNoticeElement(doc, allowSignInButton);
        el.parentNode?.replaceChild(notice, el);
        return;
      }

      el.removeAttribute('width');
      el.removeAttribute('height');
      el.removeAttribute('style');

      const parent = el.parentElement;
      const insideAspectVideo = parent?.classList.contains('aspect-video');
      if (el.tagName.toLowerCase() === 'iframe') {
        if (insideAspectVideo && parent) {
          parent.classList.add('max-w-full');
          el.setAttribute('class', 'w-full h-full border-0');
        } else if (!parent?.classList.contains('journal-embed-frame')) {
          const wrapper = doc.createElement('div');
          wrapper.setAttribute('class', 'journal-embed-frame');
          el.parentNode?.insertBefore(wrapper, el);
          wrapper.appendChild(el);
        }
      }
    });

    doc.querySelectorAll('table').forEach((table) => {
      table.removeAttribute('width');
      table.removeAttribute('style');
      table.querySelectorAll('td, th, col').forEach((cell) => {
        cell.removeAttribute('width');
        cell.removeAttribute('style');
      });
      if (!table.parentElement?.classList.contains('journal-table-wrap')) {
        const wrapper = doc.createElement('div');
        wrapper.setAttribute('class', 'journal-table-wrap');
        table.parentNode?.insertBefore(wrapper, table);
        wrapper.appendChild(table);
      }
    });

    doc.querySelectorAll('[style]').forEach((el) => {
      const styleVal = el.getAttribute('style') || '';
      if (/\b(?:min-)?width\s*:/i.test(styleVal)) {
        el.removeAttribute('style');
      }
    });

    // Preserve explicit line breaks inside raw HTML text nodes (which marked breaks:true leaves untouched)
    const preserveNewlinesInContainers = new Set([
      'p',
      'div',
      'li',
      'blockquote',
      'td',
      'th',
      'span',
      'em',
      'strong',
    ]);
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const textNodesToSplit: Text[] = [];
    let currentTextNode = walker.nextNode();
    while (currentTextNode) {
      const textVal = currentTextNode.nodeValue || '';
      if (textVal.includes('\n')) {
        const parentEl = currentTextNode.parentElement;
        const parentTag = parentEl?.tagName.toLowerCase() || '';
        const insideCodeOrPre = Boolean(parentEl?.closest('pre, code, script, style, textarea'));
        if (!insideCodeOrPre && preserveNewlinesInContainers.has(parentTag) && textVal.trim().length > 0) {
          textNodesToSplit.push(currentTextNode as Text);
        }
      }
      currentTextNode = walker.nextNode();
    }

    textNodesToSplit.forEach((textNode) => {
      const rawText = (textNode.nodeValue || '').replace(/\r\n|\r|\u2028|\u2029/g, '\n');
      const cleanedText = rawText.replace(/^\n+|\n+$/g, '');
      if (!cleanedText.includes('\n')) return;
      const parts = cleanedText.split('\n');
      const frag = doc.createDocumentFragment();
      parts.forEach((part, idx) => {
        if (idx > 0) {
          frag.appendChild(doc.createElement('br'));
        }
        if (part) {
          frag.appendChild(doc.createTextNode(part));
        }
      });
      textNode.parentNode?.replaceChild(frag, textNode);
    });

    return doc.body.innerHTML;
  } catch {
    return basicClean;
  }
}

function toEmbeddableUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, base);
    if (
      (typeof window !== 'undefined' &&
        parsed.origin === window.location.origin &&
        /\.html?$/i.test(parsed.pathname)) ||
      trimmed.startsWith('./') ||
      trimmed.startsWith('/')
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    if (parsed.hostname.includes('drive.google.com')) {
      const folderMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
      if (folderMatch && folderMatch[1]) {
        return `https://drive.google.com/embeddedfolderview?id=${folderMatch[1]}#list`;
      }
      const fileId = extractGoogleDriveFileId(trimmed);
      if (fileId) {
        return `https://drive.google.com/file/d/${fileId}/preview`;
      }
    }

    if (parsed.hostname.includes('docs.google.com')) {
      if (parsed.pathname.includes('/forms/')) {
        if (!trimmed.includes('embedded=true')) {
          return trimmed.includes('?') ? `${trimmed}&embedded=true` : `${trimmed}?embedded=true`;
        }
        return trimmed;
      }
      const docMatch = parsed.pathname.match(
        /\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i,
      );
      if (docMatch && docMatch[1] && docMatch[2]) {
        return `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`;
      }
    }

    if (parsed.pathname.endsWith('/preview')) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

export const ArticleReaderModal: React.FC<ArticleReaderModalProps> = ({
  post,
  allPosts,
  canEdit,
  isLocked = false,
  requireXimenLock = false,
  isSchoolAuthorized = false,
  savedDeck = null,
  onRequestSchoolSignIn,
  onOpenMeetingCheckin,
  onClose,
  onSelectPost,
  onEditPost,
  onDeletePost,
  onOpenFullEmbed,
  onOpenPostEbook,
  onOpenShareQr,
  onGenerateDeck,
  onOpenStaticPresentation,
  onToggleDeckPublic,
  onExportMeetingMinutes,
  disableEscapeClose = false,
}) => {
  const presetDeck = useMemo(
    () => findPresetDeckForPost(post),
    [post?.slug, post?.title],
  );
  const attachedDeckSlideCount = savedDeck
    ? savedDeck.slides.length
    : presetDeck?.slides.length ?? 0;
  const hasPublicSavedDeck = Boolean(savedDeck?.isPublic);
  const hasAttachedStaticDeck = Boolean(
    onOpenStaticPresentation &&
      (hasPublicSavedDeck || (!isLocked && (savedDeck || presetDeck))),
  );
  const [copied, setCopied] = useState(false);
  const [showInlineEmbed, setShowInlineEmbed] = useState(false);
  const [readingMode, setReadingMode] = useState<'scroll' | 'flipbook'>('scroll');
  const [isTogglingDeckPublic, setIsTogglingDeckPublic] = useState(false);
  const [deckVisibilityError, setDeckVisibilityError] = useState<string | null>(
    null,
  );
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setShowInlineEmbed(false);
    setDeckVisibilityError(null);
    setIsTogglingDeckPublic(false);
    const hasAttachedDoc = Boolean(
      post?.embedUrl && isEmbeddedReaderDocumentUrl(post.embedUrl),
    );
    const isEbookPost = Boolean(
      post &&
        (hasAttachedDoc ||
          post.title.includes('電子書') ||
          post.category.includes('電子書')),
    );
    setReadingMode(isEbookPost ? 'flipbook' : 'scroll');
    scrollBodyRef.current?.scrollTo({top: 0});
  }, [post?.slug, post?.title, post?.category, post?.embedUrl]);

  const handleToggleDeckVisibility = async () => {
    if (!post || !savedDeck || !onToggleDeckPublic || isTogglingDeckPublic) {
      return;
    }
    setIsTogglingDeckPublic(true);
    setDeckVisibilityError(null);
    try {
      await onToggleDeckPublic(post, !savedDeck.isPublic);
    } catch (err: unknown) {
      setDeckVisibilityError(
        err instanceof Error
          ? err.message
          : '更新前台開放狀態失敗，請稍後再試。',
      );
    } finally {
      setIsTogglingDeckPublic(false);
    }
  };

  const hasSchoolSignInHandler = Boolean(onRequestSchoolSignIn);
  const isFeaturedPublic = Boolean(post?.isFeatured && post.status !== 'Draft');
  const allowCloudAccess = Boolean(isSchoolAuthorized || isFeaturedPublic);

  const {renderedHtml, flipbookHtml} = useMemo(() => {
    if (!post || isLocked) return {renderedHtml: '', flipbookHtml: ''};
    const normalizedInput = (post.content || post.summary || '').replace(
      /\r\n|\r|\u2028|\u2029/g,
      '\n',
    );
    const rawContent = normalizeMarkdownDriveImages(normalizedInput);
    const raw = marked.parse(rawContent, {
      async: false,
      gfm: true,
      breaks: true,
    }) as string;
    return {
      renderedHtml: sanitizeHtml(raw, allowCloudAccess, hasSchoolSignInHandler, true),
      flipbookHtml: sanitizeHtml(raw, allowCloudAccess, hasSchoolSignInHandler, false),
    };
  }, [post, isLocked, allowCloudAccess, hasSchoolSignInHandler]);

  const scrollBodySegments = useMemo(() => {
    const segments: Array<
      | {type: 'html'; html: string}
      | {type: 'pdf'; url: string; title: string}
    > = [];
    if (!renderedHtml) return segments;
    const tokenRegex = /<!--INLINE_PDF_SLOT:([A-Za-z0-9%_.~-]+)-->/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(renderedHtml)) !== null) {
      if (match.index > lastIdx) {
        const htmlPart = renderedHtml.slice(lastIdx, match.index);
        if (htmlPart.trim()) {
          segments.push({type: 'html', html: htmlPart});
        }
      }
      try {
        const parsed = JSON.parse(decodeURIComponent(match[1])) as {
          url?: string;
          title?: string;
        };
        if (parsed.url && isSafeInlineDocumentUrl(parsed.url)) {
          segments.push({
            type: 'pdf',
            url: parsed.url,
            title: parsed.title || '內嵌 PDF 文件',
          });
        }
      } catch {
        // Ignore malformed comment payload
      }
      lastIdx = match.index + match[0].length;
    }
    if (lastIdx < renderedHtml.length) {
      const tailHtml = renderedHtml.slice(lastIdx);
      if (tailHtml.trim()) {
        segments.push({type: 'html', html: tailHtml});
      }
    }
    return segments;
  }, [renderedHtml]);

  React.useEffect(() => {
    if (!post || disableEscapeClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [post, disableEscapeClose, onClose]);

  React.useEffect(() => {
    if (!post || !showInlineEmbed || !onOpenFullEmbed || !post.embedUrl) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {type?: string; tab?: string} | null;
      if (data?.type === 'XIMEN_OPEN_TAB' && data.tab === 'gallery') {
        onOpenFullEmbed(
          post.embedUrl!,
          post.embedLabel || post.title,
          'gallery',
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [post, showInlineEmbed, onOpenFullEmbed]);

  if (!post) return null;

  const currentIdx = allPosts.findIndex((p) => p.slug === post.slug);
  const prevPost = currentIdx > 0 ? allPosts[currentIdx - 1] : null;
  const nextPost =
    currentIdx >= 0 && currentIdx < allPosts.length - 1
      ? allPosts[currentIdx + 1]
      : null;

  const embedMeta = post.embedUrl ? inferEmbedProvider(post.embedUrl) : null;
  const inlineEmbedUrl = post.embedUrl ? toEmbeddableUrl(post.embedUrl) : null;
  const isGoogleCloudEmbed = Boolean(
    embedMeta &&
      (embedMeta.provider === 'Google Drive' ||
        embedMeta.provider === 'Google Sheets' ||
        embedMeta.provider === 'Google Forms' ||
        embedMeta.provider === 'Google Meet'),
  );
  const isEmbedLocked = Boolean(!allowCloudAccess && isGoogleCloudEmbed);
  const hasAttachedEbook = Boolean(
    !isLocked &&
      !isEmbedLocked &&
      onOpenPostEbook &&
      isEmbeddedReaderDocumentUrl(post.embedUrl),
  );
  const showReadingModeToggle = !isLocked;

  const handleCopyPermalink = async () => {
    const url = new URL(window.location.href);
    url.hash = `post=${encodeURIComponent(post.slug)}`;
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };



  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-stone-950/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6 md:p-10"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-article-title"
      onClick={onClose}
    >
      <div
        className={`w-full min-w-0 max-h-[94dvh] sm:max-h-[92dvh] flex justify-center items-center transition-all ${
          readingMode === 'flipbook' && !isLocked ? 'max-w-5xl' : 'max-w-4xl'
        }`}
      >
        <article
          className={`w-full min-w-0 max-h-[94dvh] sm:max-h-[92dvh] bg-[#FBF9F5] border border-stone-200 rounded-xl shadow-2xl overflow-hidden flex flex-col ${
            readingMode === 'flipbook' && !isLocked ? 'max-w-5xl' : 'max-w-4xl'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Reader Utility Bar — pinned at top while body scrolls */}
          <div className="px-3.5 sm:px-10 py-2.5 sm:py-3.5 bg-white border-b border-stone-200 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-4 shrink-0 z-10">
            <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-stone-700 hover:text-stone-950 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>返回</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="sm:hidden p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
                aria-label="關閉文章"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-start sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0">
              {showReadingModeToggle && (
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 bg-[#F7F4EE] border border-stone-200 rounded-lg shrink-0"
                  role="group"
                  aria-label="文章閱讀顯示方式"
                >
                  <button
                    type="button"
                    onClick={() => setReadingMode('scroll')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      readingMode === 'scroll'
                        ? 'bg-white text-[var(--site-primary)] font-semibold shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <ScrollText className="w-3.5 h-3.5 shrink-0" />
                    <span>文章捲動</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadingMode('flipbook')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      readingMode === 'flipbook'
                        ? 'bg-white text-[var(--site-primary)] font-semibold shadow-2xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>{hasAttachedEbook ? '文章翻頁' : '電子書翻頁'}</span>
                  </button>
                </div>
              )}

              {hasAttachedEbook && onOpenPostEbook && (
                <button
                  type="button"
                  onClick={() => onOpenPostEbook(post)}
                  className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>閱讀 PDF 電子書</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyPermalink}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>已複製連結</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>複製分享連結</span>
                  </>
                )}
              </button>

              {hasAttachedStaticDeck && onOpenStaticPresentation && (
                <button
                  type="button"
                  onClick={() => onOpenStaticPresentation(post)}
                  title="單獨放大此篇簡報，以靜態報告模式現場投影"
                  className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-[#3E6B5C] border border-[#3E6B5C] rounded-lg hover:bg-[#2F574A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                >
                  <Presentation className="w-3.5 h-3.5 shrink-0" />
                  <span>簡報模式</span>
                  {attachedDeckSlideCount > 0 && (
                    <span className="font-mono-tabular text-[11px] opacity-85">
                      {attachedDeckSlideCount}頁
                    </span>
                  )}
                </button>
              )}

              {onGenerateDeck && !isLocked && (
                <button
                  type="button"
                  onClick={() => onGenerateDeck(post)}
                  title={
                    savedDeck
                      ? '開啟 AI 簡報工作台編輯或更新已放入文章的簡報'
                      : '開啟精選簡報或利用 AI 整理此篇期刊重點生成投影簡報'
                  }
                  className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] border border-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                >
                  <Presentation className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" />
                  <span>{savedDeck ? '編修簡報' : 'AI 簡報'}</span>
                </button>
              )}

              {onExportMeetingMinutes && !isLocked && (
                <button
                  type="button"
                  onClick={() => onExportMeetingMinutes(post)}
                  title="將此篇期刊匯出為正式會議記錄格式（含核章欄與連動簽到表）"
                  className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-[#F7F4EE] border border-[var(--site-primary-border)] rounded-lg hover:bg-[#EBE6DF] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>輸出會議記錄</span>
                </button>
              )}

              {onOpenShareQr && (
                <button
                  type="button"
                  onClick={onOpenShareQr}
                  title="產生此文章的 QR Code（可投影放大或釘選於畫面角落）"
                  className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[var(--site-primary)] bg-[var(--site-primary-soft)] border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft-strong)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span>QR Code</span>
                </button>
              )}

              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => onEditPost(post)}
                    className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>編輯文章</span>
                  </button>
                  {onDeletePost && (
                    <button
                      type="button"
                      onClick={() => onDeletePost(post)}
                      className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>刪除</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
                aria-label="關閉文章"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            ref={scrollBodyRef}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
          >
            {/* Meeting Check-In Action Banner at Top of Domain Meeting Articles */}
            {onOpenMeetingCheckin && post.category.includes('領域會議') && (
            <section
              aria-label="領域共備會議線上簽到"
              className="px-4 sm:px-12 py-3.5 sm:py-4 bg-[#F7F4EE] border-b border-[var(--site-primary-border)] min-w-0 shrink-0"
            >
              <div className="bg-white border border-[var(--site-primary-border)] rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[var(--site-primary)] inline-flex items-center gap-1.5">
                    <CalendarCheck className="w-4 h-4 shrink-0" />
                    <span>領域共備會議線上簽到</span>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {isSchoolAuthorized
                      ? '您已完成 Google 帳號驗證，請點擊右側按鍵開啟「會議簽到專區」完成本場次出席簽到或請假登記。'
                      : '歡迎使用任一 Google 帳號登入，即可於線上完成本場會議簽到。'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenMeetingCheckin(post.slug)}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>前往會議簽到</span>
                </button>
              </div>
            </section>
          )}

          {/* Article Header */}
          {readingMode === 'flipbook' && !isLocked ? (
            <header className="px-4 sm:px-8 py-3 bg-white border-b border-stone-200 min-w-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <h1
                id="reader-article-title"
                className="font-editorial text-base sm:text-lg font-semibold text-stone-950 truncate max-w-full"
              >
                {post.title}
              </h1>
              <div className="flex items-center gap-2 text-xs text-stone-500 shrink-0">
                <span className="font-mono-tabular font-medium text-[var(--site-primary)]">
                  {post.academicYear}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatCategoryDisplay(post.category)}</span>
                <span aria-hidden="true">·</span>
                <span>{post.author}</span>
              </div>
            </header>
          ) : (
            <header className="px-4 sm:px-12 pt-6 sm:pt-12 pb-6 sm:pb-8 bg-white border-b border-stone-200 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500 mb-4">
                <span className="font-mono-tabular font-medium text-[var(--site-primary)]">
                  {post.academicYear}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatCategoryDisplay(post.category)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{post.publishedAt}</span>
                {post.isFeatured && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-stone-800">精選專題</span>
                  </>
                )}
                {post.status === 'Draft' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-amber-800">草稿預覽</span>
                  </>
                )}
                {(isLocked || (!isFeaturedPublic && post.status === 'Restricted')) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                      <Lock className="w-3 h-3" />
                      <span>
                        {requireXimenLock
                          ? '已鎖定 · 限西門教師觀看'
                          : '已鎖定 · 限登入教師觀看'}
                      </span>
                    </span>
                  </>
                )}
              </div>

              <h1
                id="reader-article-title"
                className="font-editorial text-2xl sm:text-4xl font-semibold text-stone-950 leading-tight text-balance"
              >
                {post.title}
              </h1>

              {post.summary && !isLocked && (
                <p className="mt-4 text-base sm:text-lg text-stone-600 leading-relaxed max-w-2xl whitespace-pre-line">
                  {post.summary}
                </p>
              )}

              <dl className="mt-6 pt-6 border-t border-stone-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-stone-400 mb-0.5">撰稿與彙整</dt>
                  <dd className="font-medium text-stone-800">{post.author}</dd>
                </div>
                <div>
                  <dt className="text-stone-400 mb-0.5">所屬學年度</dt>
                  <dd className="font-mono-tabular font-medium text-stone-800">
                    {post.academicYear}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-400 mb-0.5">期刊分類</dt>
                  <dd className="font-medium text-stone-800">
                    {formatCategoryDisplay(post.category)}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-400 mb-0.5">索引代號</dt>
                  <dd className="font-mono-tabular text-stone-700 truncate">
                    {post.slug}
                  </dd>
                </div>
              </dl>
            </header>
          )}

          {isLocked ? (
            <div className="px-4 sm:px-12 py-10 sm:py-14 bg-white min-w-0">
              <div className="max-w-xl mx-auto bg-[#F7F4EE] border border-stone-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-white border border-amber-200 flex items-center justify-center mx-auto text-amber-800 shadow-2xs">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-mono-tabular font-semibold text-amber-800">
                    {requireXimenLock
                      ? '已鎖定 · 限西門教師觀看'
                      : '已鎖定 · 限登入教師觀看'}
                  </div>
                  <h2 className="font-editorial text-xl font-bold text-stone-950">
                    {requireXimenLock
                      ? '「領域社群」已鎖定，請登入西門教師帳號觀看'
                      : '此內容已鎖定，請登入 Google 帳號觀看'}
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {requireXimenLock
                      ? '西門國小「領域社群」專區之會議紀要、教案與附件僅限本校教師瀏覽，請使用 @hmes.tp.edu.tw 西門教師 Google 帳號登入或切換帳號即可解鎖。'
                      : '本篇內容需登入教師帳號才能觀看，請使用任一已驗證的 Google 帳號登入即可解鎖閱讀。'}
                  </p>
                </div>

                {hasPublicSavedDeck && onOpenStaticPresentation && (
                  <div className="pt-2 border-t border-stone-200/80 space-y-2.5">
                    <p className="text-xs text-[#264A3E] font-medium">
                      管理者已於前台限時開放本篇附設簡報，無須登入即可直接投影演講。
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenStaticPresentation(post)}
                      className="w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#3E6B5C] hover:bg-[#2F574A] rounded-lg inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                    >
                      <Presentation className="w-4 h-4 shrink-0" />
                      <span>
                        開啟簡報模式（免登入演講 · {attachedDeckSlideCount} 頁）
                      </span>
                    </button>
                  </div>
                )}

                {onRequestSchoolSignIn && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onRequestSchoolSignIn}
                      className="w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {requireXimenLock
                          ? '登入／切換西門教師帳號（@hmes.tp.edu.tw）'
                          : '請登入教師帳號解鎖'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : readingMode === 'flipbook' ? (
            <ArticleFlipBook
              post={post}
              sanitizedHtml={flipbookHtml}
              embedMeta={embedMeta}
              isSchoolAuthorized={allowCloudAccess}
              onRequestSchoolSignIn={onRequestSchoolSignIn}
              onOpenFullEmbed={onOpenFullEmbed}
              onOpenPostEbook={onOpenPostEbook}
            />
          ) : (
            <>
              {/* Optional Cover Image */}
              {resolvePostCoverImageUrl(post) && (
                <figure className="bg-[#F7F4EE] border-b border-stone-200 px-4 sm:px-12 py-5 sm:py-6 min-w-0">
                  <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-100">
                    <img
                      src={normalizeDriveImageUrl(resolvePostCoverImageUrl(post))}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleJournalImageError(e.currentTarget)}
                      className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-80 pointer-events-none select-none"
                    />
                    <img
                      src={normalizeDriveImageUrl(resolvePostCoverImageUrl(post))}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleJournalImageError(e.currentTarget)}
                      className="relative z-10 w-full h-full object-contain object-center"
                    />
                  </div>
                  <figcaption className="mt-2.5 text-xs text-stone-500 font-editorial italic">
                    圖說 — {post.title}
                  </figcaption>
                </figure>
              )}

              {/* Attached Static Presentation Deck Banner */}
              {hasAttachedStaticDeck && onOpenStaticPresentation && (
                <section
                  aria-label="本篇附設簡報"
                  className="px-4 sm:px-12 pt-5 sm:pt-6 bg-white min-w-0"
                >
                  <div className="max-w-2xl mx-auto rounded-2xl bg-[#F2F6F3] border border-[#C7DBD0] p-4 sm:p-5 space-y-3 shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white border border-[#C7DBD0] text-[#3E6B5C] flex items-center justify-center shrink-0">
                          <Presentation className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-semibold text-[#3E6B5C] flex flex-wrap items-center gap-1.5">
                            <span>已附設簡報</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {attachedDeckSlideCount} 頁
                            </span>
                            {savedDeck && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {savedDeck.audienceStyle === 'co-prep'
                                    ? '共備說課版'
                                    : '現場投影版'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`inline-flex items-center gap-1 font-semibold ${
                                    savedDeck.isPublic
                                      ? 'text-emerald-800'
                                      : 'text-amber-800'
                                  }`}
                                >
                                  {savedDeck.isPublic ? (
                                    <>
                                      <Globe className="w-3 h-3 shrink-0" />
                                      <span>前台已開放演講</span>
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-3 h-3 shrink-0" />
                                      <span>僅限管理者</span>
                                    </>
                                  )}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-sm font-bold text-stone-900 truncate">
                            {savedDeck?.deckTitle ||
                              presetDeck?.deckTitle ||
                              post.title}
                          </div>
                          <p className="text-xs text-stone-600">
                            按下「簡報模式」即可單獨放大投影片，以靜態報告方式現場切換報告。
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                        {savedDeck && onToggleDeckPublic && (
                          <button
                            type="button"
                            disabled={isTogglingDeckPublic}
                            onClick={() => void handleToggleDeckVisibility()}
                            title={
                              savedDeck.isPublic
                                ? '目前未登入也可開啟簡報模式，點擊可關閉前台開放'
                                : '開放於前台，讓講者在未登入時也能直接開啟簡報演講'
                            }
                            className={`w-full sm:w-auto px-3.5 py-2.5 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border disabled:opacity-55 ${
                              savedDeck.isPublic
                                ? 'bg-white text-amber-900 border-amber-300 hover:bg-amber-50'
                                : 'bg-white text-[#264A3E] border-[#9EC3B0] hover:bg-[#E4EFE9]'
                            }`}
                          >
                            {isTogglingDeckPublic ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : savedDeck.isPublic ? (
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isTogglingDeckPublic
                                ? '更新中...'
                                : savedDeck.isPublic
                                  ? '關閉前台開放'
                                  : '開放前台演講'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenStaticPresentation(post)}
                          className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-white bg-[#3E6B5C] hover:bg-[#2F574A] rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
                        >
                          <Presentation className="w-4 h-4 shrink-0" />
                          <span>開啟簡報模式</span>
                        </button>
                      </div>
                    </div>

                    {deckVisibilityError && (
                      <div className="text-xs text-rose-700 font-medium">
                        {deckVisibilityError}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Main Markdown Reading Body */}
              <div className="px-4 sm:px-12 py-6 sm:py-10 bg-white min-w-0">
                <div
                  className="journal-prose max-w-2xl w-full min-w-0 mx-auto"
                  onErrorCapture={(e) => {
                    const target = e.target;
                    if (target instanceof HTMLImageElement) {
                      handleJournalImageError(target);
                    }
                  }}
                  onClick={(e) => {
                    const target = e.target as HTMLElement | null;
                    if (target?.closest('[data-school-signin-btn="true"]')) {
                      e.preventDefault();
                      e.stopPropagation();
                      onRequestSchoolSignIn?.();
                    }
                  }}
                >
                  {scrollBodySegments.map((seg, idx) =>
                    seg.type === 'html' ? (
                      <div
                        key={`seg-html-${idx}`}
                        dangerouslySetInnerHTML={{__html: seg.html}}
                      />
                    ) : (
                      <InlinePdfEmbed
                        key={`seg-pdf-${idx}-${seg.url}`}
                        url={seg.url}
                        title={seg.title}
                      />
                    ),
                  )}
                </div>

                {/* Embedded Google Drive / Meet / Forms / Interactive HTML Attachment */}
                {post.embedUrl && embedMeta && (
                  <section className="max-w-2xl mx-auto mt-10 pt-8 border-t border-stone-200 min-w-0">
                    <h2 className="font-editorial text-lg font-semibold text-stone-900 mb-4">
                      {embedMeta.provider === '站內互動網頁'
                        ? '站內互動學習舞台與教學資源'
                        : '相關雲端附件與教學資源'}
                    </h2>
                    {isEmbedLocked ? (
                      <div className="bg-[#F7F4EE] border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0">
                            <Lock className="w-5 h-5 text-stone-700" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--site-primary)]">
                              <span>
                                {requireXimenLock
                                  ? '已鎖定 · 限西門教師觀看'
                                  : '已鎖定 · 限登入教師觀看'}
                              </span>
                              <span className="text-stone-400 font-normal">·</span>
                              <span className="font-mono-tabular text-stone-500 font-normal">
                                {embedMeta.provider}
                              </span>
                            </div>
                            <div className="text-sm font-semibold text-stone-900 break-words">
                              {post.embedLabel || post.title}
                            </div>
                            <p className="text-xs text-stone-600 leading-relaxed">
                              {requireXimenLock
                                ? '此雲端內容屬於西門國小「領域社群」，請使用 @hmes.tp.edu.tw 西門教師 Google 帳號登入後再檢視。'
                                : '此雲端內容需登入教師 Google 帳號才能觀看，請先登入後再檢視。'}
                            </p>
                          </div>
                        </div>

                        {onRequestSchoolSignIn && (
                          <button
                            type="button"
                            onClick={onRequestSchoolSignIn}
                            className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {requireXimenLock
                                ? '登入西門教師帳號觀看'
                                : '請登入教師帳號觀看'}
                            </span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="bg-[#F7F4EE] border border-stone-200 rounded-xl p-3.5 sm:p-5 space-y-4 min-w-0 max-w-full overflow-hidden">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0">
                              {embedMeta.provider === '站內互動網頁' ? (
                                <MonitorPlay className="w-5 h-5 text-[var(--site-primary)]" />
                              ) : (
                                <FileText className="w-5 h-5 text-[var(--site-primary)]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-mono-tabular text-stone-500 truncate">
                                {embedMeta.provider}
                                {embedMeta.domain ? ` · ${embedMeta.domain}` : ''}
                              </div>
                              <div className="text-sm font-semibold text-stone-900 mt-0.5 break-words">
                                {post.embedLabel || post.title}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {onOpenPostEbook &&
                              isEmbeddedReaderDocumentUrl(post.embedUrl) && (
                                <button
                                  type="button"
                                  onClick={() => onOpenPostEbook(post)}
                                  className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                                >
                                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                  <span>閱讀電子書（翻頁模式）</span>
                                </button>
                              )}
                            {inlineEmbedUrl && (
                              <button
                                type="button"
                                onClick={() => setShowInlineEmbed((v) => !v)}
                                className="px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>
                                  {showInlineEmbed
                                    ? '收合預覽'
                                    : embedMeta.provider === '站內互動網頁'
                                    ? '原地展開互動'
                                    : '內嵌預覽'}
                                </span>
                              </button>
                            )}
                            {embedMeta.provider === '站內互動網頁' &&
                              onOpenFullEmbed && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenFullEmbed(
                                      post.embedUrl!,
                                      post.embedLabel || post.title,
                                    )
                                  }
                                  className="px-3.5 py-2 text-xs font-medium text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                  <span>全螢幕舞台</span>
                                </button>
                              )}
                            <a
                              href={post.embedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-3.5 py-2 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                                onOpenPostEbook &&
                                isEmbeddedReaderDocumentUrl(post.embedUrl)
                                  ? 'text-stone-700 bg-white border border-stone-300 hover:bg-stone-50'
                                  : 'text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)]'
                              }`}
                            >
                              <span>
                                {embedMeta.provider === '站內互動網頁'
                                  ? '獨立分頁開啟'
                                  : '開啟原始連結'}
                              </span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>

                        {showInlineEmbed && inlineEmbedUrl && (
                          <div className="pt-3 border-t border-stone-200 min-w-0 max-w-full space-y-2">
                            <div className="w-full max-w-full min-w-0 overflow-x-auto rounded-lg border border-stone-200 bg-white">
                              <iframe
                                src={inlineEmbedUrl}
                                title={post.embedLabel || post.title}
                                className={`block w-full max-w-full min-w-0 ${
                                  embedMeta.provider === '站內互動網頁'
                                    ? 'h-[560px]'
                                    : 'h-[420px] sm:h-[460px]'
                                } bg-white`}
                                loading="lazy"
                              />
                            </div>
                            {embedMeta.provider !== '站內互動網頁' && (
                              <p className="text-[11px] text-stone-500 leading-relaxed">
                                若預覽未顯示內容，可點上方「開啟原始連結」直接檢視。
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}
              </div>
            </>
          )}

          {/* Footer Navigation Between Articles */}
          <footer className="px-4 sm:px-12 py-5 sm:py-6 bg-[#F7F4EE] border-t border-stone-200 grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
            <div>
              {prevPost && (
                <button
                  type="button"
                  onClick={() => {
                    setShowInlineEmbed(false);
                    onSelectPost(prevPost);
                  }}
                  className="text-left group w-full p-3 rounded-lg bg-white border border-stone-200 hover:border-stone-300 transition-colors"
                >
                  <div className="text-xs text-stone-500 flex items-center gap-1 mb-1">
                    <ArrowLeft className="w-3 h-3" />
                    <span>上一篇文章</span>
                  </div>
                  <div className="text-sm font-medium text-stone-900 group-hover:text-[var(--site-primary)] line-clamp-1">
                    {prevPost.title}
                  </div>
                </button>
              )}
            </div>
            <div>
              {nextPost && (
                <button
                  type="button"
                  onClick={() => {
                    setShowInlineEmbed(false);
                    onSelectPost(nextPost);
                  }}
                  className="text-right group w-full p-3 rounded-lg bg-white border border-stone-200 hover:border-stone-300 transition-colors"
                >
                  <div className="text-xs text-stone-500 flex items-center justify-end gap-1 mb-1">
                    <span>下一篇文章</span>
                    <ArrowRight className="w-3 h-3" />
                  </div>
                  <div className="text-sm font-medium text-stone-900 group-hover:text-[var(--site-primary)] line-clamp-1">
                    {nextPost.title}
                  </div>
                </button>
              )}
            </div>
          </footer>
          </div>
        </article>
      </div>
    </div>
  );
};
