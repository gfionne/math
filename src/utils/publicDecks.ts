import {
  JournalPost,
  SavedArticleDeck,
  TeachingResource,
} from '../types/journal';

export function buildResourceDeckPost(res: TeachingResource): JournalPost {
  return {
    slug: `resource-${res.id}`,
    title: res.title,
    summary: res.summary,
    content: res.content || res.summary || res.title,
    category: res.resourceType,
    academicYear: res.gradeBand,
    publishedAt: res.publishedAt,
    author: res.author,
    isFeatured: Boolean(res.isPinned),
    status: res.isPublic ? 'Published' : 'Draft',
    coverImageUrl: res.coverImageUrl,
    embedUrl: res.resourceUrl,
  };
}

export function buildFallbackDeckPost(deck: SavedArticleDeck): JournalPost {
  const dateLabel = Number.isFinite(deck.updatedAtMs)
    ? new Date(deck.updatedAtMs).toISOString().slice(0, 10)
    : '';
  return {
    slug: deck.postSlug,
    title: deck.postTitle || deck.deckTitle || '公開演講簡報',
    summary: deck.deckSubtitle || '',
    content: deck.deckSubtitle || deck.postTitle || deck.deckTitle || '',
    category: '公開演講簡報',
    academicYear: '',
    publishedAt: dateLabel,
    author: '',
    isFeatured: false,
    status: 'Published',
  };
}

export function resolvePublicDeckLaunchTarget(
  deck: SavedArticleDeck,
  posts: JournalPost[],
  resources: TeachingResource[] = [],
): JournalPost {
  const matchedPost = posts.find((p) => p.slug === deck.postSlug);
  if (matchedPost) {
    return matchedPost;
  }
  if (deck.postSlug.startsWith('resource-')) {
    const resourceId = deck.postSlug.slice('resource-'.length);
    const matchedResource = resources.find((r) => r.id === resourceId);
    if (matchedResource) {
      return buildResourceDeckPost(matchedResource);
    }
  }
  return buildFallbackDeckPost(deck);
}

export interface PublicOpenDeckItem {
  deck: SavedArticleDeck;
  targetPost: JournalPost;
}

export function listPublicOpenDecks(
  savedDecksBySlug: Record<string, SavedArticleDeck> | undefined,
  posts: JournalPost[],
  resources: TeachingResource[] = [],
): PublicOpenDeckItem[] {
  if (!savedDecksBySlug) return [];
  return Object.values(savedDecksBySlug)
    .filter((deck) => Boolean(deck && deck.isPublic && deck.slides.length > 0))
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
    .map((deck) => ({
      deck,
      targetPost: resolvePublicDeckLaunchTarget(deck, posts, resources),
    }));
}
