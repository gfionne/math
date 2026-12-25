import {InteractiveTopic, JournalPost, TeachingResource} from '../types/journal';

export type QuickTopicFilterTag = 'ai-module' | 'steam';

export interface QuickTopicFilterOption {
  id: QuickTopicFilterTag;
  label: string;
}

export const QUICK_TOPIC_FILTER_OPTIONS: QuickTopicFilterOption[] = [
  {id: 'ai-module', label: 'AI 模組'},
  {id: 'steam', label: 'STEAM 跨領域'},
];

const AI_MODULE_PATTERN =
  /(?:^|[^a-z])ai(?:[^a-z]|$)|aigc|openai|genai|chatgpt|人工智慧|人工智能|生成式/i;

const STEAM_INTERDISCIPLINARY_PATTERN =
  /(?:^|[^a-z])steam(?:[^a-z]|$)|跨領域|跨域/i;

export function matchesQuickFilterTagText(
  tag: QuickTopicFilterTag,
  fields: Array<string | undefined | null>,
): boolean {
  const haystack = fields.filter(Boolean).join(' ');
  if (!haystack.trim()) return false;
  if (tag === 'ai-module') {
    return AI_MODULE_PATTERN.test(haystack);
  }
  return STEAM_INTERDISCIPLINARY_PATTERN.test(haystack);
}

export function matchesInteractiveTopicQuickTag(
  topic: InteractiveTopic,
  tag: QuickTopicFilterTag,
): boolean {
  return matchesQuickFilterTagText(tag, [
    topic.title,
    topic.category,
    topic.tags,
    topic.kicker,
    topic.summary,
    topic.content,
  ]);
}

export function matchesResourceQuickTag(
  resource: TeachingResource,
  tag: QuickTopicFilterTag,
): boolean {
  return matchesQuickFilterTagText(tag, [
    resource.title,
    resource.topicTags,
    resource.summary,
    resource.content,
    resource.resourceType,
  ]);
}

export function matchesJournalPostQuickTag(
  post: JournalPost,
  tag: QuickTopicFilterTag,
  isLocked: boolean,
): boolean {
  return matchesQuickFilterTagText(
    tag,
    isLocked
      ? [post.title, post.category]
      : [post.title, post.category, post.summary, post.content],
  );
}
