import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import {auth, db} from './googleAuth';
import {
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType,
} from './firestoreSync';
import {
  ArticleSlideData,
  DeckAudienceStyle,
  DeckSlideCountMode,
  JournalPost,
  SavedArticleDeck,
} from '../types/journal';

export interface ArticleDeckScope {
  siteSlug?: string | null;
  siteOwnerUid?: string | null;
}

const CACHE_KEY_PREFIX = 'pesmath_article_decks_v1_';
const VALID_SLIDE_TYPES = new Set<ArticleSlideData['slideType']>([
  'cover',
  'overview',
  'steps',
  'highlights',
  'takeaway',
]);

function getCacheKey(siteSlug?: string | null): string {
  const clean = (siteSlug || '').trim().toLowerCase() || 'root';
  return `${CACHE_KEY_PREFIX}${clean}`;
}

function getCollectionSegments(siteSlug?: string | null): string[] {
  const clean = (siteSlug || '').trim().toLowerCase();
  if (clean) {
    return ['teacherSites', clean, 'articleDecks'];
  }
  return ['articleDecks'];
}

function getCollectionPath(siteSlug?: string | null): string {
  return getCollectionSegments(siteSlug).join('/');
}

export function toArticleDeckDocId(postSlug: string): string {
  const raw = String(postSlug ?? '').trim() || 'article';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) | 0;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hashHex =
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0');
  const asciiPrefix = raw
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 56);
  return `deck_${asciiPrefix ? `${asciiPrefix}_` : ''}${hashHex}`.slice(0, 128);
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
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return Date.now();
}

function isSafeDeckMediaUrl(raw: string): boolean {
  if (!raw) return false;
  if (/^(?:javascript|vbscript|data):/i.test(raw)) return false;
  return (
    raw.startsWith('/') ||
    raw.startsWith('./') ||
    /^https?:\/\//i.test(raw)
  );
}

function normalizeSlideItem(raw: unknown, idx: number): ArticleSlideData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawType = String(obj.slideType ?? '').trim() as ArticleSlideData['slideType'];
  const slideType = VALID_SLIDE_TYPES.has(rawType)
    ? rawType
    : idx === 0
      ? 'cover'
      : 'overview';
  const heading = String(obj.heading ?? '').trim().slice(0, 180);
  const kicker = String(obj.kicker ?? '').trim().slice(0, 80);
  const bullets = Array.isArray(obj.bullets)
    ? obj.bullets
        .map((b) => String(b ?? '').trim().slice(0, 260))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const highlightBox = String(obj.highlightBox ?? '').trim().slice(0, 320);
  const speakerNotes = String(obj.speakerNotes ?? '').trim().slice(0, 600);
  const rawMediaUrl = String(obj.mediaUrl ?? '').trim().slice(0, 1200);
  const rawMediaKind = String(obj.mediaKind ?? '').trim();
  const mediaKind: ArticleSlideData['mediaKind'] | undefined =
    rawMediaKind === 'image' || rawMediaKind === 'video' || rawMediaKind === 'link'
      ? rawMediaKind
      : undefined;
  const mediaCaption = String(obj.mediaCaption ?? '').trim().slice(0, 120);

  if (!heading && bullets.length === 0) return null;

  return {
    slideType,
    kicker: kicker || (idx === 0 ? '封面聚焦' : `重點 ${idx + 1}`),
    heading: heading || `投影片 ${idx + 1}`,
    bullets,
    highlightBox,
    speakerNotes,
    ...(isSafeDeckMediaUrl(rawMediaUrl) && mediaKind
      ? {
          mediaUrl: rawMediaUrl,
          mediaKind,
          ...(mediaCaption ? {mediaCaption} : {}),
        }
      : {}),
  };
}

function parseSlidesJson(rawJson: unknown): ArticleSlideData[] {
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, idx) => normalizeSlideItem(item, idx))
      .filter((item): item is ArticleSlideData => item !== null)
      .slice(0, 35);
  } catch {
    return [];
  }
}

function readDecksCache(
  siteSlug?: string | null,
): Record<string, SavedArticleDeck> {
  try {
    const raw = localStorage.getItem(getCacheKey(siteSlug));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, SavedArticleDeck>;
    }
  } catch {
    // ignore storage read error
  }
  return {};
}

function writeDecksCache(
  siteSlug: string | null | undefined,
  decksBySlug: Record<string, SavedArticleDeck>,
): void {
  try {
    localStorage.setItem(getCacheKey(siteSlug), JSON.stringify(decksBySlug));
  } catch {
    // ignore storage quota error
  }
}

function formatFriendlyDeckError(err: unknown, fallbackMsg: string): Error {
  if (isFirestoreQuotaError(err)) {
    return new Error(
      '雲端資料庫今日免費讀取或寫入額度已達上限，請明日再試。',
    );
  }
  if (err instanceof Error) return err;
  return new Error(fallbackMsg);
}

export function subscribeArticleDecks(
  options: {
    siteSlug?: string | null;
    canReadRestricted: boolean;
  },
  onUpdate: (decksBySlug: Record<string, SavedArticleDeck>) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const {siteSlug, canReadRestricted} = options;
  const cached = readDecksCache(siteSlug);
  const filteredCached = canReadRestricted
    ? cached
    : Object.fromEntries(
        Object.entries(cached).filter(([, deck]) => deck.isPublic),
      );
  onUpdate(filteredCached);

  const colPath = getCollectionPath(siteSlug);
  const colSegments = getCollectionSegments(siteSlug);
  const colRef = collection(
    db,
    colSegments[0],
    ...colSegments.slice(1),
  );

  const q = canReadRestricted
    ? query(colRef, limit(100))
    : query(colRef, where('isPublic', '==', true), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const nextMap: Record<string, SavedArticleDeck> = {};
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        const postSlug = String(d.postSlug ?? '').trim();
        const slides = parseSlidesJson(d.slidesJson);
        if (!postSlug || slides.length === 0) continue;

        const audienceStyle: DeckAudienceStyle =
          d.audienceStyle === 'co-prep' ? 'co-prep' : 'teaching';
        const slideCountMode: DeckSlideCountMode =
          d.slideCountMode === 'auto' ||
          d.slideCountMode === 'compact' ||
          d.slideCountMode === 'detailed'
            ? d.slideCountMode
            : 'standard';

        nextMap[postSlug] = {
          id: docSnap.id,
          postSlug,
          postTitle: String(d.postTitle ?? ''),
          deckTitle: String(d.deckTitle ?? ''),
          deckSubtitle: String(d.deckSubtitle ?? ''),
          audienceStyle,
          slideCountMode,
          slides,
          isPublic: Boolean(d.isPublic),
          ...(typeof d.siteOwnerUid === 'string' && d.siteOwnerUid
            ? {siteOwnerUid: d.siteOwnerUid}
            : {}),
          updatedByUid: String(d.updatedByUid ?? ''),
          createdAtMs: toTimestampMs(d.createdAt),
          updatedAtMs: toTimestampMs(d.updatedAt),
        };
      }
      writeDecksCache(siteSlug, nextMap);
      onUpdate(nextMap);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        onError?.(formatFriendlyDeckError(wrapped, '讀取文章簡報資料失敗。'));
      }
    },
  );
}

export async function saveArticleDeckToCloud(params: {
  post: JournalPost;
  deck: {
    deckTitle: string;
    deckSubtitle: string;
    slides: ArticleSlideData[];
  };
  audienceStyle: DeckAudienceStyle;
  slideCountMode: DeckSlideCountMode;
  isPublic: boolean;
  scope?: ArticleDeckScope;
}): Promise<SavedArticleDeck> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以管理者 Google 帳號登入後，再將簡報放進文章。');
  }

  const {post, deck, audienceStyle, slideCountMode, isPublic, scope} = params;
  const siteSlug = scope?.siteSlug?.trim().toLowerCase() || null;
  const siteOwnerUid = scope?.siteOwnerUid?.trim() || null;

  const postSlug = String(post.slug ?? '').trim().slice(0, 200);
  const postTitle = String(post.title ?? '').trim().slice(0, 200) || '未命名文章';
  if (!postSlug) {
    throw new Error('找不到對應的文章索引代號，無法放進文章。');
  }

  const sanitizedSlides = deck.slides
    .map((s, idx) => normalizeSlideItem(s, idx))
    .filter((s): s is ArticleSlideData => s !== null)
    .slice(0, 35);

  if (sanitizedSlides.length === 0) {
    throw new Error('簡報內容為空，無法放進文章。');
  }

  const slidesJson = JSON.stringify(sanitizedSlides);
  if (slidesJson.length > 150000) {
    throw new Error('簡報內容過長，請精簡部分頁數重點或講稿後再放進文章。');
  }

  const deckTitle =
    String(deck.deckTitle ?? '').trim().slice(0, 200) || postTitle;
  const deckSubtitle = String(deck.deckSubtitle ?? '').trim().slice(0, 500);
  const uid = currentUser.uid.slice(0, 128);
  const deckId = toArticleDeckDocId(postSlug);
  const colSegments = getCollectionSegments(siteSlug);
  const docPath = `${colSegments.join('/')}/${deckId}`;
  const docRef = doc(db, colSegments[0], ...colSegments.slice(1), deckId);

  try {
    const existingSnap = await getDoc(docRef);
    const nowMs = Date.now();

    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        postTitle,
        deckTitle,
        deckSubtitle,
        audienceStyle,
        slideCountMode,
        slideCount: sanitizedSlides.length,
        slidesJson,
        isPublic,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        postSlug,
        postTitle,
        deckTitle,
        deckSubtitle,
        audienceStyle,
        slideCountMode,
        slideCount: sanitizedSlides.length,
        slidesJson,
        isPublic,
        updatedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (siteSlug) {
        if (!siteOwnerUid) {
          throw new Error('個人網站尚未綁定擁有者資訊，無法寫入簡報。');
        }
        payload.siteOwnerUid = siteOwnerUid.slice(0, 128);
      }
      await setDoc(docRef, payload);
    }

    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const saved: SavedArticleDeck = {
      id: deckId,
      postSlug,
      postTitle,
      deckTitle,
      deckSubtitle,
      audienceStyle,
      slideCountMode,
      slides: sanitizedSlides,
      isPublic,
      ...(siteSlug && siteOwnerUid ? {siteOwnerUid} : {}),
      updatedByUid: uid,
      createdAtMs: existingData
        ? toTimestampMs(existingData.createdAt)
        : nowMs,
      updatedAtMs: nowMs,
    };

    const nextCache = {
      ...readDecksCache(siteSlug),
      [postSlug]: saved,
    };
    writeDecksCache(siteSlug, nextCache);
    return saved;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch (wrapped) {
      throw formatFriendlyDeckError(wrapped, '儲存文章簡報失敗，請稍後再試。');
    }
  }
}

export async function setArticleDeckPublicToCloud(params: {
  postSlug: string;
  isPublic: boolean;
  scope?: ArticleDeckScope;
}): Promise<SavedArticleDeck> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以管理者 Google 帳號登入後，再切換簡報前台開放設定。');
  }

  const siteSlug = params.scope?.siteSlug?.trim().toLowerCase() || null;
  const postSlug = String(params.postSlug ?? '').trim().slice(0, 200);
  if (!postSlug) {
    throw new Error('找不到對應的文章索引代號，無法切換前台開放設定。');
  }

  const uid = currentUser.uid.slice(0, 128);
  const deckId = toArticleDeckDocId(postSlug);
  const colSegments = getCollectionSegments(siteSlug);
  const docPath = `${colSegments.join('/')}/${deckId}`;
  const docRef = doc(db, colSegments[0], ...colSegments.slice(1), deckId);

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      throw new Error('請先點選「放進文章」載入簡報，再設定是否在前台開放。');
    }

    await updateDoc(docRef, {
      isPublic: params.isPublic,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });

    const d = existingSnap.data();
    const slides = parseSlidesJson(d.slidesJson);
    const audienceStyle: DeckAudienceStyle =
      d.audienceStyle === 'co-prep' ? 'co-prep' : 'teaching';
    const slideCountMode: DeckSlideCountMode =
      d.slideCountMode === 'auto' ||
      d.slideCountMode === 'compact' ||
      d.slideCountMode === 'detailed'
        ? d.slideCountMode
        : 'standard';

    const updated: SavedArticleDeck = {
      id: deckId,
      postSlug: String(d.postSlug ?? postSlug),
      postTitle: String(d.postTitle ?? ''),
      deckTitle: String(d.deckTitle ?? ''),
      deckSubtitle: String(d.deckSubtitle ?? ''),
      audienceStyle,
      slideCountMode,
      slides,
      isPublic: params.isPublic,
      ...(typeof d.siteOwnerUid === 'string' && d.siteOwnerUid
        ? {siteOwnerUid: d.siteOwnerUid}
        : {}),
      updatedByUid: uid,
      createdAtMs: toTimestampMs(d.createdAt),
      updatedAtMs: Date.now(),
    };

    const nextCache = {
      ...readDecksCache(siteSlug),
      [updated.postSlug]: updated,
    };
    writeDecksCache(siteSlug, nextCache);
    return updated;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    } catch (wrapped) {
      throw formatFriendlyDeckError(
        wrapped,
        '切換文章簡報前台開放狀態失敗，請稍後再試。',
      );
    }
  }
}

export async function deleteArticleDeckFromCloud(params: {
  postSlug: string;
  scope?: ArticleDeckScope;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('請先以管理者 Google 帳號登入後，再移除文章簡報。');
  }

  const siteSlug = params.scope?.siteSlug?.trim().toLowerCase() || null;
  const postSlug = String(params.postSlug ?? '').trim();
  if (!postSlug) return;

  const deckId = toArticleDeckDocId(postSlug);
  const colSegments = getCollectionSegments(siteSlug);
  const docPath = `${colSegments.join('/')}/${deckId}`;
  const docRef = doc(db, colSegments[0], ...colSegments.slice(1), deckId);

  try {
    await deleteDoc(docRef);
    const currentCache = {...readDecksCache(siteSlug)};
    delete currentCache[postSlug];
    writeDecksCache(siteSlug, currentCache);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch (wrapped) {
      throw formatFriendlyDeckError(wrapped, '移除文章簡報失敗，請稍後再試。');
    }
  }
}

