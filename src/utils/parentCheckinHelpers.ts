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
    /(?:^|[^\d])([1-6])(0[1-9]|1[0-2])\s*(?=班|[)）])/,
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
