import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {auth, db} from './googleAuth';
import {
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType,
} from './firestoreSync';

const CUSTOM_TABS_COLLECTION = 'ximenCustomTabs';
const CUSTOM_TABS_CACHE_KEY = 'pesmath_ximen_custom_tabs_v1';

export interface XimenCustomTab {
  id: string;
  label: string;
  subtitle: string;
  content: string;
  embedUrl: string;
  linkUrl: string;
  linkLabel: string;
  sortOrder: number;
  createdByUid: string;
  updatedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UpsertXimenCustomTabInput {
  label: string;
  subtitle: string;
  content: string;
  embedUrl: string;
  linkUrl: string;
  linkLabel: string;
  sortOrder?: number;
}

let memoryCachedTabs: XimenCustomTab[] | null = null;

function sortTabs(tabs: XimenCustomTab[]): XimenCustomTab[] {
  return [...tabs].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.createdAtMs - b.createdAtMs;
  });
}

function readCustomTabsCache(): XimenCustomTab[] {
  if (memoryCachedTabs) return memoryCachedTabs;
  try {
    const raw = localStorage.getItem(CUSTOM_TABS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryCachedTabs = sortTabs(parsed);
      return memoryCachedTabs;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function writeCustomTabsCache(tabs: XimenCustomTab[]): void {
  const sorted = sortTabs(tabs);
  memoryCachedTabs = sorted;
  try {
    localStorage.setItem(CUSTOM_TABS_CACHE_KEY, JSON.stringify(sorted.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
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

function generateCustomTabId(): string {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `ximen_tab_${Date.now()}_${suffix}`;
}

export function isValidCustomTabUrlOrEmpty(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  return /^(https?:\/\/|\.?\/)/i.test(trimmed)
    ? /^https?:\/\/.+/i.test(trimmed) || /^\.\/.+/.test(trimmed)
    : false;
}

export function normalizeXimenEmbedUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Scratch project URL -> embed URL
  const scratchMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?scratch\.mit\.edu\/projects\/(\d+)/i,
  );
  if (scratchMatch && !trimmed.includes('/embed')) {
    return `https://scratch.mit.edu/projects/${scratchMatch[1]}/embed`;
  }

  const turbowarpMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?turbowarp\.org\/(\d+)/i,
  );
  if (turbowarpMatch && !trimmed.includes('/embed')) {
    return `https://turbowarp.org/${turbowarpMatch[1]}/embed`;
  }

  // YouTube watch / share URL -> embed URL
  const ytWatchMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?youtube\.com\/watch\?[^#]*v=([a-zA-Z0-9_-]{6,})/i,
  );
  if (ytWatchMatch) {
    return `https://www.youtube.com/embed/${ytWatchMatch[1]}`;
  }
  const ytShortMatch = trimmed.match(
    /^https?:\/\/youtu\.be\/([a-zA-Z0-9_-]{6,})/i,
  );
  if (ytShortMatch) {
    return `https://www.youtube.com/embed/${ytShortMatch[1]}`;
  }

  // Google Drive file -> /preview
  const driveFileMatch = trimmed.match(
    /https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i,
  );
  if (driveFileMatch) {
    return `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`;
  }

  // Google Slides -> /embed
  const slidesMatch = trimmed.match(
    /^(https?:\/\/docs\.google\.com\/presentation\/d\/[a-zA-Z0-9_-]+)/i,
  );
  if (slidesMatch && !trimmed.includes('/embed')) {
    return `${slidesMatch[1]}/embed?start=false&loop=false&delayms=3000`;
  }

  return trimmed;
}

function sanitizeTabFields(input: UpsertXimenCustomTabInput, fallbackOrder = 0) {
  const label = input.label.trim().slice(0, 40);
  if (!label) {
    throw new Error('請輸入頁籤名稱。');
  }
  const subtitle = input.subtitle.trim().slice(0, 200);
  const content = input.content.trim().slice(0, 20000);
  const embedUrl = input.embedUrl.trim().slice(0, 1000);
  const linkUrl = input.linkUrl.trim().slice(0, 1000);
  const linkLabel = input.linkLabel.trim().slice(0, 60);

  if (
    embedUrl &&
    !/^https?:\/\/.+/i.test(embedUrl) &&
    !/^\.\/.+/.test(embedUrl)
  ) {
    throw new Error('嵌入網址須以 https://、http:// 或 ./ 開頭。');
  }
  if (
    linkUrl &&
    !/^https?:\/\/.+/i.test(linkUrl) &&
    !/^\.\/.+/.test(linkUrl)
  ) {
    throw new Error('連結網址須以 https://、http:// 或 ./ 開頭。');
  }

  const rawOrder =
    typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
      ? Math.floor(input.sortOrder)
      : fallbackOrder;
  const sortOrder = Math.max(0, Math.min(10000, rawOrder));

  return {
    label,
    subtitle,
    content,
    embedUrl,
    linkUrl,
    linkLabel,
    sortOrder,
  };
}

function formatFriendlyTabError(err: unknown, fallbackMsg: string): Error {
  if (isFirestoreQuotaError(err)) {
    return new Error(
      '雲端資料庫今日免費讀取或寫入額度已達上限，將於明日自動重設。',
    );
  }
  if (err instanceof Error) return err;
  return new Error(fallbackMsg);
}

export function subscribeXimenCustomTabs(
  onUpdate: (tabs: XimenCustomTab[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const cached = readCustomTabsCache();
  if (cached.length > 0) {
    onUpdate(cached);
  }

  const q = query(collection(db, CUSTOM_TABS_COLLECTION), limit(40));

  return onSnapshot(
    q,
    (snapshot) => {
      const tabs: XimenCustomTab[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          label: String(d.label ?? ''),
          subtitle: String(d.subtitle ?? ''),
          content: String(d.content ?? ''),
          embedUrl: String(d.embedUrl ?? ''),
          linkUrl: String(d.linkUrl ?? ''),
          linkLabel: String(d.linkLabel ?? ''),
          sortOrder: Number(d.sortOrder ?? 0),
          createdByUid: String(d.createdByUid ?? ''),
          updatedByUid: String(d.updatedByUid ?? ''),
          createdAtMs: toTimestampMs(d.createdAt),
          updatedAtMs: toTimestampMs(d.updatedAt),
        };
      });
      const sorted = sortTabs(tabs);
      writeCustomTabsCache(sorted);
      onUpdate(sorted);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, CUSTOM_TABS_COLLECTION);
      } catch (wrapped) {
        onError?.(formatFriendlyTabError(wrapped, '載入自訂頁籤失敗。'));
      }
    },
  );
}

export async function createXimenCustomTab(
  input: UpsertXimenCustomTabInput,
  currentCount = 0,
): Promise<XimenCustomTab> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以教師 Google 帳號登入後，再新增自訂頁籤。');
  }

  const clean = sanitizeTabFields(input, currentCount);
  const id = generateCustomTabId();
  const docPath = `${CUSTOM_TABS_COLLECTION}/${id}`;
  const uid = currentUser.uid.slice(0, 128);

  const payload = {
    ...clean,
    createdByUid: uid,
    updatedByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, CUSTOM_TABS_COLLECTION, id), payload);
    const created: XimenCustomTab = {
      id,
      ...clean,
      createdByUid: uid,
      updatedByUid: uid,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    const nextCache = sortTabs([
      ...readCustomTabsCache().filter((t) => t.id !== id),
      created,
    ]);
    writeCustomTabsCache(nextCache);
    return created;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyTabError(wrapped, '新增頁籤失敗，請稍後再試。');
    }
  }
}

export async function updateXimenCustomTab(
  tabId: string,
  input: UpsertXimenCustomTabInput,
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以教師 Google 帳號登入後，再編輯頁籤內容。');
  }

  const clean = sanitizeTabFields(input, 0);
  const docPath = `${CUSTOM_TABS_COLLECTION}/${tabId}`;
  const uid = currentUser.uid.slice(0, 128);

  const payload = {
    ...clean,
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, CUSTOM_TABS_COLLECTION, tabId), payload);
    const nextCache = sortTabs(
      readCustomTabsCache().map((t) =>
        t.id === tabId
          ? {
              ...t,
              ...clean,
              updatedByUid: uid,
              updatedAtMs: Date.now(),
            }
          : t,
      ),
    );
    writeCustomTabsCache(nextCache);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyTabError(wrapped, '更新頁籤失敗，請稍後再試。');
    }
  }
}

export async function deleteXimenCustomTab(tabId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以教師 Google 帳號登入後，再刪除頁籤。');
  }

  const docPath = `${CUSTOM_TABS_COLLECTION}/${tabId}`;
  try {
    await deleteDoc(doc(db, CUSTOM_TABS_COLLECTION, tabId));
    writeCustomTabsCache(readCustomTabsCache().filter((t) => t.id !== tabId));
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch (wrapped) {
      throw formatFriendlyTabError(wrapped, '刪除頁籤失敗，請稍後再試。');
    }
  }
}

export async function reorderXimenCustomTabs(
  orderedTabs: XimenCustomTab[],
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以教師 Google 帳號登入後，再調整頁籤順序。');
  }

  const uid = currentUser.uid.slice(0, 128);
  const batch = writeBatch(db);
  let hasChange = false;

  orderedTabs.forEach((tab, idx) => {
    const nextOrder = Math.max(0, Math.min(10000, idx));
    if (tab.sortOrder !== nextOrder) {
      hasChange = true;
      batch.update(doc(db, CUSTOM_TABS_COLLECTION, tab.id), {
        sortOrder: nextOrder,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    }
  });

  if (!hasChange) return;

  try {
    await batch.commit();
    writeCustomTabsCache(
      orderedTabs.map((t, idx) => ({
        ...t,
        sortOrder: idx,
        updatedByUid: uid,
        updatedAtMs: Date.now(),
      })),
    );
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, CUSTOM_TABS_COLLECTION);
    } catch (wrapped) {
      throw formatFriendlyTabError(wrapped, '調整頁籤順序失敗，請稍後再試。');
    }
  }
}
