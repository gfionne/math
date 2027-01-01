import {isLiteracyQuestion} from '../services/assessmentDb';
import {
  AssessmentQuestion,
  ClassBoardItem,
  InteractiveTopic,
  JournalPost,
  SavedArticleDeck,
  TeachingResource,
} from '../types/journal';
import {
  doesChapterGradeMatchBand,
  enrichTeachingResourceMetadata,
  isResourceEbookReadable,
  resolveBookTocMeta,
} from './ebookToc';
import {cleanMarkdownPlainText} from './postFormatting';
import {listPublicOpenDecks} from './publicDecks';

export type GuideEntryKind =
  | 'post'
  | 'resource'
  | 'assessment'
  | 'interactive'
  | 'deck'
  | 'classboard';

export interface GuideCatalogCandidatePayload {
  id: string;
  kind: GuideEntryKind;
  title: string;
  category: string;
  gradeBand: string;
  tags: string;
  summary: string;
  chapterMatches?: string;
  isFeatured: boolean;
  hasDeck: boolean;
}

export type GuideTargetRef =
  | {
      kind: 'post';
      post: JournalPost;
      hasEbook: boolean;
      hasDeck: boolean;
    }
  | {
      kind: 'resource';
      resource: TeachingResource;
      isEbook: boolean;
      hasPublicDeck: boolean;
      matchedChapters: string[];
    }
  | {
      kind: 'assessment';
      mode: 'grade' | 'literacy' | 'question' | 'all';
      grade: string | null;
      questionId: string | null;
      questionCount?: number;
      question?: AssessmentQuestion;
    }
  | {
      kind: 'interactive';
      topic: InteractiveTopic;
    }
  | {
      kind: 'deck';
      deck: SavedArticleDeck;
      targetPost: JournalPost;
    }
  | {
      kind: 'classboard';
      item: ClassBoardItem;
    };

export interface GuideCatalogEntry {
  id: string;
  kind: GuideEntryKind;
  kindLabel: string;
  title: string;
  category: string;
  gradeBand: string;
  tags: string;
  summary: string;
  actionLabel: string;
  isFeatured: boolean;
  hasDeck: boolean;
  searchText: string;
  chapterTexts: string[];
  target: GuideTargetRef;
}

export interface BuildGuideCatalogInput {
  posts: JournalPost[];
  resources: TeachingResource[];
  assessmentQuestions: AssessmentQuestion[];
  interactiveTopics: InteractiveTopic[];
  classBoardItems: ClassBoardItem[];
  savedDecksBySlug: Record<string, SavedArticleDeck>;
  canManageCurrentSite: boolean;
  isTeacherAdmin: boolean;
  isPersonalSite: boolean;
  showResourcesChannel: boolean;
  showAssessmentChannel: boolean;
  showClassBoardChannel: boolean;
  checkPostLocked: (post: JournalPost) => boolean;
  checkInteractiveTopicLocked: (topic: InteractiveTopic) => boolean;
}

const SYNONYM_GROUPS: Array<{triggers: string[]; expansions: string[]}> = [
  {
    triggers: ['低年級', '1-2', '一二年級'],
    expansions: ['低年級', '一年級', '二年級', '1-2', '一上', '一下', '二上', '二下'],
  },
  {
    triggers: ['一年級', '小一', '一上', '一下'],
    expansions: ['一年級', '低年級', '1-2'],
  },
  {
    triggers: ['二年級', '小二', '二上', '二下'],
    expansions: ['二年級', '低年級', '1-2'],
  },
  {
    triggers: ['中年級', '3-4', '三四年級'],
    expansions: ['中年級', '三年級', '四年級', '3-4', '三上', '三下', '四上', '四下'],
  },
  {
    triggers: ['三年級', '小三', '三上', '三下'],
    expansions: ['三年級', '中年級', '3-4'],
  },
  {
    triggers: ['四年級', '小四', '四上', '四下'],
    expansions: ['四年級', '中年級', '3-4'],
  },
  {
    triggers: ['高年級', '5-6', '五六年級'],
    expansions: ['高年級', '五年級', '六年級', '5-6', '五上', '五下', '六上', '六下'],
  },
  {
    triggers: ['五年級', '小五', '五上', '五下'],
    expansions: ['五年級', '高年級', '5-6'],
  },
  {
    triggers: ['六年級', '小六', '六上', '六下'],
    expansions: ['六年級', '高年級', '5-6'],
  },
  {
    triggers: ['角度', '量角器', '角'],
    expansions: ['角度', '角', '量角器', '直角', '鈍角', '銳角', '旋轉角', '幾何', '空間與形狀'],
  },
  {
    triggers: ['面積', '周長'],
    expansions: [
      '面積',
      '周長',
      '平方公分',
      '平方公尺',
      '長方形',
      '正方形',
      '平行四邊形',
      '三角形',
      '梯形',
      '幾何',
      '空間與形狀',
    ],
  },
  {
    triggers: ['素養', '素養導向', '探究', '核心素養'],
    expansions: [
      '素養',
      '素養導向',
      '素養題',
      '探究教學',
      '建構反應',
      '生活情境',
      '情境應用',
      '奠基活動',
      '數學繪本',
    ],
  },
  {
    triggers: ['評量', '題庫', '測驗', '檢測', '考題', '練習題'],
    expansions: [
      '評量',
      '形成性評量',
      '學力檢測',
      '題庫',
      '素養題',
      '建構反應',
      '診斷',
    ],
  },
  {
    triggers: ['steam', '跨領域', '跨域', 'scratch', '程式', 'xr', 'aigc', 'ai'],
    expansions: [
      'steam',
      '跨領域',
      '跨域',
      'scratch',
      '程式',
      '座標',
      'xr',
      'aigc',
      'ai',
      '數位互動',
      '科學實驗',
    ],
  },
  {
    triggers: ['分數', '小數'],
    expansions: ['分數', '小數', '數與量', '通分', '約分', '等值分數'],
  },
  {
    triggers: ['除法', '乘法', '加減'],
    expansions: ['除法', '乘法', '加減', '四則', '數與量'],
  },
  {
    triggers: ['電子書', 'pdf', '簡報', '演講'],
    expansions: ['電子書', '專題講座', '簡報', '開放前台演講簡報'],
  },
];

const QUERY_STOPWORDS = new Set([
  '想找',
  '請問',
  '有沒有',
  '可以',
  '幫我找',
  '相關',
  '教學',
  '內容',
  '資源',
  '課程',
  '教案',
  '介紹',
  '想要',
  '怎麼教',
  '適合',
  '的',
  '或是',
  '還是',
  '以及',
  '等等',
  '一些',
  '關於',
  '嗎',
  '呢',
]);

function expandQueryTerms(rawQuery: string): {
  exactTokens: string[];
  expandedTokens: string[];
  wantsGradeSpecific: boolean;
} {
  const lower = rawQuery.toLowerCase().trim();
  const baseTokens = lower
    .split(/[\s,，、。？！?!／/·・()（）【】]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1 && !QUERY_STOPWORDS.has(t));

  const expandedSet = new Set<string>(baseTokens);
  const exactSet = new Set<string>(baseTokens);

  for (const group of SYNONYM_GROUPS) {
    const matched = group.triggers.some((trig) => lower.includes(trig));
    if (matched) {
      for (const trig of group.triggers) {
        if (lower.includes(trig)) exactSet.add(trig);
      }
      for (const exp of group.expansions) {
        expandedSet.add(exp.toLowerCase());
      }
    }
  }

  // Extract meaningful CJK 2-char bigrams for fallback coverage on compound queries
  const cjkRuns = lower.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of cjkRuns) {
    if (run.length <= 4 && !QUERY_STOPWORDS.has(run)) {
      exactSet.add(run);
      expandedSet.add(run);
    }
    for (let i = 0; i <= run.length - 2; i++) {
      const gram = run.slice(i, i + 2);
      if (!QUERY_STOPWORDS.has(gram)) {
        expandedSet.add(gram);
      }
    }
  }

  const wantsGradeSpecific = /[一二三四五六1-6]年級|低年級|中年級|高年級/.test(
    lower,
  );

  return {
    exactTokens: Array.from(exactSet),
    expandedTokens: Array.from(expandedSet),
    wantsGradeSpecific,
  };
}

export function extractGuideHighlightTerms(
  rawQuery: string,
  extraKeywords: string[] = [],
  history: Array<{role: 'user' | 'assistant'; text: string}> = [],
): string[] {
  const cleanQuery = rawQuery.trim();
  const prevUserQuery = [...history]
    .reverse()
    .find((h) => h.role === 'user' && h.text.trim())?.text;

  const isShortFollowUp =
    cleanQuery.length <= 14 || /^(?:那|還有|請問有|改找|換|想看)/.test(cleanQuery);
  const queryHasGrade = /[一二三四五六1-6]年級|低年級|中年級|高年級/.test(
    cleanQuery,
  );
  const combinedQuery =
    isShortFollowUp && prevUserQuery && !queryHasGrade
      ? `${prevUserQuery} ${cleanQuery}`
      : cleanQuery;
  const lower = combinedQuery.toLowerCase();

  const seenLower = new Set<string>();
  const terms: string[] = [];
  const pushTerm = (raw: string) => {
    const clean = raw.trim();
    if (clean.length < 2 || clean.length > 10) return;
    const key = clean.toLowerCase();
    if (QUERY_STOPWORDS.has(key) || QUERY_STOPWORDS.has(clean)) return;
    if (seenLower.has(key)) return;
    seenLower.add(key);
    terms.push(clean);
  };

  for (const kw of extraKeywords) {
    pushTerm(kw);
  }

  const baseTokens = cleanQuery
    .split(/[\s,，、。？！?!／/·・()（）【】「」]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 8);
  for (const tok of baseTokens) {
    pushTerm(tok);
  }

  for (const group of SYNONYM_GROUPS) {
    const matched = group.triggers.some((trig) => lower.includes(trig));
    if (matched) {
      for (const trig of group.triggers) {
        if (lower.includes(trig)) pushTerm(trig);
      }
      for (const exp of group.expansions) {
        pushTerm(exp);
      }
    }
  }

  const cjkRuns = combinedQuery.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of cjkRuns) {
    if (run.length <= 5) {
      pushTerm(run);
    }
  }

  return terms.sort((a, b) => b.length - a.length).slice(0, 24);
}

function isPdfUrlCheck(url?: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  return (
    /\.pdf(?:[?#].*)?$/i.test(clean) ||
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?)/i.test(clean)
  );
}

export function buildGuideCatalog(
  input: BuildGuideCatalogInput,
): {
  entries: GuideCatalogEntry[];
  byId: Map<string, GuideCatalogEntry>;
} {
  const entries: GuideCatalogEntry[] = [];
  const byId = new Map<string, GuideCatalogEntry>();

  const register = (entry: GuideCatalogEntry) => {
    if (byId.has(entry.id)) return;
    byId.set(entry.id, entry);
    entries.push(entry);
  };

  // 1. Teaching Resources (with curated chapter TOC indexing)
  if (input.showResourcesChannel) {
    const visibleResources = input.resources.filter(
      (r) => input.canManageCurrentSite || r.isPublic || r.isPinned,
    );
    for (const rawRes of visibleResources) {
      const res = enrichTeachingResourceMetadata(rawRes);
      const isEbook = isResourceEbookReadable(res);
      const tocMeta = resolveBookTocMeta(res, []);
      const chapterTexts = tocMeta.entries
        .filter((ch) => ch.title && ch.title !== '封面' && ch.title !== '目次')
        .map((ch) =>
          [
            ch.grade || '',
            ch.category || '',
            ch.title,
            ch.designer ? `設計：${ch.designer}` : '',
            ch.startPage ? `P.${ch.startPage}` : '',
          ]
            .filter(Boolean)
            .join(' '),
        );

      const savedDeck = input.savedDecksBySlug[`resource-${res.id}`];
      const hasPublicDeck = Boolean(savedDeck?.isPublic);
      const cleanSummary = cleanMarkdownPlainText(res.summary || '').slice(0, 180);
      const searchText = [
        res.title,
        res.gradeBand,
        res.resourceType,
        res.sourceOrigin,
        res.topicTags,
        cleanSummary,
        cleanMarkdownPlainText(res.content || '').slice(0, 420),
        chapterTexts.join(' '),
      ]
        .join(' ')
        .toLowerCase();

      register({
        id: `res:${res.id}`,
        kind: 'resource',
        kindLabel: isEbook ? '電子書資源' : '教學資源',
        title: res.title,
        category: res.resourceType,
        gradeBand: res.gradeBand,
        tags: res.topicTags || res.sourceOrigin || '',
        summary: cleanSummary || `${res.gradeBand} · ${res.resourceType}`,
        actionLabel: isEbook ? '閱讀電子書' : '開啟教學資源',
        isFeatured: Boolean(res.isPinned),
        hasDeck: hasPublicDeck,
        searchText,
        chapterTexts,
        target: {
          kind: 'resource',
          resource: res,
          isEbook,
          hasPublicDeck,
          matchedChapters: [],
        },
      });
    }
  }

  // 2. Unlocked Journal Posts & Public Open Decks
  const visiblePosts = input.posts.filter((p) => {
    if (!input.canManageCurrentSite && p.status === 'Draft') return false;
    return !input.checkPostLocked(p);
  });

  for (const post of visiblePosts) {
    const savedDeck = input.savedDecksBySlug[post.slug];
    const hasDeck = Boolean(
      savedDeck &&
        savedDeck.slides.length > 0 &&
        (savedDeck.isPublic || input.canManageCurrentSite || input.isTeacherAdmin),
    );
    const hasEbook = isPdfUrlCheck(post.embedUrl);
    const cleanSummary = cleanMarkdownPlainText(post.summary || '').slice(0, 180);
    const searchText = [
      post.title,
      post.category,
      post.academicYear,
      post.author,
      cleanSummary,
      cleanMarkdownPlainText(post.content || '').slice(0, 420),
      hasDeck ? '簡報 演講 投影片' : '',
    ]
      .join(' ')
      .toLowerCase();

    register({
      id: `post:${post.slug}`,
      kind: 'post',
      kindLabel: '社群文章',
      title: post.title,
      category: post.category,
      gradeBand: post.academicYear || '教學專欄',
      tags: [post.category, hasDeck ? '含演講簡報' : '', hasEbook ? '含電子書' : '']
        .filter(Boolean)
        .join(' · '),
      summary: cleanSummary || cleanMarkdownPlainText(post.content || '').slice(0, 160),
      actionLabel: hasEbook ? '開啟文章 / 電子書' : '閱讀完整文章',
      isFeatured: Boolean(post.isFeatured),
      hasDeck,
      searchText,
      chapterTexts: [],
      target: {
        kind: 'post',
        post,
        hasEbook,
        hasDeck,
      },
    });
  }

  // Public open decks that don't duplicate an already unlocked post (or standalone resource decks)
  const publicDecks = listPublicOpenDecks(
    input.savedDecksBySlug,
    input.posts,
    input.resources,
  );
  for (const {deck, targetPost} of publicDecks) {
    if (byId.has(`post:${targetPost.slug}`)) continue;
    const lockedOriginal = input.posts.find((p) => p.slug === deck.postSlug);
    if (lockedOriginal && input.checkPostLocked(lockedOriginal) && !deck.isPublic) {
      continue;
    }
    const deckTitle = deck.deckTitle || deck.postTitle || targetPost.title;
    const slideHeadings = deck.slides
      .map((s) => s.heading)
      .filter(Boolean)
      .slice(0, 6)
      .join('、');
    register({
      id: `deck:${deck.postSlug}`,
      kind: 'deck',
      kindLabel: '開放演講簡報',
      title: deckTitle,
      category: '前台開放簡報',
      gradeBand: targetPost.academicYear || '跨年級通用',
      tags: `免登入投影 · ${deck.slides.length} 頁`,
      summary:
        deck.deckSubtitle ||
        (slideHeadings ? `涵蓋重點：${slideHeadings}` : '可直接開啟全螢幕投影簡報'),
      actionLabel: '開啟簡報演講',
      isFeatured: true,
      hasDeck: true,
      searchText: [deckTitle, deck.postTitle, deck.deckSubtitle, slideHeadings]
        .join(' ')
        .toLowerCase(),
      chapterTexts: [],
      target: {
        kind: 'deck',
        deck,
        targetPost,
      },
    });
  }

  // 3. Assessment Questions (Grade Hubs + Literacy Hub + Individual High-Match Questions)
  if (input.showAssessmentChannel) {
    const publishedQuestions = input.assessmentQuestions.filter(
      (q) => q.isPublished || q.isFeatured || input.canManageCurrentSite,
    );

    if (publishedQuestions.length > 0) {
      const literacyQuestions = publishedQuestions.filter(isLiteracyQuestion);
      if (literacyQuestions.length > 0) {
        const literacyUnits = Array.from(
          new Set(literacyQuestions.map((q) => q.unitTitle).filter(Boolean)),
        ).slice(0, 8);
        register({
          id: 'assess-hub:literacy',
          kind: 'assessment',
          kindLabel: '檢測題庫專區',
          title: '素養題專區（1–6 年級數學素養情境挑戰）',
          category: '素養導向評量',
          gradeBand: '1–6 年級各年級適用',
          tags: '素養導向 · 生活情境 · 學力檢測評量',
          summary: `收錄 ${literacyQuestions.length} 題生活情境與圖表推理素養題，包含：${literacyUnits.join('、')}`,
          actionLabel: '進入素養題庫',
          isFeatured: true,
          hasDeck: false,
          searchText: [
            '素養題專區 素養導向 評量 學力檢測 題庫 生活情境 建構反應',
            ...literacyQuestions.map(
              (q) => `${q.grade} ${q.domainTopic} ${q.unitTitle}`,
            ),
          ]
            .join(' ')
            .toLowerCase(),
          chapterTexts: [],
          target: {
            kind: 'assessment',
            mode: 'literacy',
            grade: '素養題',
            questionId: null,
            questionCount: literacyQuestions.length,
          },
        });
      }

      const byGrade = new Map<string, AssessmentQuestion[]>();
      for (const q of publishedQuestions) {
        const g = (q.grade || '').trim() || '其他年級';
        const list = byGrade.get(g) || [];
        list.push(q);
        byGrade.set(g, list);
      }

      for (const [grade, list] of byGrade.entries()) {
        const units = Array.from(
          new Set(list.map((q) => q.unitTitle).filter(Boolean)),
        );
        const domains = Array.from(
          new Set(list.map((q) => q.domainTopic).filter(Boolean)),
        );
        const band =
          grade === '一年級' || grade === '二年級'
            ? '低年級 (1-2)'
            : grade === '三年級' || grade === '四年級'
              ? '中年級 (3-4)'
              : grade === '五年級' || grade === '六年級'
                ? '高年級 (5-6)'
                : grade;
        register({
          id: `assess-grade:${grade}`,
          kind: 'assessment',
          kindLabel: '年級檢測題庫',
          title: `${grade}數學學力檢測題庫（共 ${list.length} 題）`,
          category: '學力檢測評量',
          gradeBand: `${grade} · ${band}`,
          tags: [...domains.slice(0, 3), '評量題庫'].join(' · '),
          summary: `涵蓋單元：${units.slice(0, 6).join('、')}`,
          actionLabel: `練習 ${grade} 題庫`,
          isFeatured: true,
          hasDeck: false,
          searchText: [
            grade,
            band,
            '學力檢測 評量 題庫 測驗',
            units.join(' '),
            domains.join(' '),
          ]
            .join(' ')
            .toLowerCase(),
          chapterTexts: units,
          target: {
            kind: 'assessment',
            mode: 'grade',
            grade,
            questionId: null,
            questionCount: list.length,
          },
        });
      }

      // Also index individual questions so exact topics ("三年級角度", "長方形面積", "除法") jump straight to the exact item
      for (const q of publishedQuestions) {
        const literacy = isLiteracyQuestion(q);
        const band =
          q.grade === '一年級' || q.grade === '二年級'
            ? '低年級 (1-2)'
            : q.grade === '三年級' || q.grade === '四年級'
              ? '中年級 (3-4)'
              : q.grade === '五年級' || q.grade === '六年級'
                ? '高年級 (5-6)'
                : q.grade;
        register({
          id: `assess-q:${q.id}`,
          kind: 'assessment',
          kindLabel: literacy ? '素養評量試題' : '檢測題庫試題',
          title: `${q.grade}「${q.unitTitle}」— ${q.stem.slice(0, 34)}${q.stem.length > 34 ? '…' : ''}`,
          category: `${q.domainTopic} · ${q.cognitiveLevel}`,
          gradeBand: `${q.grade} · ${band}`,
          tags: [
            literacy ? '素養題' : '學力檢測',
            q.difficulty,
            q.questionType === 'constructed-response' ? '建構反應題' : '單選題',
          ].join(' · '),
          summary: q.stem.slice(0, 150),
          actionLabel: '作答此題',
          isFeatured: Boolean(q.isFeatured || literacy),
          hasDeck: false,
          searchText: [
            q.grade,
            band,
            q.domainTopic,
            q.unitTitle,
            q.cognitiveLevel,
            literacy ? '素養 素養導向 素養題' : '',
            '評量 題庫 測驗',
            q.stem,
          ]
            .join(' ')
            .toLowerCase(),
          chapterTexts: [],
          target: {
            kind: 'assessment',
            mode: 'question',
            grade: q.grade,
            questionId: q.id,
            question: q,
          },
        });
      }
    }
  }

  // 4. Interactive Topics & Ximen Scratch Stage Show
  if (!input.isPersonalSite) {
    const visibleTopics = input.interactiveTopics.filter(
      (t) =>
        (input.canManageCurrentSite || t.isPublic || t.isFeatured) &&
        !input.checkInteractiveTopicLocked(t),
    );
    for (const topic of visibleTopics) {
      const cleanSummary = cleanMarkdownPlainText(topic.summary || '').slice(0, 180);
      register({
        id: `interactive:${topic.id}`,
        kind: 'interactive',
        kindLabel: '互動專題 / STEAM',
        title: topic.title,
        category: topic.category || '跨領域 STEAM',
        gradeBand: topic.gradeBand,
        tags: topic.tags || topic.kicker || '',
        summary: cleanSummary || topic.kicker,
        actionLabel: topic.actionLabel || '開啟互動專題',
        isFeatured: Boolean(topic.isFeatured || topic.builtInKind === 'ximen-scratch'),
        hasDeck: false,
        searchText: [
          topic.title,
          topic.category,
          topic.tags || '',
          topic.gradeBand,
          topic.kicker,
          cleanSummary,
          cleanMarkdownPlainText(topic.content || '').slice(0, 420),
          'steam 互動 舞台秀 程式',
        ]
          .join(' ')
          .toLowerCase(),
        chapterTexts: [],
        target: {
          kind: 'interactive',
          topic,
        },
      });
    }
  }

  // 5. ClassBoard Items (on Personal Teacher Sites)
  if (input.isPersonalSite && input.showClassBoardChannel) {
    const visibleClassBoard = input.classBoardItems.filter(
      (item) => item.isPublished || input.canManageCurrentSite,
    );
    for (const item of visibleClassBoard) {
      const cleanSummary = cleanMarkdownPlainText(
        item.summary || item.content || '',
      ).slice(0, 160);
      register({
        id: `cb:${item.id}`,
        kind: 'classboard',
        kindLabel: `班網 · ${item.category}`,
        title: item.title,
        category: item.category,
        gradeBand: '班級公告',
        tags: item.date || '班網資料',
        summary: cleanSummary || `${item.category}公告與資料`,
        actionLabel: `開啟${item.category}`,
        isFeatured: Boolean(item.isPinned),
        hasDeck: false,
        searchText: [item.title, item.category, cleanSummary, item.date]
          .join(' ')
          .toLowerCase(),
        chapterTexts: [],
        target: {
          kind: 'classboard',
          item,
        },
      });
    }
  }

  return {entries, byId};
}

export function selectGuideCatalogCandidates(
  entries: GuideCatalogEntry[],
  rawQuery: string,
  maxCandidates = 56,
): GuideCatalogCandidatePayload[] {
  const {exactTokens, expandedTokens, wantsGradeSpecific} =
    expandQueryTerms(rawQuery);

  // Also infer requested ResourceGradeBand if user asked for specific grade/band
  let targetBand: '低年級 (1-2)' | '中年級 (3-4)' | '高年級 (5-6)' | null = null;
  if (/低年級|一年級|二年級|1-2/.test(rawQuery)) targetBand = '低年級 (1-2)';
  else if (/中年級|三年級|四年級|3-4/.test(rawQuery)) targetBand = '中年級 (3-4)';
  else if (/高年級|五年級|六年級|5-6/.test(rawQuery)) targetBand = '高年級 (5-6)';

  const scored = entries.map((entry) => {
    let score = entry.isFeatured ? 3 : 0;
    const titleLower = entry.title.toLowerCase();
    const catLower = `${entry.category} ${entry.gradeBand} ${entry.tags}`.toLowerCase();

    for (const tok of exactTokens) {
      if (titleLower.includes(tok)) score += 16;
      else if (catLower.includes(tok)) score += 12;
      else if (entry.searchText.includes(tok)) score += 7;
    }

    for (const tok of expandedTokens) {
      if (titleLower.includes(tok)) score += 7;
      else if (catLower.includes(tok)) score += 5;
      else if (entry.searchText.includes(tok)) score += 3;
    }

    // Check chapter-level matches inside eBooks & hubs
    const matchedChapters: string[] = [];
    if (entry.chapterTexts.length > 0) {
      for (const ch of entry.chapterTexts) {
        const chLower = ch.toLowerCase();
        const exactHit = exactTokens.some((tok) => chLower.includes(tok));
        const bandHit =
          targetBand !== null && doesChapterGradeMatchBand(ch, targetBand);
        if (exactHit || (wantsGradeSpecific && bandHit)) {
          matchedChapters.push(ch);
        }
      }
      if (matchedChapters.length > 0) {
        score += Math.min(20, matchedChapters.length * 6);
      }
    }

    // Slight preference to hub/resource/post cards over tiny raw question floods unless question specifically matches topic
    if (entry.kind === 'assessment' && entry.target.kind === 'assessment') {
      if (entry.target.mode === 'question') {
        score = score > 16 ? score + 2 : Math.max(0, score - 3);
      } else {
        score += 4;
      }
    }

    return {
      entry,
      score,
      matchedChapters: matchedChapters.slice(0, 4).join('；'),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Ensure diversity: reserve up to ~12 assessment hubs/questions max so resources/posts/interactive aren't crowded out
  const selected: typeof scored = [];
  let assessmentQuestionCount = 0;
  for (const item of scored) {
    if (selected.length >= maxCandidates) break;
    if (
      item.entry.kind === 'assessment' &&
      item.entry.target.kind === 'assessment' &&
      item.entry.target.mode === 'question'
    ) {
      if (assessmentQuestionCount >= 12) continue;
      assessmentQuestionCount++;
    }
    selected.push(item);
  }

  return selected.map(({entry, matchedChapters}) => ({
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    category: entry.category,
    gradeBand: entry.gradeBand,
    tags: entry.tags,
    summary: entry.summary,
    chapterMatches: matchedChapters || undefined,
    isFeatured: entry.isFeatured,
    hasDeck: entry.hasDeck,
  }));
}

export interface LocalStaticGuideRecommendation {
  id: string;
  reason: string;
}

export interface LocalStaticGuideResult {
  reply: string;
  recommendations: LocalStaticGuideRecommendation[];
  followUpPrompts: string[];
  matchedKeywords: string[];
}

export function runLocalCurriculumGuideSearch(
  rawQuery: string,
  entries: GuideCatalogEntry[],
  history: Array<{role: 'user' | 'assistant'; text: string}> = [],
): LocalStaticGuideResult {
  const cleanQuery = rawQuery.trim();
  const prevUserQuery = [...history]
    .reverse()
    .find((h) => h.role === 'user' && h.text.trim())?.text;

  // Carry over prior grade or topic context for short follow-ups ("那評量呢", "四年級有嗎", "電子書呢")
  const isShortFollowUp =
    cleanQuery.length <= 14 || /^(?:那|還有|請問有|改找|換|想看)/.test(cleanQuery);
  const queryHasGrade = /[一二三四五六1-6]年級|低年級|中年級|高年級/.test(
    cleanQuery,
  );
  const combinedQuery =
    isShortFollowUp && prevUserQuery && !queryHasGrade
      ? `${prevUserQuery} ${cleanQuery}`
      : cleanQuery;

  const {exactTokens, expandedTokens, wantsGradeSpecific} =
    expandQueryTerms(combinedQuery);

  let targetBand: '低年級 (1-2)' | '中年級 (3-4)' | '高年級 (5-6)' | null = null;
  if (/低年級|一年級|二年級|1-2/.test(combinedQuery)) targetBand = '低年級 (1-2)';
  else if (/中年級|三年級|四年級|3-4/.test(combinedQuery)) targetBand = '中年級 (3-4)';
  else if (/高年級|五年級|六年級|5-6/.test(combinedQuery)) targetBand = '高年級 (5-6)';

  const wantsAssessment = /評量|題庫|測驗|檢測|考題|練習/.test(combinedQuery);
  const wantsLiteracy = /素養|生活情境|建構反應|探究/.test(combinedQuery);
  const wantsSteam = /steam|跨領域|跨域|scratch|程式|xr|aigc/i.test(
    combinedQuery,
  );
  const wantsEbook = /電子書|繪本|彙編|手冊|pdf/i.test(combinedQuery);
  const wantsDeck = /簡報|演講|投影片/.test(combinedQuery);

  const scored = entries.map((entry) => {
    let score = entry.isFeatured ? 2 : 0;
    const titleLower = entry.title.toLowerCase();
    const catLower = `${entry.category} ${entry.gradeBand} ${entry.tags}`.toLowerCase();
    const matchedKeywords: string[] = [];

    for (const tok of exactTokens) {
      if (titleLower.includes(tok)) {
        score += 20;
        matchedKeywords.push(tok);
      } else if (catLower.includes(tok)) {
        score += 14;
        matchedKeywords.push(tok);
      } else if (entry.searchText.includes(tok)) {
        score += 8;
        matchedKeywords.push(tok);
      }
    }

    for (const tok of expandedTokens) {
      if (titleLower.includes(tok)) score += 7;
      else if (catLower.includes(tok)) score += 5;
      else if (entry.searchText.includes(tok)) score += 3;
    }

    const matchedChapters: string[] = [];
    if (entry.chapterTexts.length > 0) {
      for (const ch of entry.chapterTexts) {
        const chLower = ch.toLowerCase();
        const exactHit = exactTokens.some((tok) => chLower.includes(tok));
        const bandHit =
          targetBand !== null && doesChapterGradeMatchBand(ch, targetBand);
        if (exactHit || (wantsGradeSpecific && bandHit)) {
          matchedChapters.push(ch);
        }
      }
      if (matchedChapters.length > 0) {
        score += Math.min(24, matchedChapters.length * 7);
      }
    }

    if (wantsAssessment && entry.kind === 'assessment') score += 12;
    if (wantsLiteracy && /素養|建構反應|探究|繪本/.test(entry.searchText)) {
      score += 10;
    }
    if (wantsSteam && (entry.kind === 'interactive' || /steam|scratch/i.test(entry.searchText))) {
      score += 14;
    }
    if (wantsEbook && entry.target.kind === 'resource' && entry.target.isEbook) {
      score += 10;
    }
    if (wantsDeck && (entry.kind === 'deck' || entry.hasDeck)) {
      score += 12;
    }

    if (entry.kind === 'assessment' && entry.target.kind === 'assessment') {
      if (entry.target.mode === 'question') {
        // Only boost individual questions when they actually match topic tokens beyond just generic grade
        const topicHit = matchedKeywords.some(
          (k) => !/年級|評量|題庫|測驗|數學/.test(k),
        );
        score = topicHit ? score + 6 : Math.max(0, score - 6);
      } else {
        score += 5;
      }
    }

    return {
      entry,
      score,
      matchedChapters,
      matchedKeywords: Array.from(new Set(matchedKeywords)).slice(0, 3),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const picked: typeof scored = [];
  let rawQuestionCount = 0;
  for (const item of scored) {
    if (picked.length >= 6) break;
    if (item.score <= 4 && picked.length >= 2) break;
    if (
      item.entry.kind === 'assessment' &&
      item.entry.target.kind === 'assessment' &&
      item.entry.target.mode === 'question'
    ) {
      if (rawQuestionCount >= 2) continue;
      rawQuestionCount++;
    }
    if (item.score > 2) {
      picked.push(item);
    }
  }

  // Fallback anchors if zero items scored above threshold
  if (picked.length === 0) {
    const anchors = entries
      .filter((e) => e.isFeatured || e.kind === 'interactive' || e.id.startsWith('assess-hub:'))
      .slice(0, 4);
    for (const anchor of anchors) {
      picked.push({
        entry: anchor,
        score: 1,
        matchedChapters: [],
        matchedKeywords: [],
      });
    }
    return {
      reply: `目前站內尚未找到完全符合「${cleanQuery}」的單一項目，先為您列出幾個最核心的教學資源與評量總覽入口，歡迎直接點選或換個年級與單元關鍵字再找找看！`,
      recommendations: picked.map((p) => ({
        id: p.entry.id,
        reason: `${p.entry.gradeBand} · ${p.entry.summary.slice(0, 34)}`,
      })),
      followUpPrompts: [
        '三年級數學教學內容',
        '素養導向與評量資源',
        '跨領域 STEAM 與互動專題',
      ],
      matchedKeywords: extractGuideHighlightTerms(cleanQuery, [], history).slice(
        0,
        6,
      ),
    };
  }

  const recommendations: LocalStaticGuideRecommendation[] = picked.map((item) => {
    const {entry, matchedChapters, matchedKeywords} = item;
    let reason = '';
    if (matchedChapters.length > 0) {
      const sampleChapter = matchedChapters[0].slice(0, 28);
      reason = `內含對應章節「${sampleChapter}${matchedChapters.length > 1 ? '」等' : '」'}，點擊即可開啟閱讀。`;
    } else if (entry.kind === 'assessment') {
      reason = `收錄${entry.gradeBand}檢測題型，含解析與迷思診斷可立即練習。`;
    } else if (entry.kind === 'interactive') {
      reason = `${entry.category}互動學習專題，適合課堂操作與跨域實作。`;
    } else if (matchedKeywords.length > 0) {
      reason = `涵蓋「${matchedKeywords.join('、')}」相關內容，${entry.gradeBand || '全站精選'}適用。`;
    } else {
      reason = `${entry.gradeBand} · ${entry.category}，可直接開啟瀏覽完整內容。`;
    }
    return {id: entry.id, reason};
  });

  const displayKeywords = exactTokens.slice(0, 3).join('、') || cleanQuery;
  const reply = `已為您從站內知識庫比對「${displayKeywords}」相關課綱與章節，整理出 ${recommendations.length} 筆最吻合的教學內容，點擊下方任一卡片即可直接前往開啟！`;

  const followUps: string[] = [];
  if (!wantsAssessment) {
    followUps.push(
      targetBand === '中年級 (3-4)' ? '三年級或四年級評量題庫' : '有相關的評量與素養題嗎',
    );
  }
  if (!wantsSteam) {
    followUps.push('想看 STEAM 與互動學習專題');
  }
  if (!wantsEbook) {
    followUps.push('推薦可閱讀的教學電子書');
  }
  if (followUps.length < 3) {
    followUps.push('改看高年級探究與數學資源');
  }

  const collectedKeywords: string[] = [];
  const seenCollected = new Set<string>();
  const addKeyword = (kw: string) => {
    const clean = kw.trim();
    if (clean.length < 2) return;
    const key = clean.toLowerCase();
    if (QUERY_STOPWORDS.has(key) || seenCollected.has(key)) return;
    seenCollected.add(key);
    collectedKeywords.push(clean);
  };
  for (const tok of exactTokens) addKeyword(tok);
  for (const item of picked) {
    for (const kw of item.matchedKeywords) addKeyword(kw);
  }
  const combinedTextForExpansions = picked
    .map(
      (p) =>
        `${p.entry.title} ${p.entry.gradeBand} ${p.entry.category} ${p.entry.tags} ${p.matchedChapters.join(' ')}`,
    )
    .join(' ')
    .toLowerCase();
  for (const exp of expandedTokens) {
    if (exp.length >= 2 && combinedTextForExpansions.includes(exp)) {
      addKeyword(exp);
    }
  }

  return {
    reply,
    recommendations,
    followUpPrompts: followUps.slice(0, 3),
    matchedKeywords: collectedKeywords.slice(0, 8),
  };
}

