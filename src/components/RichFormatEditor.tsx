import React, {useCallback, useEffect, useRef, useState} from 'react';
import {marked} from 'marked';
import {
  Bold,
  Code,
  Eraser,
  Eye,
  FileText,
  Heading2,
  Heading3,
  Image,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  PenLine,
  Quote,
  Split,
  Strikethrough,
  Table,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {auth} from '../services/googleAuth';
import {uploadImageToGoogleDrive} from '../services/driveUpload';
import {
  buildImageFallbackCandidates,
  cleanRawImageUrlInput,
  detectNonDirectImageUrlReason,
  estimateReadMinutes,
  extractGoogleDriveFileId,
  extractReadablePlainText,
  handleJournalImageError,
  isGooglePhotosShareUrl,
  normalizeDriveImageUrl,
  normalizeMarkdownDriveImages,
} from '../utils/postFormatting';
import {resolveInlinePdfTarget} from './InlinePdfEmbed';

interface RichFormatEditorProps {
  value: string;
  onChange: (newValue: string) => void;
  accessToken?: string | null;
  siteSlug?: string;
  onSetCoverImage?: (url: string) => void;
  placeholder?: string;
}

type ViewMode = 'visual' | 'split' | 'preview';
type InsertModalType = 'image' | 'embed' | 'link' | null;

const ARTICLE_TEMPLATES: Array<{
  id: string;
  label: string;
  markdown: string;
}> = [
  {
    id: 'meeting',
    label: '領域會議紀錄',
    markdown: `## 一、會議時間與出席教師
- **會議時間**：113 學年度第 學期 第 次領域會議
- **討論主題**：

## 二、重點討論與分享
1. 
2. 

## 三、決議與後續行動
- 
`,
  },
  {
    id: 'lesson',
    label: '共備與觀課心得',
    markdown: `## 一、教學脈絡與學習目標
- **適用年級／單元**：
- **核心教學亮點**：

## 二、課堂觀察與學生反應
- 

## 三、省思與調整建議
> 寫下課堂中最觸動的一句學生發表或關鍵觀察。

- 
`,
  },
  {
    id: 'workshop',
    label: '研習筆記精要',
    markdown: `## 一、研習主題與核心觀點
- **主題／講師**：
- **一句話收穫**：

## 二、教學策略整理
1. 
2. 

## 三、課室實作行動
- 
`,
  },
];

function markdownToEditorHtml(md: string): string {
  const trimmed = (md || '').trim();
  if (!trimmed) return '<p><br></p>';
  const normalized = normalizeMarkdownDriveImages(trimmed);
  const parsed = marked.parse(normalized, {
    async: false,
    gfm: true,
    breaks: true,
  }) as string;

  if (typeof DOMParser === 'undefined') return parsed;
  try {
    const doc = new DOMParser().parseFromString(parsed, 'text/html');
    doc.querySelectorAll('script, style').forEach((el) => el.remove());
    doc.querySelectorAll('img').forEach((img) => {
      const rawSrc = img.getAttribute('src') || '';
      const normalizedSrc = normalizeDriveImageUrl(rawSrc);
      if (normalizedSrc) {
        img.setAttribute('src', normalizedSrc);
      }
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.removeAttribute('width');
      img.removeAttribute('height');
    });
    return doc.body.innerHTML || '<p><br></p>';
  } catch {
    return parsed;
  }
}

function serializeInlineNodes(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return '\n';
  if (tag === 'img') {
    const src = el.getAttribute('src') || '';
    const alt = el.getAttribute('alt') || '文章插圖';
    return src ? `![${alt}](${src})` : '';
  }

  const inner = Array.from(el.childNodes).map(serializeInlineNodes).join('');
  if (tag === 'strong' || tag === 'b') {
    const t = inner.trim();
    return t ? `**${t}**` : '';
  }
  if (tag === 'em' || tag === 'i') {
    const t = inner.trim();
    return t ? `*${t}*` : '';
  }
  if (tag === 'del' || tag === 's' || tag === 'strike') {
    const t = inner.trim();
    return t ? `~~${t}~~` : '';
  }
  if (tag === 'code' && el.parentElement?.tagName.toLowerCase() !== 'pre') {
    const t = inner.trim();
    return t ? `\`${t}\`` : '';
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    const t = inner.trim() || href;
    return href ? `[${t}](${href})` : t;
  }
  if (tag === 'u') {
    return inner;
  }
  return inner;
}

function serializeTable(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return '';
  const matrix = rows.map((tr) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) =>
      Array.from(cell.childNodes)
        .map(serializeInlineNodes)
        .join('')
        .replace(/\n+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim(),
    ),
  );
  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  const norm = matrix.map((r) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return padded;
  });
  const header = `| ${norm[0].join(' | ')} |`;
  const sep = `| ${norm[0].map(() => '---').join(' | ')} |`;
  const body = norm.slice(1).map((r) => `| ${r.join(' | ')} |`);
  return [header, sep, ...body].join('\n');
}

function serializeBlockNodes(nodes: NodeListOf<ChildNode> | ChildNode[]): string {
  const blocks: string[] = [];

  Array.from(nodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').replace(/\u00a0/g, ' ').trim();
      if (text) blocks.push(text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    // Preserve iframe embeds or special styled embed boxes verbatim
    if (
      tag === 'iframe' ||
      el.querySelector('iframe') ||
      (tag === 'div' &&
        el.className &&
        (el.className.includes('my-6') || el.className.includes('journal-embed-frame')))
    ) {
      blocks.push(el.outerHTML.trim());
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const level = tag === 'h1' ? '#' : tag === 'h2' ? '##' : tag === 'h3' ? '###' : '####';
      const content = Array.from(el.childNodes).map(serializeInlineNodes).join('').trim();
      if (content) blocks.push(`${level} ${content}`);
      return;
    }

    if (tag === 'hr') {
      blocks.push('---');
      return;
    }

    if (tag === 'pre') {
      const codeEl = el.querySelector('code');
      const rawCode = (codeEl?.textContent ?? el.textContent ?? '').replace(/\n+$/, '');
      if (rawCode) blocks.push(`\`\`\`\n${rawCode}\n\`\`\``);
      return;
    }

    if (tag === 'blockquote') {
      const inner = serializeBlockNodes(el.childNodes);
      if (inner) {
        blocks.push(
          inner
            .split('\n')
            .map((line) => (line.trim() ? `> ${line}` : '>'))
            .join('\n'),
        );
      }
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => {
          const prefix = tag === 'ol' ? `${idx + 1}. ` : '- ';
          const txt = Array.from(li.childNodes).map(serializeInlineNodes).join('').trim();
          return txt ? `${prefix}${txt}` : '';
        })
        .filter(Boolean);
      if (items.length > 0) blocks.push(items.join('\n'));
      return;
    }

    if (tag === 'table') {
      const mdTable = serializeTable(el as HTMLTableElement);
      if (mdTable) blocks.push(mdTable);
      return;
    }

    if (tag === 'img') {
      const mdImg = serializeInlineNodes(el).trim();
      if (mdImg) blocks.push(mdImg);
      return;
    }

    if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') {
      // If div wraps child block elements, recurse cleanly
      const hasBlockChildren = Array.from(el.children).some((child) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'table', 'pre', 'hr'].includes(
          child.tagName.toLowerCase(),
        ),
      );
      if (hasBlockChildren) {
        const nested = serializeBlockNodes(el.childNodes);
        if (nested) blocks.push(nested);
        return;
      }
      const txt = Array.from(el.childNodes)
        .map(serializeInlineNodes)
        .join('')
        .replace(/\n+$/g, '')
        .trim();
      if (txt) blocks.push(txt);
      return;
    }

    const fallback = Array.from(el.childNodes).map(serializeInlineNodes).join('').trim();
    if (fallback) blocks.push(fallback);
  });

  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const RichFormatEditor: React.FC<RichFormatEditorProps> = ({
  value,
  onChange,
  accessToken,
  siteSlug,
  onSetCoverImage,
  placeholder = '直接在此處開始書寫文章內容，可使用上方工具列套用標題、清單、重點引言、表格或插入圖片與附件...',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const visualEditorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const embedPdfInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastVisualMarkdownRef = useRef<string>(value);

  const [viewMode, setViewMode] = useState<ViewMode>('visual');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [modalType, setModalType] = useState<InsertModalType>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  // Image Insert State
  const [imgUrl, setImgUrl] = useState('');
  const [imgAlt, setImgAlt] = useState('');
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [isResolvingExternalUrl, setIsResolvingExternalUrl] = useState(false);
  const [uploadProgressMsg, setUploadProgressMsg] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [resolveTransferSuccessMsg, setResolveTransferSuccessMsg] = useState<string | null>(null);
  const [setAsCoverToo, setSetAsCoverToo] = useState(true);
  const [imgPreviewCandidateIdx, setImgPreviewCandidateIdx] = useState(0);
  const [imgPreviewStatus, setImgPreviewStatus] = useState<
    'idle' | 'loading' | 'ok' | 'error'
  >('idle');
  const [imgResolvedUrl, setImgResolvedUrl] = useState('');
  const [imgResolvedRefPolicy, setImgResolvedRefPolicy] = useState<
    '' | 'no-referrer'
  >('no-referrer');

  // Link Insert State
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');

  // Embed Insert State
  const [embedUrl, setEmbedUrl] = useState('');
  const [embedLabel, setEmbedLabel] = useState('');
  const [embedType, setEmbedType] = useState<'drive' | 'youtube' | 'forms' | 'meet'>('drive');
  const [isUploadingEmbedPdf, setIsUploadingEmbedPdf] = useState(false);
  const [embedUploadError, setEmbedUploadError] = useState<string | null>(null);

  const isStaticGithubPages =
    typeof window !== 'undefined' &&
    window.location.hostname.toLowerCase().endsWith('github.io');
  const cleanedImgUrl = cleanRawImageUrlInput(imgUrl);
  const isGooglePhotosUrl = isGooglePhotosShareUrl(cleanedImgUrl);
  const nonDirectImageReason = detectNonDirectImageUrlReason(cleanedImgUrl);
  const imageCandidates = React.useMemo(
    () =>
      nonDirectImageReason ? [] : buildImageFallbackCandidates(cleanedImgUrl),
    [cleanedImgUrl, nonDirectImageReason],
  );
  const activePreviewCandidate =
    imageCandidates[imgPreviewCandidateIdx] ?? null;
  const canAttemptServerTransfer =
    Boolean(cleanedImgUrl) &&
    /^https?:\/\//i.test(cleanedImgUrl) &&
    (isGooglePhotosUrl || (!nonDirectImageReason && imgPreviewStatus === 'error'));

  useEffect(() => {
    if (modalType !== 'image') {
      setImgPreviewCandidateIdx(0);
      setImgPreviewStatus('idle');
      setImgResolvedUrl('');
      setImgResolvedRefPolicy('no-referrer');
      setUploadError(null);
      setResolveTransferSuccessMsg(null);
      return;
    }
    if (!cleanedImgUrl || nonDirectImageReason || imageCandidates.length === 0) {
      setImgPreviewCandidateIdx(0);
      setImgPreviewStatus(nonDirectImageReason ? 'error' : 'idle');
      setImgResolvedUrl('');
      setImgResolvedRefPolicy('no-referrer');
      return;
    }
    setImgPreviewCandidateIdx(0);
    setImgPreviewStatus('loading');
    setImgResolvedUrl('');
    setImgResolvedRefPolicy(imageCandidates[0].referrerPolicy);
  }, [modalType, cleanedImgUrl, nonDirectImageReason, imageCandidates]);

  // Initialize / sync visual contentEditable when switching to visual mode or receiving external value changes
  useEffect(() => {
    if (viewMode !== 'visual' || !visualEditorRef.current) return;
    if (
      visualEditorRef.current.dataset.initialized === 'true' &&
      lastVisualMarkdownRef.current === value
    ) {
      return;
    }
    visualEditorRef.current.innerHTML = markdownToEditorHtml(value);
    visualEditorRef.current.dataset.initialized = 'true';
    lastVisualMarkdownRef.current = value;
  }, [value, viewMode]);

  useEffect(() => {
    if (viewMode !== 'visual' && visualEditorRef.current) {
      visualEditorRef.current.dataset.initialized = 'false';
    }
  }, [viewMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalType !== null) {
        e.stopPropagation();
        setModalType(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalType]);

  const syncFromVisualEditor = useCallback(() => {
    const el = visualEditorRef.current;
    if (!el) return;
    const md = serializeBlockNodes(el.childNodes);
    lastVisualMarkdownRef.current = md;
    onChange(md);
  }, [onChange]);

  const saveVisualSelection = useCallback(() => {
    const el = visualEditorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const restoreVisualSelection = useCallback(() => {
    const el = visualEditorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      try {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      } catch {
        // Ignore stale range
      }
    }
  }, []);

  const execVisualCommand = (command: string, val?: string) => {
    restoreVisualSelection();
    document.execCommand(command, false, val);
    syncFromVisualEditor();
  };

  const insertHtmlIntoVisualEditor = useCallback(
    (htmlSnippet: string) => {
      restoreVisualSelection();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && visualEditorRef.current?.contains(sel.anchorNode)) {
        document.execCommand('insertHTML', false, htmlSnippet);
      } else if (visualEditorRef.current) {
        visualEditorRef.current.insertAdjacentHTML('beforeend', htmlSnippet);
      }
      syncFromVisualEditor();
    },
    [restoreVisualSelection, syncFromVisualEditor],
  );

  // Markdown textarea insert helper (for split mode)
  const insertMarkdownText = (before: string, after: string = '', defaultText: string = '') => {
    const textarea = textareaRef.current;
    if (!textarea) {
      onChange(`${value}${value ? '\n\n' : ''}${before}${defaultText}${after}`);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = value.substring(start, end) || defaultText;

    const replacement = `${before}${selectedText}${after}`;
    const nextValue = value.substring(0, start) + replacement + value.substring(end);

    onChange(nextValue);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + selectedText.length,
      );
    }, 0);
  };

  const handleApplyBlockFormat = (
    blockType: 'p' | 'h2' | 'h3' | 'blockquote' | 'hr',
  ) => {
    if (viewMode === 'visual') {
      if (blockType === 'hr') {
        insertHtmlIntoVisualEditor('<hr><p><br></p>');
      } else if (blockType === 'blockquote') {
        execVisualCommand('formatBlock', 'blockquote');
      } else {
        execVisualCommand('formatBlock', blockType);
      }
      return;
    }

    if (blockType === 'h2') insertMarkdownText('## ', '\n', '段落主標題');
    else if (blockType === 'h3') insertMarkdownText('### ', '\n', '小節標題');
    else if (blockType === 'blockquote') insertMarkdownText('> ', '\n', '重點引言...');
    else if (blockType === 'hr') insertMarkdownText('\n---\n', '', '');
  };

  const handleApplyInlineFormat = (
    kind: 'bold' | 'italic' | 'strike' | 'code' | 'clear',
  ) => {
    if (viewMode === 'visual') {
      if (kind === 'bold') execVisualCommand('bold');
      else if (kind === 'italic') execVisualCommand('italic');
      else if (kind === 'strike') execVisualCommand('strikeThrough');
      else if (kind === 'clear') {
        execVisualCommand('removeFormat');
        execVisualCommand('formatBlock', 'p');
      } else if (kind === 'code') {
        restoreVisualSelection();
        const sel = window.getSelection();
        const text = sel?.toString() || '文字';
        document.execCommand('insertHTML', false, `<code>${text}</code>`);
        syncFromVisualEditor();
      }
      return;
    }

    if (kind === 'bold') insertMarkdownText('**', '**', '粗體重點');
    else if (kind === 'italic') insertMarkdownText('*', '*', '斜體說明');
    else if (kind === 'strike') insertMarkdownText('~~', '~~', '刪除文字');
    else if (kind === 'code') insertMarkdownText('`', '`', '重點詞彙');
  };

  const handleApplyListOrTable = (kind: 'ul' | 'ol' | 'table') => {
    if (viewMode === 'visual') {
      if (kind === 'ul') execVisualCommand('insertUnorderedList');
      else if (kind === 'ol') execVisualCommand('insertOrderedList');
      else if (kind === 'table') {
        insertHtmlIntoVisualEditor(
          '<div class="journal-table-wrap"><table><thead><tr><th>項目</th><th>內容說明</th><th>備註</th></tr></thead><tbody><tr><td>1</td><td>輸入說明</td><td></td></tr><tr><td>2</td><td>輸入說明</td><td></td></tr></tbody></table></div><p><br></p>',
        );
      }
      return;
    }

    if (kind === 'ul') insertMarkdownText('- ', '\n', '清單項目');
    else if (kind === 'ol') insertMarkdownText('1. ', '\n', '步驟項目');
    else if (kind === 'table') {
      insertMarkdownText(
        '\n| 項目 | 內容說明 | 備註 |\n| --- | --- | --- |\n| 1 | 輸入說明 |  |\n| 2 | 輸入說明 |  |\n',
      );
    }
  };

  const handleInsertTemplate = (templateMarkdown: string) => {
    const trimmed = value.trim();
    const nextValue = trimmed
      ? `${trimmed}\n\n${templateMarkdown}`
      : templateMarkdown;
    if (viewMode === 'visual' && visualEditorRef.current) {
      visualEditorRef.current.dataset.initialized = 'false';
    }
    onChange(nextValue);
  };

  const insertImageNodeIntoVisualEditor = useCallback(
    (
      srcUrl: string,
      altText: string,
      referrerPolicy: '' | 'no-referrer' = 'no-referrer',
    ) => {
      const container = visualEditorRef.current;
      if (!container) return;

      const pImg = document.createElement('p');
      const imgEl = document.createElement('img');
      imgEl.src = srcUrl;
      imgEl.alt = altText;
      if (referrerPolicy) {
        imgEl.setAttribute('referrerpolicy', referrerPolicy);
      }
      pImg.appendChild(imgEl);

      const pSpacer = document.createElement('p');
      pSpacer.appendChild(document.createElement('br'));

      let anchorBlock: Node | null = null;
      const savedRange = savedRangeRef.current;
      if (savedRange && container.contains(savedRange.endContainer)) {
        let cur: Node | null = savedRange.endContainer;
        while (cur && cur.parentNode !== container) {
          cur = cur.parentNode;
        }
        if (cur && cur.parentNode === container) {
          anchorBlock = cur;
        }
      }

      if (anchorBlock && anchorBlock.parentNode === container) {
        const nextSibling = anchorBlock.nextSibling;
        container.insertBefore(pImg, nextSibling);
        container.insertBefore(pSpacer, nextSibling);
      } else {
        container.appendChild(pImg);
        container.appendChild(pSpacer);
      }

      try {
        const sel = window.getSelection();
        if (sel) {
          const newRange = document.createRange();
          newRange.setStart(pSpacer, 0);
          newRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(newRange);
          savedRangeRef.current = newRange.cloneRange();
        }
      } catch {
        // Ignore selection restoration failure on mobile browsers
      }

      syncFromVisualEditor();
      requestAnimationFrame(() => {
        imgEl.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      });
    },
    [syncFromVisualEditor],
  );

  // Upload local image to Google Drive and insert into editor
  const handleFileUpload = async (file: File) => {
    if (!accessToken) {
      setUploadError('請先登入 Google 帳號，才能直接上傳圖片至 Google 雲端硬碟；或先貼上圖片網址。');
      return;
    }

    setIsUploadingDrive(true);
    setUploadProgressMsg('正在上傳至 Google Drive 並設定公開檢視...');
    setUploadError(null);

    try {
      const res = await uploadImageToGoogleDrive(file, accessToken);
      const safeUrl = res.directImageUrl;
      const altName = res.name || '文章插圖';

      setModalType(null);
      setImgUrl('');
      setImgAlt('');

      if (viewMode === 'visual') {
        insertImageNodeIntoVisualEditor(safeUrl, altName, 'no-referrer');
      } else {
        insertMarkdownText('', `\n![${altName}](${safeUrl})\n`, '');
      }

      if (setAsCoverToo && onSetCoverImage) {
        onSetCoverImage(safeUrl);
      }
    } catch (err: any) {
      setUploadError(err?.message || '上傳至 Google Drive 失敗。');
    } finally {
      setIsUploadingDrive(false);
      setUploadProgressMsg(null);
    }
  };

  const handleResolveAndTransferImageUrl = async () => {
    if (!cleanedImgUrl || isResolvingExternalUrl || isUploadingDrive) return;
    if (isStaticGithubPages) {
      setUploadError(
        '目前所在網址為靜態版網頁（github.io），不支援伺服器代為擷取外部網址；請改用「選擇本機圖片上傳」，或於網站後台主網址操作。',
      );
      return;
    }
    if (!accessToken) {
      setUploadError(
        '請先登入 Google 帳號並授權雲端硬碟存取，才能自動擷取外部圖片並轉存至 Google Drive。',
      );
      return;
    }

    setIsResolvingExternalUrl(true);
    setUploadError(null);
    setResolveTransferSuccessMsg(null);
    setUploadProgressMsg('正在透過伺服器擷取公開圖片並轉存至 Google Drive...');

    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/images/resolve-url', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: cleanedImgUrl,
          siteSlug,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          '目前環境未啟用即時圖片轉存服務，請改存至手機／電腦後使用「選擇本機圖片上傳」。',
        );
      }

      const data = (await res.json()) as {
        ok?: boolean;
        mimeType?: string;
        base64?: string;
        suggestedName?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.base64 || !data.mimeType) {
        throw new Error(data.error || '無法從該網址取得公開圖片。');
      }

      const binaryStr = atob(data.base64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const imageFile = new File(
        [bytes],
        data.suggestedName || `imported_${Date.now()}.jpg`,
        {type: data.mimeType},
      );

      setUploadProgressMsg('已擷取圖片，正在上傳至 Google Drive 並設定公開檢視...');
      const uploaded = await uploadImageToGoogleDrive(imageFile, accessToken);
      setImgUrl(uploaded.directImageUrl);
      setImgResolvedUrl(uploaded.directImageUrl);
      setImgResolvedRefPolicy('no-referrer');
      setImgPreviewStatus('ok');
      setResolveTransferSuccessMsg(
        '已自動擷取圖片並轉存至您的 Google Drive（公開檢視），預覽確認無誤後即可點擊「插入圖片」！',
      );
    } catch (err: unknown) {
      setUploadError(
        err instanceof Error
          ? err.message
          : '自動擷取圖片失敗，請改用本機圖片上傳。',
      );
    } finally {
      setIsResolvingExternalUrl(false);
      setUploadProgressMsg(null);
    }
  };

  const handleInsertImageUrl = () => {
    const cleaned = cleanRawImageUrlInput(imgUrl);
    if (!cleaned || nonDirectImageReason) return;

    const finalUrl = imgResolvedUrl || normalizeDriveImageUrl(cleaned);
    const finalRefPolicy = imgResolvedUrl ? imgResolvedRefPolicy : 'no-referrer';
    const alt = imgAlt.trim() || '文章插圖';

    setModalType(null);
    setImgUrl('');
    setImgAlt('');
    setResolveTransferSuccessMsg(null);

    if (viewMode === 'visual') {
      insertImageNodeIntoVisualEditor(finalUrl, alt, finalRefPolicy);
    } else {
      insertMarkdownText('', `\n![${alt}](${finalUrl})\n`, '');
    }

    if (setAsCoverToo && onSetCoverImage) {
      onSetCoverImage(finalUrl);
    }
  };

  const handleInsertLink = () => {
    if (!linkUrl.trim()) return;
    const url = linkUrl.trim();
    const label = linkText.trim() || url;
    if (viewMode === 'visual') {
      insertHtmlIntoVisualEditor(
        `<a href="${url.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer">${label.replace(/</g, '&lt;')}</a>`,
      );
    } else {
      insertMarkdownText('', `[${label}](${url})`, '');
    }
    setModalType(null);
    setLinkUrl('');
    setLinkText('');
  };

  const buildInlinePdfEmbedHtml = (rawUrl: string, rawLabel: string): string => {
    const safeEsc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const target = resolveInlinePdfTarget(rawUrl);
    if (!target) {
      return `<div class="my-6 p-4 rounded-xl border border-stone-200 bg-[#F7F4EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"><div class="min-w-0 flex-1"><div class="text-xs font-semibold text-stone-900">📄 ${safeEsc(rawLabel)}</div><div class="text-[11px] text-stone-500 truncate">${safeEsc(rawUrl)}</div></div><a href="${safeEsc(rawUrl)}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-2 text-xs font-medium text-white no-underline bg-[#1E3A8A] rounded-lg hover:bg-[#172554] shrink-0 text-center">開啟雲端檔案</a></div><p><br></p>`;
    }
    return `<div class="my-6 rounded-xl border border-stone-200 bg-[#FBF9F5] overflow-hidden" data-inline-pdf-embed="true" data-pdf-url="${safeEsc(rawUrl)}" data-pdf-title="${safeEsc(rawLabel)}"><div class="px-3.5 py-2.5 bg-[#F7F4EE] border-b border-stone-200 flex items-center justify-between gap-2"><span class="text-xs font-semibold text-stone-900 truncate">📄 ${safeEsc(rawLabel)}</span><a href="${safeEsc(rawUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-medium text-[#1E3A8A] underline shrink-0">另開檔案</a></div><div class="journal-embed-frame"><iframe src="${safeEsc(target.iframeUrl)}" loading="lazy" allow="autoplay; fullscreen"></iframe></div></div><p><br></p>`;
  };

  const handleUploadEmbedPdf = async (file: File) => {
    if (!accessToken) {
      setEmbedUploadError('請先登入 Google 帳號並授權雲端硬碟存取，才能直接上傳 PDF；或先貼上 PDF／Drive 公開連結。');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setEmbedUploadError('PDF 檔案請勿超過 50MB。');
      return;
    }
    setIsUploadingEmbedPdf(true);
    setEmbedUploadError(null);
    try {
      const res = await uploadImageToGoogleDrive(file, accessToken);
      const docUrl =
        res.webViewLink ||
        `https://drive.google.com/file/d/${encodeURIComponent(res.fileId)}/view`;
      const docTitle =
        embedLabel.trim() ||
        file.name.replace(/\.[^.]+$/, '') ||
        '文章內嵌 PDF';
      const htmlEmbed = buildInlinePdfEmbedHtml(docUrl, docTitle);
      if (viewMode === 'visual') {
        insertHtmlIntoVisualEditor(htmlEmbed);
      } else {
        insertMarkdownText('', `\n${htmlEmbed}\n`, '');
      }
      setModalType(null);
      setEmbedUrl('');
      setEmbedLabel('');
    } catch (err: any) {
      setEmbedUploadError(err?.message || '上傳 PDF 至 Google Drive 失敗。');
    } finally {
      setIsUploadingEmbedPdf(false);
    }
  };

  const handleInsertEmbed = () => {
    if (!embedUrl.trim()) return;
    const url = embedUrl.trim();
    const label = embedLabel.trim() || '內嵌 PDF／雲端文件';

    let htmlOrMdEmbed = '';
    if (embedType === 'youtube') {
      const videoIdMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
      if (videoIdMatch && videoIdMatch[1]) {
        htmlOrMdEmbed = `<div class="my-6 aspect-video w-full rounded-xl overflow-hidden shadow-sm border border-stone-200"><iframe src="https://www.youtube.com/embed/${videoIdMatch[1]}" class="w-full h-full" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div><p><br></p>`;
      } else {
        htmlOrMdEmbed =
          viewMode === 'visual'
            ? `<p><a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a></p>`
            : `\n[${label}](${url})\n`;
      }
    } else if (embedType === 'drive') {
      htmlOrMdEmbed = buildInlinePdfEmbedHtml(url, label);
    } else if (embedType === 'forms') {
      htmlOrMdEmbed = `<div class="my-6 p-4 rounded-xl border border-purple-200 bg-purple-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"><div class="min-w-0 flex-1"><div class="text-xs font-semibold text-purple-950">📝 雲端測驗／問卷表單：${label}</div><div class="text-[11px] text-purple-700 truncate">${url}</div></div><a href="${url}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-2 text-xs font-medium text-white no-underline bg-purple-700 rounded-lg hover:bg-purple-800 shrink-0 text-center">填寫表單</a></div><p><br></p>`;
    } else {
      htmlOrMdEmbed = `<div class="my-6 p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"><div class="min-w-0 flex-1"><div class="text-xs font-semibold text-emerald-950">📹 Google Meet 視訊共備：${label}</div><div class="text-[11px] text-emerald-700 font-mono-tabular truncate">${url}</div></div><a href="${url}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-2 text-xs font-medium text-white no-underline bg-emerald-700 rounded-lg hover:bg-emerald-800 shrink-0 text-center">加入會議</a></div><p><br></p>`;
    }

    if (viewMode === 'visual') {
      insertHtmlIntoVisualEditor(htmlOrMdEmbed);
    } else {
      insertMarkdownText('', `\n${htmlOrMdEmbed}\n`, '');
    }
    setModalType(null);
    setEmbedUrl('');
    setEmbedLabel('');
    setEmbedUploadError(null);
  };

  const handleOpenLinkModal = () => {
    saveVisualSelection();
    const sel = window.getSelection();
    const selectedStr =
      viewMode === 'visual' && sel
        ? sel.toString().trim()
        : textareaRef.current
          ? value.substring(
              textareaRef.current.selectionStart,
              textareaRef.current.selectionEnd,
            )
          : '';
    setLinkText(selectedStr);
    setLinkUrl('');
    setModalType('link');
  };

  const previewHtml = marked.parse(
    normalizeMarkdownDriveImages(value || '*尚未輸入文章內容*'),
    {async: false, gfm: true, breaks: true},
  ) as string;

  const plainTextLength = extractReadablePlainText(value).replace(
    /\s+/g,
    '',
  ).length;
  const readingTimeMin = estimateReadMinutes(value);

  return (
    <div
      className={`flex flex-col bg-white border border-stone-200 rounded-xl overflow-hidden transition-all ${
        isFullscreen ? 'fixed inset-3 sm:inset-6 z-[60] shadow-2xl' : 'w-full'
      }`}
    >
      {/* Top Formatting Toolbar */}
      <div className="px-3 py-2 bg-[#F7F4EE] border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {/* Paragraph Styles */}
          <div className="flex items-center bg-white border border-stone-200 rounded-lg p-0.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyBlockFormat('p')}
              className="px-2 py-1 text-[11px] font-medium text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded whitespace-nowrap"
              title="恢復一般段落"
            >
              正文
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyBlockFormat('h2')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="大標題"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyBlockFormat('h3')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="小標題"
            >
              <Heading3 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Inline Formats */}
          <div className="flex items-center bg-white border border-stone-200 rounded-lg p-0.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyInlineFormat('bold')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="粗體"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyInlineFormat('italic')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="斜體"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyInlineFormat('strike')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="刪除線"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyInlineFormat('code')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="數學詞彙 / 等寬標記"
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            {viewMode === 'visual' && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleApplyInlineFormat('clear')}
                className="p-1.5 text-stone-500 hover:text-stone-950 hover:bg-stone-100 rounded"
                title="清除文字樣式"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Lists, Quote, Table, Divider */}
          <div className="flex items-center bg-white border border-stone-200 rounded-lg p-0.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyListOrTable('ul')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="項目清單"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyListOrTable('ol')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="編號清單"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyBlockFormat('blockquote')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="重點引言區塊"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyListOrTable('table')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="插入表格"
            >
              <Table className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleApplyBlockFormat('hr')}
              className="p-1.5 text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded"
              title="插入分隔線"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Links, Images & Embeds */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveVisualSelection();
              }}
              onClick={handleOpenLinkModal}
              className="px-2 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap"
              title="插入超連結"
            >
              <LinkIcon className="w-3.5 h-3.5 text-stone-600" />
              <span className="hidden sm:inline">連結</span>
            </button>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveVisualSelection();
              }}
              onClick={() => {
                saveVisualSelection();
                setModalType('image');
              }}
              className="px-2 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap"
              title="上傳或插入文章圖片"
            >
              <Image className="w-3.5 h-3.5 text-[#1E3A8A]" />
              <span>插圖</span>
            </button>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveVisualSelection();
              }}
              onClick={() => {
                saveVisualSelection();
                setModalType('embed');
              }}
              className="px-2 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1 whitespace-nowrap"
              title="插入 YouTube 影片、Drive 文件、Forms 表單或 Meet 連結"
            >
              <Video className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden sm:inline">嵌入影片/連結</span>
            </button>
          </div>
        </div>

        {/* View Mode & Fullscreen Controls */}
        <div className="flex items-center gap-1.5">
          <div
            className="flex items-center bg-white border border-stone-200 rounded-lg p-0.5 text-xs"
            role="tablist"
            aria-label="文章編輯檢視模式"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'visual'}
              onClick={() => setViewMode('visual')}
              className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                viewMode === 'visual'
                  ? 'bg-stone-900 text-white font-medium'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <PenLine className="w-3 h-3" />
              <span>直接編輯</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'preview'}
              onClick={() => setViewMode('preview')}
              className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                viewMode === 'preview'
                  ? 'bg-stone-900 text-white font-medium'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>預覽</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'split'}
              onClick={() => setViewMode('split')}
              className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                viewMode === 'split'
                  ? 'bg-stone-900 text-white font-medium'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <Split className="w-3 h-3" />
              <span>語法雙欄</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className="p-1.5 text-stone-600 hover:text-stone-900 bg-white border border-stone-200 rounded-lg hover:bg-stone-50"
            title={isFullscreen ? '退出全螢幕' : '全螢幕專注編輯'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Quick Editorial Templates Ribbon */}
      {viewMode !== 'preview' && (
        <div className="px-3.5 py-1.5 bg-[#FBF9F5] border-b border-stone-200/80 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
          <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span className="font-medium text-stone-600">快速套用大綱：</span>
          {ARTICLE_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleInsertTemplate(tpl.markdown)}
              className="px-2 py-0.5 font-medium text-[#1E3A8A] bg-white border border-stone-200 rounded hover:border-[#1E3A8A]/40 hover:bg-[#EDF2FA]/50 transition-colors whitespace-nowrap"
            >
              + {tpl.label}
            </button>
          ))}
        </div>
      )}

      {/* Editor Body Area */}
      <div
        className={`flex-1 min-h-[340px] ${
          viewMode === 'split'
            ? 'grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-stone-200'
            : 'flex flex-col'
        } ${isFullscreen ? 'overflow-y-auto' : ''}`}
      >
        {/* Visual WYSIWYG Canvas (default) */}
        {viewMode === 'visual' && (
          <div
            className={`relative flex-1 overflow-y-auto bg-white transition-colors ${
              isDraggingImage ? 'bg-[#EDF2FA]/40 ring-2 ring-inset ring-[#1E3A8A]/40' : ''
            } ${isFullscreen ? 'max-h-none' : 'max-h-[460px]'}`}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setIsDraggingImage(true);
              }
            }}
            onDragLeave={() => setIsDraggingImage(false)}
            onDrop={(e) => {
              setIsDraggingImage(false);
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith('image/')) {
                e.preventDefault();
                void handleFileUpload(file);
              }
            }}
          >
            {!value.trim() && (
              <div className="pointer-events-none absolute top-5 left-5 right-5 text-sm text-stone-400 leading-relaxed max-w-2xl mx-auto">
                {placeholder}
              </div>
            )}
            <div
              ref={visualEditorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={syncFromVisualEditor}
              onBlur={() => {
                saveVisualSelection();
                syncFromVisualEditor();
              }}
              onKeyUp={saveVisualSelection}
              onMouseUp={saveVisualSelection}
              onErrorCapture={(e) => {
                const target = e.target;
                if (target instanceof HTMLImageElement) {
                  handleJournalImageError(target, () => {
                    syncFromVisualEditor();
                  });
                }
              }}
              onPaste={(e) => {
                const files = e.clipboardData?.files;
                if (files && files.length > 0 && files[0].type.startsWith('image/')) {
                  e.preventDefault();
                  void handleFileUpload(files[0]);
                  return;
                }
                const htmlData = e.clipboardData?.getData('text/html');
                if (htmlData) {
                  e.preventDefault();
                  const doc = new DOMParser().parseFromString(htmlData, 'text/html');
                  doc.querySelectorAll('script, style, meta, link').forEach((n) => n.remove());
                  doc.querySelectorAll('[style]').forEach((n) => n.removeAttribute('style'));
                  doc.querySelectorAll('img').forEach((img) => {
                    const src = img.getAttribute('src') || '';
                    const normalized = normalizeDriveImageUrl(src);
                    if (normalized) img.setAttribute('src', normalized);
                    img.setAttribute('referrerpolicy', 'no-referrer');
                  });
                  document.execCommand('insertHTML', false, doc.body.innerHTML);
                  syncFromVisualEditor();
                }
              }}
              className="journal-prose max-w-2xl mx-auto px-5 py-5 min-h-[340px] focus:outline-none"
            />
          </div>
        )}

        {/* Markdown Editor Input Column (Split Mode) */}
        {viewMode === 'split' && (
          <div className="flex flex-col h-full bg-white">
            <textarea
              ref={textareaRef}
              rows={isFullscreen ? 28 : 16}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="Markdown / HTML 原始碼編輯區..."
              className="w-full flex-1 p-4 text-sm font-mono-tabular leading-relaxed resize-y focus:outline-none"
            />
          </div>
        )}

        {/* Live Preview Column (Split or Preview Mode) */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div
            className={`flex flex-col bg-[#FBF9F5] p-5 sm:p-6 overflow-y-auto ${
              isFullscreen ? 'flex-1' : 'max-h-[460px]'
            }`}
          >
            <article
              className="journal-prose max-w-2xl mx-auto w-full text-stone-800"
              onErrorCapture={(e) => {
                const target = e.target;
                if (target instanceof HTMLImageElement) {
                  handleJournalImageError(target);
                }
              }}
              dangerouslySetInnerHTML={{__html: previewHtml}}
            />
          </div>
        )}
      </div>

      {/* Bottom Quiet Status Bar */}
      <div className="px-4 py-2 bg-[#F7F4EE] border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
        <div className="flex items-center gap-3 font-mono-tabular">
          <span>約 {plainTextLength} 字</span>
          <span aria-hidden="true">·</span>
          <span>預估閱讀 {readingTimeMin} 分鐘</span>
        </div>
        <div className="text-[11px] text-stone-500">
          {viewMode === 'visual'
            ? '所見即所得排版，圖片可直接拖曳貼上'
            : viewMode === 'split'
              ? '支援 Markdown 與 HTML 混排'
              : '讀者實際閱讀呈現畫面'}
        </div>
      </div>

      {/* Sub-modal: Insert Link */}
      {modalType === 'link' && (
        <div
          className="fixed inset-0 z-[70] bg-stone-950/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalType(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <LinkIcon className="w-4 h-4 text-[#1E3A8A]" />
                <h3 className="font-editorial text-base font-semibold text-stone-950">
                  插入文章超連結
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  連結網址 *
                </label>
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  顯示文字（選填）
                </label>
                <input
                  type="text"
                  value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  placeholder="例如：點此查看補充資料"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="px-3.5 py-1.5 text-xs text-stone-600 hover:text-stone-900"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleInsertLink}
                disabled={!linkUrl.trim()}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-300 transition-colors"
              >
                插入連結
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal: Insert Image */}
      {modalType === 'image' && (
        <div
          className="fixed inset-0 z-[70] bg-stone-950/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalType(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <Image className="w-4 h-4 text-[#1E3A8A]" />
                <h3 className="font-editorial text-base font-semibold text-stone-950">
                  插入文章圖檔
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {uploadError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 leading-relaxed">
                {uploadError}
              </div>
            )}

            {uploadProgressMsg && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-center gap-2">
                <div className="w-3.5 h-3.5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin shrink-0" />
                <span>{uploadProgressMsg}</span>
              </div>
            )}

            {resolveTransferSuccessMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 leading-relaxed">
                {resolveTransferSuccessMsg}
              </div>
            )}

            <div className="space-y-4">
              <div className="p-4 bg-[#F7F4EE] border border-stone-200 rounded-xl space-y-2.5">
                <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#1E3A8A]" />
                  <span>上傳裝置圖片至 Google Drive</span>
                </div>
                <p className="text-[11px] text-stone-500 leading-relaxed">
                  上傳後將自動設定公開檢視並插入文章段落中（手機、電腦皆適用）。
                </p>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleFileUpload(f);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingDrive || isResolvingExternalUrl}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2 px-3 bg-white border border-stone-300 rounded-lg text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploadingDrive ? '上傳處理中...' : '選擇本機圖片上傳'}
                  </span>
                </button>
              </div>

              <div className="space-y-2 pt-1 border-t border-stone-100">
                <span className="text-xs font-semibold text-stone-700 block">
                  或貼上圖片網址（支援圖片直連、Drive 分享連結、公開相簿／網頁）
                </span>
                <input
                  type="url"
                  value={imgUrl}
                  onChange={(e) => {
                    setImgUrl(e.target.value);
                    setUploadError(null);
                    setResolveTransferSuccessMsg(null);
                  }}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
                <input
                  type="text"
                  value={imgAlt}
                  onChange={(e) => setImgAlt(e.target.value)}
                  placeholder="圖片說明文字（選填）"
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />

                {imgUrl.trim() && (
                  <div className="rounded-lg border border-stone-200 bg-[#FAF8F5] p-2.5 space-y-2">
                    {nonDirectImageReason ? (
                      <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-2 leading-relaxed">
                        {nonDirectImageReason}
                      </div>
                    ) : (
                      <>
                        {activePreviewCandidate && (
                          <div className="relative flex items-center justify-center bg-white border border-stone-200 rounded-md overflow-hidden min-h-[88px] max-h-40 p-1.5">
                            <img
                              key={`${activePreviewCandidate.url}::${activePreviewCandidate.referrerPolicy}`}
                              src={activePreviewCandidate.url}
                              alt={imgAlt.trim() || '圖片網址預覽'}
                              referrerPolicy={
                                activePreviewCandidate.referrerPolicy || undefined
                              }
                              onLoad={() => {
                                setImgPreviewStatus('ok');
                                setImgResolvedUrl(activePreviewCandidate.url);
                                setImgResolvedRefPolicy(
                                  activePreviewCandidate.referrerPolicy,
                                );
                              }}
                              onError={() => {
                                if (
                                  imgPreviewCandidateIdx + 1 <
                                  imageCandidates.length
                                ) {
                                  setImgPreviewCandidateIdx(
                                    imgPreviewCandidateIdx + 1,
                                  );
                                } else {
                                  setImgPreviewStatus('error');
                                  setImgResolvedUrl('');
                                }
                              }}
                              className={`max-h-36 w-auto max-w-full object-contain ${
                                imgPreviewStatus === 'ok'
                                  ? 'opacity-100'
                                  : 'opacity-0 absolute'
                              }`}
                            />
                            {imgPreviewStatus === 'loading' && (
                              <span className="text-[11px] text-stone-500">
                                正在驗證圖片網址並自動測試相容路徑...
                              </span>
                            )}
                            {imgPreviewStatus === 'error' && (
                              <span className="text-[11px] text-rose-700 text-center px-2 leading-relaxed">
                                {extractGoogleDriveFileId(imgUrl)
                                  ? '瀏覽器無法直接讀取此 Google 雲端硬碟圖檔（常見原因為權限未開放「知道連結的任何人均可檢視」或瀏覽器阻擋跨站讀取）。'
                                  : '瀏覽器無法直接載入此網址（可能受網站防盜連、http 混合內容封鎖，或此網址為包含圖片的網頁）。'}
                              </span>
                            )}
                          </div>
                        )}
                        {imgPreviewStatus === 'ok' && (
                          <div className="text-[11px] text-emerald-800 font-medium">
                            圖片預覽成功，點擊「插入圖片」即可顯示於文章中
                          </div>
                        )}
                      </>
                    )}

                    {canAttemptServerTransfer && (
                      <div className="pt-1 space-y-1.5">
                        {isStaticGithubPages ? (
                          <div className="text-[11px] text-stone-600 bg-white border border-stone-200 rounded-md px-2.5 py-2 leading-relaxed">
                            您目前位於 GitHub 靜態展示網址（github.io），無法使用伺服器自動跨站轉存；請改按上方「選擇本機圖片上傳」，或於主站編輯器中使用自動轉存功能。
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isResolvingExternalUrl || isUploadingDrive}
                            onClick={() => void handleResolveAndTransferImageUrl()}
                            className="w-full py-2 px-3 bg-[#1E3A8A] text-white text-xs font-medium rounded-lg hover:bg-[#172554] disabled:bg-stone-300 transition-colors inline-flex items-center justify-center gap-1.5"
                          >
                            {isResolvingExternalUrl
                              ? '正在擷取並轉存至 Google Drive...'
                              : '自動擷取網址圖片並轉存 Drive'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {onSetCoverImage && (
                <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={setAsCoverToo}
                    onChange={(e) => setSetAsCoverToo(e.target.checked)}
                    className="rounded border-stone-300 text-[#1E3A8A]"
                  />
                  <span>同時設為文章封面圖片</span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="px-3.5 py-1.5 text-xs text-stone-600 hover:text-stone-900"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleInsertImageUrl}
                disabled={
                  !imgUrl.trim() ||
                  Boolean(nonDirectImageReason) ||
                  isResolvingExternalUrl
                }
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-300 transition-colors"
              >
                插入圖片
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal: Insert Embed Object */}
      {modalType === 'embed' && (
        <div
          className="fixed inset-0 z-[70] bg-stone-950/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalType(null)}
        >
          <div
            className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-emerald-700" />
                <h3 className="font-editorial text-base font-semibold text-stone-950">
                  嵌入雲端資源或影片
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F7F4EE] rounded-lg text-xs">
              {(
                [
                  {id: 'drive', label: 'PDF／雲端內嵌'},
                  {id: 'youtube', label: 'YouTube'},
                  {id: 'forms', label: 'Forms 表單'},
                  {id: 'meet', label: 'Meet 會議'},
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setEmbedType(t.id);
                    setEmbedUploadError(null);
                  }}
                  className={`flex-1 py-1.5 rounded text-center transition-colors ${
                    embedType === t.id
                      ? 'bg-white text-stone-950 font-semibold shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {embedType === 'drive' && (
              <div className="p-3 bg-[#F7F4EE] border border-stone-200 rounded-xl space-y-2">
                <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#1E3A8A]" />
                  <span>直接上傳 PDF 並內嵌於文章中</span>
                </div>
                <input
                  ref={embedPdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleUploadEmbedPdf(f);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingEmbedPdf}
                  onClick={() => embedPdfInputRef.current?.click()}
                  className="w-full py-2 px-3 bg-white border border-stone-300 rounded-lg text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploadingEmbedPdf ? 'PDF 上傳內嵌中...' : '選擇本機 PDF 上傳並內嵌'}
                  </span>
                </button>
                {embedUploadError && (
                  <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5">
                    {embedUploadError}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {embedType === 'youtube'
                    ? 'YouTube 影片網址'
                    : embedType === 'drive'
                      ? '或貼上 PDF 網址／Google Drive 檔案連結（將直接內嵌顯示）'
                      : embedType === 'forms'
                        ? 'Google Forms 表單連結'
                        : 'Google Meet 會議網址'}
                </label>
                <input
                  type="url"
                  value={embedUrl}
                  onChange={(e) => setEmbedUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  物件名稱或說明文字
                </label>
                <input
                  type="text"
                  value={embedLabel}
                  onChange={(e) => setEmbedLabel(e.target.value)}
                  placeholder="例如：四年級公開觀課學習單 PDF"
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="px-3.5 py-1.5 text-xs text-stone-600 hover:text-stone-900"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleInsertEmbed}
                disabled={!embedUrl.trim() || isUploadingEmbedPdf}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:bg-stone-300 transition-colors"
              >
                {embedType === 'drive' ? '內嵌至文章' : '插入物件'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
