import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  ClipboardCheck,
  FolderOpen,
  Loader2,
  MonitorPlay,
  Presentation,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import {
  askAiGuideAssistant,
  GuideConversationTurnInput,
  GuideSearchMode,
} from '../services/aiGuideService';
import {
  extractGuideHighlightTerms,
  GuideCatalogEntry,
  GuideEntryKind,
  GuideTargetRef,
} from '../utils/aiGuideCatalog';
import {AiRobotAvatarIcon} from './AiRobotAvatarIcon';

interface AiGuideMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  searchMode?: GuideSearchMode;
  matchedKeywords?: string[];
  highlightTerms?: string[];
  recommendations?: Array<{
    entry: GuideCatalogEntry;
    reason: string;
  }>;
  followUpPrompts?: string[];
  errorText?: string;
}

const HIGHLIGHT_MARK_CLASS =
  'px-1 py-[1px] mx-[0.5px] rounded-[4px] font-black text-[1.04em] tracking-[0.01em] bg-[var(--site-primary-soft-strong)] text-[var(--site-primary-text)] ring-1 ring-inset ring-[var(--site-primary-border)] underline decoration-[var(--site-primary)] decoration-2 underline-offset-[3px]';

function escapeHighlightRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const HighlightedGuideText: React.FC<{
  text: string;
  terms?: string[];
}> = ({text, terms}) => {
  if (!text || !terms || terms.length === 0) {
    return <>{text}</>;
  }
  const cleanTerms = [...terms]
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
  if (cleanTerms.length === 0) {
    return <>{text}</>;
  }
  const termSet = new Set(cleanTerms.map((t) => t.toLowerCase()));
  const pattern = cleanTerms.map(escapeHighlightRegExp).join('|');
  const splitRegex = new RegExp(`(${pattern})`, 'gi');
  const parts = text.split(splitRegex);

  return (
    <>
      {parts.map((part, idx) =>
        part && termSet.has(part.toLowerCase()) ? (
          <mark key={`${idx}-${part}`} className={HIGHLIGHT_MARK_CLASS}>
            {part}
          </mark>
        ) : (
          <React.Fragment key={`${idx}-${part}`}>{part}</React.Fragment>
        ),
      )}
    </>
  );
};

interface AiGuideCompanionModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteTitle: string;
  entries: GuideCatalogEntry[];
  onNavigateTarget: (
    target: GuideTargetRef,
    secondaryAction?: 'deck' | 'ebook',
  ) => void;
}

const STARTER_PROMPTS: string[] = [
  '想找三年級數學教學內容',
  '中年級適合哪些教案與活動',
  '想找角度與量角器教學資源',
  '面積單元教案或測驗題',
  '素養導向與評量相關資源',
  '跨領域 STEAM 與互動專題',
];

function renderKindIcon(kind: GuideEntryKind): React.ReactNode {
  switch (kind) {
    case 'resource':
      return <BookOpen className="w-3.5 h-3.5 shrink-0" />;
    case 'assessment':
      return <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'interactive':
      return <MonitorPlay className="w-3.5 h-3.5 shrink-0" />;
    case 'deck':
      return <Presentation className="w-3.5 h-3.5 shrink-0" />;
    case 'classboard':
      return <FolderOpen className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <BookOpen className="w-3.5 h-3.5 shrink-0" />;
  }
}

export const AiGuideCompanionModal: React.FC<AiGuideCompanionModalProps> = ({
  isOpen,
  onClose,
  siteTitle,
  entries,
  onNavigateTarget,
}) => {
  const [messages, setMessages] = useState<AiGuideMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const entriesById = useMemo(
    () => new Map(entries.map((entry) => [entry.id, entry])),
    [entries],
  );

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsLoading(false);
    }
  }, [isOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
  }, [messages, isLoading]);

  const handleResetChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setMessages([]);
    setInputValue('');
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, []);

  const submitQuery = useCallback(
    async (rawQuery: string) => {
      const cleanQuery = rawQuery.trim();
      if (!cleanQuery || isLoading) return;

      const userMsgId = `u-${Date.now()}`;
      const historyPayload: GuideConversationTurnInput[] = messages
        .filter((m) => !m.errorText && m.text.trim())
        .slice(-6)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      setMessages((prev) => [
        ...prev,
        {id: userMsgId, role: 'user', text: cleanQuery},
      ]);
      setInputValue('');
      setIsLoading(true);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 30000);

      try {
        const result = await askAiGuideAssistant({
          query: cleanQuery,
          siteTitle,
          history: historyPayload,
          entries,
          signal: controller.signal,
        });

        const resolvedRecs = result.recommendations
          .map((rec) => {
            const matched = entriesById.get(rec.id);
            if (!matched) return null;
            return {entry: matched, reason: rec.reason};
          })
          .filter(
            (item): item is {entry: GuideCatalogEntry; reason: string} =>
              item !== null,
          );

        const highlightTerms = extractGuideHighlightTerms(
          cleanQuery,
          result.matchedKeywords,
          historyPayload,
        );
        const displayKeywords = (
          result.matchedKeywords.length > 0
            ? result.matchedKeywords
            : highlightTerms
        ).slice(0, 6);

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.reply,
            searchMode: result.searchMode,
            matchedKeywords: displayKeywords,
            highlightTerms,
            recommendations: resolvedRecs,
            followUpPrompts: result.followUpPrompts,
          },
        ]);
      } catch (err: unknown) {
        if ((err as {name?: string})?.name === 'AbortError') {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              text: '',
              errorText: '連線等候時間較長，請點擊下方重新輸入或再試一次。',
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              text: '',
              errorText:
                err instanceof Error
                  ? err.message
                  : '目前無法連線至 AI 導覽服務，請稍後再試。',
            },
          ]);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [entries, entriesById, isLoading, messages, siteTitle],
  );

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-guide-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[65] bg-stone-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{borderRadius: 'var(--site-panel-radius, 18px)'}}
        className="w-full sm:max-w-2xl lg:max-w-3xl h-[88dvh] sm:h-[82dvh] sm:max-h-[760px] bg-[var(--site-bg)] text-[var(--site-ink)] border border-[var(--site-border)] shadow-2xl flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl"
      >
        {/* Modal Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 bg-[var(--site-surface)] border-b border-[var(--site-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[var(--site-primary)] text-[var(--site-primary-contrast)] flex items-center justify-center shrink-0">
              <AiRobotAvatarIcon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="ai-guide-modal-title"
                className="font-editorial text-base sm:text-lg font-bold text-[var(--site-ink)] truncate"
              >
                AI 教學導覽夥伴
              </h2>
              <p className="text-xs text-[var(--site-ink-muted)] truncate">
                輸入年級、單元或教學需求，直接帶您前往站內教材與題庫
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                title="重新開始對話"
                className="px-2.5 py-1.5 text-xs font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface-alt)] hover:text-[var(--site-ink)] border border-[var(--site-border)] rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">新對話</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉 AI 教學導覽夥伴"
              className="p-2 rounded-lg text-[var(--site-ink-muted)] hover:text-[var(--site-ink)] hover:bg-[var(--site-surface-alt)] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Conversation Area */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5 overscroll-contain">
          {messages.length === 0 ? (
            <div className="space-y-5 py-2">
              <div className="bg-[var(--site-surface)] border border-[var(--site-border)] rounded-xl p-4 sm:p-5 space-y-2">
                <p className="text-sm sm:text-base font-medium text-[var(--site-ink)] leading-relaxed">
                  您好！我是站內的 AI 教學導覽夥伴。無論想找特定年級、角度或面積等單元教案、素養評量還是 STEAM 互動專題，都可以直接問我，我會立刻整理直達卡片給您。
                </p>
                <p className="text-xs text-[var(--site-ink-muted)]">
                  可搜尋站內公開教學內容 · 共 {entries.length} 筆資源索引（支援線上與靜態網頁模式）
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[var(--site-ink-secondary)]">
                  快速提問範例
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void submitQuery(prompt)}
                      className="text-left px-3.5 py-2.5 rounded-lg bg-[var(--site-surface)] hover:bg-[var(--site-primary-soft)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] text-xs sm:text-sm font-medium text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">{prompt}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`space-y-3 ${
                  msg.role === 'user' ? 'flex justify-end' : ''
                }`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[85%] sm:max-w-[75%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[var(--site-primary)] text-[var(--site-primary-contrast)] text-sm font-medium leading-relaxed shadow-xs">
                    {msg.text}
                  </div>
                ) : msg.errorText ? (
                  <div
                    role="alert"
                    className="bg-red-50/90 border border-red-200 text-red-900 rounded-xl p-3.5 flex items-start gap-2.5 text-xs sm:text-sm"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{msg.errorText}</span>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="bg-[var(--site-surface)] border border-[var(--site-border)] rounded-xl p-4 space-y-2">
                      {msg.searchMode && (
                        <div className="text-[11px] text-[var(--site-ink-muted)] font-medium">
                          {msg.searchMode === 'static-curriculum'
                            ? '靜態課綱智慧檢索 · 離線／靜態網頁直接查找'
                            : 'Gemini 語意導覽 · 即時分析推薦'}
                        </div>
                      )}
                      <p className="text-sm text-[var(--site-ink)] leading-[1.75]">
                        <HighlightedGuideText
                          text={msg.text}
                          terms={msg.highlightTerms}
                        />
                      </p>
                      {msg.matchedKeywords && msg.matchedKeywords.length > 0 && (
                        <div className="pt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-xs text-[var(--site-ink-secondary)]">
                          <span className="font-semibold text-[var(--site-ink-muted)] shrink-0">
                            命中關鍵字：
                          </span>
                          {msg.matchedKeywords.map((kw, kwIdx) => (
                            <React.Fragment key={kw}>
                              {kwIdx > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="text-[var(--site-ink-muted)]"
                                >
                                  ·
                                </span>
                              )}
                              <mark className={HIGHLIGHT_MARK_CLASS}>{kw}</mark>
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                    </div>

                    {msg.recommendations && msg.recommendations.length > 0 && (
                      <div className="grid grid-cols-1 gap-2.5">
                        {msg.recommendations.map(({entry, reason}) => (
                          <div
                            key={`${msg.id}-${entry.id}`}
                            onClick={() => onNavigateTarget(entry.target)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onNavigateTarget(entry.target);
                              }
                            }}
                            className="group cursor-pointer bg-[var(--site-surface)] hover:bg-[var(--site-surface-alt)] border border-[var(--site-border)] hover:border-[var(--site-primary)] rounded-xl p-3.5 sm:p-4 transition-all space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs text-[var(--site-ink-muted)] min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <span className="text-[var(--site-primary-text)] inline-flex items-center gap-1 font-semibold shrink-0">
                                  {renderKindIcon(entry.kind)}
                                  <span>{entry.kindLabel}</span>
                                </span>
                                {entry.gradeBand && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">
                                      <HighlightedGuideText
                                        text={entry.gradeBand}
                                        terms={msg.highlightTerms}
                                      />
                                    </span>
                                  </>
                                )}
                                {entry.category && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate hidden sm:inline">
                                      <HighlightedGuideText
                                        text={entry.category}
                                        terms={msg.highlightTerms}
                                      />
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="font-editorial text-sm sm:text-base font-bold text-[var(--site-ink)] group-hover:text-[var(--site-primary-text)] leading-snug transition-colors">
                              <HighlightedGuideText
                                text={entry.title}
                                terms={msg.highlightTerms}
                              />
                            </div>

                            <p className="text-xs sm:text-[13px] text-[var(--site-ink-secondary)] leading-relaxed">
                              <HighlightedGuideText
                                text={reason}
                                terms={msg.highlightTerms}
                              />
                            </p>

                            <div className="pt-1.5 border-t border-[var(--site-divider)] flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] text-[var(--site-ink-muted)] truncate max-w-[55%]">
                                <HighlightedGuideText
                                  text={entry.tags || entry.summary}
                                  terms={msg.highlightTerms}
                                />
                              </span>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {entry.target.kind === 'post' &&
                                  entry.target.hasDeck && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onNavigateTarget(entry.target, 'deck');
                                      }}
                                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white bg-[#3E6B5C] hover:bg-[#2F574A] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                    >
                                      <Presentation className="w-3 h-3 shrink-0" />
                                      <span>簡報演講</span>
                                    </button>
                                  )}
                                {entry.target.kind === 'post' &&
                                  entry.target.hasEbook && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onNavigateTarget(entry.target, 'ebook');
                                      }}
                                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[var(--site-ink-secondary)] bg-[var(--site-surface-alt)] hover:text-[var(--site-primary-text)] border border-[var(--site-border)] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                    >
                                      <BookOpen className="w-3 h-3 shrink-0" />
                                      <span>電子書</span>
                                    </button>
                                  )}
                                {entry.target.kind === 'resource' &&
                                  entry.target.hasPublicDeck && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onNavigateTarget(entry.target, 'deck');
                                      }}
                                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white bg-[#3E6B5C] hover:bg-[#2F574A] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                    >
                                      <Presentation className="w-3 h-3 shrink-0" />
                                      <span>簡報演講</span>
                                    </button>
                                  )}
                                <span className="px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--site-primary-soft)] text-[var(--site-primary-text)] border border-[var(--site-primary-border)] group-hover:bg-[var(--site-primary)] group-hover:text-[var(--site-primary-contrast)] inline-flex items-center gap-1 transition-colors whitespace-nowrap">
                                  <span>{entry.actionLabel}</span>
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {msg.followUpPrompts.map((followUp) => (
                          <button
                            key={followUp}
                            type="button"
                            disabled={isLoading}
                            onClick={() => void submitQuery(followUp)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--site-surface)] hover:bg-[var(--site-primary-soft)] border border-[var(--site-border)] hover:border-[var(--site-primary-border)] text-[var(--site-ink-secondary)] hover:text-[var(--site-primary-text)] transition-colors disabled:opacity-50 whitespace-nowrap"
                          >
                            {followUp}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {isLoading && (
            <div className="bg-[var(--site-surface)] border border-[var(--site-border)] rounded-xl p-4 inline-flex items-center gap-2.5 text-xs sm:text-sm text-[var(--site-ink-secondary)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--site-primary-text)] shrink-0" />
              <span>AI 夥伴正在比對站內教案、電子書與評量題庫...</span>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Sticky Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuery(inputValue);
          }}
          className="shrink-0 px-4 sm:px-6 py-3 bg-[var(--site-surface)] border-t border-[var(--site-border)] flex items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            maxLength={300}
            placeholder="輸入想找的年級、單元或關鍵字（例如：三年級面積、素養評量、STEAM）"
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[var(--site-bg)] border border-[var(--site-border)] focus:border-[var(--site-primary)] focus:outline-none text-sm text-[var(--site-ink)] placeholder:text-[var(--site-ink-muted)]"
          />
          <button
            type="submit"
            disabled={!inputValue.trim() || isLoading}
            className="px-4 py-2.5 rounded-xl bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] text-[var(--site-primary-contrast)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Send className="w-4 h-4 shrink-0" />
            )}
            <span>搜尋</span>
          </button>
        </form>
      </div>
    </div>
  );
};
