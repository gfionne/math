import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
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
import {
  DEFAULT_SITE_PRIMARY_COLOR,
  DEFAULT_SITE_TEMPLATE,
  normalizeHexColor,
  normalizeSiteTemplate,
} from '../config/siteConfig';
import {
  TeacherSiteConfig,
  TeacherSiteEnabledChannels,
  TeacherSiteNotification,
  TeacherSiteRequest,
  TeacherSiteStatus,
} from '../types/journal';
import {
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType,
} from './firestoreSync';
import {auth, db} from './googleAuth';
import {
  sanitizeRichInlineHtml,
  stripRichInlineText,
} from '../utils/richInlineText';

function sanitizeTeacherFooterRichText(
  raw: unknown,
  multiline: boolean,
  maxLen: number,
): string {
  const cleaned = sanitizeRichInlineHtml(String(raw ?? '').trim(), multiline);
  if (cleaned.length <= maxLen) return cleaned;
  return stripRichInlineText(cleaned).trim().slice(0, maxLen);
}

const TEACHER_SITE_REQUESTS_COLLECTION = 'teacherSiteRequests';
const TEACHER_SITES_COLLECTION = 'teacherSites';
const TEACHER_NOTIFICATIONS_COLLECTION = 'teacherNotifications';

export const RESERVED_SITE_SLUGS = new Set([
  'main',
  'admin',
  'admins',
  'pesmath',
  'api',
  'test',
  'null',
  'undefined',
  'system',
  'root',
  'new',
  'login',
]);

export const DEFAULT_TEACHER_SITE_CHANNELS: TeacherSiteEnabledChannels = {
  journal: true,
  classBoard: true,
  meetings: false, // 預設隱藏會議簽到與紀錄，可由申請教師自行開啟
  resources: false,
  assessment: false,
};

export function normalizeSiteSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function validateSiteSlug(raw: string): {
  valid: boolean;
  slug: string;
  error?: string;
} {
  const slug = raw.trim().toLowerCase();
  if (slug.length < 3 || slug.length > 32) {
    return {
      valid: false,
      slug,
      error: '網址代碼需為 3 至 32 個字元。',
    };
  }
  if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(slug)) {
    return {
      valid: false,
      slug,
      error: '網址代碼僅能使用小寫英文字母、數字與連字號（-），且需以英數字開頭。',
    };
  }
  if (RESERVED_SITE_SLUGS.has(slug)) {
    return {
      valid: false,
      slug,
      error: '此代碼為系統保留名稱，請改用其他代碼（例如 lin-math 或 class502）。',
    };
  }
  return {valid: true, slug};
}

export function buildTeacherSiteUrl(siteSlug: string): string {
  if (typeof window === 'undefined') {
    return `?site=${encodeURIComponent(siteSlug)}`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('site', siteSlug);
  return url.toString();
}

function toTimestampMs(raw: unknown): number {
  if (raw instanceof Timestamp) return raw.toMillis();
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
  if (!raw) return null;
  if (raw instanceof Timestamp) return raw.toMillis();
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

function truncateChars(value: string, maxLen: number): string {
  const trimmed = value.trim();
  return trimmed.length <= maxLen ? trimmed : trimmed.slice(0, maxLen);
}

function formatFriendlyError(err: unknown, fallback: string): Error {
  if (isFirestoreQuotaError(err)) {
    return new Error(
      'Firestore_QUOTA_EXCEEDED: 雲端資料庫今日免費讀寫額度已達上限，請明日再試。',
    );
  }
  if (err instanceof Error) return err;
  return new Error(fallback);
}

function mapDocToTeacherSiteRequest(
  id: string,
  d: Record<string, unknown>,
): TeacherSiteRequest {
  const status =
    d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending';
  return {
    id,
    ownerUid: String(d.ownerUid ?? id),
    ownerEmail: String(d.ownerEmail ?? ''),
    applicantName: String(d.applicantName ?? ''),
    requestedSlug: String(d.requestedSlug ?? ''),
    siteTitle: String(d.siteTitle ?? ''),
    siteSubtitle: String(d.siteSubtitle ?? ''),
    purpose: String(d.purpose ?? ''),
    status,
    reviewNote: String(d.reviewNote ?? ''),
    reviewedByUid: String(d.reviewedByUid ?? ''),
    createdAtMs: toTimestampMs(d.createdAt),
    updatedAtMs: toTimestampMs(d.updatedAt),
    reviewedAtMs: toOptionalTimestampMs(d.reviewedAt),
  };
}

function buildNotificationDocId(recipientUid: string): string {
  const safeUid = recipientUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return `notif_${safeUid}_${Date.now()}`.slice(0, 128);
}

function mapDocToTeacherSiteNotification(
  id: string,
  d: Record<string, unknown>,
): TeacherSiteNotification {
  return {
    id,
    recipientUid: String(d.recipientUid ?? ''),
    recipientEmail: String(d.recipientEmail ?? ''),
    applicantName: String(d.applicantName ?? ''),
    requestedSlug: String(d.requestedSlug ?? ''),
    siteTitle: String(d.siteTitle ?? ''),
    previousStatus: 'pending',
    newStatus: d.newStatus === 'rejected' ? 'rejected' : 'approved',
    reviewNote: String(d.reviewNote ?? ''),
    reviewedByUid: String(d.reviewedByUid ?? ''),
    isRead: Boolean(d.isRead),
    createdAtMs: toTimestampMs(d.createdAt),
    readAtMs: toOptionalTimestampMs(d.readAt),
  };
}

function sanitizeEnabledChannels(raw: unknown): TeacherSiteEnabledChannels {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    journal: obj.journal !== false,
    classBoard: obj.classBoard !== false,
    meetings: obj.meetings === true,
    resources: obj.resources === true,
    assessment: obj.assessment === true,
  };
}

function mapDocToTeacherSiteConfig(
  id: string,
  d: Record<string, unknown>,
): TeacherSiteConfig {
  const lockedCats = Array.isArray(d.lockedCategories)
    ? d.lockedCategories
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 20)
    : undefined;
  const customCats = Array.isArray(d.customCategories)
    ? Array.from(
        new Set(
          d.customCategories
            .filter((c): c is string => typeof c === 'string')
            .map((c) => c.trim().slice(0, 40))
            .filter(Boolean),
        ),
      ).slice(0, 30)
    : undefined;
  const customTags = Array.isArray(d.customTopicTags)
    ? Array.from(
        new Set(
          d.customTopicTags
            .filter((c): c is string => typeof c === 'string')
            .map((c) => c.trim().slice(0, 40))
            .filter(Boolean),
        ),
      ).slice(0, 30)
    : undefined;
  const customInteractiveTags = Array.isArray(d.customInteractiveTags)
    ? Array.from(
        new Set(
          d.customInteractiveTags
            .filter((c): c is string => typeof c === 'string')
            .map((c) => c.trim().slice(0, 40))
            .filter(Boolean),
        ),
      ).slice(0, 30)
    : undefined;
  const lockedNavs = Array.isArray(d.lockedNavOptions)
    ? d.lockedNavOptions
        .filter((n): n is string => typeof n === 'string')
        .map((n) => n.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 10)
    : undefined;

  return {
    siteSlug: String(d.siteSlug ?? id),
    ownerUid: String(d.ownerUid ?? ''),
    ownerEmail: String(d.ownerEmail ?? ''),
    ownerName: String(d.ownerName ?? ''),
    status: d.status === 'suspended' ? 'suspended' : 'active',
    spreadsheetId: String(d.spreadsheetId ?? ''),
    tabName: String(d.tabName ?? 'Posts') || 'Posts',
    classBoardTabName: String(d.classBoardTabName ?? 'ClassBoard') || 'ClassBoard',
    siteTitle: String(d.siteTitle ?? '教師教學空間'),
    siteSubtitle: String(d.siteSubtitle ?? ''),
    heroHeading: String(d.heroHeading ?? ''),
    heroDescription: String(d.heroDescription ?? ''),
    sitePrimaryColor: normalizeHexColor(
      d.sitePrimaryColor,
      DEFAULT_SITE_PRIMARY_COLOR,
    ),
    siteTemplate: normalizeSiteTemplate(
      d.siteTemplate,
      DEFAULT_SITE_TEMPLATE,
    ),
    autoDynamicTitle: Boolean(d.autoDynamicTitle ?? true),
    autoTitleFromSheet: Boolean(d.autoTitleFromSheet ?? false),
    enabledChannels: sanitizeEnabledChannels(d.enabledChannels),
    ...(lockedCats !== undefined ? {lockedCategories: lockedCats} : {}),
    ...(customCats !== undefined ? {customCategories: customCats} : {}),
    ...(customTags !== undefined ? {customTopicTags: customTags} : {}),
    ...(customInteractiveTags !== undefined ? {customInteractiveTags} : {}),
    ...(lockedNavs !== undefined ? {lockedNavOptions: lockedNavs} : {}),
    ...(d.signatureStorageTarget === 'drive' ||
    d.signatureStorageTarget === 'sheet'
      ? {signatureStorageTarget: d.signatureStorageTarget}
      : {}),
    ...(typeof d.signatureSheetId === 'string' && d.signatureSheetId.trim()
      ? {signatureSheetId: d.signatureSheetId.trim().slice(0, 200)}
      : {}),
    ...(typeof d.signatureSheetTabName === 'string' &&
    d.signatureSheetTabName.trim()
      ? {signatureSheetTabName: d.signatureSheetTabName.trim().slice(0, 100)}
      : {}),
    ...(typeof d.signatureDriveFolderName === 'string' &&
    d.signatureDriveFolderName.trim()
      ? {
          signatureDriveFolderName: d.signatureDriveFolderName
            .trim()
            .slice(0, 80),
        }
      : {}),
    ...(typeof d.footerTitle === 'string'
      ? {footerTitle: sanitizeTeacherFooterRichText(d.footerTitle, false, 4000)}
      : {}),
    ...(normalizeHexColor(d.footerTitleColor, '')
      ? {footerTitleColor: normalizeHexColor(d.footerTitleColor, '')}
      : {}),
    ...(typeof d.footerCopyright === 'string'
      ? {
          footerCopyright: sanitizeTeacherFooterRichText(
            d.footerCopyright,
            false,
            4000,
          ),
        }
      : {}),
    ...(typeof d.footerContactEmail === 'string'
      ? {footerContactEmail: d.footerContactEmail.trim().slice(0, 160)}
      : {}),
    ...(typeof d.footerExtraNote === 'string'
      ? {
          footerExtraNote: sanitizeTeacherFooterRichText(
            d.footerExtraNote,
            true,
            6000,
          ),
        }
      : {}),
    createdAtMs: toTimestampMs(d.createdAt),
    updatedAtMs: toTimestampMs(d.updatedAt),
    updatedByUid: String(d.updatedByUid ?? ''),
  };
}

export async function checkSiteSlugAvailable(rawSlug: string): Promise<{
  available: boolean;
  slug: string;
  reason?: string;
}> {
  const check = validateSiteSlug(rawSlug);
  if (!check.valid) {
    return {available: false, slug: check.slug, reason: check.error};
  }
  const path = `${TEACHER_SITES_COLLECTION}/${check.slug}`;
  try {
    const snap = await getDoc(doc(db, TEACHER_SITES_COLLECTION, check.slug));
    if (snap.exists()) {
      return {
        available: false,
        slug: check.slug,
        reason: '此網址代碼已被其他教師使用，請更換其他代碼。',
      };
    }
    return {available: true, slug: check.slug};
  } catch {
    // Fallback if unauthenticated or transient read issue
    return {available: true, slug: check.slug};
  }
}

export function subscribeMyTeacherSiteRequest(
  userUid: string,
  onUpdate: (req: TeacherSiteRequest | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!auth.currentUser || !userUid) {
    onUpdate(null);
    return () => {};
  }
  const path = `${TEACHER_SITE_REQUESTS_COLLECTION}/${userUid}`;
  return onSnapshot(
    doc(db, TEACHER_SITE_REQUESTS_COLLECTION, userUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(
        mapDocToTeacherSiteRequest(
          snap.id,
          snap.data() as Record<string, unknown>,
        ),
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(formatFriendlyError(wrapped, '讀取個人網站申請狀態失敗。'));
      }
    },
  );
}

export function subscribeMyTeacherNotifications(
  userUid: string,
  onUpdate: (items: TeacherSiteNotification[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!auth.currentUser || !userUid) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, TEACHER_NOTIFICATIONS_COLLECTION),
    where('recipientUid', '==', userUid),
    limit(20),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((snap) =>
          mapDocToTeacherSiteNotification(
            snap.id,
            snap.data() as Record<string, unknown>,
          ),
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.LIST,
          TEACHER_NOTIFICATIONS_COLLECTION,
        );
      } catch (wrapped) {
        onError?.(formatFriendlyError(wrapped, '讀取網站審核通知失敗。'));
      }
    },
  );
}

export async function markTeacherNotificationRead(
  notificationId: string,
): Promise<void> {
  if (!auth.currentUser || !notificationId) return;
  const path = `${TEACHER_NOTIFICATIONS_COLLECTION}/${notificationId}`;
  try {
    await updateDoc(doc(db, TEACHER_NOTIFICATIONS_COLLECTION, notificationId), {
      isRead: true,
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeMyTeacherSite(
  userUid: string,
  onUpdate: (site: TeacherSiteConfig | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!auth.currentUser || !userUid) {
    onUpdate(null);
    return () => {};
  }
  const q = query(
    collection(db, TEACHER_SITES_COLLECTION),
    where('ownerUid', '==', userUid),
    limit(1),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onUpdate(null);
        return;
      }
      const first = snapshot.docs[0];
      onUpdate(
        mapDocToTeacherSiteConfig(
          first.id,
          first.data() as Record<string, unknown>,
        ),
      );
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.LIST,
          TEACHER_SITES_COLLECTION,
        );
      } catch (wrapped) {
        onError?.(formatFriendlyError(wrapped, '讀取我的個人網站設定失敗。'));
      }
    },
  );
}

export function subscribeTeacherSiteBySlug(
  siteSlug: string,
  onUpdate: (site: TeacherSiteConfig | null, notFound: boolean) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const cleanSlug = siteSlug.trim().toLowerCase();
  if (!cleanSlug) {
    onUpdate(null, true);
    return () => {};
  }
  const path = `${TEACHER_SITES_COLLECTION}/${cleanSlug}`;
  return onSnapshot(
    doc(db, TEACHER_SITES_COLLECTION, cleanSlug),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null, true);
        return;
      }
      onUpdate(
        mapDocToTeacherSiteConfig(
          snap.id,
          snap.data() as Record<string, unknown>,
        ),
        false,
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(
          formatFriendlyError(wrapped, '此教師網站尚未開通或暫時停用。'),
        );
      }
    },
  );
}

export async function submitTeacherSiteRequest(input: {
  applicantName: string;
  requestedSlug: string;
  siteTitle: string;
  siteSubtitle: string;
  purpose: string;
  isResubmit?: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    throw new Error('請先以學校 Google 帳號登入並完成驗證。');
  }
  const slugCheck = validateSiteSlug(input.requestedSlug);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.error || '網址代碼格式不正確。');
  }

  const applicantName = truncateChars(input.applicantName, 80);
  const siteTitle = truncateChars(input.siteTitle, 120);
  const siteSubtitle = truncateChars(input.siteSubtitle, 200);
  const purpose = truncateChars(input.purpose, 500);
  if (!applicantName || !siteTitle || !purpose) {
    throw new Error('請填寫教師姓名、網站名稱與申請用途。');
  }

  const availability = await checkSiteSlugAvailable(slugCheck.slug);
  if (!availability.available) {
    throw new Error(availability.reason || '此網址代碼已被使用。');
  }

  const ref = doc(db, TEACHER_SITE_REQUESTS_COLLECTION, user.uid);
  const path = `${TEACHER_SITE_REQUESTS_COLLECTION}/${user.uid}`;

  try {
    let shouldUpdateRejected = Boolean(input.isResubmit);
    if (!shouldUpdateRejected) {
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          const existingStatus = String(existingSnap.data()?.status ?? '');
          if (existingStatus === 'pending') {
            throw new Error('您已送出一筆申請，目前正等待管理員審核中。');
          }
          if (existingStatus === 'rejected') {
            shouldUpdateRejected = true;
          }
        }
      } catch (lookupErr) {
        if (
          lookupErr instanceof Error &&
          lookupErr.message.includes('等待管理員審核')
        ) {
          throw lookupErr;
        }
        // Ignore transient lookup error and proceed with create
      }
    }

    if (shouldUpdateRejected) {
      await updateDoc(ref, {
        applicantName,
        requestedSlug: slugCheck.slug,
        siteTitle,
        siteSubtitle,
        purpose,
        status: 'pending',
        reviewNote: '',
        reviewedByUid: '',
        reviewedAt: null,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid: user.uid,
        ownerEmail: user.email.toLowerCase(),
        applicantName,
        requestedSlug: slugCheck.slug,
        siteTitle,
        siteSubtitle,
        purpose,
        status: 'pending',
        reviewNote: '',
        reviewedByUid: '',
        reviewedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('等待管理員審核')
    ) {
      throw error;
    }
    handleFirestoreError(
      error,
      input.isResubmit ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export function subscribeAllSiteRequestsForAdmin(
  onUpdate: (requests: TeacherSiteRequest[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!auth.currentUser) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, TEACHER_SITE_REQUESTS_COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((snap) =>
        mapDocToTeacherSiteRequest(
          snap.id,
          snap.data() as Record<string, unknown>,
        ),
      );
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.LIST,
          TEACHER_SITE_REQUESTS_COLLECTION,
        );
      } catch (wrapped) {
        onError?.(formatFriendlyError(wrapped, '讀取教師網站申請清單失敗。'));
      }
    },
  );
}

export function subscribeAllTeacherSitesForAdmin(
  onUpdate: (sites: TeacherSiteConfig[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!auth.currentUser) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, TEACHER_SITES_COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((snap) =>
        mapDocToTeacherSiteConfig(
          snap.id,
          snap.data() as Record<string, unknown>,
        ),
      );
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.LIST,
          TEACHER_SITES_COLLECTION,
        );
      } catch (wrapped) {
        onError?.(formatFriendlyError(wrapped, '讀取已開通教師網站清單失敗。'));
      }
    },
  );
}

export async function approveTeacherSiteRequest(
  req: TeacherSiteRequest,
  reviewNote = '已核准開通個人教學網站與專屬班網空間',
): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) {
    throw new Error('請先以管理員身分登入。');
  }
  const slugCheck = validateSiteSlug(req.requestedSlug);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.error || '申請網址代碼不合法。');
  }

  const siteRef = doc(db, TEACHER_SITES_COLLECTION, slugCheck.slug);
  const existingSite = await getDoc(siteRef);
  if (existingSite.exists()) {
    throw new Error(
      `網址代碼「${slugCheck.slug}」已被其他網站占用，請先退回並請申請教師改用其他代碼。`,
    );
  }

  const requestRef = doc(db, TEACHER_SITE_REQUESTS_COLLECTION, req.ownerUid);
  const notificationRef = doc(
    db,
    TEACHER_NOTIFICATIONS_COLLECTION,
    buildNotificationDocId(req.ownerUid),
  );
  const cleanNote = truncateChars(reviewNote, 300);
  const subtitle =
    truncateChars(req.siteSubtitle, 200) ||
    `${req.applicantName} 老師 · 教學專欄與班級聯絡網`;
  const heroHeading = truncateChars(req.siteTitle, 200);
  const heroDescription = `${req.applicantName} 老師的專屬教學與班網空間，提供教學專欄、聯絡簿、最新消息、行事曆與檔案下載服務。`;

  const batch = writeBatch(db);
  batch.set(siteRef, {
    siteSlug: slugCheck.slug,
    ownerUid: req.ownerUid,
    ownerEmail: req.ownerEmail.toLowerCase(),
    ownerName: truncateChars(req.applicantName, 80),
    status: 'active',
    spreadsheetId: '',
    tabName: 'Posts',
    classBoardTabName: 'ClassBoard',
    siteTitle: truncateChars(req.siteTitle, 120),
    siteSubtitle: subtitle,
    heroHeading,
    heroDescription: truncateChars(heroDescription, 1000),
    sitePrimaryColor: DEFAULT_SITE_PRIMARY_COLOR,
    siteTemplate: DEFAULT_SITE_TEMPLATE,
    autoDynamicTitle: true,
    autoTitleFromSheet: false,
    enabledChannels: {...DEFAULT_TEACHER_SITE_CHANNELS},
    lockedCategories: [],
    lockedNavOptions: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedByUid: adminUser.uid,
  });
  batch.update(requestRef, {
    status: 'approved',
    reviewNote: cleanNote,
    reviewedByUid: adminUser.uid,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(notificationRef, {
    recipientUid: req.ownerUid,
    recipientEmail: req.ownerEmail.toLowerCase(),
    applicantName: truncateChars(req.applicantName, 80),
    requestedSlug: slugCheck.slug,
    siteTitle: truncateChars(req.siteTitle, 120),
    previousStatus: 'pending',
    newStatus: 'approved',
    reviewNote: cleanNote,
    reviewedByUid: adminUser.uid,
    isRead: false,
    createdAt: serverTimestamp(),
    readAt: null,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${TEACHER_SITES_COLLECTION}/${slugCheck.slug}`,
    );
  }
}

export async function rejectTeacherSiteRequest(
  reqOrUid: TeacherSiteRequest | string,
  reviewNote: string,
): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('請先以管理員身分登入。');

  let targetReq: TeacherSiteRequest;
  if (typeof reqOrUid === 'string') {
    const reqSnap = await getDoc(
      doc(db, TEACHER_SITE_REQUESTS_COLLECTION, reqOrUid),
    );
    if (!reqSnap.exists()) {
      throw new Error('找不到該教師網站申請紀錄。');
    }
    targetReq = mapDocToTeacherSiteRequest(
      reqSnap.id,
      reqSnap.data() as Record<string, unknown>,
    );
  } else {
    targetReq = reqOrUid;
  }

  const cleanNote = truncateChars(
    reviewNote || '請修改申請代碼或說明後重新送出申請。',
    300,
  );
  const requestRef = doc(
    db,
    TEACHER_SITE_REQUESTS_COLLECTION,
    targetReq.ownerUid,
  );
  const notificationRef = doc(
    db,
    TEACHER_NOTIFICATIONS_COLLECTION,
    buildNotificationDocId(targetReq.ownerUid),
  );
  const path = `${TEACHER_SITE_REQUESTS_COLLECTION}/${targetReq.ownerUid}`;

  const batch = writeBatch(db);
  batch.update(requestRef, {
    status: 'rejected',
    reviewNote: cleanNote,
    reviewedByUid: adminUser.uid,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(notificationRef, {
    recipientUid: targetReq.ownerUid,
    recipientEmail: targetReq.ownerEmail.toLowerCase(),
    applicantName: truncateChars(targetReq.applicantName, 80),
    requestedSlug: targetReq.requestedSlug,
    siteTitle: truncateChars(targetReq.siteTitle, 120),
    previousStatus: 'pending',
    newStatus: 'rejected',
    reviewNote: cleanNote,
    reviewedByUid: adminUser.uid,
    isRead: false,
    createdAt: serverTimestamp(),
    readAt: null,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setTeacherSiteStatus(
  siteSlug: string,
  status: TeacherSiteStatus,
): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('請先以管理員身分登入。');
  const path = `${TEACHER_SITES_COLLECTION}/${siteSlug}`;
  try {
    await updateDoc(doc(db, TEACHER_SITES_COLLECTION, siteSlug), {
      status,
      updatedAt: serverTimestamp(),
      updatedByUid: adminUser.uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherSiteByAdmin(
  siteOrSlug: string | TeacherSiteConfig,
): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('請先以管理員身分登入。');
  const siteSlug =
    typeof siteOrSlug === 'string' ? siteOrSlug : siteOrSlug.siteSlug;
  let ownerUid = typeof siteOrSlug === 'string' ? '' : siteOrSlug.ownerUid;
  const siteRef = doc(db, TEACHER_SITES_COLLECTION, siteSlug);
  const path = `${TEACHER_SITES_COLLECTION}/${siteSlug}`;
  try {
    if (!ownerUid) {
      const siteSnap = await getDoc(siteRef);
      if (siteSnap.exists()) {
        ownerUid = String(siteSnap.data()?.ownerUid ?? '');
      }
    }
    const batch = writeBatch(db);
    batch.delete(siteRef);
    if (ownerUid) {
      const reqRef = doc(db, TEACHER_SITE_REQUESTS_COLLECTION, ownerUid);
      const reqSnap = await getDoc(reqRef);
      if (reqSnap.exists()) {
        batch.delete(reqRef);
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteTeacherSiteRequestByAdmin(
  ownerUid: string,
): Promise<void> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('請先以管理員身分登入。');
  const cleanUid = ownerUid.trim();
  if (!cleanUid) throw new Error('找不到要刪除的申請紀錄識別碼。');
  const path = `${TEACHER_SITE_REQUESTS_COLLECTION}/${cleanUid}`;
  try {
    await deleteDoc(doc(db, TEACHER_SITE_REQUESTS_COLLECTION, cleanUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTeacherSiteConfig(
  siteSlug: string,
  config: TeacherSiteConfig,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('請先完成 Google 登入驗證，才能儲存個人網站設定。');
  }
  const path = `${TEACHER_SITES_COLLECTION}/${siteSlug}`;
  const sanitizedLockedCategories = Array.isArray(config.lockedCategories)
    ? Array.from(
        new Set(
          config.lockedCategories
            .map((c) => String(c).trim().slice(0, 60))
            .filter(Boolean),
        ),
      ).slice(0, 20)
    : [];
  const sanitizedLockedNavOptions = Array.isArray(config.lockedNavOptions)
    ? Array.from(
        new Set(
          config.lockedNavOptions
            .map((n) => String(n).trim().slice(0, 40))
            .filter(Boolean),
        ),
      ).slice(0, 10)
    : [];

  const payload: Record<string, unknown> = {
    ownerName: truncateChars(config.ownerName || '教師', 80),
    spreadsheetId: truncateChars(config.spreadsheetId || '', 200),
    tabName: truncateChars(config.tabName || 'Posts', 100) || 'Posts',
    classBoardTabName:
      truncateChars(config.classBoardTabName || 'ClassBoard', 100) ||
      'ClassBoard',
    siteTitle: truncateChars(config.siteTitle || '教師教學空間', 120),
    siteSubtitle: truncateChars(config.siteSubtitle || '', 200),
    heroHeading: truncateChars(config.heroHeading || '', 200),
    heroDescription: truncateChars(config.heroDescription || '', 1000),
    sitePrimaryColor: normalizeHexColor(
      config.sitePrimaryColor,
      DEFAULT_SITE_PRIMARY_COLOR,
    ),
    siteTemplate: normalizeSiteTemplate(
      config.siteTemplate,
      DEFAULT_SITE_TEMPLATE,
    ),
    autoDynamicTitle: Boolean(config.autoDynamicTitle),
    autoTitleFromSheet: Boolean(config.autoTitleFromSheet),
    enabledChannels: sanitizeEnabledChannels(config.enabledChannels),
    lockedCategories: sanitizedLockedCategories,
    ...(Array.isArray(config.customCategories)
      ? {
          customCategories: Array.from(
            new Set(
              config.customCategories
                .map((c) => String(c).trim().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 30),
        }
      : {}),
    ...(Array.isArray(config.customTopicTags)
      ? {
          customTopicTags: Array.from(
            new Set(
              config.customTopicTags
                .map((c) => String(c).trim().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 30),
        }
      : {}),
    ...(Array.isArray(config.customInteractiveTags)
      ? {
          customInteractiveTags: Array.from(
            new Set(
              config.customInteractiveTags
                .map((c) => String(c).trim().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 30),
        }
      : {}),
    lockedNavOptions: sanitizedLockedNavOptions,
    updatedAt: serverTimestamp(),
    updatedByUid: uid,
  };

  if (
    config.signatureStorageTarget === 'drive' ||
    config.signatureStorageTarget === 'sheet'
  ) {
    payload.signatureStorageTarget = config.signatureStorageTarget;
  }
  if (config.signatureSheetId !== undefined) {
    payload.signatureSheetId = truncateChars(config.signatureSheetId || '', 200);
  }
  if (config.signatureSheetTabName !== undefined) {
    payload.signatureSheetTabName = truncateChars(
      config.signatureSheetTabName || 'MeetingSignatures',
      100,
    );
  }
  if (config.signatureDriveFolderName !== undefined) {
    payload.signatureDriveFolderName = truncateChars(
      config.signatureDriveFolderName || 'MeetingSignatures',
      80,
    );
  }
  payload.footerTitle =
    config.footerTitle !== undefined
      ? sanitizeTeacherFooterRichText(config.footerTitle, false, 4000)
      : deleteField();
  const normalizedFooterTitleColor = normalizeHexColor(
    config.footerTitleColor,
    '',
  );
  payload.footerTitleColor = normalizedFooterTitleColor
    ? normalizedFooterTitleColor
    : deleteField();
  payload.footerCopyright =
    config.footerCopyright !== undefined
      ? sanitizeTeacherFooterRichText(config.footerCopyright, false, 4000)
      : deleteField();
  payload.footerContactEmail =
    config.footerContactEmail !== undefined
      ? truncateChars(config.footerContactEmail, 160)
      : deleteField();
  payload.footerExtraNote =
    config.footerExtraNote !== undefined
      ? sanitizeTeacherFooterRichText(config.footerExtraNote, true, 6000)
      : deleteField();

  try {
    await updateDoc(doc(db, TEACHER_SITES_COLLECTION, siteSlug), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
