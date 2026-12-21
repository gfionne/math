import React from 'react';

interface HighlightedTextProps {
  text: string | null | undefined;
  query?: string | null;
  className?: string;
  markClassName?: string;
}

const DEFAULT_MARK_CLASS =
  'bg-amber-200/95 text-stone-950 font-bold rounded-[3px] px-0.5 box-decoration-clone shadow-[inset_0_-2px_0_rgba(217,119,6,0.45)]';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildHighlightTerms(query?: string | null): string[] {
  const trimmed = (query ?? '').trim();
  if (!trimmed) return [];
  const rawTokens = trimmed
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const seenLower = new Set<string>();
  const uniqueTokens: string[] = [];
  for (const token of rawTokens) {
    const key = token.toLowerCase();
    if (!seenLower.has(key)) {
      seenLower.add(key);
      uniqueTokens.push(token);
    }
  }
  uniqueTokens.sort((a, b) => b.length - a.length);
  return uniqueTokens;
}

export function doesTextMatchQuery(
  text: string | null | undefined,
  query?: string | null,
): boolean {
  if (!text) return false;
  const terms = buildHighlightTerms(query);
  if (terms.length === 0) return false;
  const lower = text.toLowerCase();
  return terms.some((term) => lower.includes(term.toLowerCase()));
}

export function extractMatchSnippet(
  text: string | null | undefined,
  query?: string | null,
  radius = 28,
): string | null {
  if (!text) return null;
  const terms = buildHighlightTerms(query);
  if (terms.length === 0) return null;
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  const lower = normalized.toLowerCase();

  let bestIdx = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx;
    }
  }
  if (bestIdx === -1) return null;

  const start = Math.max(0, bestIdx - radius);
  const end = Math.min(normalized.length, bestIdx + radius + 24);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < normalized.length ? '…' : '';
  return `${prefix}${normalized.slice(start, end).trim()}${suffix}`;
}

export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  query,
  className,
  markClassName = DEFAULT_MARK_CLASS,
}) => {
  if (text == null || text === '') return null;
  const terms = buildHighlightTerms(query);
  if (terms.length === 0) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  const pattern = terms.map(escapeRegExp).join('|');
  const splitRegex = new RegExp(`(${pattern})`, 'gi');
  const exactRegex = new RegExp(`^(?:${pattern})$`, 'i');
  const segments = text.split(splitRegex);

  if (segments.length <= 1 && !exactRegex.test(text)) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  const content = segments.map((segment, idx) => {
    if (!segment) return null;
    if (exactRegex.test(segment)) {
      return (
        <mark key={idx} className={markClassName}>
          {segment}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{segment}</React.Fragment>;
  });

  return className ? <span className={className}>{content}</span> : <>{content}</>;
};
