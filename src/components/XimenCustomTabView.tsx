import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Link2,
  Loader2,
  Lock,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  isValidCustomTabUrlOrEmpty,
  normalizeXimenEmbedUrl,
  UpsertXimenCustomTabInput,
  XimenCustomTab,
} from '../services/ximenCustomTabsDb';

function isSafeHref(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return /^https?:\/\/.+/i.test(trimmed) || /^\.\/.+/.test(trimmed);
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong
          key={`b-${keyCounter++}`}
          className="font-semibold text-stone-950"
        >
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyCounter++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[#F7F4EE] border border-stone-200 font-mono-tabular text-[0.9em] text-[var(--site-primary)]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        parts.push(
          <a
            key={`a-${keyCounter++}`}
            href={linkMatch[2].trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--site-primary)] underline underline-offset-2 hover:opacity-80 font-medium"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export const CustomTabMarkdownContent: React.FC<{content: string}> = ({
  content,
}) => {
  const blocks = useMemo(() => {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const nodes: React.ReactNode[] = [];
    let i = 0;
    let keyIdx = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      if (trimmed.startsWith('### ')) {
        nodes.push(
          <h3
            key={`h3-${keyIdx++}`}
            className="font-editorial text-base sm:text-lg font-bold text-stone-950 pt-2"
          >
            {renderInlineMarkdown(trimmed.slice(4))}
          </h3>,
        );
        i++;
        continue;
      }

      if (trimmed.startsWith('## ')) {
        nodes.push(
          <h2
            key={`h2-${keyIdx++}`}
            className="font-editorial text-lg sm:text-xl font-bold text-stone-950 pt-3 pb-1 border-b border-stone-200"
          >
            {renderInlineMarkdown(trimmed.slice(3))}
          </h2>,
        );
        i++;
        continue;
      }

      if (trimmed.startsWith('# ')) {
        nodes.push(
          <h2
            key={`h1-${keyIdx++}`}
            className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 pt-2"
          >
            {renderInlineMarkdown(trimmed.slice(2))}
          </h2>,
        );
        i++;
        continue;
      }

      if (trimmed.startsWith('> ')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('> ')) {
          quoteLines.push(lines[i].trim().slice(2));
          i++;
        }
        nodes.push(
          <blockquote
            key={`q-${keyIdx++}`}
            className="border-l-4 border-[var(--site-primary)] bg-[#F7F4EE] px-4 py-2.5 rounded-r-lg text-sm sm:text-base text-stone-700 leading-relaxed"
          >
            {quoteLines.map((ql, qIdx) => (
              <p key={qIdx} className={qIdx > 0 ? 'mt-1.5' : undefined}>
                {renderInlineMarkdown(ql)}
              </p>
            ))}
          </blockquote>,
        );
        continue;
      }

      if (/^[-*•]\s+/.test(trimmed)) {
        const listItems: string[] = [];
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          listItems.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
          i++;
        }
        nodes.push(
          <ul
            key={`ul-${keyIdx++}`}
            className="list-disc pl-5 space-y-1.5 text-sm sm:text-base text-stone-800 leading-relaxed"
          >
            {listItems.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ul>,
        );
        continue;
      }

      if (/^\d+[.)]\s+/.test(trimmed)) {
        const orderedItems: string[] = [];
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
          orderedItems.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
          i++;
        }
        nodes.push(
          <ol
            key={`ol-${keyIdx++}`}
            className="list-decimal pl-5 space-y-1.5 text-sm sm:text-base text-stone-800 leading-relaxed"
          >
            {orderedItems.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ol>,
        );
        continue;
      }

      if (trimmed === '---' || trimmed === '***') {
        nodes.push(
          <hr key={`hr-${keyIdx++}`} className="border-stone-200 my-2" />,
        );
        i++;
        continue;
      }

      const paraLines: string[] = [trimmed];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3}\s|>\s|[-*•]\s|\d+[.)]\s|---|[*]{3}$)/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      nodes.push(
        <p
          key={`p-${keyIdx++}`}
          className="text-sm sm:text-base text-stone-800 leading-relaxed"
        >
          {paraLines.map((pl, pIdx) => (
            <React.Fragment key={pIdx}>
              {pIdx > 0 && <br />}
              {renderInlineMarkdown(pl)}
            </React.Fragment>
          ))}
        </p>,
      );
    }

    return nodes;
  }, [content]);

  return <div className="space-y-3">{blocks}</div>;
};

interface XimenCustomTabStageProps {
  tab: XimenCustomTab;
  tabIndex: number;
  totalCustomTabs: number;
  isTeacher: boolean;
  onEditTab: (tab: XimenCustomTab) => void;
  onDeleteTab: (tab: XimenCustomTab) => Promise<void>;
  onMoveTab: (tab: XimenCustomTab, direction: 'prev' | 'next') => Promise<void>;
}

export const XimenCustomTabStage: React.FC<XimenCustomTabStageProps> = ({
  tab,
  tabIndex,
  totalCustomTabs,
  isTeacher,
  onEditTab,
  onDeleteTab,
  onMoveTab,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setActionError(null);
  }, [tab.id]);

  const normalizedEmbed = useMemo(
    () => (tab.embedUrl ? normalizeXimenEmbedUrl(tab.embedUrl) : ''),
    [tab.embedUrl],
  );

  const handleConfirmDelete = async () => {
    setActionError(null);
    setIsDeleting(true);
    try {
      await onDeleteTab(tab);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : '刪除頁籤失敗，請稍後再試。',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMove = async (dir: 'prev' | 'next') => {
    setActionError(null);
    setIsMoving(true);
    try {
      await onMoveTab(tab, dir);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : '調整頁籤順序失敗，請稍後再試。',
      );
    } finally {
      setIsMoving(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#FBF9F5]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
        {/* Header Card */}
        <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="text-xs font-semibold text-[var(--site-primary)]">
                自訂教學頁籤
              </div>
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 break-words">
                {tab.label}
              </h2>
              {tab.subtitle && (
                <p className="text-sm text-stone-600 leading-relaxed">
                  {tab.subtitle}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {tab.linkUrl && isSafeHref(tab.linkUrl) && (
                <a
                  href={tab.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>{tab.linkLabel || '開啟相關連結'}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              )}

              {isTeacher && (
                <>
                  <button
                    type="button"
                    onClick={() => onEditTab(tab)}
                    className="min-h-[36px] px-3 py-1.5 text-xs sm:text-sm font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-300 hover:bg-stone-200/70 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>編輯此頁</span>
                  </button>

                  {totalCustomTabs > 1 && (
                    <div className="inline-flex items-center rounded-lg border border-stone-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        disabled={tabIndex <= 0 || isMoving}
                        onClick={() => void handleMove('prev')}
                        title="將此頁籤往前移動"
                        className="min-h-[34px] px-2 text-stone-600 hover:text-stone-950 hover:bg-stone-50 disabled:opacity-35 disabled:pointer-events-none border-r border-stone-200"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={tabIndex >= totalCustomTabs - 1 || isMoving}
                        onClick={() => void handleMove('next')}
                        title="將此頁籤往後移動"
                        className="min-h-[34px] px-2 text-stone-600 hover:text-stone-950 hover:bg-stone-50 disabled:opacity-35 disabled:pointer-events-none"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      title="刪除此頁籤"
                      className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg inline-flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>刪除</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-300 rounded-lg px-2 py-1">
                      <span className="text-xs font-semibold text-rose-800">
                        確定刪除？
                      </span>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleConfirmDelete()}
                        className="px-2 py-1 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded disabled:opacity-50"
                      >
                        {isDeleting ? '刪除中...' : '確認'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDelete(false)}
                        className="px-2 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded hover:bg-stone-50"
                      >
                        取消
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {actionError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}
        </div>

        {/* Markdown Body */}
        {tab.content.trim() ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-7 shadow-2xs">
            <CustomTabMarkdownContent content={tab.content} />
          </div>
        ) : (
          !normalizedEmbed && (
            <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-8 text-center space-y-2">
              <FileText className="w-8 h-8 text-stone-400 mx-auto" />
              <p className="text-sm text-stone-600">
                此自訂頁籤尚未填入說明內容。
              </p>
              {isTeacher && (
                <button
                  type="button"
                  onClick={() => onEditTab(tab)}
                  className="mt-2 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>立即編輯內容</span>
                </button>
              )}
            </div>
          )
        )}

        {/* Embedded Stage (Scratch / YouTube / Slides / Drive / External Webpage) */}
        {normalizedEmbed && isSafeHref(normalizedEmbed) && (
          <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-2xs">
            <div className="px-4 py-2.5 bg-[#F7F4EE] border-b border-stone-200 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5 truncate">
                <Globe className="w-3.5 h-3.5 text-[var(--site-primary)] shrink-0" />
                <span className="truncate">互動內嵌視窗</span>
              </span>
              <a
                href={tab.embedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-[var(--site-primary)] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>另開新分頁</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="w-full h-[460px] sm:h-[580px] bg-white">
              <iframe
                src={normalizedEmbed}
                title={tab.label}
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface XimenCustomTabEditorModalProps {
  isOpen: boolean;
  editingTab: XimenCustomTab | null;
  isTeacher: boolean;
  isSigningIn: boolean;
  onTeacherSignIn: () => void;
  onClose: () => void;
  onSave: (
    input: UpsertXimenCustomTabInput,
    editingId: string | null,
  ) => Promise<void>;
}

export const XimenCustomTabEditorModal: React.FC<
  XimenCustomTabEditorModalProps
> = ({
  isOpen,
  editingTab,
  isTeacher,
  isSigningIn,
  onTeacherSignIn,
  onClose,
  onSave,
}) => {
  const [label, setLabel] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');
  const [embedUrl, setEmbedUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTab) {
      setLabel(editingTab.label);
      setSubtitle(editingTab.subtitle);
      setContent(editingTab.content);
      setEmbedUrl(editingTab.embedUrl);
      setLinkLabel(editingTab.linkLabel);
      setLinkUrl(editingTab.linkUrl);
    } else {
      setLabel('');
      setSubtitle('');
      setContent('');
      setEmbedUrl('');
      setLinkLabel('');
      setLinkUrl('');
    }
    setShowPreview(false);
    setFormError(null);
  }, [isOpen, editingTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const insertSnippet = (snippet: string) => {
    setContent((prev) => (prev ? `${prev}\n${snippet}` : snippet));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFormError('請輸入頁籤名稱（例如：作品繳交區、評分規準）。');
      return;
    }
    if (!isValidCustomTabUrlOrEmpty(embedUrl)) {
      setFormError('嵌入網址須以 https://、http:// 或 ./ 開頭。');
      return;
    }
    if (!isValidCustomTabUrlOrEmpty(linkUrl)) {
      setFormError('外部按鈕連結須以 https://、http:// 或 ./ 開頭。');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(
        {
          label: cleanLabel,
          subtitle: subtitle.trim(),
          content: content.trim(),
          embedUrl: embedUrl.trim(),
          linkUrl: linkUrl.trim(),
          linkLabel: linkLabel.trim(),
          sortOrder: editingTab?.sortOrder,
        },
        editingTab?.id ?? null,
      );
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '儲存頁籤失敗，請稍後再試。',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-stone-950/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ximen-custom-tab-editor-title"
    >
      <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-2xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 bg-[#FBF9F5] border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {editingTab ? (
              <Edit3 className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
            ) : (
              <Plus className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
            )}
            <h2
              id="ximen-custom-tab-editor-title"
              className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate"
            >
              {editingTab ? `編輯頁籤：${editingTab.label}` : '新增自訂頁籤'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉編輯視窗"
            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isTeacher ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-editorial text-lg font-bold text-stone-950">
                需要教師登入才能新增或編輯頁籤
              </h3>
              <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                自訂頁籤會即時同步至雲端資料庫供所有學生檢視，請先使用授權教師 Google 帳號登入後再進行編輯。
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onTeacherSignIn}
                className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
              >
                {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>教師 Google 登入</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl"
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    頁籤名稱 <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    required
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="例：作品上傳區、評分標準、補充教材"
                    className="w-full h-10 px-3 text-sm bg-[#FBF9F5] border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    頁面副標題（選填）
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="例：請各組於本週五前上傳 .sb3 檔案"
                    className="w-full h-10 px-3 text-sm bg-[#FBF9F5] border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>
              </div>

              {/* Content Editor + Preview */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-stone-700">
                    頁面自訂內容（支援 Markdown 格式）
                  </label>
                  <div className="inline-flex rounded-lg border border-stone-200 bg-[#F7F4EE] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowPreview(false)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        !showPreview
                          ? 'bg-white text-stone-950 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      編輯
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPreview(true)}
                      className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                        showPreview
                          ? 'bg-white text-stone-950 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>預覽</span>
                    </button>
                  </div>
                </div>

                {!showPreview && (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    <button
                      type="button"
                      onClick={() => insertSnippet('## 單元重點說明')}
                      className="px-2 py-1 text-[11px] font-medium bg-[#F7F4EE] hover:bg-stone-200 border border-stone-200 rounded-md text-stone-700"
                    >
                      + 標題
                    </button>
                    <button
                      type="button"
                      onClick={() => insertSnippet('**重點文字**')}
                      className="px-2 py-1 text-[11px] font-medium bg-[#F7F4EE] hover:bg-stone-200 border border-stone-200 rounded-md text-stone-700"
                    >
                      + 粗體
                    </button>
                    <button
                      type="button"
                      onClick={() => insertSnippet('- 項目一\n- 項目二')}
                      className="px-2 py-1 text-[11px] font-medium bg-[#F7F4EE] hover:bg-stone-200 border border-stone-200 rounded-md text-stone-700"
                    >
                      + 清單
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertSnippet('1. 第一步驟\n2. 第二步驟')
                      }
                      className="px-2 py-1 text-[11px] font-medium bg-[#F7F4EE] hover:bg-stone-200 border border-stone-200 rounded-md text-stone-700"
                    >
                      + 編號步驟
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertSnippet('> 課堂提醒：請確認廣播訊息前綴正確！')
                      }
                      className="px-2 py-1 text-[11px] font-medium bg-[#F7F4EE] hover:bg-stone-200 border border-stone-200 rounded-md text-stone-700"
                    >
                      + 提醒框
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertSnippet('[開啟學習單](https://example.com)')
                      }
                      className="px-2 py-1 text-[11px] font-medium bg-[#F7F4EE] hover:bg-stone-200 border border-stone-200 rounded-md text-stone-700"
                    >
                      + 文字連結
                    </button>
                  </div>
                )}

                {showPreview ? (
                  <div className="min-h-[180px] max-h-[260px] overflow-y-auto p-4 bg-[#FBF9F5] border border-stone-200 rounded-xl">
                    {content.trim() ? (
                      <CustomTabMarkdownContent content={content} />
                    ) : (
                      <p className="text-sm text-stone-400">
                        尚未輸入任何內容。
                      </p>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={7}
                    maxLength={20000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={`可輸入給學生的說明文字、評分指標、操作步驟或連結，例如：\n## 作業繳交方式\n1. 先在「命名規範與檢核」複製標準檔名\n2. 上傳至班級雲端資料夾`}
                    className="w-full p-3 text-sm bg-[#FBF9F5] border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] leading-relaxed font-sans"
                  />
                )}
              </div>

              {/* Optional Embed URL */}
              <div className="p-3.5 rounded-xl bg-[#F7F4EE]/70 border border-stone-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <Globe className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                  <span>嵌入互動網頁／Scratch／簡報／影片（選填）</span>
                </div>
                <input
                  type="url"
                  maxLength={1000}
                  value={embedUrl}
                  onChange={(e) => setEmbedUrl(e.target.value)}
                  placeholder="貼上 Scratch 作品、YouTube、Google 簡報、Canva 或網頁網址"
                  className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                />
                <p className="text-[11px] text-stone-500">
                  貼上 Scratch 作品連結、YouTube 或 Google 簡報／雲端檔案連結時，系統會自動轉換為可直接內嵌檢視的格式。
                </p>
              </div>

              {/* Optional Action Link Button */}
              <div className="p-3.5 rounded-xl bg-[#F7F4EE]/70 border border-stone-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <Link2 className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                  <span>外部行動按鈕（選填，例：前往作業上傳資料夾）</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    maxLength={60}
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder="按鈕文字（例：前往上傳作業）"
                    className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                  <input
                    type="url"
                    maxLength={1000}
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3 bg-[#FBF9F5] border-t border-stone-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-xl"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[38px] px-4 py-1.5 text-sm font-semibold text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>{editingTab ? '儲存變更' : '建立頁籤'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
