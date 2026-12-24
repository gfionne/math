import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ACADEMIC_YEAR_OPTIONS,
  CATEGORY_OPTIONS,
  XIMEN_SCRATCH_POST,
} from '../data/seedPosts';
import {DriveUploadResult, uploadImageToGoogleDrive} from '../services/driveUpload';
import {getAccessToken} from '../services/googleAuth';
import {JournalPost, PostStatus} from '../types/journal';
import {isEmbeddedReaderDocumentUrl} from '../utils/ebookToc';
import {
  extractGoogleDriveFileId,
  formatCategories,
  formatCategoryDisplay,
  getDriveThumbnailFallbackUrl,
  handleJournalImageError,
  normalizeAcademicYear,
  normalizeDriveImageUrl,
  parseCategories,
} from '../utils/postFormatting';
import {RichFormatEditor} from './RichFormatEditor';

interface PostEditorModalProps {
  isOpen: boolean;
  initialPost: JournalPost | null;
  isNew: boolean;
  posts: JournalPost[];
  defaultAuthorName?: string;
  channelLabel?: string;
  isPersonalSite?: boolean;
  siteSlug?: string;
  spreadsheetId?: string;
  hasAccessToken?: boolean;
  isSaving?: boolean;
  onClose: () => void;
  onSavePost: (post: JournalPost, isNew: boolean) => Promise<void> | void;
  onDeletePost?: (post: JournalPost) => void;
  onUploadAttachmentFile?: (
    file: File,
    categoryFolder?: string,
  ) => Promise<DriveUploadResult>;
  onPreviewEbook?: (post: JournalPost) => void;
  onOpenAudioOrganizer?: () => void;
  externalAudioDraft?: {
    nonce: number;
    title: string;
    category: string;
    summary: string;
    contentMarkdown: string;
  } | null;
  customCategories?: string[];
  onSaveCustomCategories?: (
    nextCategories: string[],
  ) => Promise<{success: boolean; message?: string} | void> | void;
  disableEscapeClose?: boolean;
}

function createEmptyPost(
  defaultAuthor = '黃佩詩 老師',
  defaultCategory = '領域會議',
): JournalPost {
  return {
    slug: '',
    title: '',
    summary: '',
    content: '',
    category: defaultCategory,
    academicYear: '113 學年度',
    publishedAt: new Date().toISOString().slice(0, 10),
    author: defaultAuthor,
    isFeatured: false,
    status: 'Published',
    coverImageUrl: '',
    embedUrl: '',
    embedLabel: '',
  };
}

export const PostEditorModal: React.FC<PostEditorModalProps> = ({
  isOpen,
  initialPost,
  isNew,
  posts,
  defaultAuthorName = '黃佩詩 老師',
  channelLabel = '領域社群',
  isPersonalSite = false,
  siteSlug,
  spreadsheetId = '',
  isSaving = false,
  onClose,
  onSavePost,
  onDeletePost,
  onUploadAttachmentFile,
  onPreviewEbook,
  onOpenAudioOrganizer,
  externalAudioDraft = null,
  customCategories,
  onSaveCustomCategories,
  disableEscapeClose = false,
}) => {
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const attachmentFileInputRef = useRef<HTMLInputElement>(null);
  const lastAudioPatchNonceRef = useRef<number>(0);

  const defaultNewCategory =
    customCategories !== undefined
      ? customCategories[0] || ''
      : CATEGORY_OPTIONS[1] || CATEGORY_OPTIONS[0] || '領域會議';
  const defaultNewCategoryRef = useRef(defaultNewCategory);
  defaultNewCategoryRef.current = defaultNewCategory;

  const [formState, setFormState] = useState<JournalPost>(() =>
    createEmptyPost(defaultAuthorName, defaultNewCategory),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);

  // Inline category preset editor states
  const [isManagingCategories, setIsManagingCategories] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [editingCatIndex, setEditingCatIndex] = useState<number | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');
  const [isSavingCategories, setIsSavingCategories] = useState(false);
  const [categoryFeedbackMsg, setCategoryFeedbackMsg] = useState<string | null>(
    null,
  );

  // Cover upload state
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverUploadMsg, setCoverUploadMsg] = useState<string | null>(null);
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [triedThumbnailFallback, setTriedThumbnailFallback] = useState(false);

  // Attachment / PDF upload state
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [isDraggingAttachment, setIsDraggingAttachment] = useState(false);
  const [attachmentMsg, setAttachmentMsg] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const fallbackCat = defaultNewCategoryRef.current;
    if (initialPost) {
      const normalizedCover = initialPost.coverImageUrl
        ? normalizeDriveImageUrl(initialPost.coverImageUrl)
        : '';
      setFormState({
        ...createEmptyPost(defaultAuthorName, fallbackCat),
        ...initialPost,
        coverImageUrl: normalizedCover,
      });
    } else {
      setFormState(createEmptyPost(defaultAuthorName, fallbackCat));
    }
    setFormError(null);
    setCoverUploadMsg(null);
    setCoverImgFailed(false);
    setTriedThumbnailFallback(false);
    setAttachmentMsg(null);
    setAttachmentError(null);
    setShowAdvancedFields(false);
    setIsManagingCategories(false);
    setNewCategoryInput('');
    setEditingCatIndex(null);
    setEditingCatValue('');
    setCategoryFeedbackMsg(null);
  }, [isOpen, initialPost, defaultAuthorName]);

  useEffect(() => {
    if (!isOpen || !externalAudioDraft) return;
    if (externalAudioDraft.nonce === lastAudioPatchNonceRef.current) return;
    lastAudioPatchNonceRef.current = externalAudioDraft.nonce;

    setFormState((prev) => {
      const incomingBody = externalAudioDraft.contentMarkdown.trim();
      const existingBody = prev.content.trim();
      const mergedContent =
        existingBody && incomingBody
          ? `${existingBody}\n\n---\n\n${incomingBody}`
          : incomingBody || existingBody;
      return {
        ...prev,
        title: prev.title.trim() || externalAudioDraft.title,
        summary: prev.summary.trim() || externalAudioDraft.summary,
        category:
          prev.category.trim() && prev.category.trim() !== '領域會議'
            ? prev.category
            : externalAudioDraft.category || prev.category,
        content: mergedContent,
      };
    });
  }, [isOpen, externalAudioDraft]);

  useEffect(() => {
    if (!isOpen || disableEscapeClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, disableEscapeClose, onClose]);

  const availableCategories = useMemo(() => {
    if (customCategories !== undefined) {
      return customCategories;
    }
    const set = new Set<string>(CATEGORY_OPTIONS);
    posts.forEach((p) => {
      parseCategories(p.category).forEach((c) => set.add(c));
    });
    return Array.from(set);
  }, [customCategories, posts]);

  const selectedCategories = useMemo(
    () => parseCategories(formState.category),
    [formState.category],
  );

  const existingSlugSet = useMemo(
    () => new Set(posts.map((p) => p.slug)),
    [posts],
  );

  if (!isOpen) return null;

  const toggleCategory = (cat: string) => {
    const current = parseCategories(formState.category);
    const exists = current.includes(cat);
    const next = exists
      ? current.filter((c) => c !== cat)
      : [...current, cat];
    setFormState((prev) => ({
      ...prev,
      category: formatCategories(next),
    }));
  };

  const persistCategoryPresets = async (
    rawList: string[],
    feedbackLabel: string,
  ) => {
    if (!onSaveCustomCategories) return;
    const normalized = Array.from(
      new Set(rawList.map((c) => c.trim().slice(0, 40)).filter(Boolean)),
    ).slice(0, 30);
    setIsSavingCategories(true);
    setCategoryFeedbackMsg(null);
    try {
      const res = await onSaveCustomCategories(normalized);
      if (res && typeof res === 'object' && res.success === false) {
        setCategoryFeedbackMsg(res.message || '儲存分類選項失敗');
      } else {
        setCategoryFeedbackMsg(feedbackLabel);
      }
    } catch (err: any) {
      setCategoryFeedbackMsg(err?.message || '儲存分類選項失敗');
    } finally {
      setIsSavingCategories(false);
    }
  };

  const handleAddCategoryPreset = async () => {
    const additions = parseCategories(newCategoryInput)
      .map((c) => c.trim().slice(0, 40))
      .filter(Boolean);
    if (additions.length === 0) return;
    const nextList = Array.from(new Set([...availableCategories, ...additions]));
    setNewCategoryInput('');
    await persistCategoryPresets(nextList, `已新增「${additions.join('、')}」`);
  };

  const handleCommitRenameCategory = async (idx: number) => {
    const oldName = availableCategories[idx];
    const nextName = editingCatValue.trim().slice(0, 40);
    setEditingCatIndex(null);
    setEditingCatValue('');
    if (!oldName || !nextName || nextName === oldName) return;

    const nextList = availableCategories.map((item, i) =>
      i === idx ? nextName : item,
    );
    const currentSelected = parseCategories(formState.category);
    if (currentSelected.includes(oldName)) {
      const updatedSelected = Array.from(
        new Set(
          currentSelected.map((c) => (c === oldName ? nextName : c)),
        ),
      );
      setFormState((prev) => ({
        ...prev,
        category: formatCategories(updatedSelected),
      }));
    }
    await persistCategoryPresets(nextList, `已更名為「${nextName}」`);
  };

  const handleDeleteCategoryPreset = async (targetCat: string) => {
    const nextList = availableCategories.filter((c) => c !== targetCat);
    await persistCategoryPresets(nextList, `已移除「${targetCat}」`);
  };

  const handleResetDefaultCategories = async () => {
    setEditingCatIndex(null);
    setEditingCatValue('');
    await persistCategoryPresets(
      [...CATEGORY_OPTIONS],
      '已恢復系統預設分類選項',
    );
  };

  const handleUploadCoverToDrive = async (file: File) => {
    const token = getAccessToken();
    if (!token) {
      setFormError('上傳封面至 Google Drive 需要先登入並取得 Google 雲端授權。');
      return;
    }
    setIsUploadingCover(true);
    setCoverUploadMsg('正在上傳封面圖片至 Google Drive...');
    setCoverImgFailed(false);
    setTriedThumbnailFallback(false);
    try {
      const res = await uploadImageToGoogleDrive(file, token);
      setFormState((prev) => ({...prev, coverImageUrl: res.directImageUrl}));
      setCoverUploadMsg('封面圖片已上傳並設為公開檢視。');
    } catch (err: any) {
      setFormError(err?.message || '封面圖片上傳失敗。');
      setCoverUploadMsg(null);
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleUploadAttachmentToDrive = async (file: File) => {
    if (!onUploadAttachmentFile) return;
    setIsUploadingAttachment(true);
    setAttachmentError(null);
    setAttachmentMsg(`正在上傳「${file.name}」至 Google Drive...`);
    try {
      const uploaded = await onUploadAttachmentFile(
        file,
        formatCategories(selectedCategories) || channelLabel,
      );
      const baseName = file.name.replace(/\.[^.]+$/, '').trim();
      setFormState((prev) => ({
        ...prev,
        title: prev.title.trim() || baseName,
        embedUrl: uploaded.webViewLink,
        embedLabel: prev.embedLabel?.trim() || `${baseName}（PDF 電子書）`,
      }));
      setAttachmentMsg('附件已上傳並設為公開檢視。');
    } catch (err: any) {
      setAttachmentError(err?.message || '上傳檔案至 Google Drive 失敗。');
      setAttachmentMsg(null);
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formState.title.trim();
    if (!cleanTitle) {
      setFormError('請輸入文章標題。');
      return;
    }
    setFormError(null);

    let safeSlug = formState.slug.trim() || `post-${Date.now().toString(36)}`;
    if (isNew && existingSlugSet.has(safeSlug)) {
      let suffix = Date.now().toString(36).slice(-4);
      while (existingSlugSet.has(`${safeSlug}-${suffix}`)) {
        suffix = `${suffix}${Math.floor(Math.random() * 10)}`;
      }
      safeSlug = `${safeSlug}-${suffix}`;
    }

    const plainBody = (formState.content || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[#*_`~>\-|[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanSummary =
      formState.summary.trim() ||
      (plainBody ? plainBody.slice(0, 90) : `${cleanTitle}`);

    const payload: JournalPost = {
      ...formState,
      slug: safeSlug,
      title: cleanTitle,
      summary: cleanSummary,
      category: formatCategories(selectedCategories) || '領域會議',
      status:
        formState.isFeatured && formState.status === 'Restricted'
          ? 'Published'
          : formState.status,
      academicYear:
        normalizeAcademicYear(formState.academicYear) ||
        formState.academicYear.trim() ||
        '113 學年度',
    };

    try {
      await onSavePost(payload, isNew);
      onClose();
    } catch (err: any) {
      setFormError(err?.message || '儲存文章失敗，請檢查授權或試算表連線。');
    }
  };

  const coverDriveId = extractGoogleDriveFileId(formState.coverImageUrl);
  const displayCoverUrl =
    triedThumbnailFallback && coverDriveId
      ? getDriveThumbnailFallbackUrl(coverDriveId)
      : normalizeDriveImageUrl(formState.coverImageUrl);

  const hasEbookAttachment = isEmbeddedReaderDocumentUrl(formState.embedUrl);

  return (
    <div
      className="fixed inset-0 z-[55] bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-editor-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[94dvh] bg-[#FBF9F5] border border-stone-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Utility Header Bar */}
        <header className="px-4 sm:px-6 py-3 bg-white border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>返回</span>
            </button>
            <div className="min-w-0">
              <h2
                id="post-editor-modal-title"
                className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate"
              >
                {isNew ? `新增${channelLabel}文章` : `編輯${channelLabel}文章`}
              </h2>
              <p className="text-[11px] text-stone-500 truncate">
                {spreadsheetId
                  ? '儲存後將同步寫入 Google 雲端試算表'
                  : '目前為本機工作階段預覽，儲存後立即更新顯示'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenAudioOrganizer && (
              <button
                type="button"
                disabled={isSaving}
                onClick={onOpenAudioOrganizer}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] rounded-lg hover:bg-[var(--site-primary-soft)] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Mic className="w-3.5 h-3.5 shrink-0" />
                <span>錄音整理</span>
              </button>
            )}

            {!isNew && onDeletePost && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => onDeletePost(formState)}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50/70 border border-rose-200 rounded-lg hover:bg-rose-100/70 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>刪除文章</span>
              </button>
            )}

            <button
              type="submit"
              disabled={isSaving || isUploadingCover || isUploadingAttachment}
              className="min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] rounded-lg hover:bg-[var(--site-primary-hover)] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-colors"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Save className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isSaving
                  ? '儲存中...'
                  : isNew
                    ? '發布文章'
                    : '儲存變更'}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="關閉編輯視窗"
              className="p-2 text-stone-400 hover:text-stone-800 hover:bg-stone-100 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Two-Column Editorial Studio */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {formError && (
            <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Main Writing Canvas (8 cols) */}
            <div className="lg:col-span-8 bg-white border border-stone-200 rounded-2xl p-4 sm:p-7 space-y-4 min-w-0">
              {/* Quiet live metadata kicker */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono-tabular font-medium text-[var(--site-primary)]">
                    {formState.academicYear || '113 學年度'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatCategoryDisplay(formState.category) || '領域會議'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formState.author || defaultAuthorName}</span>
                </div>
                {isNew && !isPersonalSite && (
                  <button
                    type="button"
                    onClick={() => {
                      const baseSlug = XIMEN_SCRATCH_POST.slug;
                      const uniqueSlug = existingSlugSet.has(baseSlug)
                        ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
                        : baseSlug;
                      setFormState({
                        ...createEmptyPost(defaultAuthorName),
                        ...XIMEN_SCRATCH_POST,
                        slug: uniqueSlug,
                      });
                    }}
                    className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap"
                  >
                    帶入「百年西門 Scratch」專題範本
                  </button>
                )}
              </div>

              {/* Editorial Title Input */}
              <div>
                <input
                  type="text"
                  required
                  value={formState.title}
                  onChange={(e) =>
                    setFormState((prev) => ({...prev, title: e.target.value}))
                  }
                  placeholder="輸入文章或會議標題..."
                  aria-label="文章標題"
                  className="w-full font-editorial text-xl sm:text-2xl lg:text-[26px] font-bold text-stone-950 placeholder:text-stone-300 bg-transparent border-0 border-b border-stone-200 focus:border-[var(--site-primary)] pb-2.5 focus:outline-none transition-colors"
                />
              </div>

              {/* Lead Summary Input */}
              <div>
                <input
                  type="text"
                  value={formState.summary}
                  onChange={(e) =>
                    setFormState((prev) => ({...prev, summary: e.target.value}))
                  }
                  placeholder="一句話摘述文章亮點或會議重點（選填，留白將自動由內文摘要）"
                  aria-label="文章摘要"
                  className="w-full px-3.5 py-2 text-sm text-stone-700 placeholder:text-stone-400 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]/30 focus:border-[var(--site-primary)]"
                />
              </div>

              {/* Visual Rich-Text Editor */}
              <RichFormatEditor
                value={formState.content}
                onChange={(newContent) =>
                  setFormState((prev) => ({...prev, content: newContent}))
                }
                accessToken={getAccessToken()}
                siteSlug={siteSlug}
                onSetCoverImage={(coverUrl) =>
                  setFormState((prev) => ({...prev, coverImageUrl: coverUrl}))
                }
              />
            </div>

            {/* Right Publishing & Attachment Sidebar (4 cols) */}
            <aside className="lg:col-span-4 space-y-4 min-w-0">
              {/* 1. Category, Year, Date, Author */}
              <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
                <h3 className="font-editorial text-sm font-bold text-stone-950">
                  分類與基本資料
                </h3>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-stone-700">
                      主題分類（可複選）
                    </label>
                    {onSaveCustomCategories && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsManagingCategories((v) => !v);
                          setEditingCatIndex(null);
                          setEditingCatValue('');
                          setCategoryFeedbackMsg(null);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                      >
                        {isManagingCategories ? (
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

                  {isManagingCategories ? (
                    <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-3 space-y-2.5 mb-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={newCategoryInput}
                          onChange={(e) => setNewCategoryInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAddCategoryPreset();
                            }
                          }}
                          placeholder="輸入新分類名稱..."
                          maxLength={40}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                        />
                        <button
                          type="button"
                          disabled={
                            isSavingCategories || !newCategoryInput.trim()
                          }
                          onClick={() => void handleAddCategoryPreset()}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>新增</span>
                        </button>
                      </div>

                      {availableCategories.length > 0 ? (
                        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                          {availableCategories.map((cat, idx) => {
                            const isEditingRow = editingCatIndex === idx;
                            return (
                              <div
                                key={`${idx}-${cat}`}
                                className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                              >
                                {isEditingRow ? (
                                  <>
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editingCatValue}
                                      onChange={(e) =>
                                        setEditingCatValue(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void handleCommitRenameCategory(idx);
                                        } else if (e.key === 'Escape') {
                                          e.stopPropagation();
                                          setEditingCatIndex(null);
                                        }
                                      }}
                                      maxLength={40}
                                      className="flex-1 min-w-0 px-2 py-1 text-xs border border-[#1E3A8A] rounded focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCommitRenameCategory(idx)
                                      }
                                      className="px-2 py-1 rounded bg-[#1E3A8A] text-white text-[11px] font-semibold shrink-0"
                                    >
                                      套用
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingCatIndex(null)}
                                      className="p-1 text-stone-400 hover:text-stone-700 shrink-0"
                                      aria-label="取消改名"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span className="text-xs font-medium text-stone-800 truncate">
                                      {cat}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={isSavingCategories}
                                        onClick={() => {
                                          setEditingCatIndex(idx);
                                          setEditingCatValue(cat);
                                        }}
                                        title="重新命名"
                                        className="p-1 text-stone-500 hover:text-[#1E3A8A] rounded"
                                        aria-label={`重新命名 ${cat}`}
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isSavingCategories}
                                        onClick={() =>
                                          void handleDeleteCategoryPreset(cat)
                                        }
                                        title="移除此分類選項"
                                        className="p-1 text-stone-400 hover:text-rose-600 rounded"
                                        aria-label={`移除 ${cat}`}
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
                          目前無快速分類選項，可直接於上方新增
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-200/80 text-[11px]">
                        <button
                          type="button"
                          disabled={isSavingCategories}
                          onClick={() => void handleResetDefaultCategories()}
                          className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-900 font-medium"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>恢復系統預設</span>
                        </button>
                        {isSavingCategories ? (
                          <span className="inline-flex items-center gap-1 text-[#1E3A8A]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>同步中...</span>
                          </span>
                        ) : (
                          categoryFeedbackMsg && (
                            <span className="text-emerald-700 font-medium truncate">
                              {categoryFeedbackMsg}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  ) : (
                    availableCategories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {availableCategories.map((cat) => {
                          const active = selectedCategories.includes(cat);
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => toggleCategory(cat)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                  : 'bg-[#F7F4EE] text-stone-700 border-stone-200 hover:border-stone-300'
                              }`}
                            >
                              {active ? (
                                <span className="inline-flex items-center gap-1">
                                  <Check className="w-3 h-3" />
                                  {cat}
                                </span>
                              ) : (
                                `+ ${cat}`
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )
                  )}

                  <input
                    type="text"
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((prev) => ({...prev, category: e.target.value}))
                    }
                    placeholder="多個分類可用逗號分隔"
                    className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      學年度
                    </label>
                    <input
                      type="text"
                      list="post-editor-year-list"
                      value={formState.academicYear}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          academicYear: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                    <datalist id="post-editor-year-list">
                      {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      發布日期
                    </label>
                    <input
                      type="date"
                      value={formState.publishedAt}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          publishedAt: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    撰稿者 / 教師社群
                  </label>
                  <input
                    type="text"
                    value={formState.author}
                    onChange={(e) =>
                      setFormState((prev) => ({...prev, author: e.target.value}))
                    }
                    className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>
              </section>

              {/* 2. Spotlight & Visibility */}
              <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <h3 className="font-editorial text-sm font-bold text-stone-950">
                  公開與精選設定
                </h3>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#F7F4EE] border border-stone-200 text-xs font-semibold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isFeatured}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setFormState((prev) => ({
                        ...prev,
                        isFeatured: checked,
                        status:
                          checked && prev.status === 'Restricted'
                            ? 'Published'
                            : prev.status,
                      }));
                    }}
                    className="w-4 h-4 mt-0.5 rounded border-stone-300 text-[#1E3A8A] accent-[#1E3A8A] shrink-0"
                  />
                  <span className="leading-relaxed">
                    加入「全部精選」（勾選即開放公開免登入觀看，不用鎖住）
                  </span>
                </label>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    發布權限狀態
                  </label>
                  <select
                    value={formState.status}
                    disabled={formState.isFeatured}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        status: e.target.value as PostStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] disabled:bg-stone-100 disabled:text-stone-600"
                  >
                    <option value="Published">Published（公開瀏覽）</option>
                    <option value="Restricted">
                      Restricted（限教師帳號登入觀看）
                    </option>
                    <option value="Draft">Draft（草稿預覽，未公開）</option>
                  </select>
                </div>
              </section>

              {/* 3. PDF / Ebook & Cloud Attachment */}
              <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-editorial text-sm font-bold text-stone-950">
                    PDF 電子書與附件連結
                  </h3>
                  {onPreviewEbook && hasEbookAttachment && (
                    <button
                      type="button"
                      onClick={() => onPreviewEbook(formState)}
                      className="text-xs font-semibold text-[#1E3A8A] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>預覽電子書</span>
                    </button>
                  )}
                </div>

                {onUploadAttachmentFile && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingAttachment(true);
                    }}
                    onDragLeave={() => setIsDraggingAttachment(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingAttachment(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) void handleUploadAttachmentToDrive(f);
                    }}
                    className={`p-3 rounded-xl border-2 border-dashed transition-colors space-y-2 ${
                      isDraggingAttachment
                        ? 'bg-[#EDF2FA] border-[#1E3A8A]'
                        : hasEbookAttachment
                          ? 'bg-emerald-50/50 border-emerald-300'
                          : 'bg-[#F7F4EE] border-stone-300'
                    }`}
                  >
                    <input
                      ref={attachmentFileInputRef}
                      type="file"
                      accept=".pdf,.epub,.md,.markdown,.html,.htm"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUploadAttachmentToDrive(f);
                      }}
                      className="hidden"
                    />
                    <div className="text-[11px] text-stone-600 leading-relaxed">
                      上傳 PDF / EPUB 至 Google Drive，文章會自動支援「電子書翻頁閱讀」。
                    </div>
                    <button
                      type="button"
                      disabled={isUploadingAttachment}
                      onClick={() => attachmentFileInputRef.current?.click()}
                      className="w-full py-2 px-3 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                    >
                      {isUploadingAttachment ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {isUploadingAttachment
                          ? '上傳至 Drive 中...'
                          : hasEbookAttachment
                            ? '更換 PDF / 電子書檔案'
                            : '選擇或拖曳 PDF / EPUB'}
                      </span>
                    </button>
                    {attachmentMsg && (
                      <div className="text-[11px] text-emerald-800 font-medium">
                        {attachmentMsg}
                      </div>
                    )}
                    {attachmentError && (
                      <div className="text-[11px] text-red-700 font-medium">
                        {attachmentError}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-medium text-stone-700">
                      雲端檔案或互動網址
                    </label>
                    {!isPersonalSite && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            embedUrl: './ximen-scratch.html',
                            embedLabel:
                              prev.embedLabel ||
                              '百年西門 Scratch 舞台秀互動學習網',
                          }))
                        }
                        className="text-[11px] font-medium text-[#1E3A8A] hover:underline whitespace-nowrap"
                      >
                        帶入西門 Scratch
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Globe className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={formState.embedUrl || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          embedUrl: e.target.value,
                        }))
                      }
                      placeholder="https://drive.google.com/... 或 .pdf"
                      className="w-full pl-8 pr-3 py-1.5 text-xs font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    附件顯示標題（選填）
                  </label>
                  <input
                    type="text"
                    value={formState.embedLabel || ''}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        embedLabel: e.target.value,
                      }))
                    }
                    placeholder="例如：113 學年度領域共備會議簡報 PDF"
                    className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>
              </section>

              {/* 4. Cover Image & Collapsible Advanced Slug */}
              <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-editorial text-sm font-bold text-stone-950">
                    文章封面與進階設定
                  </h3>
                  <input
                    type="file"
                    ref={coverFileInputRef}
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
                    disabled={isUploadingCover}
                    onClick={() => coverFileInputRef.current?.click()}
                    className="px-2.5 py-1 text-[11px] font-medium text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-md hover:bg-stone-200/70 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3 text-[#1E3A8A]" />
                    <span>{isUploadingCover ? '上傳中...' : '上傳封面'}</span>
                  </button>
                </div>

                {coverUploadMsg && (
                  <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
                    {coverUploadMsg}
                  </div>
                )}

                <div className="flex items-center gap-2.5">
                  {formState.coverImageUrl ? (
                    <div className="w-14 h-10 rounded-lg border border-stone-200 overflow-hidden shrink-0 bg-stone-100">
                      {!coverImgFailed ? (
                        <img
                          key={displayCoverUrl}
                          src={displayCoverUrl}
                          alt="封面預覽"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (handleJournalImageError(e.currentTarget)) {
                              return;
                            }
                            if (coverDriveId && !triedThumbnailFallback) {
                              setTriedThumbnailFallback(true);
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
                    <div className="w-14 h-10 rounded-lg border border-dashed border-stone-300 flex items-center justify-center shrink-0 text-stone-300">
                      <ImageIcon className="w-4 h-4" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 relative flex items-center">
                    <input
                      type="text"
                      value={formState.coverImageUrl || ''}
                      onChange={(e) => {
                        setFormState((prev) => ({
                          ...prev,
                          coverImageUrl: e.target.value,
                        }));
                        setCoverImgFailed(false);
                        setTriedThumbnailFallback(false);
                      }}
                      placeholder="封面圖片網址（支援 Drive 分享連結）"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg pr-7 focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                    />
                    {formState.coverImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormState((prev) => ({...prev, coverImageUrl: ''}));
                          setCoverImgFailed(false);
                          setTriedThumbnailFallback(false);
                        }}
                        className="absolute right-1.5 text-stone-400 hover:text-stone-700 p-0.5"
                        title="清除封面"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {coverImgFailed && coverDriveId && (
                  <div className="p-2.5 bg-[#F7F4EE] border border-stone-200 rounded-lg text-[11px] text-stone-700 space-y-1">
                    <div>封面圖片無法於站內顯示，請確認 Google Drive 已設為「知道連結的任何人均可查看」。</div>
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

                <div className="pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedFields((v) => !v)}
                    className="text-xs font-medium text-stone-500 hover:text-stone-900 inline-flex items-center gap-1"
                  >
                    {showAdvancedFields ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>進階設定（文章網址代號 Slug）</span>
                  </button>

                  {showAdvancedFields && (
                    <div className="mt-2.5 space-y-1">
                      <label className="block text-[11px] font-medium text-stone-600">
                        Slug 代號（留空自動產生）
                      </label>
                      <input
                        type="text"
                        value={formState.slug}
                        onChange={(e) =>
                          setFormState((prev) => ({...prev, slug: e.target.value}))
                        }
                        placeholder="1130320-meeting"
                        className="w-full px-3 py-1.5 text-xs font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                    </div>
                  )}
                </div>
              </section>
            </aside>
          </div>
        </div>
      </form>
    </div>
  );
};
