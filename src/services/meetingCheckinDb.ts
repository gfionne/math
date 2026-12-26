import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {auth, db, getAccessToken} from './googleAuth';
import {deleteDriveFile} from './driveUpload';
import {
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType,
} from './firestoreSync';
import {
  extractCanonicalClassSeatLabel,
  hashStudentCheckinKey,
  normalizeStudentRosterList,
} from '../utils/parentCheckinHelpers';

const MEETINGS_COLLECTION = 'meetings';
const MEETING_ANNOUNCEMENTS_COLLECTION = 'meetingAnnouncements';
const MEETING_ROSTERS_COLLECTION = 'meetingRosters';
const TEACHER_ROSTER_PRESETS_COLLECTION = 'teacherRosterPresets';
const DEFAULT_TEACHER_ROSTER_PRESET_ID = 'default';
const MAX_TEACHER_ROSTER_SIZE = 100;
const PARENT_MEETINGS_COLLECTION = 'parentMeetings';
const CHECKINS_COLLECTION = 'meetingCheckins';
const PARENT_CHECKINS_COLLECTION = 'parentCheckins';
const PARENT_CHECKIN_FLAGS_COLLECTION = 'parentCheckinFlags';
const MAX_ANNOUNCE_BEFORE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeAnnounceBeforeDays(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  const rounded = Math.round(raw);
  return Math.max(0, Math.min(MAX_ANNOUNCE_BEFORE_DAYS, rounded));
}

export interface PresetTeacherEntry {
  raw: string;
  name: string;
  roleOrNote: string;
  email: string;
}

const ROSTER_EMAIL_OR_WILDCARD_RE = /^(?:\*|[^\s@]+)@[^\s@]+\.[^\s@]+$/i;

export function isWildcardPresetTeacherEntry(entry: PresetTeacherEntry): boolean {
  return entry.email.startsWith('*@');
}

export function formatPresetTeacherEntry(
  name: string,
  email?: string,
  roleOrNote?: string,
): string {
  const cleanPart = (v: string | undefined) =>
    String(v ?? '')
      .replace(/[｜|\r\n\t]+/g, ' ')
      .trim();
  const cleanName = cleanPart(name);
  const cleanRole = cleanPart(roleOrNote);
  const cleanEmail = cleanPart(email).toLowerCase();
  if (!cleanName && !cleanEmail) return '';

  const parts = [cleanName, cleanRole, cleanEmail].filter(Boolean);
  let joined = parts.join('｜');
  if (joined.length > 80 && cleanEmail && cleanName) {
    joined = `${cleanName}｜${cleanEmail}`;
  }
  return joined.slice(0, 80);
}

export function parsePresetTeacherEntry(rawValue: string): PresetTeacherEntry {
  const cleaned = String(rawValue ?? '')
    .trim()
    .slice(0, 80);
  if (!cleaned) {
    return {raw: '', name: '', roleOrNote: '', email: ''};
  }
  const tokens = cleaned
    .split(/[｜|]/)
    .map((t) => t.trim())
    .filter(Boolean);

  let email = '';
  const nonEmailTokens: string[] = [];
  for (const token of tokens) {
    if (!email && ROSTER_EMAIL_OR_WILDCARD_RE.test(token)) {
      email = token.toLowerCase();
    } else {
      nonEmailTokens.push(token);
    }
  }

  if (nonEmailTokens.length > 0) {
    return {
      raw: cleaned,
      name: nonEmailTokens[0],
      roleOrNote: nonEmailTokens.slice(1).join(' · '),
      email,
    };
  }

  if (email) {
    const domain = email.slice(2);
    const derivedName = email.startsWith('*@')
      ? domain === 'hmes.tp.edu.tw'
        ? '全體西門教師'
        : `全體 @${domain} 教師`
      : email.split('@')[0] || email;
    return {
      raw: cleaned,
      name: derivedName,
      roleOrNote: email.startsWith('*@') ? '全網域授權' : '',
      email,
    };
  }

  return {raw: cleaned, name: cleaned, roleOrNote: '', email: ''};
}

export function normalizePresetTeachersList(
  entries: readonly string[],
): string[] {
  const seenKeys = new Set<string>();
  const result: string[] = [];
  for (const item of entries) {
    const trimmed = String(item ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 80);
    if (!trimmed) continue;
    const parsed = parsePresetTeacherEntry(trimmed);
    if (!parsed.name && !parsed.email) continue;
    const key = parsed.email
      ? `email:${parsed.email}`
      : `name:${parsed.name.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    result.push(trimmed);
    if (result.length >= MAX_TEACHER_ROSTER_SIZE) break;
  }
  return result;
}

export function parseTeacherRosterTextInput(rawText: string): string[] {
  const tokens = String(rawText ?? '').split(/[\r\n,，、;；]+/);
  return normalizePresetTeachersList(tokens);
}

export function isUserAssignedToMeetingRoster(
  rosterEntries: readonly string[],
  user: {email?: string | null; displayName?: string | null} | null | undefined,
): boolean {
  if (!user || !rosterEntries || rosterEntries.length === 0) {
    return false;
  }
  const userEmail = (user.email ?? '').trim().toLowerCase();
  const normalizeName = (v: string) =>
    v.replace(/\s+/g, ' ').trim().toLowerCase();
  const userNameNorm = normalizeName(user.displayName ?? '');

  for (const raw of rosterEntries) {
    const entry = parsePresetTeacherEntry(raw);
    if (!entry.name && !entry.email) continue;

    if (entry.email) {
      if (entry.email.startsWith('*@')) {
        const domainSuffix = entry.email.slice(1);
        if (userEmail && userEmail.endsWith(domainSuffix)) {
          return true;
        }
      } else if (userEmail && userEmail === entry.email) {
        return true;
      }
      continue;
    }

    if (userNameNorm && normalizeName(entry.name) === userNameNorm) {
      return true;
    }
  }
  return false;
}

export function matchRosterTeacherWithCheckin(
  entry: PresetTeacherEntry,
  checkins: readonly MeetingCheckin[],
): MeetingCheckin | undefined {
  if (isWildcardPresetTeacherEntry(entry)) return undefined;
  if (entry.email) {
    const byEmail = checkins.find(
      (c) => c.userEmail.trim().toLowerCase() === entry.email,
    );
    if (byEmail) return byEmail;
  }
  const target = entry.name.trim().toLowerCase();
  if (!target) return undefined;
  return checkins.find((c) => c.userName.trim().toLowerCase() === target);
}

export interface MeetingTenantScope {
  siteSlug?: string | null;
  siteOwnerUid?: string | null;
}

function resolveMeetingPath(
  baseCollection: string,
  siteSlug?: string | null,
): string {
  const cleanSlug = siteSlug ? siteSlug.trim().toLowerCase() : '';
  return cleanSlug ? `teacherSites/${cleanSlug}/${baseCollection}` : baseCollection;
}

export type MeetingAudience = 'teacher' | 'parent';

export type TeacherAttendanceStatus =
  | '出席'
  | '公假'
  | '事假'
  | '病假'
  | '其他請假';

export const TEACHER_ATTENDANCE_STATUS_OPTIONS: readonly TeacherAttendanceStatus[] = [
  '出席',
  '公假',
  '事假',
  '病假',
  '其他請假',
];

export const TEACHER_LEAVE_STATUS_OPTIONS: readonly Exclude<
  TeacherAttendanceStatus,
  '出席'
>[] = ['公假', '事假', '病假', '其他請假'];

export function normalizeTeacherAttendanceStatus(
  raw: unknown,
): TeacherAttendanceStatus {
  if (
    raw === '出席' ||
    raw === '公假' ||
    raw === '事假' ||
    raw === '病假' ||
    raw === '其他請假'
  ) {
    return raw;
  }
  return '出席';
}

export function isTeacherOnLeaveStatus(
  status: TeacherAttendanceStatus,
): boolean {
  return status !== '出席';
}

export interface MeetingSession {
  id: string;
  title: string;
  meetingDate: string;
  academicYear: string;
  location: string;
  agendaSummary: string;
  meetUrl: string;
  linkedPostSlug: string;
  audience: MeetingAudience;
  isOpen: boolean;
  allowLeaveReport: boolean;
  announceBeforeDays: number;
  checkinStartAtMs: number | null;
  checkinEndAtMs: number | null;
  studentRoster?: string[];
  createdByName: string;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MeetingAnnouncement {
  meetingId: string;
  title: string;
  meetingDate: string;
  academicYear: string;
  location: string;
  isOpen: boolean;
  announceBeforeDays: number;
  checkinStartAtMs: number | null;
  checkinEndAtMs: number | null;
  updatedAtMs: number;
}

export interface MeetingAnnouncementWindowState {
  isAnnounced: boolean;
  phase: 'open' | 'upcoming' | 'hidden';
  announceStartMs: number | null;
  openStartMs: number | null;
}

export function getMeetingAnnouncementWindowState(
  item: {
    isOpen: boolean;
    announceBeforeDays?: number | null;
    checkinStartAtMs: number | null;
    checkinEndAtMs: number | null;
  },
  nowMs = Date.now(),
): MeetingAnnouncementWindowState {
  if (!item.isOpen) {
    return {
      isAnnounced: false,
      phase: 'hidden',
      announceStartMs: null,
      openStartMs: item.checkinStartAtMs,
    };
  }
  if (item.checkinEndAtMs !== null && nowMs > item.checkinEndAtMs) {
    return {
      isAnnounced: false,
      phase: 'hidden',
      announceStartMs: null,
      openStartMs: item.checkinStartAtMs,
    };
  }
  if (item.checkinStartAtMs === null || nowMs >= item.checkinStartAtMs) {
    return {
      isAnnounced: true,
      phase: 'open',
      announceStartMs: null,
      openStartMs: item.checkinStartAtMs,
    };
  }
  const days = normalizeAnnounceBeforeDays(item.announceBeforeDays ?? 0);
  const announceStartMs = item.checkinStartAtMs - days * DAY_MS;
  if (days > 0 && nowMs >= announceStartMs) {
    return {
      isAnnounced: true,
      phase: 'upcoming',
      announceStartMs,
      openStartMs: item.checkinStartAtMs,
    };
  }
  return {
    isAnnounced: false,
    phase: 'hidden',
    announceStartMs,
    openStartMs: item.checkinStartAtMs,
  };
}

export type SignatureStorageType = 'firestore' | 'drive' | 'sheet';

export interface MeetingCheckin {
  id: string;
  meetingId: string;
  meetingTitle: string;
  userUid: string;
  userName: string;
  userEmail: string;
  attendanceStatus: TeacherAttendanceStatus;
  leaveNote: string;
  roleOrNote: string;
  signatureDataUrl: string;
  signatureStorageType?: SignatureStorageType;
  signatureDriveFileId?: string;
  signatureSheetId?: string;
  signatureSheetTab?: string;
  signatureArchivedAtMs?: number | null;
  checkedInAtMs: number;
  updatedAtMs: number;
}

export interface ParentCheckin {
  id: string;
  meetingId: string;
  meetingTitle: string;
  studentClassAndSeat: string;
  parentName: string;
  relationshipOrNote: string;
  signatureDataUrl: string;
  signatureStorageType?: SignatureStorageType;
  signatureDriveFileId?: string;
  signatureSheetId?: string;
  signatureSheetTab?: string;
  signatureArchivedAtMs?: number | null;
  checkedInAtMs: number;
  updatedAtMs: number;
}

export interface ParentCheckinFlagSummary {
  byStudentHash: Record<string, number>;
  bySeatHash: Record<string, number>;
}

const SIGNATURE_DATA_URL_REGEX =
  /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const DRIVE_SIGNATURE_URL_REGEX =
  /^https:\/\/(lh3\.googleusercontent\.com\/d\/|drive\.google\.com\/uc\?(export=view&)?id=)[A-Za-z0-9_-]{10,120}$/;
const SHEET_SIGNATURE_REF_REGEX =
  /^sheet:\/\/[A-Za-z0-9_-]{15,120}\/[^/\s]{1,200}\/[A-Za-z0-9_-]{4,120}$/;

export function isValidInlineSignatureDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 22 &&
    value.length <= 200000 &&
    SIGNATURE_DATA_URL_REGEX.test(value)
  );
}

export function isValidExternalSignatureRef(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 16 &&
    value.length <= 500 &&
    (DRIVE_SIGNATURE_URL_REGEX.test(value) ||
      SHEET_SIGNATURE_REF_REGEX.test(value))
  );
}

export function isValidSignatureDataUrl(value: unknown): value is string {
  return (
    isValidInlineSignatureDataUrl(value) || isValidExternalSignatureRef(value)
  );
}

export function isSignaturePendingOffload(value: unknown): value is string {
  return isValidInlineSignatureDataUrl(value);
}

export function estimateSignatureSizeBytes(value: unknown): number {
  if (typeof value !== 'string' || !value) return 0;
  return value.length;
}

export function extractDriveFileIdFromSignatureUrl(url: string): string | null {
  if (!url) return null;
  const lh3Match = url.match(
    /^https:\/\/lh3\.googleusercontent\.com\/d\/([A-Za-z0-9_-]{10,120})/,
  );
  if (lh3Match?.[1]) return lh3Match[1];
  const ucMatch = url.match(
    /^https:\/\/drive\.google\.com\/uc\?(?:export=view&)?id=([A-Za-z0-9_-]{10,120})/,
  );
  if (ucMatch?.[1]) return ucMatch[1];
  return null;
}

function resolveSignatureStorageTypeFromDoc(
  rawType: unknown,
  signatureUrl: string,
): SignatureStorageType {
  if (rawType === 'drive' || rawType === 'sheet' || rawType === 'firestore') {
    return rawType;
  }
  if (signatureUrl.startsWith('sheet://')) return 'sheet';
  if (signatureUrl.startsWith('https://')) return 'drive';
  return 'firestore';
}

export interface CreateMeetingSessionInput {
  title: string;
  meetingDate: string;
  academicYear: string;
  location: string;
  agendaSummary: string;
  meetUrl: string;
  linkedPostSlug: string;
  audience?: MeetingAudience;
  isOpen: boolean;
  allowLeaveReport?: boolean;
  announceBeforeDays?: number;
  checkinStartAtMs?: number | null;
  checkinEndAtMs?: number | null;
  presetTeachers?: string[];
  studentRoster?: string[];
}

export type MeetingWindowStatus = 'open' | 'not-started' | 'ended' | 'closed';

export interface MeetingWindowState {
  status: MeetingWindowStatus;
  badgeLabel: string;
  detailText: string;
}

function formatScheduleDateTime(ms: number): string {
  return new Date(ms).toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function getMeetingCheckinWindowState(
  meeting: MeetingSession,
  nowMs = Date.now(),
): MeetingWindowState {
  const signerLabel =
    meeting.audience === 'parent' ? '家長親自手寫簽名' : '校內教師親自手寫簽名';

  if (!meeting.isOpen) {
    return {
      status: 'closed',
      badgeLabel: '已關閉簽到',
      detailText: '管理教師目前已手動關閉此場次簽到。',
    };
  }
  if (meeting.checkinStartAtMs !== null && nowMs < meeting.checkinStartAtMs) {
    return {
      status: 'not-started',
      badgeLabel: '尚未到開放時間',
      detailText: `將於 ${formatScheduleDateTime(meeting.checkinStartAtMs)} 開放${signerLabel}。`,
    };
  }
  if (meeting.checkinEndAtMs !== null && nowMs > meeting.checkinEndAtMs) {
    return {
      status: 'ended',
      badgeLabel: '簽名時間已截止',
      detailText: `本場次已於 ${formatScheduleDateTime(meeting.checkinEndAtMs)} 截止簽名。`,
    };
  }
  if (meeting.checkinEndAtMs !== null) {
    return {
      status: 'open',
      badgeLabel: '開放簽名中',
      detailText: `開放手寫簽名至 ${formatScheduleDateTime(meeting.checkinEndAtMs)} 止。`,
    };
  }
  return {
    status: 'open',
    badgeLabel: '開放簽名中',
    detailText: `目前開放${signerLabel}。`,
  };
}

export interface MeetingTimeWindowLike {
  isOpen: boolean;
  checkinStartAtMs: number | null;
  checkinEndAtMs: number | null;
  meetingDate?: string;
}

export interface MeetingCountdownInfo {
  remainingMs: number;
  isUrgent: boolean;
  urgencyLevel: 'critical' | 'warning' | 'normal';
  formattedText: string;
}

export const CRITICAL_URGENCY_MS = 15 * 60 * 1000;
export const WARNING_URGENCY_MS = 2 * 60 * 60 * 1000;
export const UPCOMING_SOON_MS = 24 * 60 * 60 * 1000;

export function getMeetingCheckinCountdown(
  meeting: MeetingTimeWindowLike,
  nowMs = Date.now(),
): MeetingCountdownInfo | null {
  if (!meeting.isOpen || meeting.checkinEndAtMs === null) {
    return null;
  }
  if (meeting.checkinStartAtMs !== null && nowMs < meeting.checkinStartAtMs) {
    return null;
  }
  const remainingMs = meeting.checkinEndAtMs - nowMs;
  if (remainingMs <= 0) {
    return null;
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const urgencyLevel: 'critical' | 'warning' | 'normal' =
    remainingMs < CRITICAL_URGENCY_MS
      ? 'critical'
      : remainingMs < WARNING_URGENCY_MS
        ? 'warning'
        : 'normal';
  const isUrgent = urgencyLevel === 'critical';

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad2 = (n: number) => String(n).padStart(2, '0');

  let formattedText: string;
  if (days > 0) {
    formattedText = `剩餘 ${days} 天 ${hours} 小時 ${pad2(minutes)} 分`;
  } else if (hours > 0) {
    formattedText = `剩餘 ${hours} 小時 ${pad2(minutes)} 分 ${pad2(seconds)} 秒`;
  } else {
    formattedText = `剩餘 ${pad2(minutes)} 分 ${pad2(seconds)} 秒`;
  }

  return {
    remainingMs,
    isUrgent,
    urgencyLevel,
    formattedText,
  };
}

export type MeetingUrgencyTier =
  | 'critical'
  | 'warning'
  | 'normal'
  | 'upcoming-soon'
  | 'upcoming-far'
  | 'done'
  | 'closed';

export interface MeetingUrgencyInfo {
  tier: MeetingUrgencyTier;
  rank: number;
  kickerLabel: string;
  shortLabel: string;
  countdown: MeetingCountdownInfo | null;
  startsInText: string | null;
}

const formatWaitDuration = (waitMs: number): string => {
  const totalMinutes = Math.max(1, Math.ceil(waitMs / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return `${days} 天 ${hours} 小時後開放`;
  }
  if (hours > 0) {
    return `${hours} 小時 ${String(minutes).padStart(2, '0')} 分後開放`;
  }
  return `${totalMinutes} 分鐘後開放`;
};

export function getMeetingNotificationUrgency(
  item: MeetingTimeWindowLike,
  options?: { isCheckedIn?: boolean; nowMs?: number },
): MeetingUrgencyInfo {
  const nowMs = options?.nowMs ?? Date.now();

  if (!item.isOpen) {
    return {
      tier: 'closed',
      rank: 6,
      kickerLabel: '已關閉簽到',
      shortLabel: '已關閉',
      countdown: null,
      startsInText: null,
    };
  }

  if (item.checkinEndAtMs !== null && nowMs > item.checkinEndAtMs) {
    return {
      tier: 'closed',
      rank: 6,
      kickerLabel: '簽名時間已截止',
      shortLabel: '已截止',
      countdown: null,
      startsInText: null,
    };
  }

  if (item.checkinStartAtMs !== null && nowMs < item.checkinStartAtMs) {
    const waitMs = item.checkinStartAtMs - nowMs;
    const startsInText = formatWaitDuration(waitMs);
    if (waitMs <= UPCOMING_SOON_MS) {
      return {
        tier: 'upcoming-soon',
        rank: 3,
        kickerLabel: '即將開放簽名',
        shortLabel: '24 小時內開放',
        countdown: null,
        startsInText,
      };
    }
    return {
      tier: 'upcoming-far',
      rank: 4,
      kickerLabel: '近期會議預告',
      shortLabel: '開會預告',
      countdown: null,
      startsInText,
    };
  }

  const countdown = getMeetingCheckinCountdown(item, nowMs);
  if (options?.isCheckedIn) {
    return {
      tier: 'done',
      rank: 5,
      kickerLabel: '已完成簽到',
      shortLabel: '已簽到',
      countdown,
      startsInText: null,
    };
  }

  if (countdown?.urgencyLevel === 'critical') {
    return {
      tier: 'critical',
      rank: 0,
      kickerLabel: '緊急 · 15 分鐘內截止',
      shortLabel: '緊急截止',
      countdown,
      startsInText: null,
    };
  }

  if (countdown?.urgencyLevel === 'warning') {
    return {
      tier: 'warning',
      rank: 1,
      kickerLabel: '提醒 · 2 小時內截止',
      shortLabel: '盡速簽名',
      countdown,
      startsInText: null,
    };
  }

  return {
    tier: 'normal',
    rank: 2,
    kickerLabel: '開放簽名中',
    shortLabel: '開放簽到',
    countdown,
    startsInText: null,
  };
}

export function compareMeetingsByUrgency(
  a: MeetingTimeWindowLike,
  b: MeetingTimeWindowLike,
  options?: { isACheckedIn?: boolean; isBCheckedIn?: boolean; nowMs?: number },
): number {
  const nowMs = options?.nowMs ?? Date.now();
  const ua = getMeetingNotificationUrgency(a, {
    isCheckedIn: options?.isACheckedIn,
    nowMs,
  });
  const ub = getMeetingNotificationUrgency(b, {
    isCheckedIn: options?.isBCheckedIn,
    nowMs,
  });
  if (ua.rank !== ub.rank) {
    return ua.rank - ub.rank;
  }
  if (
    ua.tier === 'critical' ||
    ua.tier === 'warning' ||
    ua.tier === 'normal' ||
    ua.tier === 'done'
  ) {
    const aEnd = a.checkinEndAtMs ?? Number.MAX_SAFE_INTEGER;
    const bEnd = b.checkinEndAtMs ?? Number.MAX_SAFE_INTEGER;
    if (aEnd !== bEnd) return aEnd - bEnd;
  }
  if (ua.tier === 'upcoming-soon' || ua.tier === 'upcoming-far') {
    const aStart = a.checkinStartAtMs ?? Number.MAX_SAFE_INTEGER;
    const bStart = b.checkinStartAtMs ?? Number.MAX_SAFE_INTEGER;
    if (aStart !== bStart) return aStart - bStart;
  }
  return (b.meetingDate || '').localeCompare(a.meetingDate || '');
}

export interface UnauthedMeetingNotice {
  meeting: MeetingSession;
  status: 'open' | 'urgent' | 'upcoming';
  badgeLabel: string;
  detailText: string;
  isUpcomingNotStarted: boolean;
  scheduledStartMs: number | null;
}

export function getUnauthedMeetingNotice(
  meetings: MeetingSession[],
  nowMs = Date.now(),
): UnauthedMeetingNotice | null {
  const teacherMeetings = meetings.filter(
    (m) => m.isOpen && m.audience !== 'parent',
  );
  if (teacherMeetings.length === 0) return null;

  // 1. Look for currently open sessions first
  const openSessions = teacherMeetings.filter(
    (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
  );
  if (openSessions.length > 0) {
    const target = openSessions[0];
    const countdown = getMeetingCheckinCountdown(target, nowMs);
    const isUrgent = Boolean(countdown?.isUrgent);

    let detailText = '';
    if (countdown) {
      detailText = isUrgent
        ? `簽到即將截止（剩餘 ${countdown.formattedText}），請盡速登入完成簽名`
        : `開放手寫簽名中（剩餘 ${countdown.formattedText}）`;
    } else if (target.checkinEndAtMs !== null) {
      detailText = `開放手寫簽名至 ${formatScheduleDateTime(target.checkinEndAtMs)} 止`;
    } else {
      detailText = '現正開放校內教師手寫親筆簽名';
    }

    return {
      meeting: target,
      status: isUrgent ? 'urgent' : 'open',
      badgeLabel: isUrgent ? '最後倒數 · 即將截止' : '會議簽到開放中',
      detailText,
      isUpcomingNotStarted: false,
      scheduledStartMs: null,
    };
  }

  // 2. Look for upcoming sessions starting within 36 hours (e.g. tomorrow / 前一天開放導覽列告知)
  const ADVANCE_NOTICE_WINDOW_MS = 36 * 60 * 60 * 1000;
  for (const target of teacherMeetings) {
    const windowState = getMeetingCheckinWindowState(target, nowMs);
    if (windowState.status === 'not-started') {
      let startMs = target.checkinStartAtMs;
      if (startMs === null) {
        const parsed = new Date(target.meetingDate.replace(/-/g, '/')).getTime();
        if (Number.isFinite(parsed) && parsed > nowMs) {
          startMs = parsed;
        }
      }

      if (
        startMs !== null &&
        startMs > nowMs &&
        startMs - nowMs <= ADVANCE_NOTICE_WINDOW_MS
      ) {
        const targetDate = new Date(startMs);
        const nowDate = new Date(nowMs);
        const isTomorrow =
          targetDate.getDate() !== nowDate.getDate() &&
          targetDate.getTime() > nowDate.getTime();

        const timeStr = formatScheduleDateTime(startMs);

        return {
          meeting: target,
          status: 'upcoming',
          badgeLabel: isTomorrow ? '明日會議簽到預告' : '即將開放簽到預告',
          detailText: `將於 ${timeStr} 開放線上手寫簽到（目前尚未開放簽名）`,
          isUpcomingNotStarted: true,
          scheduledStartMs: startMs,
        };
      }
    }
  }

  return null;
}

function truncateChars(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return trimmed.slice(0, maxLength);
}

function toTimestampMs(raw: unknown): number {
  if (raw instanceof Timestamp) {
    return raw.toMillis();
  }
  if (
    raw &&
    typeof raw === 'object' &&
    'toMillis' in raw &&
    typeof (raw as {toMillis: () => number}).toMillis === 'function'
  ) {
    return (raw as {toMillis: () => number}).toMillis();
  }
  return Date.now();
}

function toOptionalTimestampMs(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Timestamp) {
    return raw.toMillis();
  }
  if (
    raw &&
    typeof raw === 'object' &&
    'toMillis' in raw &&
    typeof (raw as {toMillis: () => number}).toMillis === 'function'
  ) {
    return (raw as {toMillis: () => number}).toMillis();
  }
  return null;
}

function formatFriendlyMeetingError(err: unknown, fallback: string): Error {
  if (isFirestoreQuotaError(err)) {
    return new Error(
      'Firestore_QUOTA_EXCEEDED: 雲端資料庫今日免費讀取或寫入額度已達上限（將於明日自動重設）。',
    );
  }
  if (err instanceof Error) return err;
  return new Error(fallback);
}

function generateMeetingId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `mtg_${Date.now()}_${rand}`;
}

function generateParentCheckinId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `par_${Date.now()}_${rand}`;
}

function mapDocToMeetingSession(
  id: string,
  d: Record<string, unknown>,
): MeetingSession {
  const rawAudience = d.audience === 'parent' ? 'parent' : 'teacher';
  const rawStudentRoster = Array.isArray(d.studentRoster)
    ? normalizeStudentRosterList(
        d.studentRoster.filter((item): item is string => typeof item === 'string'),
      )
    : [];
  return {
    id,
    title: String(d.title ?? ''),
    meetingDate: String(d.meetingDate ?? ''),
    academicYear: String(d.academicYear ?? ''),
    location: String(d.location ?? ''),
    agendaSummary: String(d.agendaSummary ?? ''),
    meetUrl: String(d.meetUrl ?? ''),
    linkedPostSlug: String(d.linkedPostSlug ?? ''),
    audience: rawAudience,
    isOpen: Boolean(d.isOpen),
    allowLeaveReport: d.allowLeaveReport === false ? false : true,
    announceBeforeDays: normalizeAnnounceBeforeDays(d.announceBeforeDays),
    checkinStartAtMs: toOptionalTimestampMs(d.checkinStartAt),
    checkinEndAtMs: toOptionalTimestampMs(d.checkinEndAt),
    studentRoster: rawStudentRoster.length > 0 ? rawStudentRoster : undefined,
    createdByName: String(d.createdByName ?? '領域召集教師'),
    createdByUid: String(d.createdByUid ?? ''),
    createdAtMs: toTimestampMs(d.createdAt),
    updatedAtMs: toTimestampMs(d.updatedAt),
  };
}

function mapDocToMeetingAnnouncement(
  id: string,
  d: Record<string, unknown>,
): MeetingAnnouncement {
  return {
    meetingId: String(d.meetingId ?? id).trim() || id,
    title: String(d.title ?? ''),
    meetingDate: String(d.meetingDate ?? ''),
    academicYear: String(d.academicYear ?? ''),
    location: String(d.location ?? ''),
    isOpen: Boolean(d.isOpen),
    announceBeforeDays: normalizeAnnounceBeforeDays(d.announceBeforeDays),
    checkinStartAtMs: toOptionalTimestampMs(d.checkinStartAt),
    checkinEndAtMs: toOptionalTimestampMs(d.checkinEndAt),
    updatedAtMs: toTimestampMs(d.updatedAt),
  };
}

function sortMeetingSessions(items: MeetingSession[]): MeetingSession[] {
  const nowMs = Date.now();
  const rank = (m: MeetingSession) => {
    const s = getMeetingCheckinWindowState(m, nowMs).status;
    if (s === 'open') return 0;
    if (s === 'not-started') return 1;
    return 2;
  };
  return [...items].sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    return (
      b.meetingDate.localeCompare(a.meetingDate) || b.createdAtMs - a.createdAtMs
    );
  });
}

export function buildDirectCheckinUrl(
  audience: 'parent' | 'teacher' | 'teacher-proxy',
  meetingId: string,
  siteSlug?: string | null,
): string {
  const cleanSlug = siteSlug ? siteSlug.trim().toLowerCase() : '';
  if (typeof window === 'undefined') {
    return cleanSlug
      ? `?site=${encodeURIComponent(cleanSlug)}&checkin=${audience}&meeting=${meetingId}`
      : `?checkin=${audience}&meeting=${meetingId}`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (cleanSlug) {
    url.searchParams.set('site', cleanSlug);
  }
  url.searchParams.set('checkin', audience);
  url.searchParams.set('meeting', meetingId);
  return url.toString();
}

export function subscribeMeetings(
  onUpdate: (sessions: MeetingSession[]) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  if (!auth.currentUser) {
    onUpdate([]);
    return () => {};
  }

  const meetingsPath = resolveMeetingPath(MEETINGS_COLLECTION, scope?.siteSlug);
  const q = query(
    collection(db, meetingsPath),
    orderBy('createdAt', 'desc'),
    limit(100),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      // Strictly exclude any legacy audience=='parent' documents so teachers never see parent sessions
      const items = snapshot.docs
        .map((snap) =>
          mapDocToMeetingSession(
            snap.id,
            snap.data() as Record<string, unknown>,
          ),
        )
        .filter((m) => m.audience !== 'parent');
      onUpdate(sortMeetingSessions(items));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, meetingsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取社群會議場次失敗。'),
        );
      }
    },
  );
}

/**
 * Public PII-free subscription to homepage meeting time announcements (works regardless of login state).
 * Only reads open meetingAnnouncements docs containing schedule metadata (zero agenda, Meet URL, or roster PII).
 */
export function subscribeMeetingAnnouncements(
  onUpdate: (announcements: MeetingAnnouncement[]) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  const announcementsPath = resolveMeetingPath(
    MEETING_ANNOUNCEMENTS_COLLECTION,
    scope?.siteSlug,
  );
  const q = query(
    collection(db, announcementsPath),
    where('isOpen', '==', true),
    limit(50),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        mapDocToMeetingAnnouncement(
          snap.id,
          snap.data() as Record<string, unknown>,
        ),
      );
      items.sort(
        (a, b) =>
          b.meetingDate.localeCompare(a.meetingDate) || b.updatedAtMs - a.updatedAtMs,
      );
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, announcementsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取首頁會議公告失敗。'),
        );
      }
    },
  );
}

export async function syncMeetingAnnouncementFromSession(
  session: Pick<
    MeetingSession,
    | 'id'
    | 'title'
    | 'meetingDate'
    | 'academicYear'
    | 'location'
    | 'audience'
    | 'isOpen'
    | 'announceBeforeDays'
    | 'checkinStartAtMs'
    | 'checkinEndAtMs'
  >,
  scope?: MeetingTenantScope,
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || session.audience === 'parent') return;
  const safeMeetingId = session.id.trim().slice(0, 90);
  if (!safeMeetingId) return;

  const announcementsPath = resolveMeetingPath(
    MEETING_ANNOUNCEMENTS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${announcementsPath}/${safeMeetingId}`;
  const announcementRef = doc(db, announcementsPath, safeMeetingId);
  const startMs =
    typeof session.checkinStartAtMs === 'number' &&
    Number.isFinite(session.checkinStartAtMs)
      ? session.checkinStartAtMs
      : null;
  const endMs =
    typeof session.checkinEndAtMs === 'number' &&
    Number.isFinite(session.checkinEndAtMs)
      ? session.checkinEndAtMs
      : null;

  try {
    const existingSnap = await getDoc(announcementRef);
    const commonFields = {
      title: truncateChars(session.title, 160) || '教師社群會議',
      meetingDate: truncateChars(session.meetingDate, 40) || '2026-01-01',
      academicYear: truncateChars(session.academicYear || '114 學年度', 40),
      location: truncateChars(session.location, 160),
      isOpen: Boolean(session.isOpen),
      announceBeforeDays: normalizeAnnounceBeforeDays(session.announceBeforeDays),
      checkinStartAt: startMs !== null ? Timestamp.fromMillis(startMs) : null,
      checkinEndAt: endMs !== null ? Timestamp.fromMillis(endMs) : null,
      updatedByUid: currentUser.uid.slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(announcementRef, commonFields);
    } else {
      const payload: Record<string, unknown> = {
        meetingId: safeMeetingId,
        ...commonFields,
      };
      if (scope?.siteSlug && scope?.siteOwnerUid) {
        payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
      }
      await setDoc(announcementRef, payload);
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(wrapped, '同步首頁會議公告失敗。');
    }
  }
}

export function subscribeMeetingRosters(
  onUpdate: (rostersByMeetingId: Record<string, string[]>) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  if (!auth.currentUser) {
    onUpdate({});
    return () => {};
  }

  const rostersPath = resolveMeetingPath(
    MEETING_ROSTERS_COLLECTION,
    scope?.siteSlug,
  );
  const q = query(collection(db, rostersPath), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, string[]> = {};
      for (const snap of snapshot.docs) {
        const d = snap.data() as Record<string, unknown>;
        const meetingId = String(d.meetingId ?? snap.id).trim();
        const rawList = Array.isArray(d.teachers)
          ? d.teachers.filter((item): item is string => typeof item === 'string')
          : [];
        if (meetingId) {
          map[meetingId] = normalizePresetTeachersList(rawList);
        }
      }
      onUpdate(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, rostersPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取會議預設與會教師名單失敗。'),
        );
      }
    },
  );
}

export async function saveMeetingRoster(
  meetingId: string,
  teachers: readonly string[],
  scope?: MeetingTenantScope,
): Promise<string[]> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }
  const safeMeetingId = meetingId.trim().slice(0, 90);
  if (!safeMeetingId) {
    throw new Error('找不到對應的教師會議場次。');
  }

  const cleanTeachers = normalizePresetTeachersList(teachers);
  const rostersPath = resolveMeetingPath(
    MEETING_ROSTERS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${rostersPath}/${safeMeetingId}`;
  const rosterRef = doc(db, rostersPath, safeMeetingId);

  try {
    const existingSnap = await getDoc(rosterRef);
    if (existingSnap.exists()) {
      await updateDoc(rosterRef, {
        teachers: cleanTeachers,
        updatedByUid: currentUser.uid.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        meetingId: safeMeetingId,
        teachers: cleanTeachers,
        updatedByUid: currentUser.uid.slice(0, 128),
        updatedAt: serverTimestamp(),
      };
      if (scope?.siteSlug && scope?.siteOwnerUid) {
        payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
      }
      await setDoc(rosterRef, payload);
    }
    return cleanTeachers;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '儲存本場次與會教師名單失敗，請確認具備管理權限。',
      );
    }
  }
}

export async function getDefaultTeacherRosterPreset(
  scope?: MeetingTenantScope,
): Promise<string[]> {
  if (!auth.currentUser) {
    return [];
  }
  const presetsPath = resolveMeetingPath(
    TEACHER_ROSTER_PRESETS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${presetsPath}/${DEFAULT_TEACHER_ROSTER_PRESET_ID}`;
  try {
    const snap = await getDoc(
      doc(db, presetsPath, DEFAULT_TEACHER_ROSTER_PRESET_ID),
    );
    if (!snap.exists()) return [];
    const d = snap.data() as Record<string, unknown>;
    const rawList = Array.isArray(d.teachers)
      ? d.teachers.filter((item): item is string => typeof item === 'string')
      : [];
    return normalizePresetTeachersList(rawList);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.GET, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '讀取常用教師名單範本失敗。',
      );
    }
  }
}

export async function saveDefaultTeacherRosterPreset(
  teachers: readonly string[],
  scope?: MeetingTenantScope,
): Promise<string[]> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }
  const cleanTeachers = normalizePresetTeachersList(teachers);
  const presetsPath = resolveMeetingPath(
    TEACHER_ROSTER_PRESETS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${presetsPath}/${DEFAULT_TEACHER_ROSTER_PRESET_ID}`;
  const presetRef = doc(db, presetsPath, DEFAULT_TEACHER_ROSTER_PRESET_ID);

  try {
    const existingSnap = await getDoc(presetRef);
    if (existingSnap.exists()) {
      await updateDoc(presetRef, {
        teachers: cleanTeachers,
        updatedByUid: currentUser.uid.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        teachers: cleanTeachers,
        updatedByUid: currentUser.uid.slice(0, 128),
        updatedAt: serverTimestamp(),
      };
      if (scope?.siteSlug && scope?.siteOwnerUid) {
        payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
      }
      await setDoc(presetRef, payload);
    }
    return cleanTeachers;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '儲存常用教師名單範本失敗。',
      );
    }
  }
}

/**
 * Public real-time subscription strictly scoped to School Day / parent sessions (`parentMeetings`
 * plus any legacy `audience == 'parent'` sessions pending admin migration) so parents can sign in
 * without logging in and without ever seeing teacher community meetings.
 */
export function subscribeParentMeetings(
  onUpdate: (sessions: MeetingSession[]) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  const parentMeetingsPath = resolveMeetingPath(
    PARENT_MEETINGS_COLLECTION,
    scope?.siteSlug,
  );
  let dedicatedItems: MeetingSession[] = [];
  let legacyItems: MeetingSession[] = [];

  const emitMerged = () => {
    const byId = new Map<string, MeetingSession>();
    for (const item of legacyItems) {
      byId.set(item.id, {...item, audience: 'parent'});
    }
    for (const item of dedicatedItems) {
      byId.set(item.id, {...item, audience: 'parent'});
    }
    onUpdate(sortMeetingSessions(Array.from(byId.values())));
  };

  const qDedicated = query(
    collection(db, parentMeetingsPath),
    where('audience', '==', 'parent'),
    limit(50),
  );

  const unsubDedicated = onSnapshot(
    qDedicated,
    (snapshot) => {
      dedicatedItems = snapshot.docs.map((snap) =>
        mapDocToMeetingSession(snap.id, snap.data() as Record<string, unknown>),
      );
      emitMerged();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, parentMeetingsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取學校日家長簽到場次失敗。'),
        );
      }
    },
  );

  if (scope?.siteSlug) {
    return () => {
      unsubDedicated();
    };
  }

  const qLegacy = query(
    collection(db, MEETINGS_COLLECTION),
    where('audience', '==', 'parent'),
    limit(50),
  );
  const unsubLegacy = onSnapshot(
    qLegacy,
    (snapshot) => {
      legacyItems = snapshot.docs.map((snap) =>
        mapDocToMeetingSession(snap.id, snap.data() as Record<string, unknown>),
      );
      emitMerged();
    },
    () => {
      // Legacy fallback only; ignore if empty/unreadable
    },
  );

  return () => {
    unsubDedicated();
    unsubLegacy();
  };
}

export function subscribeMyCheckins(
  userUid: string,
  onUpdate: (checkins: MeetingCheckin[]) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  if (!auth.currentUser || !userUid) {
    onUpdate([]);
    return () => {};
  }

  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const q = query(
    collection(db, checkinsPath),
    where('userUid', '==', userUid),
    limit(200),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: MeetingCheckin[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        const sigUrl = isValidSignatureDataUrl(d.signatureDataUrl)
          ? d.signatureDataUrl
          : '';
        return {
          id: snap.id,
          meetingId: String(d.meetingId ?? ''),
          meetingTitle: String(d.meetingTitle ?? ''),
          userUid: String(d.userUid ?? ''),
          userName: String(d.userName ?? ''),
          userEmail: String(d.userEmail ?? ''),
          attendanceStatus: normalizeTeacherAttendanceStatus(d.attendanceStatus),
          leaveNote: String(d.leaveNote ?? ''),
          roleOrNote: String(d.roleOrNote ?? ''),
          signatureDataUrl: sigUrl,
          signatureStorageType: resolveSignatureStorageTypeFromDoc(
            d.signatureStorageType,
            sigUrl,
          ),
          signatureDriveFileId:
            typeof d.signatureDriveFileId === 'string'
              ? d.signatureDriveFileId
              : '',
          signatureSheetId:
            typeof d.signatureSheetId === 'string' ? d.signatureSheetId : '',
          signatureSheetTab:
            typeof d.signatureSheetTab === 'string' ? d.signatureSheetTab : '',
          signatureArchivedAtMs: toOptionalTimestampMs(d.signatureArchivedAt),
          checkedInAtMs: toTimestampMs(d.checkedInAt),
          updatedAtMs: toTimestampMs(d.updatedAt),
        };
      });
      items.sort((a, b) => b.checkedInAtMs - a.checkedInAtMs);
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, checkinsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取個人會議簽到紀錄失敗。'),
        );
      }
    },
  );
}

export function subscribeAllCheckinsForAdmin(
  onUpdate: (checkins: MeetingCheckin[]) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  if (!auth.currentUser) {
    onUpdate([]);
    return () => {};
  }

  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const q =
    scope?.siteSlug &&
    scope?.siteOwnerUid &&
    auth.currentUser.uid === scope.siteOwnerUid
      ? query(
          collection(db, checkinsPath),
          where('siteOwnerUid', '==', scope.siteOwnerUid),
          limit(500),
        )
      : query(collection(db, checkinsPath), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: MeetingCheckin[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        const sigUrl = isValidSignatureDataUrl(d.signatureDataUrl)
          ? d.signatureDataUrl
          : '';
        return {
          id: snap.id,
          meetingId: String(d.meetingId ?? ''),
          meetingTitle: String(d.meetingTitle ?? ''),
          userUid: String(d.userUid ?? ''),
          userName: String(d.userName ?? ''),
          userEmail: String(d.userEmail ?? ''),
          attendanceStatus: normalizeTeacherAttendanceStatus(d.attendanceStatus),
          leaveNote: String(d.leaveNote ?? ''),
          roleOrNote: String(d.roleOrNote ?? ''),
          signatureDataUrl: sigUrl,
          signatureStorageType: resolveSignatureStorageTypeFromDoc(
            d.signatureStorageType,
            sigUrl,
          ),
          signatureDriveFileId:
            typeof d.signatureDriveFileId === 'string'
              ? d.signatureDriveFileId
              : '',
          signatureSheetId:
            typeof d.signatureSheetId === 'string' ? d.signatureSheetId : '',
          signatureSheetTab:
            typeof d.signatureSheetTab === 'string' ? d.signatureSheetTab : '',
          signatureArchivedAtMs: toOptionalTimestampMs(d.signatureArchivedAt),
          checkedInAtMs: toTimestampMs(d.checkedInAt),
          updatedAtMs: toTimestampMs(d.updatedAt),
        };
      });
      items.sort((a, b) => b.checkedInAtMs - a.checkedInAtMs);
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, checkinsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取全體教師簽到名冊失敗。'),
        );
      }
    },
  );
}

export function subscribeAllParentCheckinsForAdmin(
  onUpdate: (checkins: ParentCheckin[]) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  if (!auth.currentUser) {
    onUpdate([]);
    return () => {};
  }

  const parentCheckinsPath = resolveMeetingPath(
    PARENT_CHECKINS_COLLECTION,
    scope?.siteSlug,
  );
  const q =
    scope?.siteSlug &&
    scope?.siteOwnerUid &&
    auth.currentUser.uid === scope.siteOwnerUid
      ? query(
          collection(db, parentCheckinsPath),
          where('siteOwnerUid', '==', scope.siteOwnerUid),
          limit(800),
        )
      : query(collection(db, parentCheckinsPath), limit(800));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ParentCheckin[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        const sigUrl = isValidSignatureDataUrl(d.signatureDataUrl)
          ? d.signatureDataUrl
          : '';
        return {
          id: snap.id,
          meetingId: String(d.meetingId ?? ''),
          meetingTitle: String(d.meetingTitle ?? ''),
          studentClassAndSeat: String(d.studentClassAndSeat ?? ''),
          parentName: String(d.parentName ?? ''),
          relationshipOrNote: String(d.relationshipOrNote ?? ''),
          signatureDataUrl: sigUrl,
          signatureStorageType: resolveSignatureStorageTypeFromDoc(
            d.signatureStorageType,
            sigUrl,
          ),
          signatureDriveFileId:
            typeof d.signatureDriveFileId === 'string'
              ? d.signatureDriveFileId
              : '',
          signatureSheetId:
            typeof d.signatureSheetId === 'string' ? d.signatureSheetId : '',
          signatureSheetTab:
            typeof d.signatureSheetTab === 'string' ? d.signatureSheetTab : '',
          signatureArchivedAtMs: toOptionalTimestampMs(d.signatureArchivedAt),
          checkedInAtMs: toTimestampMs(d.checkedInAt),
          updatedAtMs: toTimestampMs(d.updatedAt),
        };
      });
      items.sort((a, b) => b.checkedInAtMs - a.checkedInAtMs);
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, parentCheckinsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取學校日家長簽到名冊失敗。'),
        );
      }
    },
  );
}

/**
 * Public zero-PII subscription to hashed parent check-in flags for a single meetingId
 * so parents can see which student/seat has already checked in without exposing any names or signatures.
 */
export function subscribeParentCheckinFlagsForMeeting(
  meetingId: string,
  onUpdate: (summary: ParentCheckinFlagSummary) => void,
  onError?: (err: Error) => void,
  scope?: MeetingTenantScope,
): Unsubscribe {
  const safeMeetingId = meetingId.trim().slice(0, 90);
  if (!safeMeetingId) {
    onUpdate({byStudentHash: {}, bySeatHash: {}});
    return () => {};
  }

  const flagsPath = resolveMeetingPath(
    PARENT_CHECKIN_FLAGS_COLLECTION,
    scope?.siteSlug,
  );
  const q = query(
    collection(db, flagsPath),
    where('meetingId', '==', safeMeetingId),
    limit(300),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const byStudentHash: Record<string, number> = {};
      const bySeatHash: Record<string, number> = {};
      for (const snap of snapshot.docs) {
        const d = snap.data() as Record<string, unknown>;
        const studentHash =
          typeof d.studentHash === 'string' ? d.studentHash.trim() : '';
        const seatHash =
          typeof d.seatHash === 'string' ? d.seatHash.trim() : '';
        if (studentHash) {
          byStudentHash[studentHash] = (byStudentHash[studentHash] || 0) + 1;
        }
        if (seatHash) {
          bySeatHash[seatHash] = (bySeatHash[seatHash] || 0) + 1;
        }
      }
      onUpdate({byStudentHash, bySeatHash});
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, flagsPath);
      } catch (wrapped) {
        onError?.(
          formatFriendlyMeetingError(wrapped, '讀取學生報到狀態記號失敗。'),
        );
      }
    },
  );
}

export async function createMeetingSession(
  input: CreateMeetingSessionInput,
  scope?: MeetingTenantScope,
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }

  const safeTitle = truncateChars(input.title, 160);
  const safeDate = truncateChars(input.meetingDate, 40);
  const safeYear = truncateChars(input.academicYear || '114 學年度', 40);
  const safeLocation = truncateChars(input.location, 160);
  const safeAgenda = truncateChars(input.agendaSummary, 1000);
  const rawMeetUrl = input.meetUrl.trim();
  if (rawMeetUrl && !rawMeetUrl.startsWith('https://')) {
    throw new Error('線上會議或資料連結僅接受 https:// 開頭之安全網址。');
  }
  const safeMeetUrl = truncateChars(rawMeetUrl, 500);
  const safeSlug = truncateChars(input.linkedPostSlug, 160);
  const safeAudience: MeetingAudience =
    input.audience === 'parent' ? 'parent' : 'teacher';
  const safeCreatorName = truncateChars(
    currentUser.displayName || currentUser.email || '領域召集教師',
    100,
  );

  if (!safeTitle || safeDate.length < 4) {
    throw new Error('請填寫活動／會議名稱與有效的日期時間。');
  }

  const startMs =
    typeof input.checkinStartAtMs === 'number' &&
    Number.isFinite(input.checkinStartAtMs)
      ? input.checkinStartAtMs
      : null;
  const endMs =
    typeof input.checkinEndAtMs === 'number' &&
    Number.isFinite(input.checkinEndAtMs)
      ? input.checkinEndAtMs
      : null;
  if (startMs !== null && endMs !== null && endMs <= startMs) {
    throw new Error('簽名截止時間必須晚於開放開始時間。');
  }

  const id = generateMeetingId();
  const targetCollection = resolveMeetingPath(
    safeAudience === 'parent' ? PARENT_MEETINGS_COLLECTION : MEETINGS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${targetCollection}/${id}`;
  const cleanStudentRoster =
    safeAudience === 'parent' && Array.isArray(input.studentRoster)
      ? normalizeStudentRosterList(input.studentRoster)
      : [];

  const payload: Record<string, unknown> = {
    title: safeTitle,
    meetingDate: safeDate,
    academicYear: safeYear,
    location: safeLocation,
    agendaSummary: safeAgenda,
    meetUrl: safeMeetUrl,
    linkedPostSlug: safeSlug,
    audience: safeAudience,
    isOpen: Boolean(input.isOpen),
    allowLeaveReport:
      safeAudience === 'teacher'
        ? input.allowLeaveReport !== false
        : false,
    announceBeforeDays:
      safeAudience === 'teacher'
        ? normalizeAnnounceBeforeDays(input.announceBeforeDays ?? 0)
        : 0,
    checkinStartAt: startMs !== null ? Timestamp.fromMillis(startMs) : null,
    checkinEndAt: endMs !== null ? Timestamp.fromMillis(endMs) : null,
    createdByName: safeCreatorName,
    createdByUid: currentUser.uid.slice(0, 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanStudentRoster.length > 0) {
    payload.studentRoster = cleanStudentRoster;
  }

  try {
    await setDoc(doc(db, targetCollection, id), payload);
    if (safeAudience === 'teacher') {
      await syncMeetingAnnouncementFromSession(
        {
          id,
          title: safeTitle,
          meetingDate: safeDate,
          academicYear: safeYear,
          location: safeLocation,
          audience: safeAudience,
          isOpen: Boolean(input.isOpen),
          announceBeforeDays: normalizeAnnounceBeforeDays(
            input.announceBeforeDays ?? 0,
          ),
          checkinStartAtMs: startMs,
          checkinEndAtMs: endMs,
        },
        scope,
      );
      if (input.presetTeachers && input.presetTeachers.length > 0) {
        const cleanTeachers = normalizePresetTeachersList(input.presetTeachers);
        if (cleanTeachers.length > 0) {
          await saveMeetingRoster(id, cleanTeachers, scope);
        }
      }
    }
    return id;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(wrapped, '建立簽到場次失敗。');
    }
  }
}

async function resolveMeetingCollectionForAdmin(
  meetingId: string,
  audienceHint?: MeetingAudience,
  scope?: MeetingTenantScope,
): Promise<string> {
  const parentPath = resolveMeetingPath(
    PARENT_MEETINGS_COLLECTION,
    scope?.siteSlug,
  );
  const teacherPath = resolveMeetingPath(MEETINGS_COLLECTION, scope?.siteSlug);
  if (audienceHint === 'parent') {
    const dedicatedSnap = await getDoc(doc(db, parentPath, meetingId));
    if (dedicatedSnap.exists()) return parentPath;
    return teacherPath;
  }
  const parentSnap = await getDoc(doc(db, parentPath, meetingId));
  if (parentSnap.exists()) return parentPath;
  return teacherPath;
}

export async function updateMeetingSession(
  meetingId: string,
  updates: Partial<CreateMeetingSessionInput>,
  audienceHint?: MeetingAudience,
  scope?: MeetingTenantScope,
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }

  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) {
    const t = truncateChars(updates.title, 160);
    if (!t) throw new Error('場次名稱不可為空。');
    sanitized.title = t;
  }
  if (updates.meetingDate !== undefined) {
    const d = truncateChars(updates.meetingDate, 40);
    if (d.length < 4) throw new Error('請填寫有效的活動日期時間。');
    sanitized.meetingDate = d;
  }
  if (updates.academicYear !== undefined) {
    sanitized.academicYear = truncateChars(
      updates.academicYear || '114 學年度',
      40,
    );
  }
  if (updates.location !== undefined) {
    sanitized.location = truncateChars(updates.location, 160);
  }
  if (updates.agendaSummary !== undefined) {
    sanitized.agendaSummary = truncateChars(updates.agendaSummary, 1000);
  }
  if (updates.meetUrl !== undefined) {
    const u = updates.meetUrl.trim();
    if (u && !u.startsWith('https://')) {
      throw new Error('線上會議或資料連結僅接受 https:// 開頭之安全網址。');
    }
    sanitized.meetUrl = truncateChars(u, 500);
  }
  if (updates.linkedPostSlug !== undefined) {
    sanitized.linkedPostSlug = truncateChars(updates.linkedPostSlug, 160);
  }
  if (updates.audience !== undefined) {
    sanitized.audience = updates.audience === 'parent' ? 'parent' : 'teacher';
  }
  if (updates.isOpen !== undefined) {
    sanitized.isOpen = Boolean(updates.isOpen);
  }
  if (updates.allowLeaveReport !== undefined) {
    sanitized.allowLeaveReport = Boolean(updates.allowLeaveReport);
  }
  if (updates.announceBeforeDays !== undefined) {
    sanitized.announceBeforeDays = normalizeAnnounceBeforeDays(
      updates.announceBeforeDays,
    );
  }

  if (
    updates.checkinStartAtMs !== undefined ||
    updates.checkinEndAtMs !== undefined
  ) {
    const startMs =
      typeof updates.checkinStartAtMs === 'number' &&
      Number.isFinite(updates.checkinStartAtMs)
        ? updates.checkinStartAtMs
        : null;
    const endMs =
      typeof updates.checkinEndAtMs === 'number' &&
      Number.isFinite(updates.checkinEndAtMs)
        ? updates.checkinEndAtMs
        : null;
    if (startMs !== null && endMs !== null && endMs <= startMs) {
      throw new Error('簽名截止時間必須晚於開放開始時間。');
    }
    if (updates.checkinStartAtMs !== undefined) {
      sanitized.checkinStartAt =
        startMs !== null ? Timestamp.fromMillis(startMs) : null;
    }
    if (updates.checkinEndAtMs !== undefined) {
      sanitized.checkinEndAt =
        endMs !== null ? Timestamp.fromMillis(endMs) : null;
    }
  }
  if (updates.studentRoster !== undefined) {
    sanitized.studentRoster = normalizeStudentRosterList(updates.studentRoster);
  }

  const targetCollection = await resolveMeetingCollectionForAdmin(
    meetingId,
    audienceHint,
    scope,
  );
  const docPath = `${targetCollection}/${meetingId}`;
  try {
    const targetRef = doc(db, targetCollection, meetingId);
    await updateDoc(targetRef, sanitized);
    if (targetCollection.endsWith(MEETINGS_COLLECTION)) {
      const latestSnap = await getDoc(targetRef);
      if (latestSnap.exists()) {
        const mapped = mapDocToMeetingSession(
          latestSnap.id,
          latestSnap.data() as Record<string, unknown>,
        );
        if (mapped.audience !== 'parent') {
          await syncMeetingAnnouncementFromSession(mapped, scope);
        }
      }
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(wrapped, '更新場次設定失敗。');
    }
  }
}

async function batchDeleteDocumentRefs(refs: DocumentReference[]): Promise<void> {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
    const chunk = refs.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export async function deleteMeetingSession(
  meetingId: string,
  audienceHint?: MeetingAudience,
  scope?: MeetingTenantScope,
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }
  const safeMeetingId = meetingId.trim();
  const targetCollection = await resolveMeetingCollectionForAdmin(
    safeMeetingId,
    audienceHint,
    scope,
  );
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const parentCheckinsPath = resolveMeetingPath(
    PARENT_CHECKINS_COLLECTION,
    scope?.siteSlug,
  );
  const parentCheckinFlagsPath = resolveMeetingPath(
    PARENT_CHECKIN_FLAGS_COLLECTION,
    scope?.siteSlug,
  );
  const parentMeetingsPath = resolveMeetingPath(
    PARENT_MEETINGS_COLLECTION,
    scope?.siteSlug,
  );
  const meetingsPath = resolveMeetingPath(MEETINGS_COLLECTION, scope?.siteSlug);
  const announcementsPath = resolveMeetingPath(
    MEETING_ANNOUNCEMENTS_COLLECTION,
    scope?.siteSlug,
  );
  const rostersPath = resolveMeetingPath(
    MEETING_ROSTERS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${targetCollection}/${safeMeetingId}`;
  try {
    const teacherCheckinQuery =
      scope?.siteSlug &&
      scope?.siteOwnerUid &&
      auth.currentUser.uid === scope.siteOwnerUid
        ? query(
            collection(db, checkinsPath),
            where('meetingId', '==', safeMeetingId),
            where('siteOwnerUid', '==', scope.siteOwnerUid),
          )
        : query(
            collection(db, checkinsPath),
            where('meetingId', '==', safeMeetingId),
          );
    const parentCheckinQuery =
      scope?.siteSlug &&
      scope?.siteOwnerUid &&
      auth.currentUser.uid === scope.siteOwnerUid
        ? query(
            collection(db, parentCheckinsPath),
            where('meetingId', '==', safeMeetingId),
            where('siteOwnerUid', '==', scope.siteOwnerUid),
          )
        : query(
            collection(db, parentCheckinsPath),
            where('meetingId', '==', safeMeetingId),
          );
    const parentFlagQuery =
      scope?.siteSlug &&
      scope?.siteOwnerUid &&
      auth.currentUser.uid === scope.siteOwnerUid
        ? query(
            collection(db, parentCheckinFlagsPath),
            where('meetingId', '==', safeMeetingId),
            where('siteOwnerUid', '==', scope.siteOwnerUid),
          )
        : query(
            collection(db, parentCheckinFlagsPath),
            where('meetingId', '==', safeMeetingId),
          );

    const [
      teacherSnap,
      parentSnap,
      parentFlagsSnap,
      dedicatedSnap,
      legacySnap,
      rosterSnap,
      announcementSnap,
    ] = await Promise.all([
      getDocs(teacherCheckinQuery),
      getDocs(parentCheckinQuery),
      getDocs(parentFlagQuery),
      getDoc(doc(db, parentMeetingsPath, safeMeetingId)),
      getDoc(doc(db, meetingsPath, safeMeetingId)),
      getDoc(doc(db, rostersPath, safeMeetingId)),
      getDoc(doc(db, announcementsPath, safeMeetingId)),
    ]);
    const token = getAccessToken();
    if (token) {
      for (const snap of [...teacherSnap.docs, ...parentSnap.docs]) {
        const fileId = snap.data()?.signatureDriveFileId;
        if (typeof fileId === 'string' && fileId) {
          void deleteDriveFile(fileId, token);
        }
      }
    }

    const refsToDelete: DocumentReference[] = [
      ...teacherSnap.docs.map((snap) => snap.ref),
      ...parentSnap.docs.map((snap) => snap.ref),
      ...parentFlagsSnap.docs.map((snap) => snap.ref),
    ];
    if (dedicatedSnap.exists()) {
      refsToDelete.push(dedicatedSnap.ref);
    }
    if (legacySnap.exists()) {
      refsToDelete.push(legacySnap.ref);
    }
    if (rosterSnap.exists()) {
      refsToDelete.push(rosterSnap.ref);
    }
    if (announcementSnap.exists()) {
      refsToDelete.push(announcementSnap.ref);
    }
    await batchDeleteDocumentRefs(refsToDelete);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '刪除場次及關聯簽到紀錄失敗。',
      );
    }
  }
}

export async function migrateLegacyParentMeetingsForAdmin(): Promise<number> {
  const currentUser = auth.currentUser;
  if (!currentUser) return 0;

  try {
    const legacySnap = await getDocs(
      query(
        collection(db, MEETINGS_COLLECTION),
        where('audience', '==', 'parent'),
      ),
    );
    if (legacySnap.empty) return 0;

    let migratedCount = 0;
    for (const snap of legacySnap.docs) {
      const data = snap.data();
      const targetRef = doc(db, PARENT_MEETINGS_COLLECTION, snap.id);
      const existingDedicated = await getDoc(targetRef);
      if (!existingDedicated.exists()) {
        await setDoc(targetRef, {
          title: truncateChars(String(data.title ?? ''), 160) || '學校日家長簽到',
          meetingDate: truncateChars(String(data.meetingDate ?? ''), 40) || '2026-01-01',
          academicYear: truncateChars(String(data.academicYear ?? '114 學年度'), 40),
          location: truncateChars(String(data.location ?? ''), 160),
          agendaSummary: truncateChars(String(data.agendaSummary ?? ''), 1000),
          meetUrl: truncateChars(String(data.meetUrl ?? ''), 500),
          linkedPostSlug: truncateChars(String(data.linkedPostSlug ?? ''), 160),
          audience: 'parent',
          isOpen: Boolean(data.isOpen),
          checkinStartAt: data.checkinStartAt ?? null,
          checkinEndAt: data.checkinEndAt ?? null,
          createdByName: truncateChars(
            String(
              data.createdByName ||
                currentUser.displayName ||
                currentUser.email ||
                '領域召集教師',
            ),
            100,
          ),
          createdByUid: currentUser.uid.slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await deleteDoc(snap.ref);
      migratedCount += 1;
    }
    return migratedCount;
  } catch {
    return 0;
  }
}

export async function cleanupOrphanedCheckinsForAdmin(
  candidateMeetingIds: string[],
  scope?: MeetingTenantScope,
): Promise<number> {
  if (!auth.currentUser || candidateMeetingIds.length === 0) {
    return 0;
  }

  const uniqueIds = Array.from(
    new Set(candidateMeetingIds.map((id) => id.trim()).filter(Boolean)),
  );
  const meetingsPath = resolveMeetingPath(MEETINGS_COLLECTION, scope?.siteSlug);
  const parentMeetingsPath = resolveMeetingPath(
    PARENT_MEETINGS_COLLECTION,
    scope?.siteSlug,
  );
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const parentCheckinsPath = resolveMeetingPath(
    PARENT_CHECKINS_COLLECTION,
    scope?.siteSlug,
  );
  const parentCheckinFlagsPath = resolveMeetingPath(
    PARENT_CHECKIN_FLAGS_COLLECTION,
    scope?.siteSlug,
  );
  let deletedCount = 0;

  for (const meetingId of uniqueIds) {
    try {
      const [teacherDocSnap, parentDocSnap] = await Promise.all([
        getDoc(doc(db, meetingsPath, meetingId)),
        getDoc(doc(db, parentMeetingsPath, meetingId)),
      ]);
      if (teacherDocSnap.exists() || parentDocSnap.exists()) {
        continue;
      }

      const [orphanTeacherSnap, orphanParentSnap, orphanFlagSnap] =
        await Promise.all([
          getDocs(
            scope?.siteSlug &&
              scope?.siteOwnerUid &&
              auth.currentUser.uid === scope.siteOwnerUid
              ? query(
                  collection(db, checkinsPath),
                  where('meetingId', '==', meetingId),
                  where('siteOwnerUid', '==', scope.siteOwnerUid),
                )
              : query(
                  collection(db, checkinsPath),
                  where('meetingId', '==', meetingId),
                ),
          ),
          getDocs(
            scope?.siteSlug &&
              scope?.siteOwnerUid &&
              auth.currentUser.uid === scope.siteOwnerUid
              ? query(
                  collection(db, parentCheckinsPath),
                  where('meetingId', '==', meetingId),
                  where('siteOwnerUid', '==', scope.siteOwnerUid),
                )
              : query(
                  collection(db, parentCheckinsPath),
                  where('meetingId', '==', meetingId),
                ),
          ),
          getDocs(
            scope?.siteSlug &&
              scope?.siteOwnerUid &&
              auth.currentUser.uid === scope.siteOwnerUid
              ? query(
                  collection(db, parentCheckinFlagsPath),
                  where('meetingId', '==', meetingId),
                  where('siteOwnerUid', '==', scope.siteOwnerUid),
                )
              : query(
                  collection(db, parentCheckinFlagsPath),
                  where('meetingId', '==', meetingId),
                ),
          ),
        ]);
      const refs = [
        ...orphanTeacherSnap.docs.map((snap) => snap.ref),
        ...orphanParentSnap.docs.map((snap) => snap.ref),
        ...orphanFlagSnap.docs.map((snap) => snap.ref),
      ];
      if (refs.length === 0) {
        continue;
      }
      await batchDeleteDocumentRefs(refs);
      deletedCount += refs.length;
    } catch {
      // Best-effort cleanup of historical orphaned records; ignore transient read/delete failures
    }
  }

  return deletedCount;
}

export async function submitMeetingCheckin(
  params: {
    meetingId: string;
    meetingTitle: string;
    attendanceStatus?: TeacherAttendanceStatus;
    leaveNote?: string;
    roleOrNote: string;
    signatureDataUrl: string;
    signatureStorageType?: SignatureStorageType;
    signatureDriveFileId?: string;
    signatureSheetId?: string;
    signatureSheetTab?: string;
    customDisplayName?: string;
  },
  scope?: MeetingTenantScope,
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('請先登入 Google 帳號後再進行會議簽到。');
  }

  const safeStatus = normalizeTeacherAttendanceStatus(params.attendanceStatus);
  const isLeave = isTeacherOnLeaveStatus(safeStatus);
  const safeSig = isValidSignatureDataUrl(params.signatureDataUrl)
    ? params.signatureDataUrl
    : '';

  if (!isLeave && !safeSig) {
    throw new Error('請先於簽名框內完成親自手寫簽名後再送出簽到。');
  }

  const safeMeetingId = params.meetingId.trim().slice(0, 90);
  const checkinId = `${safeMeetingId}_${currentUser.uid}`;
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const docPath = `${checkinsPath}/${checkinId}`;

  const safeTitle = truncateChars(params.meetingTitle || '社群會議', 160) || '社群會議';
  const fallbackName = currentUser.email.split('@')[0] || '社群教師';
  const safeName =
    truncateChars(
      params.customDisplayName || currentUser.displayName || fallbackName,
      100,
    ) || fallbackName;
  const safeEmail = truncateChars(currentUser.email, 200);
  const safeNote = truncateChars(params.roleOrNote || '', 120);
  const safeLeaveNote = truncateChars(params.leaveNote || '', 200);

  const isExternalSig =
    !isLeave &&
    isValidExternalSignatureRef(safeSig) &&
    (params.signatureStorageType === 'drive' ||
      params.signatureStorageType === 'sheet');

  const payload: Record<string, unknown> = {
    meetingId: safeMeetingId,
    meetingTitle: safeTitle,
    userUid: currentUser.uid.slice(0, 128),
    userName: safeName,
    userEmail: safeEmail,
    attendanceStatus: safeStatus,
    leaveNote: safeLeaveNote,
    roleOrNote: safeNote,
    signatureDataUrl: safeSig,
    checkedInAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (isExternalSig && params.signatureStorageType) {
    payload.signatureStorageType = params.signatureStorageType;
    if (params.signatureDriveFileId) {
      payload.signatureDriveFileId = truncateChars(
        params.signatureDriveFileId,
        128,
      );
    }
    if (params.signatureSheetId) {
      payload.signatureSheetId = truncateChars(params.signatureSheetId, 200);
    }
    if (params.signatureSheetTab) {
      payload.signatureSheetTab = truncateChars(params.signatureSheetTab, 100);
    }
    payload.signatureArchivedAt = serverTimestamp();
  }
  if (scope?.siteSlug && scope?.siteOwnerUid) {
    payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
  }

  try {
    await setDoc(doc(db, checkinsPath, checkinId), payload);
    return checkinId;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        isLeave
          ? '送出請假登記失敗，請確認此場次目前仍為「開放中」且已開啟請假登記功能。'
          : '會議簽到失敗，請確認此場次目前仍為「開放簽名中」且已完成親筆簽名。',
      );
    }
  }
}

export async function submitAdminTeacherLeaveRecord(
  params: {
    meetingId: string;
    meetingTitle: string;
    teacherName: string;
    teacherEmail?: string;
    attendanceStatus: Exclude<TeacherAttendanceStatus, '出席'>;
    roleOrNote?: string;
    leaveNote?: string;
  },
  scope?: MeetingTenantScope,
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }

  const safeMeetingId = params.meetingId.trim().slice(0, 90);
  const safeName = truncateChars(params.teacherName, 100);
  if (!safeMeetingId || !safeName) {
    throw new Error('請填寫請假教師姓名。');
  }

  const safeStatus = normalizeTeacherAttendanceStatus(params.attendanceStatus);
  if (!isTeacherOnLeaveStatus(safeStatus)) {
    throw new Error('管理員代登僅限「公假、事假、病假或其他請假」。');
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const syntheticUid = `leave_${Date.now()}_${rand}`;
  const checkinId = `${safeMeetingId}_${syntheticUid}`;
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const docPath = `${checkinsPath}/${checkinId}`;

  const safeTitle =
    truncateChars(params.meetingTitle || '社群會議', 160) || '社群會議';
  const safeEmail = truncateChars(params.teacherEmail || '', 200);
  const safeNote = truncateChars(params.roleOrNote || '', 120);
  const safeLeaveNote = truncateChars(params.leaveNote || '', 200);

  const payload: Record<string, unknown> = {
    meetingId: safeMeetingId,
    meetingTitle: safeTitle,
    userUid: syntheticUid,
    userName: safeName,
    userEmail: safeEmail,
    attendanceStatus: safeStatus,
    leaveNote: safeLeaveNote,
    roleOrNote: safeNote,
    signatureDataUrl: '',
    checkedInAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (scope?.siteSlug && scope?.siteOwnerUid) {
    payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
  }

  try {
    await setDoc(doc(db, checkinsPath, checkinId), payload);
    return checkinId;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '管理員代登教師請假紀錄失敗，請確認已登入授權管理帳號。',
      );
    }
  }
}

export async function submitAdminProxyTeacherAttendance(
  params: {
    meetingId: string;
    meetingTitle: string;
    teacherName: string;
    teacherEmail?: string;
    roleOrNote?: string;
    attendanceNote?: string;
    signatureDataUrl: string;
    signatureStorageType?: SignatureStorageType;
    signatureDriveFileId?: string;
    signatureSheetId?: string;
    signatureSheetTab?: string;
    presetCheckinId?: string;
  },
  scope?: MeetingTenantScope,
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }

  const safeMeetingId = params.meetingId.trim().slice(0, 90);
  const safeName = truncateChars(params.teacherName, 100);
  if (!safeMeetingId || !safeName) {
    throw new Error('請填寫與會教師姓名。');
  }

  if (!isValidSignatureDataUrl(params.signatureDataUrl)) {
    throw new Error('請先請與會教師於平板簽名框內親自手寫簽名。');
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const rawPreset = params.presetCheckinId?.trim() || '';
  const syntheticUid =
    rawPreset && rawPreset.startsWith(`${safeMeetingId}_`)
      ? rawPreset.slice(safeMeetingId.length + 1).slice(0, 128)
      : `proxy_${Date.now()}_${rand}`;
  const checkinId = `${safeMeetingId}_${syntheticUid}`;
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const docPath = `${checkinsPath}/${checkinId}`;

  const safeTitle =
    truncateChars(params.meetingTitle || '社群會議', 160) || '社群會議';
  const safeEmail = truncateChars(params.teacherEmail || '', 200);
  const safeNote = truncateChars(params.roleOrNote || '', 120);
  const safeAttendanceNote =
    truncateChars(params.attendanceNote || '', 200) || '現場協助簽到';

  const isExternalSig =
    isValidExternalSignatureRef(params.signatureDataUrl) &&
    (params.signatureStorageType === 'drive' ||
      params.signatureStorageType === 'sheet');

  const payload: Record<string, unknown> = {
    meetingId: safeMeetingId,
    meetingTitle: safeTitle,
    userUid: syntheticUid,
    userName: safeName,
    userEmail: safeEmail,
    attendanceStatus: '出席',
    leaveNote: safeAttendanceNote,
    roleOrNote: safeNote,
    signatureDataUrl: params.signatureDataUrl,
    checkedInAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (isExternalSig && params.signatureStorageType) {
    payload.signatureStorageType = params.signatureStorageType;
    if (params.signatureDriveFileId) {
      payload.signatureDriveFileId = truncateChars(
        params.signatureDriveFileId,
        128,
      );
    }
    if (params.signatureSheetId) {
      payload.signatureSheetId = truncateChars(params.signatureSheetId, 200);
    }
    if (params.signatureSheetTab) {
      payload.signatureSheetTab = truncateChars(params.signatureSheetTab, 100);
    }
    payload.signatureArchivedAt = serverTimestamp();
  }
  if (scope?.siteSlug && scope?.siteOwnerUid) {
    payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
  }

  try {
    await setDoc(doc(db, checkinsPath, checkinId), payload);
    return checkinId;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '現場協助簽到失敗，請確認已登入授權管理帳號且已完成手寫簽名。',
      );
    }
  }
}

export async function reassignAdminCheckinToProxy(
  params: {
    record: MeetingCheckin;
    matchedTeacherEmail?: string;
  },
  scope?: MeetingTenantScope,
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }

  const {record} = params;
  const safeMeetingId = record.meetingId.trim().slice(0, 90);
  const safeName = truncateChars(record.userName || '', 100);
  if (!safeMeetingId || !safeName) {
    throw new Error('缺少會議或教師資料，無法轉存紀錄。');
  }

  const safeStatus = normalizeTeacherAttendanceStatus(record.attendanceStatus);
  const isLeave = isTeacherOnLeaveStatus(safeStatus);
  const safeSig = isLeave ? '' : record.signatureDataUrl || '';

  if (!isLeave && !isValidSignatureDataUrl(safeSig)) {
    throw new Error('原紀錄缺少有效簽名圖檔，請直接刪除誤簽紀錄即可。');
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const syntheticUid = `${isLeave ? 'leave' : 'proxy'}_${Date.now()}_${rand}`;
  const newCheckinId = `${safeMeetingId}_${syntheticUid}`;
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const newDocPath = `${checkinsPath}/${newCheckinId}`;
  const oldDocPath = `${checkinsPath}/${record.id}`;

  const safeTitle =
    truncateChars(record.meetingTitle || '社群會議', 160) || '社群會議';
  const safeEmail = truncateChars(params.matchedTeacherEmail || '', 200);
  const safeNote = truncateChars(record.roleOrNote || '', 120);
  const safeLeaveNote = truncateChars(record.leaveNote || '', 200);

  const isExternalSig =
    !isLeave &&
    isValidExternalSignatureRef(safeSig) &&
    (record.signatureStorageType === 'drive' ||
      record.signatureStorageType === 'sheet');

  const payload: Record<string, unknown> = {
    meetingId: safeMeetingId,
    meetingTitle: safeTitle,
    userUid: syntheticUid,
    userName: safeName,
    userEmail: safeEmail,
    attendanceStatus: safeStatus,
    leaveNote: safeLeaveNote,
    roleOrNote: safeNote,
    signatureDataUrl: safeSig,
    checkedInAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (isExternalSig && record.signatureStorageType) {
    payload.signatureStorageType = record.signatureStorageType;
    if (record.signatureDriveFileId) {
      payload.signatureDriveFileId = truncateChars(
        record.signatureDriveFileId,
        128,
      );
    }
    if (record.signatureSheetId) {
      payload.signatureSheetId = truncateChars(record.signatureSheetId, 200);
    }
    if (record.signatureSheetTab) {
      payload.signatureSheetTab = truncateChars(record.signatureSheetTab, 100);
    }
    payload.signatureArchivedAt = serverTimestamp();
  }
  if (scope?.siteSlug && scope?.siteOwnerUid) {
    payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
  }

  try {
    await setDoc(doc(db, checkinsPath, newCheckinId), payload);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, newDocPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '轉存為獨立教師簽名紀錄失敗，請確認已登入授權管理帳號。',
      );
    }
  }

  if (record.id && record.id !== newCheckinId) {
    try {
      await deleteDoc(doc(db, checkinsPath, record.id));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, oldDocPath);
      } catch (wrapped) {
        throw formatFriendlyMeetingError(
          wrapped,
          '已建立獨立紀錄，但移除原誤綁紀錄失敗，請手動於名單移除重複項目。',
        );
      }
    }
  }

  return newCheckinId;
}

export async function submitParentCheckin(
  params: {
    meetingId: string;
    meetingTitle: string;
    studentClassAndSeat: string;
    parentName: string;
    relationshipOrNote: string;
    signatureDataUrl: string;
    signatureStorageType?: SignatureStorageType;
    signatureDriveFileId?: string;
    signatureSheetId?: string;
    signatureSheetTab?: string;
    presetCheckinId?: string;
  },
  scope?: MeetingTenantScope,
): Promise<{id: string; checkedInAtMs: number}> {
  const safeMeetingId = params.meetingId.trim().slice(0, 90);
  if (!safeMeetingId) {
    throw new Error('找不到對應的學校日活動場次。');
  }

  const safeStudent = truncateChars(params.studentClassAndSeat, 80);
  const safeParent = truncateChars(params.parentName, 80);
  const safeRelation = truncateChars(params.relationshipOrNote || '', 120);
  const safeTitle =
    truncateChars(params.meetingTitle || '學校日家長簽到', 160) ||
    '學校日家長簽到';

  if (!safeStudent) {
    throw new Error('請填寫學生班級座號或學生姓名。');
  }
  if (!safeParent) {
    throw new Error('請填寫家長姓名或稱謂（例如：王爸爸、陳媽媽）。');
  }
  const isExternalAllowed = Boolean(
    auth.currentUser &&
      isValidExternalSignatureRef(params.signatureDataUrl) &&
      (params.signatureStorageType === 'drive' ||
        params.signatureStorageType === 'sheet'),
  );
  if (
    !isValidInlineSignatureDataUrl(params.signatureDataUrl) &&
    !isExternalAllowed
  ) {
    throw new Error('請先於簽名框內親筆簽名後再送出簽到。');
  }

  const checkinId =
    params.presetCheckinId?.trim() || generateParentCheckinId();
  const parentCheckinsPath = resolveMeetingPath(
    PARENT_CHECKINS_COLLECTION,
    scope?.siteSlug,
  );
  const parentCheckinFlagsPath = resolveMeetingPath(
    PARENT_CHECKIN_FLAGS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${parentCheckinsPath}/${checkinId}`;
  const payload: Record<string, unknown> = {
    meetingId: safeMeetingId,
    meetingTitle: safeTitle,
    studentClassAndSeat: safeStudent,
    parentName: safeParent,
    relationshipOrNote: safeRelation,
    signatureDataUrl: params.signatureDataUrl,
    checkedInAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (isExternalAllowed && params.signatureStorageType) {
    payload.signatureStorageType = params.signatureStorageType;
    if (params.signatureDriveFileId) {
      payload.signatureDriveFileId = truncateChars(
        params.signatureDriveFileId,
        128,
      );
    }
    if (params.signatureSheetId) {
      payload.signatureSheetId = truncateChars(params.signatureSheetId, 200);
    }
    if (params.signatureSheetTab) {
      payload.signatureSheetTab = truncateChars(params.signatureSheetTab, 100);
    }
    payload.signatureArchivedAt = serverTimestamp();
  }
  if (scope?.siteSlug && scope?.siteOwnerUid) {
    payload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
  }

  const studentHash = await hashStudentCheckinKey(safeMeetingId, safeStudent);
  const canonicalSeatLabel = extractCanonicalClassSeatLabel(safeStudent);
  const seatHash = canonicalSeatLabel
    ? await hashStudentCheckinKey(safeMeetingId, canonicalSeatLabel)
    : '';

  const flagPayload: Record<string, unknown> = {
    meetingId: safeMeetingId,
    studentHash,
    checkedInAt: serverTimestamp(),
  };
  if (seatHash) {
    flagPayload.seatHash = seatHash;
  }
  if (scope?.siteSlug && scope?.siteOwnerUid) {
    flagPayload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, parentCheckinsPath, checkinId), payload);
    if (studentHash) {
      batch.set(doc(db, parentCheckinFlagsPath, checkinId), flagPayload);
    }
    await batch.commit();
    return {id: checkinId, checkedInAtMs: Date.now()};
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '送出家長簽到失敗，請確認本場次目前仍為「開放簽名中」且已完成親筆簽名。',
      );
    }
  }
}

export async function deleteParentCheckinForAdmin(
  checkinId: string,
  scope?: MeetingTenantScope,
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('請先登入管理教師帳號。');
  }
  const parentCheckinsPath = resolveMeetingPath(
    PARENT_CHECKINS_COLLECTION,
    scope?.siteSlug,
  );
  const parentCheckinFlagsPath = resolveMeetingPath(
    PARENT_CHECKIN_FLAGS_COLLECTION,
    scope?.siteSlug,
  );
  const docPath = `${parentCheckinsPath}/${checkinId}`;
  try {
    const token = getAccessToken();
    if (token) {
      const snap = await getDoc(doc(db, parentCheckinsPath, checkinId));
      const driveId = snap.data()?.signatureDriveFileId;
      if (typeof driveId === 'string' && driveId) {
        void deleteDriveFile(driveId, token);
      }
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, parentCheckinsPath, checkinId));
    batch.delete(doc(db, parentCheckinFlagsPath, checkinId));
    await batch.commit();
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(wrapped, '刪除家長簽到紀錄失敗。');
    }
  }
}

/**
 * Best-effort admin backfill so pre-existing parentCheckins also get zero-PII hashed flags
 * for real-time already-signed indicators on the parent check-in picker.
 */
export async function syncMissingParentCheckinFlagsForAdmin(
  checkins: readonly ParentCheckin[],
  scope?: MeetingTenantScope,
): Promise<number> {
  const currentUser = auth.currentUser;
  if (!currentUser || checkins.length === 0) return 0;

  const parentCheckinFlagsPath = resolveMeetingPath(
    PARENT_CHECKIN_FLAGS_COLLECTION,
    scope?.siteSlug,
  );

  const byMeeting = new Map<string, ParentCheckin[]>();
  for (const item of checkins) {
    const mid = item.meetingId.trim();
    if (!mid || !item.id.trim() || !item.studentClassAndSeat.trim()) continue;
    const list = byMeeting.get(mid);
    if (list) list.push(item);
    else byMeeting.set(mid, [item]);
  }

  let createdCount = 0;

  for (const [meetingId, items] of byMeeting.entries()) {
    try {
      const existingSnap = await getDocs(
        scope?.siteSlug &&
          scope?.siteOwnerUid &&
          currentUser.uid === scope.siteOwnerUid
          ? query(
              collection(db, parentCheckinFlagsPath),
              where('meetingId', '==', meetingId),
              where('siteOwnerUid', '==', scope.siteOwnerUid),
            )
          : query(
              collection(db, parentCheckinFlagsPath),
              where('meetingId', '==', meetingId),
            ),
      );
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const missing = items.filter((item) => !existingIds.has(item.id));
      if (missing.length === 0) continue;

      const entriesToWrite: Array<{
        flagId: string;
        payload: Record<string, unknown>;
      }> = [];
      for (const item of missing) {
        const studentHash = await hashStudentCheckinKey(
          meetingId,
          item.studentClassAndSeat,
        );
        if (!studentHash) continue;
        const canonicalSeat = extractCanonicalClassSeatLabel(
          item.studentClassAndSeat,
        );
        const seatHash = canonicalSeat
          ? await hashStudentCheckinKey(meetingId, canonicalSeat)
          : '';
        const flagPayload: Record<string, unknown> = {
          meetingId,
          studentHash,
          checkedInAt: serverTimestamp(),
        };
        if (seatHash) {
          flagPayload.seatHash = seatHash;
        }
        if (scope?.siteSlug && scope?.siteOwnerUid) {
          flagPayload.siteOwnerUid = scope.siteOwnerUid.slice(0, 128);
        }
        entriesToWrite.push({flagId: item.id, payload: flagPayload});
      }

      for (let i = 0; i < entriesToWrite.length; i += 400) {
        const chunk = entriesToWrite.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const entry of chunk) {
          batch.set(doc(db, parentCheckinFlagsPath, entry.flagId), entry.payload);
        }
        await batch.commit();
        createdCount += chunk.length;
      }
    } catch {
      // Best-effort admin backfill only
    }
  }

  return createdCount;
}

export async function updateMyCheckinNote(
  params: {
    checkinId: string;
    attendanceStatus?: TeacherAttendanceStatus;
    leaveNote?: string;
    roleOrNote: string;
    userName?: string;
    signatureDataUrl?: string;
    signatureStorageType?: SignatureStorageType;
    signatureDriveFileId?: string;
    signatureSheetId?: string;
    signatureSheetTab?: string;
  },
  scope?: MeetingTenantScope,
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先登入帳號後再修改簽到資料。');
  }

  const updates: Record<string, unknown> = {
    roleOrNote: truncateChars(params.roleOrNote || '', 120),
    updatedAt: serverTimestamp(),
  };
  if (params.attendanceStatus !== undefined) {
    updates.attendanceStatus = normalizeTeacherAttendanceStatus(
      params.attendanceStatus,
    );
  }
  if (params.leaveNote !== undefined) {
    updates.leaveNote = truncateChars(params.leaveNote || '', 200);
  }
  if (params.userName !== undefined && params.userName.trim()) {
    updates.userName = truncateChars(params.userName, 100);
  }
  if (params.signatureDataUrl !== undefined) {
    const nextStatus =
      params.attendanceStatus !== undefined
        ? normalizeTeacherAttendanceStatus(params.attendanceStatus)
        : '出席';
    if (params.signatureDataUrl === '' && isTeacherOnLeaveStatus(nextStatus)) {
      updates.signatureDataUrl = '';
      updates.signatureStorageType = 'firestore';
      updates.signatureDriveFileId = '';
      updates.signatureSheetId = '';
      updates.signatureSheetTab = '';
      updates.signatureArchivedAt = null;
    } else if (!isValidSignatureDataUrl(params.signatureDataUrl)) {
      throw new Error('手寫簽名影像格式無效，請重新簽署後儲存。');
    } else {
      updates.signatureDataUrl = params.signatureDataUrl;
      if (
        isValidExternalSignatureRef(params.signatureDataUrl) &&
        (params.signatureStorageType === 'drive' ||
          params.signatureStorageType === 'sheet')
      ) {
        updates.signatureStorageType = params.signatureStorageType;
        updates.signatureDriveFileId = truncateChars(
          params.signatureDriveFileId || '',
          128,
        );
        updates.signatureSheetId = truncateChars(
          params.signatureSheetId || '',
          200,
        );
        updates.signatureSheetTab = truncateChars(
          params.signatureSheetTab || '',
          100,
        );
        updates.signatureArchivedAt = serverTimestamp();
      } else {
        updates.signatureStorageType = 'firestore';
        updates.signatureDriveFileId = '';
        updates.signatureSheetId = '';
        updates.signatureSheetTab = '';
        updates.signatureArchivedAt = null;
      }
    }
  }

  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const docPath = `${checkinsPath}/${params.checkinId}`;
  try {
    await updateDoc(doc(db, checkinsPath, params.checkinId), updates);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(wrapped, '更新簽到狀態、備註或簽名失敗。');
    }
  }
}

export async function cancelMeetingCheckin(
  checkinId: string,
  scope?: MeetingTenantScope,
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('請先登入帳號。');
  }
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const docPath = `${checkinsPath}/${checkinId}`;
  try {
    const token = getAccessToken();
    if (token) {
      const snap = await getDoc(doc(db, checkinsPath, checkinId));
      const driveId = snap.data()?.signatureDriveFileId;
      if (typeof driveId === 'string' && driveId) {
        void deleteDriveFile(driveId, token);
      }
    }
    await deleteDoc(doc(db, checkinsPath, checkinId));
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(wrapped, '取消簽到失敗。');
    }
  }
}

export interface SignatureReferenceUpdateItem {
  checkinId: string;
  audience: MeetingAudience;
  signatureDataUrl: string;
  signatureStorageType: 'drive' | 'sheet';
  signatureDriveFileId?: string;
  signatureSheetId?: string;
  signatureSheetTab?: string;
}

/**
 * 將已轉存至 Google 雲端硬碟或 Google Sheet 的簽名紀錄回寫 Firestore，
 * 以輕量外部索引取代原本龐大的 Base64 圖檔資料，顯著降低 Firestore 空間佔用。
 */
export async function batchUpdateCheckinSignatureReferencesForAdmin(
  updates: SignatureReferenceUpdateItem[],
  scope?: MeetingTenantScope,
): Promise<void> {
  if (!auth.currentUser || updates.length === 0) return;
  const checkinsPath = resolveMeetingPath(CHECKINS_COLLECTION, scope?.siteSlug);
  const parentCheckinsPath = resolveMeetingPath(
    PARENT_CHECKINS_COLLECTION,
    scope?.siteSlug,
  );
  const BATCH_LIMIT = 400;

  try {
    for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
      const chunk = updates.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const item of chunk) {
        if (!isValidExternalSignatureRef(item.signatureDataUrl)) continue;
        const targetCol =
          item.audience === 'parent' ? parentCheckinsPath : checkinsPath;
        const docRef = doc(db, targetCol, item.checkinId);
        batch.update(docRef, {
          signatureDataUrl: item.signatureDataUrl,
          signatureStorageType: item.signatureStorageType,
          signatureDriveFileId: truncateChars(
            item.signatureDriveFileId || '',
            128,
          ),
          signatureSheetId: truncateChars(item.signatureSheetId || '', 200),
          signatureSheetTab: truncateChars(item.signatureSheetTab || '', 100),
          signatureArchivedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, checkinsPath);
    } catch (wrapped) {
      throw formatFriendlyMeetingError(
        wrapped,
        '更新 Firestore 外部簽名索引失敗。',
      );
    }
  }
}

function escapeSafeCsvCell(raw: string): string {
  const str = String(raw ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildMeetingCheckinsCsv(
  meeting: MeetingSession,
  teacherCheckins: MeetingCheckin[],
  parentCheckins: ParentCheckin[] = [],
): string {
  if (meeting.audience === 'parent') {
    const headers = [
      '序號',
      '活動名稱',
      '活動時間',
      '學生班級 / 座號 / 姓名',
      '家長姓名或稱謂',
      '關係 / 備註',
      '親自手寫簽名狀態',
      '簽到時間',
    ];
    const rows = parentCheckins.map((item, idx) => {
      const dt = new Date(item.checkedInAtMs).toLocaleString('zh-TW', {
        hour12: false,
      });
      return [
        String(idx + 1),
        meeting.title,
        meeting.meetingDate,
        item.studentClassAndSeat,
        item.parentName,
        item.relationshipOrNote,
        isValidSignatureDataUrl(item.signatureDataUrl)
          ? '已親自手寫簽名'
          : '尚未附簽名',
        dt,
      ]
        .map(escapeSafeCsvCell)
        .join(',');
    });
    return '\uFEFF' + [headers.map(escapeSafeCsvCell).join(','), ...rows].join('\n');
  }

  const headers = [
    '序號',
    '會議名稱',
    '會議時間',
    '教師姓名',
    '校內信箱',
    '簽到 / 請假狀態',
    '職務或年段備註',
    '請假 / 出席備註',
    '親自手寫簽名狀態',
    '簽到 / 登記時間',
  ];
  const leaveCounts: Record<string, number> = {
    公假: 0,
    事假: 0,
    病假: 0,
    其他請假: 0,
  };
  let presentCount = 0;

  const rows = teacherCheckins.map((item, idx) => {
    const dt = new Date(item.checkedInAtMs).toLocaleString('zh-TW', {
      hour12: false,
    });
    const status = normalizeTeacherAttendanceStatus(item.attendanceStatus);
    if (isTeacherOnLeaveStatus(status)) {
      leaveCounts[status] = (leaveCounts[status] ?? 0) + 1;
    } else {
      presentCount += 1;
    }
    const sigState = isValidSignatureDataUrl(item.signatureDataUrl)
      ? '已親自手寫簽名'
      : isTeacherOnLeaveStatus(status)
        ? `請假免簽名（${status}）`
        : '尚未附簽名';
    return [
      String(idx + 1),
      meeting.title,
      meeting.meetingDate,
      item.userName,
      item.userEmail,
      status,
      item.roleOrNote,
      item.leaveNote,
      sigState,
      dt,
    ]
      .map(escapeSafeCsvCell)
      .join(',');
  });

  const leaveTotal = teacherCheckins.length - presentCount;
  const leaveBreakdown = Object.entries(leaveCounts)
    .filter(([, cnt]) => cnt > 0)
    .map(([label, cnt]) => `${label} ${cnt} 人`)
    .join('、');
  const summaryRow = [
    '統計',
    meeting.title,
    meeting.meetingDate,
    `總計 ${teacherCheckins.length} 人`,
    '',
    `出席 ${presentCount} 人 / 請假 ${leaveTotal} 人`,
    leaveBreakdown || '無請假人員',
    '',
    '',
    '',
  ]
    .map(escapeSafeCsvCell)
    .join(',');

  const approvalHeaderRow = [
    '核章欄',
    '教學組長（簽章）',
    '',
    '教務主任（簽章）',
    '',
    '校長（簽章）',
    '',
    '',
    '',
    '',
  ]
    .map(escapeSafeCsvCell)
    .join(',');

  const approvalBlankRow = new Array(10)
    .fill('')
    .map(escapeSafeCsvCell)
    .join(',');

  return (
    '\uFEFF' +
    [
      headers.map(escapeSafeCsvCell).join(','),
      ...rows,
      '',
      summaryRow,
      '',
      approvalHeaderRow,
      approvalBlankRow,
    ].join('\n')
  );
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveExportSignatureSrc(
  rawSig: string,
  resolvedSignatures?: Record<string, string>,
): string {
  if (!rawSig) return '';
  if (rawSig.startsWith('sheet://')) {
    return resolvedSignatures?.[rawSig] || '';
  }
  if (isValidSignatureDataUrl(rawSig)) return rawSig;
  return '';
}

export function buildPrintableMeetingSheetHtml(
  meeting: MeetingSession,
  teacherCheckins: MeetingCheckin[],
  parentCheckins: ParentCheckin[] = [],
  resolvedSignatures?: Record<string, string>,
): string {
  const isParent = meeting.audience === 'parent';
  const count = isParent ? parentCheckins.length : teacherCheckins.length;
  const teacherLeaveBreakdown: Record<string, number> = {
    公假: 0,
    事假: 0,
    病假: 0,
    其他請假: 0,
  };
  let teacherLeaveCount = 0;
  if (!isParent) {
    for (const item of teacherCheckins) {
      const status = normalizeTeacherAttendanceStatus(item.attendanceStatus);
      if (isTeacherOnLeaveStatus(status)) {
        teacherLeaveCount += 1;
        teacherLeaveBreakdown[status] = (teacherLeaveBreakdown[status] ?? 0) + 1;
      }
    }
  }
  const teacherPresentCount = teacherCheckins.length - teacherLeaveCount;
  const leaveDetailStr = Object.entries(teacherLeaveBreakdown)
    .filter(([, cnt]) => cnt > 0)
    .map(([label, cnt]) => `${label} ${cnt}`)
    .join('、');

  const rowsHtml = isParent
    ? parentCheckins
        .map((item, idx) => {
          const dt = new Date(item.checkedInAtMs).toLocaleString('zh-TW', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          const imgSrc = resolveExportSignatureSrc(
            item.signatureDataUrl,
            resolvedSignatures,
          );
          const sigCell = imgSrc
            ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.parentName)}親筆簽名" class="sig-img" />`
            : isValidSignatureDataUrl(item.signatureDataUrl)
              ? '<span class="muted">（簽名已存於外部 Sheet）</span>'
              : '<span class="muted">（尚未附手寫簽名）</span>';
          return `
        <tr>
          <td class="num">${idx + 1}</td>
          <td class="name">${escapeHtml(item.studentClassAndSeat)}</td>
          <td class="name">${escapeHtml(item.parentName)}</td>
          <td class="note">${escapeHtml(item.relationshipOrNote || '—')}</td>
          <td class="sig">${sigCell}</td>
          <td class="time">${escapeHtml(dt)}</td>
        </tr>`;
        })
        .join('\n')
    : teacherCheckins
        .map((item, idx) => {
          const dt = new Date(item.checkedInAtMs).toLocaleString('zh-TW', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          const status = normalizeTeacherAttendanceStatus(item.attendanceStatus);
          const isLeave = isTeacherOnLeaveStatus(status);
          const combinedNote = [item.roleOrNote, item.leaveNote]
            .filter((part) => Boolean(part && part.trim()))
            .join('｜');
          const imgSrc = resolveExportSignatureSrc(
            item.signatureDataUrl,
            resolvedSignatures,
          );
          const sigCell = imgSrc
            ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.userName)}親筆簽名" class="sig-img" />`
            : isLeave
              ? `<span class="leave-badge">請假：${escapeHtml(status)}</span>`
              : isValidSignatureDataUrl(item.signatureDataUrl)
                ? '<span class="muted">（簽名已存於外部 Sheet）</span>'
                : '<span class="muted">（尚未附手寫簽名）</span>';
          return `
        <tr class="${isLeave ? 'leave-row' : ''}">
          <td class="num">${idx + 1}</td>
          <td class="name">${escapeHtml(item.userName)}</td>
          <td class="email">${escapeHtml(
            item.userEmail || (isLeave ? '（管理員代登）' : '（現場協助簽到）'),
          )}</td>
          <td class="note">${escapeHtml(status)}${combinedNote ? `｜${escapeHtml(combinedNote)}` : ''}</td>
          <td class="sig">${sigCell}</td>
          <td class="time">${escapeHtml(dt)}</td>
        </tr>`;
        })
        .join('\n');

  const schoolBanner = isParent
    ? '臺北市西門國小 · 學校日／親師活動家長出席簽到表'
    : '臺北市西門國小數學領域教師社群 · PesMath 會議出席簽到表';
  const countSummary = isParent
    ? `${count} 位家長`
    : teacherLeaveCount > 0
      ? `${count} 位教師（出席 ${teacherPresentCount}・請假 ${teacherLeaveCount}${leaveDetailStr ? `：${leaveDetailStr}` : ''}）`
      : `${count} 位教師（全數出席）`;
  const colHeaders = isParent
    ? ['學生班級 / 姓名', '家長姓名', '關係 / 備註']
    : ['教師姓名', '教師帳號信箱', '出席狀態 / 職務與請假備註'];

  const approvalBlockHtml = !isParent
    ? `
    <div class="approval-wrap">
      <table class="approval-table">
        <thead>
          <tr>
            <th>教學組長</th>
            <th>教務主任</th>
            <th>校長</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="seal-box"></td>
            <td class="seal-box"></td>
            <td class="seal-box"></td>
          </tr>
        </tbody>
      </table>
    </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>簽到表｜${escapeHtml(meeting.title)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif;
      color: #1c1917;
      background: #f5f5f4;
      margin: 0;
      padding: 20px;
    }
    .toolbar {
      max-width: 900px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: #ffffff;
      border: 1px solid #d6d3d1;
      border-radius: 10px;
      padding: 10px 16px;
    }
    .toolbar-btn {
      background: #1e3a8a;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .sheet {
      max-width: 900px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #d6d3d1;
      border-radius: 10px;
      padding: 24px 28px;
    }
    .school { font-size: 12px; color: #1e3a8a; font-weight: 700; letter-spacing: 0.08em; }
    h1 { font-size: 20px; margin: 6px 0 12px; }
    .meta {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 16px;
      font-size: 12px;
      color: #44403c;
      background: #fafaf9;
      border: 1px solid #e7e5e4;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 16px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th, td {
      border: 1px solid #d6d3d1;
      padding: 8px 10px;
      vertical-align: middle;
      text-align: left;
    }
    th {
      background: #f5f5f4;
      font-weight: 700;
      color: #292524;
    }
    tr.leave-row { background: #fffbeb; }
    td.num { width: 42px; text-align: center; font-variant-numeric: tabular-nums; }
    td.name { width: 140px; font-weight: 600; }
    td.email { width: 190px; font-size: 11px; color: #57534e; word-break: break-all; }
    td.note { width: 140px; }
    td.sig { width: 170px; background: #ffffff; text-align: center; }
    td.time { width: 125px; font-size: 11px; font-variant-numeric: tabular-nums; }
    .sig-img {
      max-width: 150px;
      max-height: 54px;
      object-fit: contain;
      display: inline-block;
    }
    .muted { color: #a8a29e; font-size: 11px; }
    .leave-badge {
      display: inline-block;
      padding: 3px 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      color: #92400e;
      background: #fef3c7;
      border: 1px solid #fcd34d;
    }
    .approval-wrap {
      margin-top: 22px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .approval-table th {
      width: 33.33%;
      text-align: center;
      background: #f5f2eb;
      font-size: 13px;
      padding: 8px 12px;
    }
    .approval-table td.seal-box {
      height: 76px;
      background: #ffffff;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span style="font-size:13px;color:#44403c;">${escapeHtml(schoolBanner)}（可直接列印或存為 PDF）</span>
    <button type="button" class="toolbar-btn" onclick="window.print()">列印 / 另存為 PDF</button>
  </div>
  <div class="sheet">
    <div class="school">${escapeHtml(schoolBanner)}</div>
    <h1>${escapeHtml(meeting.title)}</h1>
    <div class="meta">
      <div><strong>學年度：</strong>${escapeHtml(meeting.academicYear)}</div>
      <div><strong>活動時間：</strong>${escapeHtml(meeting.meetingDate)}</div>
      <div><strong>地點：</strong>${escapeHtml(meeting.location || '西門國小')}</div>
      <div><strong>簽到統計：</strong>${escapeHtml(countSummary)}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="text-align:center;">#</th>
          <th>${escapeHtml(colHeaders[0])}</th>
          <th>${escapeHtml(colHeaders[1])}</th>
          <th>${escapeHtml(colHeaders[2])}</th>
          <th style="text-align:center;">親自手寫簽名</th>
          <th>簽到時間</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
    ${approvalBlockHtml}
  </div>
</body>
</html>`;
}
