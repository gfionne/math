import communityPlanCoverImg from '../assets/images/community_plan_cover_1796818278468.jpg';
import {JournalPost} from '../types/journal';

export const COMMUNITY_PLAN_COVER_URL = communityPlanCoverImg;

export function resolvePostCoverImageUrl(
  post: Pick<JournalPost, 'slug' | 'category' | 'coverImageUrl'>,
): string {
  const explicit = post.coverImageUrl?.trim();
  if (explicit) return explicit;

  const category = post.category || '';
  if (
    category.includes('社群計畫') ||
    category.includes('社群計劃') ||
    post.slug === '110-community-annual-plan'
  ) {
    return COMMUNITY_PLAN_COVER_URL;
  }

  return '';
}
