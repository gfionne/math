import {
  GuideCatalogEntry,
  runLocalCurriculumGuideSearch,
  selectGuideCatalogCandidates,
} from '../utils/aiGuideCatalog';

export interface GuideConversationTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface GuideRecommendationItem {
  id: string;
  reason: string;
}

export type GuideSearchMode = 'gemini' | 'static-curriculum';

export interface AskGuideAssistantResult {
  reply: string;
  recommendations: GuideRecommendationItem[];
  followUpPrompts: string[];
  matchedKeywords: string[];
  searchMode: GuideSearchMode;
}

function getConfiguredAiApiBaseUrl(): string {
  try {
    const raw = (import.meta as {env?: Record<string, string | undefined>})?.env
      ?.VITE_AI_API_BASE_URL;
    return String(raw ?? '')
      .trim()
      .replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function isPureStaticGithubHostWithoutBackend(apiBase: string): boolean {
  if (apiBase) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io') || host === 'github.io';
}

export async function askAiGuideAssistant(params: {
  query: string;
  siteTitle: string;
  history: GuideConversationTurnInput[];
  entries: GuideCatalogEntry[];
  signal?: AbortSignal;
}): Promise<AskGuideAssistantResult> {
  const apiBase = getConfiguredAiApiBaseUrl();

  // On pure static hosts (e.g. GitHub Pages) without a Node backend configured,
  // use the built-in multi-dimension curriculum search engine directly with zero 404 errors.
  if (isPureStaticGithubHostWithoutBackend(apiBase)) {
    const localResult = runLocalCurriculumGuideSearch(
      params.query,
      params.entries,
      params.history,
    );
    return {
      ...localResult,
      searchMode: 'static-curriculum',
    };
  }

  const candidates = selectGuideCatalogCandidates(
    params.entries,
    params.query,
    56,
  );
  const endpoint = `${apiBase}/api/ai/guide-assistant`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: params.signal,
    body: JSON.stringify({
      query: params.query,
      siteTitle: params.siteTitle,
      history: params.history,
      catalog: candidates,
    }),
  });

  const contentType = response.headers.get('content-type') || '';

  // Static file servers without an Express/Node backend return 404/405 HTML for /api/* routes.
  if (
    response.status === 404 ||
    response.status === 405 ||
    (!contentType.includes('application/json') && response.status < 500)
  ) {
    const localResult = runLocalCurriculumGuideSearch(
      params.query,
      params.entries,
      params.history,
    );
    return {
      ...localResult,
      searchMode: 'static-curriculum',
    };
  }

  if (!contentType.includes('application/json')) {
    throw new Error(
      `AI 導覽夥伴回應逾時或暫時忙碌（${response.status}），請稍後再試。`,
    );
  }

  const payload = (await response.json()) as Partial<AskGuideAssistantResult> & {
    error?: string;
  };

  if (!response.ok || payload.error) {
    throw new Error(payload.error || `伺服器回應錯誤（${response.status}）`);
  }

  return {
    reply: String(payload.reply ?? '').trim(),
    recommendations: Array.isArray(payload.recommendations)
      ? payload.recommendations
          .filter(
            (item): item is GuideRecommendationItem =>
              Boolean(item && typeof item.id === 'string' && item.id.trim()),
          )
          .map((item) => ({
            id: item.id.trim(),
            reason: String(item.reason ?? '').trim(),
          }))
      : [],
    followUpPrompts: Array.isArray(payload.followUpPrompts)
      ? payload.followUpPrompts.map((p) => String(p ?? '').trim()).filter(Boolean)
      : [],
    matchedKeywords: Array.isArray(payload.matchedKeywords)
      ? payload.matchedKeywords.map((k) => String(k ?? '').trim()).filter(Boolean)
      : [],
    searchMode: 'gemini',
  };
}
