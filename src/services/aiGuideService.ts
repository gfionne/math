import {GuideCatalogCandidatePayload} from '../utils/aiGuideCatalog';

export interface GuideConversationTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface GuideRecommendationItem {
  id: string;
  reason: string;
}

export interface AskGuideAssistantResult {
  reply: string;
  recommendations: GuideRecommendationItem[];
  followUpPrompts: string[];
}

export async function askAiGuideAssistant(params: {
  query: string;
  siteTitle: string;
  history: GuideConversationTurnInput[];
  catalog: GuideCatalogCandidatePayload[];
  signal?: AbortSignal;
}): Promise<AskGuideAssistantResult> {
  const response = await fetch('/api/ai/guide-assistant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: params.signal,
    body: JSON.stringify({
      query: params.query,
      siteTitle: params.siteTitle,
      history: params.history,
      catalog: params.catalog,
    }),
  });

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (response.status >= 500) {
      throw new Error(
        `AI 導覽夥伴回應逾時或暫時忙碌（${response.status}），請稍後再試。`,
      );
    }
    throw new Error(
      '目前所在的靜態網址環境未啟用後端 AI 服務，請於 AI Studio 預覽或全端伺服器環境中使用 AI 找課夥伴。',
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
  };
}
