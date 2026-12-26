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

/**
 * Extracts a canonical "403 班 1 號" label from any student check-in string
 * (e.g. "403 班 01 號 王小明", "4年3班1號", "403 班 1 號") so roster picks,
 * seat-grid selections, and manual entries produce an identical lookup key.
 */
export function extractCanonicalClassSeatLabel(studentText: string): string {
  const cleaned = String(studentText ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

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

  let grade: number | null = null;
  let classNum: number | null = null;

  const threeDigit = cleaned.match(
    /(?:^|[^\d])([1-6])(0[1-9]|1[0-2])(?:\s*班)?(?=$|[^\d])/,
  );
  if (threeDigit) {
    grade = Number(threeDigit[1]);
    classNum = Number(threeDigit[2]);
  } else {
    const zhMatch = cleaned.match(
      /([1-6一二三四五六])\s*年\s*([1-9]|10|[一二三四五六七八九十])\s*班/,
    );
    if (zhMatch) {
      grade = zhMap[zhMatch[1]] ?? Number(zhMatch[1]);
      classNum = zhMap[zhMatch[2]] ?? Number(zhMatch[2]);
    }
  }

  const seatMatch = cleaned.match(/(?:^|[\s班])0*(\d{1,2})\s*號/);
  if (!seatMatch) return '';
  const seatNum = Number(seatMatch[1]);
  if (!Number.isFinite(seatNum) || seatNum < 1 || seatNum > 99) return '';

  if (grade !== null && classNum !== null) {
    return `${grade}${String(classNum).padStart(2, '0')} 班 ${seatNum} 號`;
  }
  return `${seatNum} 號`;
}

function sha256HexFallback(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ];
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  const bitLen = bytes.length * 8;
  const totalLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(totalLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return H.map((val) => val.toString(16).padStart(8, '0')).join('');
}

/**
 * Produces an irreversible SHA-256 hex digest scoped to a meetingId and normalized
 * student identifier so public status flags never leak plaintext student names.
 */
export async function hashStudentCheckinKey(
  meetingId: string,
  studentText: string,
): Promise<string> {
  const cleanMeetingId = meetingId.trim();
  const cleanStudent = String(studentText ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleanMeetingId || !cleanStudent) return '';

  const payload = `${cleanMeetingId}::${cleanStudent}`;
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    globalThis.crypto.subtle
  ) {
    try {
      const encoded = new TextEncoder().encode(payload);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256HexFallback(payload);
    }
  }
  return sha256HexFallback(payload);
}

