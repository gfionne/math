import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Bold,
  Eraser,
  Highlighter,
  Italic,
  Palette,
  Strikethrough,
  Underline,
} from 'lucide-react';
import {
  rgbOrHexToHex,
  sanitizeRichInlineHtml,
  stripRichInlineText,
} from '../utils/richInlineText';

const TEXT_COLOR_SWATCHES: ReadonlyArray<{name: string; hex: string}> = [
  {name: '預設色', hex: ''},
  {name: '深灰黑', hex: '#1C1917'},
  {name: '學院藍', hex: '#1E3A8A'},
  {name: '晴空藍', hex: '#0284C7'},
  {name: '森林綠', hex: '#14532D'},
  {name: '暖琥珀', hex: '#B45309'},
  {name: '赤陶紅', hex: '#B91C1C'},
  {name: '紫羅蘭', hex: '#6D28D9'},
  {name: '純白', hex: '#FFFFFF'},
];

const HIGHLIGHT_SWATCHES: ReadonlyArray<{name: string; hex: string}> = [
  {name: '無底色', hex: ''},
  {name: '螢光黃', hex: '#FEF08A'},
  {name: '粉嫩橘', hex: '#FED7AA'},
  {name: '薄荷綠', hex: '#BBF7D0'},
  {name: '天空藍', hex: '#BAE6FD'},
  {name: '薰衣草', hex: '#DDD6FE'},
  {name: '玫瑰粉', hex: '#FECDD3'},
  {name: '學院深藍', hex: '#1E3A8A'},
  {name: '暖石灰', hex: '#E7E5E4'},
];

interface InlineRichTextInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  baseTextColor?: string;
  surfaceBgColor?: string;
  ariaLabel?: string;
}

export const InlineRichTextInput: React.FC<InlineRichTextInputProps> = ({
  id,
  value,
  onChange,
  placeholder,
  multiline = false,
  maxLength = 4000,
  baseTextColor,
  surfaceBgColor,
  ariaLabel,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedRef = useRef<string>(value);
  const [activePopover, setActivePopover] = useState<'color' | 'highlight' | null>(
    null,
  );
  const [customTextColor, setCustomTextColor] = useState('#1E3A8A');
  const [customBgColor, setCustomBgColor] = useState('#FEF08A');
  const [activeMarks, setActiveMarks] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
  });

  const isEmpty = stripRichInlineText(value).trim() === '';

  const saveSelection = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const refreshActiveMarks = useCallback(() => {
    try {
      setActiveMarks({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strike: document.queryCommandState('strikeThrough'),
      });
    } catch {
      // Ignore queryCommandState errors in unsupported contexts
    }
  }, []);

  const restoreSelection = useCallback((): Selection | null => {
    const el = editorRef.current;
    if (!el) return null;
    try {
      el.focus({preventScroll: true});
    } catch {
      el.focus();
    }
    const sel = window.getSelection();
    if (!sel) return null;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else if (sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    return sel;
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      const el = editorRef.current;
      if (!el) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
        refreshActiveMarks();
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [refreshActiveMarks]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitizedIncoming = sanitizeRichInlineHtml(value, multiline);
    if (value !== lastEmittedRef.current || el.innerHTML !== sanitizedIncoming) {
      if (document.activeElement !== el || value !== lastEmittedRef.current) {
        el.innerHTML = sanitizedIncoming;
        lastEmittedRef.current = value;
      }
    }
  }, [value, multiline]);

  const emitNormalizedHtml = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    let normalized = sanitizeRichInlineHtml(el.innerHTML, multiline);
    if (normalized.length > maxLength) {
      normalized = sanitizeRichInlineHtml(
        stripRichInlineText(normalized).slice(0, maxLength),
        multiline,
      );
      el.innerHTML = normalized;
    }
    lastEmittedRef.current = normalized;
    onChange(normalized);
  }, [multiline, maxLength, onChange]);

  const runCommand = useCallback(
    (command: string, commandValue?: string) => {
      restoreSelection();
      try {
        document.execCommand('styleWithCSS', false, 'false');
      } catch {
        // Ignore if unsupported
      }
      document.execCommand(command, false, commandValue);
      saveSelection();
      refreshActiveMarks();
      emitNormalizedHtml();
    },
    [restoreSelection, saveSelection, refreshActiveMarks, emitNormalizedHtml],
  );

  const applyInlineStyleToSelection = useCallback(
    (kind: 'color' | 'backgroundColor', hex: string) => {
      const el = editorRef.current;
      if (!el) return;
      const sel = restoreSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const cleanHex = rgbOrHexToHex(hex);

      if (kind === 'color') {
        if (!cleanHex) {
          // Clear text color on selection via transparent / inherit cleanup
          if (!range.collapsed) {
            const frag = range.extractContents();
            const clearColor = (root: ParentNode) => {
              root.querySelectorAll('span, font').forEach((node) => {
                const h = node as HTMLElement;
                h.style.color = '';
                h.removeAttribute('color');
              });
            };
            clearColor(frag);
            const marker = document.createElement('span');
            marker.appendChild(frag);
            range.insertNode(marker);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(marker);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          } else {
            document.execCommand('foreColor', false, 'inherit');
          }
        } else {
          try {
            document.execCommand('styleWithCSS', false, 'true');
          } catch {
            // Ignore
          }
          document.execCommand('foreColor', false, cleanHex);
        }
      } else {
        try {
          document.execCommand('styleWithCSS', false, 'true');
        } catch {
          // Ignore
        }
        if (!cleanHex) {
          if (!range.collapsed) {
            const frag = range.extractContents();
            frag.querySelectorAll('span, mark').forEach((node) => {
              const h = node as HTMLElement;
              h.style.backgroundColor = '';
            });
            const wrapper = document.createElement('span');
            wrapper.appendChild(frag);
            range.insertNode(wrapper);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(wrapper);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          } else {
            document.execCommand('hiliteColor', false, 'transparent');
          }
        } else {
          const ok = document.execCommand('hiliteColor', false, cleanHex);
          if (!ok) {
            document.execCommand('backColor', false, cleanHex);
          }
        }
      }

      saveSelection();
      emitNormalizedHtml();
    },
    [restoreSelection, saveSelection, emitNormalizedHtml],
  );

  const handleClearFormatting = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = restoreSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed) {
      // Clear all inline formatting in this field if nothing is selected
      const plain = stripRichInlineText(el.innerHTML);
      el.textContent = plain;
    } else {
      const selectedPlain = range.toString();
      range.deleteContents();
      const textNode = document.createTextNode(selectedPlain);
      range.insertNode(textNode);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(textNode);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    saveSelection();
    refreshActiveMarks();
    emitNormalizedHtml();
  }, [restoreSelection, saveSelection, refreshActiveMarks, emitNormalizedHtml]);

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rawText = e.clipboardData.getData('text/plain');
    const text = multiline ? rawText : rawText.replace(/\r?\n+/g, ' ');
    document.execCommand('insertText', false, text);
    saveSelection();
    emitNormalizedHtml();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!multiline && e.key === 'Enter') {
      e.preventDefault();
    }
  };

  return (
    <div className="rounded-lg border border-stone-300 bg-white overflow-visible focus-within:ring-2 focus-within:ring-[var(--site-primary)]">
      {/* Compact Per-Character Rich Text Toolbar */}
      <div className="px-2 py-1.5 bg-[#F7F4EE] border-b border-stone-200 rounded-t-lg flex flex-wrap items-center gap-1">
        <button
          type="button"
          title="粗體（選取文字後點擊）"
          onMouseDown={(e) => {
            e.preventDefault();
            runCommand('bold');
          }}
          className={`px-2 py-1 rounded text-xs inline-flex items-center gap-1 transition-colors ${
            activeMarks.bold
              ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] font-bold'
              : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
          }`}
        >
          <Bold className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">粗體</span>
        </button>

        <button
          type="button"
          title="斜體"
          onMouseDown={(e) => {
            e.preventDefault();
            runCommand('italic');
          }}
          className={`p-1.5 rounded text-xs transition-colors ${
            activeMarks.italic
              ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)]'
              : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
          }`}
        >
          <Italic className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          title="底線"
          onMouseDown={(e) => {
            e.preventDefault();
            runCommand('underline');
          }}
          className={`p-1.5 rounded text-xs transition-colors ${
            activeMarks.underline
              ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)]'
              : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
          }`}
        >
          <Underline className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          title="刪除線"
          onMouseDown={(e) => {
            e.preventDefault();
            runCommand('strikeThrough');
          }}
          className={`p-1.5 rounded text-xs transition-colors ${
            activeMarks.strike
              ? 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)]'
              : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
          }`}
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-stone-300 mx-0.5" aria-hidden="true" />

        {/* Per-character Text Color */}
        <div className="relative">
          <button
            type="button"
            title="選取文字改顏色"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
              setActivePopover((prev) => (prev === 'color' ? null : 'color'));
            }}
            className={`px-2 py-1 rounded text-xs inline-flex items-center gap-1 border transition-colors ${
              activePopover === 'color'
                ? 'bg-[var(--site-primary-soft)] text-[var(--site-primary)] border-[var(--site-primary-border)] font-semibold'
                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>字色</span>
          </button>

          {activePopover === 'color' && (
            <div className="absolute left-0 top-full mt-1 z-30 w-60 p-2.5 bg-white border border-stone-200 rounded-xl shadow-lg space-y-2">
              <div className="text-[11px] font-medium text-stone-600">
                套用至目前反白選取的文字顏色
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TEXT_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.name}
                    type="button"
                    title={sw.name}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyInlineStyleToSelection('color', sw.hex);
                      if (sw.hex) setCustomTextColor(sw.hex);
                      setActivePopover(null);
                    }}
                    className="px-2 py-1 text-[11px] rounded-md border border-stone-200 bg-white hover:bg-stone-50 inline-flex items-center gap-1 text-stone-700"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-stone-300 shrink-0"
                      style={{
                        backgroundColor: sw.hex || 'transparent',
                        backgroundImage: sw.hex
                          ? undefined
                          : 'linear-gradient(135deg, transparent 44%, #dc2626 45%, #dc2626 55%, transparent 56%)',
                      }}
                    />
                    <span>{sw.name}</span>
                  </button>
                ))}
              </div>
              <div className="pt-1.5 border-t border-stone-100 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer">
                  <input
                    type="color"
                    value={customTextColor}
                    onMouseDown={() => saveSelection()}
                    onChange={(e) => {
                      setCustomTextColor(e.target.value);
                      applyInlineStyleToSelection('color', e.target.value);
                    }}
                    className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer"
                  />
                  <span>自訂字色</span>
                </label>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setActivePopover(null);
                  }}
                  className="text-[11px] text-stone-500 hover:text-stone-800"
                >
                  完成
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Per-character Highlight / Background Color */}
        <div className="relative">
          <button
            type="button"
            title="選取文字加底色"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
              setActivePopover((prev) =>
                prev === 'highlight' ? null : 'highlight',
              );
            }}
            className={`px-2 py-1 rounded text-xs inline-flex items-center gap-1 border transition-colors ${
              activePopover === 'highlight'
                ? 'bg-[var(--site-primary-soft)] text-[var(--site-primary)] border-[var(--site-primary-border)] font-semibold'
                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
            }`}
          >
            <Highlighter className="w-3.5 h-3.5" />
            <span>底色</span>
          </button>

          {activePopover === 'highlight' && (
            <div className="absolute left-0 top-full mt-1 z-30 w-60 p-2.5 bg-white border border-stone-200 rounded-xl shadow-lg space-y-2">
              <div className="text-[11px] font-medium text-stone-600">
                套用至目前反白選取的文字底色
              </div>
              <div className="flex flex-wrap gap-1.5">
                {HIGHLIGHT_SWATCHES.map((sw) => (
                  <button
                    key={sw.name}
                    type="button"
                    title={sw.name}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyInlineStyleToSelection('backgroundColor', sw.hex);
                      if (sw.hex) setCustomBgColor(sw.hex);
                      setActivePopover(null);
                    }}
                    className="px-2 py-1 text-[11px] rounded-md border border-stone-200 bg-white hover:bg-stone-50 inline-flex items-center gap-1 text-stone-700"
                  >
                    <span
                      className="w-3 h-3 rounded border border-stone-300 shrink-0"
                      style={{
                        backgroundColor: sw.hex || 'transparent',
                        backgroundImage: sw.hex
                          ? undefined
                          : 'linear-gradient(135deg, transparent 44%, #dc2626 45%, #dc2626 55%, transparent 56%)',
                      }}
                    />
                    <span>{sw.name}</span>
                  </button>
                ))}
              </div>
              <div className="pt-1.5 border-t border-stone-100 flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer">
                  <input
                    type="color"
                    value={customBgColor}
                    onMouseDown={() => saveSelection()}
                    onChange={(e) => {
                      setCustomBgColor(e.target.value);
                      applyInlineStyleToSelection(
                        'backgroundColor',
                        e.target.value,
                      );
                    }}
                    className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer"
                  />
                  <span>自訂底色</span>
                </label>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setActivePopover(null);
                  }}
                  className="text-[11px] text-stone-500 hover:text-stone-800"
                >
                  完成
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          title="清除選取文字（或整欄）樣式"
          onMouseDown={(e) => {
            e.preventDefault();
            handleClearFormatting();
          }}
          className="ml-auto px-2 py-1 rounded text-xs inline-flex items-center gap-1 bg-white text-stone-600 border border-stone-200 hover:bg-stone-100"
        >
          <Eraser className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">清除樣式</span>
        </button>
      </div>

      {/* Editable Content Surface */}
      <div className="relative">
        {isEmpty && placeholder && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3.5 top-2 text-base sm:text-sm text-stone-400 truncate"
          >
            {placeholder}
          </div>
        )}
        <div
          id={id}
          ref={editorRef}
          role="textbox"
          aria-label={ariaLabel}
          aria-multiline={multiline}
          contentEditable
          suppressContentEditableWarning
          onInput={() => {
            saveSelection();
            refreshActiveMarks();
            emitNormalizedHtml();
          }}
          onMouseUp={() => {
            saveSelection();
            refreshActiveMarks();
          }}
          onTouchEnd={() => {
            saveSelection();
            refreshActiveMarks();
          }}
          onKeyUp={() => {
            saveSelection();
            refreshActiveMarks();
          }}
          onBlur={() => {
            saveSelection();
            emitNormalizedHtml();
          }}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          style={{
            color: baseTextColor || '#1C1917',
            backgroundColor: surfaceBgColor || '#FFFFFF',
          }}
          className={`w-full px-3.5 py-2 text-base sm:text-sm rounded-b-lg focus:outline-none break-words leading-relaxed ${
            multiline ? 'min-h-[68px]' : 'min-h-[40px]'
          }`}
        />
      </div>
    </div>
  );
};
