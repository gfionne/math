export const PARENT_RELATION_PRESETS = [
  '爸爸',
  '媽媽',
  '阿公',
  '阿嬤',
  '監護人',
] as const;

export const PARENT_GRADES = [1, 2, 3, 4, 5, 6] as const;
export const PARENT_CLASSES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const PARENT_SEATS_DEFAULT = Array.from({length: 30}, (_, i) => i + 1);
export const PARENT_SEATS_EXTENDED = Array.from({length: 36}, (_, i) => i + 1);

export function detectClassFromMeetingText(
  title: string,
  location: string,
  fallbackSiteTitle?: string,
): {grade: number; classNum: number} | null {
  const combined = `${title} ${location} ${fallbackSiteTitle || ''}`;
  const threeDigit = combined.match(
    /(?:^|[^\d])([1-6])(0[1-9]|1[0-2])(?=$|[^\d])/,
  );
  if (threeDigit) {
    return {
      grade: Number(threeDigit[1]),
      classNum: Number(threeDigit[2]),
    };
  }
  const zhMap: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
  };
  const zhMatch = combined.match(
    /([1-6一二三四五六])年\s*([1-9]|10|[一二三四五六七八九十])班/,
  );
  if (zhMatch) {
    const g = zhMap[zhMatch[1]] ?? Number(zhMatch[1]);
    const c = zhMap[zhMatch[2]] ?? Number(zhMatch[2]);
    if (g >= 1 && g <= 6 && c >= 1 && c <= 10) {
      return {grade: g, classNum: c};
    }
  }
  return null;
}

export function formatParentStudentClassSeat(params: {
  grade: number | null;
  classNum: number | null;
  seatNum: number | null;
  extraName?: string;
}): string {
  const {grade, classNum, seatNum, extraName} = params;
  const parts: string[] = [];
  if (grade !== null && classNum !== null) {
    parts.push(`${grade}${String(classNum).padStart(2, '0')} 班`);
  } else if (grade !== null) {
    parts.push(`${grade} 年級`);
  }
  if (seatNum !== null) {
    parts.push(`${seatNum} 號`);
  }
  const cleanExtra = (extraName || '').trim();
  if (cleanExtra) {
    parts.push(cleanExtra);
  }
  return parts.join(' ');
}

export function navigateToStandaloneParentCheckin(options: {
  meetingId?: string;
  siteSlug?: string | null;
  fromAppPreview?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  const nextUrl = new URL(window.location.href);
  nextUrl.search = '';
  nextUrl.hash = '';
  const cleanSlug = options.siteSlug ? options.siteSlug.trim().toLowerCase() : '';
  if (cleanSlug) {
    nextUrl.searchParams.set('site', cleanSlug);
  }
  nextUrl.searchParams.set('checkin', 'parent');
  if (options.meetingId) {
    nextUrl.searchParams.set('meeting', options.meetingId);
  }
  if (options.fromAppPreview) {
    nextUrl.searchParams.set('preview', '1');
  }
  window.history.pushState({}, '', nextUrl.toString());
  window.dispatchEvent(new Event('pesmath:routechange'));
}

export function navigateToStandaloneTeacherProxy(options: {
  meetingId?: string;
  siteSlug?: string | null;
  fromAppPreview?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  const nextUrl = new URL(window.location.href);
  nextUrl.search = '';
  nextUrl.hash = '';
  const cleanSlug = options.siteSlug ? options.siteSlug.trim().toLowerCase() : '';
  if (cleanSlug) {
    nextUrl.searchParams.set('site', cleanSlug);
  }
  nextUrl.searchParams.set('checkin', 'teacher-proxy');
  if (options.meetingId) {
    nextUrl.searchParams.set('meeting', options.meetingId);
  }
  if (options.fromAppPreview) {
    nextUrl.searchParams.set('preview', '1');
  }
  window.history.pushState({}, '', nextUrl.toString());
  window.dispatchEvent(new Event('pesmath:routechange'));
}

export const MAX_STUDENT_ROSTER_SIZE = 60;

export function normalizeStudentRosterList(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of entries) {
    const cleaned = String(raw ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (!cleaned) continue;
    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(cleaned);
    if (result.length >= MAX_STUDENT_ROSTER_SIZE) break;
  }
  return result;
}

export interface ParsedStudentRosterEntry {
  raw: string;
  seatNum: number | null;
  seatLabel: string;
  name: string;
}

export function parseStudentRosterEntry(raw: string): ParsedStudentRosterEntry {
  const cleaned = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const seatMatch = cleaned.match(/^0*(\d{1,2})\s*(?:號|[.、)\]：:])?\s*(.+)$/);
  if (seatMatch) {
    const num = Number(seatMatch[1]);
    const rest = seatMatch[2].trim();
    if (num >= 1 && num <= 99 && rest) {
      return {
        raw: cleaned,
        seatNum: num,
        seatLabel: `${String(num).padStart(2, '0')} 號`,
        name: rest,
      };
    }
  }
  return {
    raw: cleaned,
    seatNum: null,
    seatLabel: '',
    name: cleaned,
  };
}

export function parseStudentRosterTextInput(
  rawText: string,
  options?: {autoNumber?: boolean},
): string[] {
  const text = String(rawText ?? '').trim();
  if (!text) return [];

  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: string[] = [];
  const headerRe = /^(?:座號|編號|號碼|no\.?)(?:\s*[,，\t\s]+(?:姓名|學生姓名|學生))?$/i;

  for (const line of rawLines) {
    if (headerRe.test(line) || line === '姓名' || line === '學生姓名') {
      continue;
    }

    // Support pasted Excel / CSV lines like "1\t王小明" or "01,王小明" or "1,王小明"
    const pairedMatch = line.match(
      /^0*(\d{1,2})\s*(?:號)?\s*[,\t，、]\s*(.+)$/,
    );
    if (pairedMatch) {
      const num = Number(pairedMatch[1]);
      const namePart = pairedMatch[2]
        .split(/[\t,，]/)[0]
        .trim();
      if (num >= 1 && num <= 99 && namePart) {
        items.push(`${String(num).padStart(2, '0')} ${namePart}`);
      }
      continue;
    }

    // Otherwise split multi-name lines by comma / semicolon /頓號
    const tokens = line
      .split(/[,，、;；]+/)
      .map((t) => t.replace(/\t+/g, ' ').trim())
      .filter(Boolean);
    for (const tok of tokens) {
      if (headerRe.test(tok) || tok === '姓名' || tok === '學生姓名') continue;
      const singleNumberMatch = tok.match(
        /^0*(\d{1,2})\s*(?:號|[.、)\]：:]|\s)\s*(.+)$/,
      );
      if (singleNumberMatch) {
        const num = Number(singleNumberMatch[1]);
        const namePart = singleNumberMatch[2].trim();
        if (num >= 1 && num <= 99 && namePart) {
          items.push(`${String(num).padStart(2, '0')} ${namePart}`);
          continue;
        }
      }
      items.push(tok);
    }
  }

  const normalized = normalizeStudentRosterList(items);
  if (options?.autoNumber) {
    const numbered = normalized.map((entry, idx) => {
      const parsed = parseStudentRosterEntry(entry);
      if (parsed.seatNum !== null) {
        return `${String(parsed.seatNum).padStart(2, '0')} ${parsed.name}`;
      }
      return `${String(idx + 1).padStart(2, '0')} ${parsed.name}`;
    });
    return normalizeStudentRosterList(numbered);
  }
  return normalized;
}

export function maskStudentRosterNames(entries: readonly string[]): string[] {
  const maskName = (name: string): string => {
    const chars = Array.from(name.trim());
    if (chars.length <= 1) return name;
    if (chars.length === 2) return `${chars[0]}○`;
    if (chars.length === 3) return `${chars[0]}○${chars[2]}`;
    return `${chars[0]}${'○'.repeat(Math.min(2, chars.length - 2))}${chars[chars.length - 1]}`;
  };
  return normalizeStudentRosterList(
    entries.map((entry) => {
      const parsed = parseStudentRosterEntry(entry);
      const masked = maskName(parsed.name);
      return parsed.seatNum !== null
        ? `${String(parsed.seatNum).padStart(2, '0')} ${masked}`
        : masked;
    }),
  );
}

export function formatStudentRosterCheckinValue(
  rawEntry: string,
  detectedClass: {grade: number; classNum: number} | null,
): string {
  const parsed = parseStudentRosterEntry(rawEntry);
  const alreadyHasClass = /(?:^|[^\d])[1-6](?:0[1-9]|1[0-2])\s*班?|[一二三四五六1-6]年.+班/.test(
    parsed.raw,
  );
  const baseLabel =
    parsed.seatNum !== null
      ? `${parsed.seatNum} 號 ${parsed.name}`
      : parsed.name;
  if (detectedClass && !alreadyHasClass) {
    return `${detectedClass.grade}${String(detectedClass.classNum).padStart(2, '0')} 班 ${baseLabel}`;
  }
  return baseLabel;
}

