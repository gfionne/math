import {ASSESSMENT_COGNITIVE_LEVELS, ASSESSMENT_GRADES} from '../data/seedAssessments';
import {formatResourceGradeBand} from '../data/seedResources';
import {
  ASSESSMENT_LITERACY_COVER,
  getAssessmentGradeCover,
} from '../data/assessmentCovers';
import {isLiteracyQuestion} from '../services/assessmentDb';
import class403AgendaCoverImg from '../assets/images/class403_agenda_cover_1796818956948.jpg';
import class403NewsCoverImg from '../assets/images/class403_news_cover_1796818957973.jpg';
import class403ResourcesCoverImg from '../assets/images/class403_resources_cover_1796818956434.jpg';
import class403ContactCoverImg from '../assets/images/class403_contact_cover_1796818956423.jpg';
import {inferEmbedProvider} from '../services/sheetsDb';
import {
  AssessmentQuestion,
  ClassBoardCategory,
  ClassBoardItem,
  InteractiveTopic,
  JournalPost,
  TeachingResource,
} from '../types/journal';
import {
  formatCategoryDisplay,
  getCategoryAccent,
  TopicGroup,
} from './postFormatting';
import {
  formatPostReadTimeLabel,
  formatResourceReadTimeLabel,
  isEmbeddedReaderDocumentUrl,
  isResourceEbookReadable,
} from './ebookToc';

export type PortalMajorChannel =
  | 'all'
  | 'journal'
  | 'classboard'
  | 'resources'
  | 'assessment'
  | 'ximen'
  | 'class403';

export interface PortalChannelTabMeta {
  id: PortalMajorChannel;
  label: string;
}

export const PORTAL_MAJOR_CHANNELS: PortalChannelTabMeta[] = [
  {id: 'all', label: '全部精選'},
  {id: 'journal', label: '領域社群'},
  {id: 'classboard', label: '班網'},
  {id: 'resources', label: '教學資源'},
  {id: 'assessment', label: '檢測題庫'},
  {id: 'ximen', label: '互動專題'},
  {id: 'class403', label: '403 班網'},
];

export type XimenTabId = 'map' | 'gallery' | 'blocks' | 'naming' | 'supplement';
export type Class403TabId = 'agenda' | 'news' | 'resources' | 'contact';

export interface InteractiveModuleCardMeta<TId extends string> {
  id: TId;
  indexLabel: string;
  title: string;
  kicker: string;
  summary: string;
  actionLabel: string;
  coverImageUrl?: string;
  iconKey:
    | 'map'
    | 'sparkles'
    | 'puzzle'
    | 'clipboard'
    | 'book'
    | 'calendar'
    | 'folder'
    | 'message';
}

export const XIMEN_CARDS: InteractiveModuleCardMeta<XimenTabId>[] = [
  {
    id: 'map',
    indexLabel: '01 · 地理探索',
    title: '西門町互動商圈地圖',
    kicker: '座標定位 × 地標探索',
    summary:
      '搭配空間座標與導覽點位微調，引導學生認識西門町歷史街區與文化地標。',
    actionLabel: '開啟互動地圖',
    iconKey: 'map',
  },
  {
    id: 'gallery',
    indexLabel: '02 · 視覺素材',
    title: '專案標準圖庫與匯出',
    kicker: '角色背景 × 素材整理',
    summary:
      '彙整百年西門主題角色與場景標準素材，可直接檢視並匯出使用於 Scratch 專案。',
    actionLabel: '瀏覽專案圖庫',
    iconKey: 'sparkles',
  },
  {
    id: 'blocks',
    indexLabel: '03 · 程式實作',
    title: 'Scratch 3.0 積木步驟教學',
    kicker: '事件控制 × 互動敘事',
    summary:
      '提供分步驟積木組合指引與舞台互動邏輯示範，幫助課堂快速完成程式實作。',
    actionLabel: '查看積木教學',
    iconKey: 'puzzle',
  },
  {
    id: 'naming',
    indexLabel: '04 · 班級規範',
    title: '分班作品命名檢核表',
    kicker: '401–404 年段作業檢核',
    summary:
      '快速對照各班級命名規則與繳交格式，確保全學年專案匯整整齊一致。',
    actionLabel: '開啟命名檢核',
    iconKey: 'clipboard',
  },
  {
    id: 'supplement',
    indexLabel: '05 · 課程延伸',
    title: '補充教材',
    kicker: '數學座標延伸 × Scratch 進階指引',
    summary:
      '彙整位置座標與方位距離延伸練習、廣播接力檢查卡與課堂分鏡設計補充教材。',
    actionLabel: '查看補充教材',
    iconKey: 'book',
  },
];

export const CLASS403_CARDS: InteractiveModuleCardMeta<Class403TabId>[] = [
  {
    id: 'agenda',
    indexLabel: '01 · 每日聯繫',
    title: '403 互動聯絡簿與作業提醒',
    kicker: '當日作業 × 服裝攜帶提醒',
    summary:
      '即時查看每日功課、學習用品與重要事項通知，方便親師生同步掌握進度。',
    actionLabel: '開啟聯絡簿',
    coverImageUrl: class403AgendaCoverImg,
    iconKey: 'book',
  },
  {
    id: 'news',
    indexLabel: '02 · 時程規劃',
    title: '班級雙模式公告與行事曆',
    kicker: '月曆檢視 × 條列公告',
    summary:
      '整合校務活動、段考期程與班級重要日程，支援月曆與清單快速切換瀏覽。',
    actionLabel: '檢視行事曆',
    coverImageUrl: class403NewsCoverImg,
    iconKey: 'calendar',
  },
  {
    id: 'resources',
    indexLabel: '03 · 自學資源',
    title: '403 學習資源庫與表單下載',
    kicker: '各科補充 × 請假表單',
    summary:
      '提供班級常用學習網站連結、複習教材與家長請假表單線上查閱與下載。',
    actionLabel: '開啟學習資源',
    coverImageUrl: class403ResourcesCoverImg,
    iconKey: 'folder',
  },
  {
    id: 'contact',
    indexLabel: '04 · 班級聯繫',
    title: '每週課表與親師交流聯絡',
    kicker: '分機 5207 × 留言互動',
    summary:
      '完整呈現每週作息課表、導師聯絡資訊與班級留言板，建立即時親師溝通橋樑。',
    actionLabel: '查看課表聯絡',
    coverImageUrl: class403ContactCoverImg,
    iconKey: 'message',
  },
];

export const CLASSBOARD_CARDS: InteractiveModuleCardMeta<ClassBoardCategory>[] = [
  {
    id: '聯絡簿',
    indexLabel: '01 · 每日聯繫',
    title: '聯絡簿',
    kicker: '當日功課 × 攜帶物品 × 親師叮嚀',
    summary: '掌握每日作業進度、班級攜帶物品與親師互動聯絡事項。',
    actionLabel: '開啟聯絡簿',
    iconKey: 'book',
  },
  {
    id: '最新消息',
    indexLabel: '02 · 班級公告',
    title: '最新消息',
    kicker: '活動通知 × 即時公告',
    summary: '查閱最新班級公告、親師活動與校務重要提醒訊息。',
    actionLabel: '檢視最新消息',
    iconKey: 'message',
  },
  {
    id: '行事曆',
    indexLabel: '03 · 月曆排程',
    title: '行事曆',
    kicker: '月曆檢視 × 評量與活動期程',
    summary: '以月曆與條列清單掌握全學期重要班級行事曆與行事日程。',
    actionLabel: '檢視行事曆',
    iconKey: 'calendar',
  },
  {
    id: '檔案下載',
    indexLabel: '04 · 雲端文件',
    title: '檔案下載',
    kicker: '課表 × 通知單 × 學習單下載',
    summary: '瀏覽與下載班級課表、活動通知單及教師分享的 Google Drive 文件。',
    actionLabel: '開啟檔案下載',
    iconKey: 'folder',
  },
];

export interface SwipeDeckCard {
  id: string;
  accentBarClass: string;
  accentTextClass: string;
  categoryLabel: string;
  metaPrimary?: string;
  metaSecondary?: string;
  title: string;
  summary: string;
  footerLeft: string;
  actionLabel: string;
  isLocked?: boolean;
  lockedTitle?: string;
  lockedSubtitle?: string;
  coverImageUrl?: string;
  embedUrl?: string;
  embedLabel?: string;
  embedProvider?: string;
  onAction: () => void;
  onOpenEbook?: () => void;
}

export interface SwipeDeckGroup {
  id: string;
  topic: string;
  accentBarClass: string;
  accentTextClass: string;
  cards: SwipeDeckCard[];
}

export interface BuildSwipeDeckParams {
  activeChannel: PortalMajorChannel;
  featuredPosts: JournalPost[];
  topicGroups: TopicGroup[];
  checkPostLocked: (post: JournalPost) => boolean;
  visibleResources: TeachingResource[];
  publishedAssessmentQuestions: AssessmentQuestion[];
  assessmentGradeFilter: string;
  assessmentTabName: string;
  isXimenLocked: boolean;
  isClass403Locked: boolean;
  isDomainCommunityLocked?: boolean;
  enabledChannels?: PortalMajorChannel[];
  channelLabelOverrides?: Partial<Record<PortalMajorChannel, string>>;
  classBoardItems?: ClassBoardItem[];
  interactiveTopics?: InteractiveTopic[];
  checkInteractiveTopicLocked?: (topic: InteractiveTopic) => boolean;
  onOpenInteractiveTopic?: (topic: InteractiveTopic) => void;
  onSelectPost: (post: JournalPost) => void;
  onOpenPostEbook?: (post: JournalPost) => void;
  onOpenResourcesHub: (resource?: TeachingResource) => void;
  onOpenAssessmentBank: (grade?: string | null, questionId?: string | null) => void;
  onOpenXimenStage: (tab: XimenTabId) => void;
  onOpenClass403Stage: (tab: Class403TabId) => void;
  onOpenClassBoard?: (tab?: ClassBoardCategory) => void;
  onOpenDomainCommunity?: () => void;
  onRequestXimenSignIn?: () => void;
}

export interface BuiltChannelSwipeDeck {
  scopeLabel: string;
  groups: SwipeDeckGroup[];
  allChannelOffsets: {
    featuredIdx: number | null;
    journalStartIdx: number;
    classboardIdx: number | null;
    resourcesIdx: number | null;
    assessmentIdx: number | null;
    ximenIdx: number | null;
    class403Idx: number | null;
  };
}

function mapJournalPostToDeckCard(
  post: JournalPost,
  groupTopic: string,
  checkPostLocked: (post: JournalPost) => boolean,
  onSelectPost: (post: JournalPost) => void,
  requireXimenLock = false,
  onOpenPostEbook?: (post: JournalPost) => void,
): SwipeDeckCard {
  const isLocked = checkPostLocked(post);
  const accent = getCategoryAccent(post.category || groupTopic);
  const readLabel = formatPostReadTimeLabel(post);
  const embedMeta = post.embedUrl ? inferEmbedProvider(post.embedUrl) : null;
  const canOpenEbook = Boolean(
    !isLocked &&
      post.embedUrl &&
      onOpenPostEbook &&
      isEmbeddedReaderDocumentUrl(post.embedUrl),
  );
  return {
    id: `post-${post.slug}-${post.rowIndex ?? post.publishedAt}`,
    accentBarClass: accent.barClass,
    accentTextClass: accent.textClass,
    categoryLabel: formatCategoryDisplay(post.category, groupTopic),
    metaPrimary: post.academicYear,
    metaSecondary: isLocked ? '已鎖定' : readLabel,
    title: post.title,
    summary: isLocked
      ? requireXimenLock
        ? '此內容屬於西門國小「領域社群」專區，請登入 @hmes.tp.edu.tw 西門教師 Google 帳號後觀看。'
        : '此內容已鎖定，請登入教師 Google 帳號後即可檢視完整內容與附件。'
      : post.summary || '點擊「閱讀全文」檢視完整教案內容、數學探究脈絡與社群紀錄。',
    footerLeft: `${post.author} · ${post.publishedAt}`,
    actionLabel: isLocked
      ? requireXimenLock
        ? '登入西門教師帳號'
        : '請登入觀看'
      : '閱讀全文',
    isLocked,
    lockedTitle: requireXimenLock
      ? '已鎖定 · 限西門教師觀看'
      : '已鎖定 · 限登入教師觀看',
    lockedSubtitle: requireXimenLock
      ? '請登入 @hmes.tp.edu.tw 西門教師 Google 帳號觀看'
      : '此內容請先登入 Google 教師帳號觀看',
    coverImageUrl: post.coverImageUrl,
    embedUrl: post.embedUrl,
    embedLabel: post.embedLabel || '檢視雲端教案與附件',
    embedProvider: embedMeta?.provider,
    onAction: () => onSelectPost(post),
    onOpenEbook: canOpenEbook && onOpenPostEbook ? () => onOpenPostEbook(post) : undefined,
  };
}

function mapResourceToDeckCard(
  res: TeachingResource,
  onOpenResourcesHub: (resource?: TeachingResource) => void,
): SwipeDeckCard {
  const isEbook = isResourceEbookReadable(res);
  const readLabel = formatResourceReadTimeLabel(res);
  return {
    id: `res-${res.id}`,
    accentBarClass: isEbook ? 'bg-[#1E3A8A]' : 'bg-amber-700',
    accentTextClass: isEbook ? 'text-[#1E3A8A]' : 'text-amber-800',
    categoryLabel: res.resourceType,
    metaPrimary: formatResourceGradeBand(res.gradeBand),
    metaSecondary: res.isPinned
      ? readLabel
        ? `置頂精選 · ${readLabel}`
        : '置頂精選'
      : readLabel || res.sourceOrigin,
    title: res.title,
    summary:
      res.summary ||
      (res.topicTags
        ? `單元主題：${res.topicTags}。點擊開啟完整教材說明與互動閱覽。`
        : '點擊開啟完整教材說明與互動電子書閱覽。'),
    footerLeft: `${res.author} · ${res.publishedAt}`,
    actionLabel: isEbook ? '閱讀電子書' : '開啟資源',
    coverImageUrl: res.coverImageUrl || undefined,
    embedUrl:
      res.resourceUrl && /^https?:\/\//i.test(res.resourceUrl)
        ? res.resourceUrl
        : undefined,
    embedLabel: isEbook ? '電子書連結 / 檢視文件' : '資源原始連結',
    embedProvider: isEbook ? '數位電子書' : '雲端教學資源',
    onAction: () => onOpenResourcesHub(res),
  };
}

function mapAssessmentToDeckCard(
  q: AssessmentQuestion,
  idx: number,
  onOpenAssessmentBank: (grade?: string | null, questionId?: string | null) => void,
): SwipeDeckCard {
  const typeLabel = q.questionType === 'single-choice' ? '單選題' : '建構反應題';
  const validOptions = q.options.filter((opt) => opt.trim() !== '');
  const optionPreview =
    q.questionType === 'single-choice' && validOptions.length > 0
      ? `\n\n選項預覽：${validOptions
          .map((opt, i) => `(${String.fromCharCode(65 + i)}) ${opt}`)
          .join('　')}`
      : '';

  return {
    id: `assess-${q.id}`,
    accentBarClass: 'bg-emerald-700',
    accentTextClass: 'text-emerald-800',
    categoryLabel: `${q.grade} · ${q.domainTopic}`,
    metaPrimary: q.unitTitle || '數學素養評量',
    metaSecondary: `${typeLabel} · ${q.cognitiveLevel}`,
    title: `第 ${idx + 1} 題｜${q.stem}`,
    summary: `${q.hint ? `解題提示：${q.hint}` : '點擊「前往作答練習」進入互動試題作答與即時解析診斷。'}${optionPreview}`,
    footerLeft: `難度：${q.difficulty} · ${q.author}`,
    actionLabel: '前往作答練習',
    coverImageUrl: q.imageUrl || undefined,
    onAction: () => onOpenAssessmentBank(q.grade, q.id),
  };
}

function mapInteractiveModuleToDeckCard<TId extends string>(
  item: InteractiveModuleCardMeta<TId>,
  systemLabel: string,
  isLocked: boolean,
  onOpen: () => void,
): SwipeDeckCard {
  return {
    id: `${systemLabel}-${item.id}`,
    accentBarClass: 'bg-[#1E3A8A]',
    accentTextClass: 'text-[#1E3A8A]',
    categoryLabel: `${systemLabel} · ${item.indexLabel}`,
    metaPrimary: item.kicker,
    metaSecondary: isLocked ? '已鎖定' : '互動模組',
    title: item.title,
    summary: item.summary,
    footerLeft: systemLabel,
    actionLabel: isLocked ? '請登入觀看' : item.actionLabel,
    isLocked,
    lockedTitle: '已鎖定 · 限登入教師觀看',
    lockedSubtitle: `請登入教師 Google 帳號即可開啟「${item.title}」`,
    coverImageUrl: item.coverImageUrl,
    onAction: onOpen,
  };
}

export function sortAssessmentGradeGroups(
  questions: AssessmentQuestion[],
): Array<{grade: string; items: AssessmentQuestion[]}> {
  const order = [...ASSESSMENT_GRADES] as string[];
  const map = new Map<string, AssessmentQuestion[]>();
  for (const item of questions) {
    const g = item.grade || '未分年級';
    const arr = map.get(g);
    if (arr) arr.push(item);
    else map.set(g, [item]);
  }
  return Array.from(map.entries())
    .sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a[0].localeCompare(b[0], 'zh-Hant');
    })
    .map(([grade, items]) => ({grade, items}));
}

export function groupAssessmentByCognitive(
  questions: AssessmentQuestion[],
): Array<{level: string; items: AssessmentQuestion[]}> {
  const order = [...ASSESSMENT_COGNITIVE_LEVELS] as string[];
  const map = new Map<string, AssessmentQuestion[]>();
  for (const item of questions) {
    const lv = item.cognitiveLevel || '概念理解';
    const arr = map.get(lv);
    if (arr) arr.push(item);
    else map.set(lv, [item]);
  }
  return Array.from(map.entries())
    .sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([level, items]) => ({level, items}));
}

export function buildChannelSwipeDeck(
  params: BuildSwipeDeckParams,
): BuiltChannelSwipeDeck {
  const {
    activeChannel,
    featuredPosts,
    topicGroups,
    checkPostLocked,
    visibleResources,
    publishedAssessmentQuestions,
    assessmentGradeFilter,
    isXimenLocked,
    isClass403Locked,
    isDomainCommunityLocked = false,
    enabledChannels,
    channelLabelOverrides,
    classBoardItems = [],
    interactiveTopics = [],
    checkInteractiveTopicLocked,
    onOpenInteractiveTopic,
    onSelectPost,
    onOpenPostEbook,
    onOpenResourcesHub,
    onOpenAssessmentBank,
    onOpenXimenStage,
    onOpenClass403Stage,
    onOpenClassBoard,
    onOpenDomainCommunity,
    onRequestXimenSignIn,
  } = params;

  const isEnabled = (ch: PortalMajorChannel): boolean => {
    if (enabledChannels) return enabledChannels.includes(ch);
    return ch !== 'classboard';
  };
  const journalChannelLabel = channelLabelOverrides?.journal || '領域社群';

  const emptyOffsets = {
    featuredIdx: null,
    journalStartIdx: 0,
    classboardIdx: null,
    resourcesIdx: null,
    assessmentIdx: null,
    ximenIdx: null,
    class403Idx: null,
  };

  const buildLockedJournalCard = (): SwipeDeckCard => ({
    id: 'journal-ximen-locked',
    accentBarClass: 'bg-amber-700',
    accentTextClass: 'text-amber-800',
    categoryLabel: `${journalChannelLabel} · 西門教師專屬`,
    metaPrimary: '@hmes.tp.edu.tw',
    metaSecondary: '已鎖定',
    title: '領域社群專區（限西門國小教師）',
    summary:
      '本專區彙整西門國小領域社群共備議程、公開觀議課教案與會議紀錄，僅限登入西門教職員帳號（@hmes.tp.edu.tw）開啟與瀏覽。',
    footerLeft: '西門國小教師社群授權保護',
    actionLabel: '登入西門教師帳號',
    isLocked: true,
    lockedTitle: '領域社群已鎖定 · 限西門教師觀看',
    lockedSubtitle: '請使用 @hmes.tp.edu.tw 西門教職員 Google 帳號登入解鎖',
    onAction: () => {
      if (onRequestXimenSignIn) {
        onRequestXimenSignIn();
      } else {
        onOpenDomainCommunity?.();
      }
    },
  });

  if (activeChannel === 'journal') {
    if (isDomainCommunityLocked) {
      return {
        scopeLabel: `${journalChannelLabel} · 限西門教師`,
        groups: [
          {
            id: 'journal-locked',
            topic: `${journalChannelLabel} · 西門教師專區`,
            accentBarClass: 'bg-amber-700',
            accentTextClass: 'text-amber-800',
            cards: [buildLockedJournalCard()],
          },
        ],
        allChannelOffsets: emptyOffsets,
      };
    }

    const groups: SwipeDeckGroup[] = topicGroups.map((g) => {
      const acc = getCategoryAccent(g.topic);
      return {
        id: `journal-${g.topic}`,
        topic: g.topic,
        accentBarClass: acc.barClass,
        accentTextClass: acc.textClass,
        cards: g.posts.map((p) =>
          mapJournalPostToDeckCard(
            p,
            g.topic,
            checkPostLocked,
            onSelectPost,
            false,
            onOpenPostEbook,
          ),
        ),
      };
    });
    return {
      scopeLabel: `${journalChannelLabel} · 滑動快覽`,
      groups,
      allChannelOffsets: emptyOffsets,
    };
  }

  if (activeChannel === 'classboard') {
    return {
      scopeLabel: '班網 · 滑動快覽',
      groups: [
        {
          id: 'classboard-stage',
          topic: '班級網頁｜聯絡簿・最新消息・行事曆・檔案下載',
          accentBarClass: 'bg-[var(--site-primary)]',
          accentTextClass: 'text-[var(--site-primary)]',
          cards: CLASSBOARD_CARDS.map((card) => {
            const count = classBoardItems.filter(
              (item) => item.isPublished && item.category === card.id,
            ).length;
            return {
              id: `classboard-${card.id}`,
              accentBarClass: 'bg-[var(--site-primary)]',
              accentTextClass: 'text-[var(--site-primary)]',
              categoryLabel: `班網 · ${card.indexLabel}`,
              metaPrimary: card.kicker,
              metaSecondary: `${count} 筆公開資料`,
              title: card.title,
              summary: card.summary,
              footerLeft: '教師班級網頁',
              actionLabel: card.actionLabel,
              onAction: () => onOpenClassBoard?.(card.id),
            };
          }),
        },
      ],
      allChannelOffsets: emptyOffsets,
    };
  }

  if (activeChannel === 'resources') {
    const typeMap = new Map<string, TeachingResource[]>();
    for (const res of visibleResources) {
      const key = res.resourceType || '其他資源';
      const arr = typeMap.get(key);
      if (arr) arr.push(res);
      else typeMap.set(key, [res]);
    }
    const groups: SwipeDeckGroup[] = Array.from(typeMap.entries()).map(
      ([type, items]) => ({
        id: `resources-${type}`,
        topic: type,
        accentBarClass: type === '電子書' ? 'bg-[#1E3A8A]' : 'bg-amber-700',
        accentTextClass: type === '電子書' ? 'text-[#1E3A8A]' : 'text-amber-800',
        cards: items.map((res) =>
          mapResourceToDeckCard(res, onOpenResourcesHub),
        ),
      }),
    );
    return {
      scopeLabel: '教學資源 · 滑動快覽',
      groups,
      allChannelOffsets: emptyOffsets,
    };
  }

  if (activeChannel === 'assessment') {
    if (assessmentGradeFilter === '全部年級') {
      const literacyItems = publishedAssessmentQuestions.filter(
        isLiteracyQuestion,
      );
      const gradeGroups = sortAssessmentGradeGroups(publishedAssessmentQuestions);
      const groups: SwipeDeckGroup[] = [
        ...(literacyItems.length > 0
          ? [
              {
                id: 'assess-literacy-group',
                topic: '素養題專區（各年級 5 題）',
                accentBarClass: 'bg-[#1E3A8A]',
                accentTextClass: 'text-[#1E3A8A]',
                cards: literacyItems.map((q, idx) =>
                  mapAssessmentToDeckCard(q, idx, onOpenAssessmentBank),
                ),
              },
            ]
          : []),
        ...gradeGroups.map(({grade, items}) => ({
          id: `assess-grade-${grade}`,
          topic: `${grade}學力檢測`,
          accentBarClass: 'bg-emerald-700',
          accentTextClass: 'text-emerald-800',
          cards: items.map((q, idx) =>
            mapAssessmentToDeckCard(q, idx, onOpenAssessmentBank),
          ),
        })),
      ];
      return {
        scopeLabel: '檢測題庫 · 滑動快覽',
        groups,
        allChannelOffsets: emptyOffsets,
      };
    }

    const gradeFiltered = publishedAssessmentQuestions.filter(
      (q) => q.grade === assessmentGradeFilter,
    );
    const cogGroups = groupAssessmentByCognitive(gradeFiltered);
    const groups: SwipeDeckGroup[] = cogGroups.map(({level, items}) => ({
      id: `assess-cog-${assessmentGradeFilter}-${level}`,
      topic: `${assessmentGradeFilter} · ${level}`,
      accentBarClass: 'bg-emerald-700',
      accentTextClass: 'text-emerald-800',
      cards: items.map((q, idx) =>
        mapAssessmentToDeckCard(q, idx, onOpenAssessmentBank),
      ),
    }));
    return {
      scopeLabel: `${assessmentGradeFilter}檢測題庫 · 滑動快覽`,
      groups,
      allChannelOffsets: emptyOffsets,
    };
  }

  if (activeChannel === 'ximen') {
    if (interactiveTopics.length > 0 && onOpenInteractiveTopic) {
      return {
        scopeLabel: '互動專題 · 滑動快覽',
        groups: [
          {
            id: 'interactive-topics',
            topic: '互動專題專區',
            accentBarClass: 'bg-sky-700',
            accentTextClass: 'text-sky-800',
            cards: interactiveTopics.map((topic) => {
              const locked = checkInteractiveTopicLocked
                ? checkInteractiveTopicLocked(topic)
                : false;
              return {
                id: `interactive-${topic.id}`,
                accentBarClass: 'bg-[#1E3A8A]',
                accentTextClass: 'text-[#1E3A8A]',
                categoryLabel: `互動專題 · ${topic.category}`,
                metaPrimary: topic.kicker,
                metaSecondary: locked ? '已鎖定' : formatResourceGradeBand(topic.gradeBand),
                title: topic.title,
                summary: topic.summary,
                footerLeft: `${topic.author} · ${topic.publishedAt}`,
                actionLabel: locked
                  ? '請登入觀看'
                  : topic.actionLabel || '開啟互動專題',
                isLocked: locked,
                lockedTitle: '已鎖定 · 限登入教師觀看',
                lockedSubtitle: `請登入教師 Google 帳號即可開啟「${topic.title}」`,
                onAction: () => onOpenInteractiveTopic(topic),
              };
            }),
          },
        ],
        allChannelOffsets: emptyOffsets,
      };
    }

    return {
      scopeLabel: '互動專題 · 滑動快覽',
      groups: [
        {
          id: 'ximen-stage',
          topic: '百年西門 Scratch 舞台秀',
          accentBarClass: 'bg-sky-700',
          accentTextClass: 'text-sky-800',
          cards: XIMEN_CARDS.map((card) =>
            mapInteractiveModuleToDeckCard(
              card,
              '百年西門 Scratch',
              isXimenLocked,
              () => onOpenXimenStage(card.id),
            ),
          ),
        },
      ],
      allChannelOffsets: emptyOffsets,
    };
  }

  if (activeChannel === 'class403') {
    return {
      scopeLabel: '403 班網 · 滑動快覽',
      groups: [
        {
          id: 'class403-stage',
          topic: '403 班級網站與互動聯絡簿',
          accentBarClass: 'bg-[#1E3A8A]',
          accentTextClass: 'text-[#1E3A8A]',
          cards: CLASS403_CARDS.map((card) =>
            mapInteractiveModuleToDeckCard(
              card,
              '403 班級網站',
              isClass403Locked,
              () => onOpenClass403Stage(card.id),
            ),
          ),
        },
      ],
      allChannelOffsets: emptyOffsets,
    };
  }

  // Default: 'all' overview spanning every enabled section in PORTAL_MAJOR_CHANNELS order
  const groups: SwipeDeckGroup[] = [];
  const offsets = {
    featuredIdx: null as number | null,
    journalStartIdx: 0,
    classboardIdx: null as number | null,
    resourcesIdx: null as number | null,
    assessmentIdx: null as number | null,
    ximenIdx: null as number | null,
    class403Idx: null as number | null,
  };

  if (featuredPosts.length > 0 && isEnabled('all')) {
    offsets.featuredIdx = groups.length;
    groups.push({
      id: 'all-featured',
      topic: '本期焦點精選',
      accentBarClass: 'bg-[#1E3A8A]',
      accentTextClass: 'text-[#1E3A8A]',
      cards: featuredPosts.map((p) =>
        mapJournalPostToDeckCard(
          p,
          '本期焦點',
          checkPostLocked,
          onSelectPost,
          isDomainCommunityLocked,
          onOpenPostEbook,
        ),
      ),
    });
  }

  offsets.journalStartIdx = groups.length;
  if (isEnabled('journal')) {
    if (isDomainCommunityLocked) {
      groups.push({
        id: 'all-journal-locked',
        topic: `${journalChannelLabel}（限西門教師）`,
        accentBarClass: 'bg-amber-700',
        accentTextClass: 'text-amber-800',
        cards: [buildLockedJournalCard()],
      });
    } else {
      for (const g of topicGroups) {
        const acc = getCategoryAccent(g.topic);
        groups.push({
          id: `all-journal-${g.topic}`,
          topic: g.topic,
          accentBarClass: acc.barClass,
          accentTextClass: acc.textClass,
          cards: g.posts.map((p) =>
            mapJournalPostToDeckCard(
              p,
              g.topic,
              checkPostLocked,
              onSelectPost,
              false,
              onOpenPostEbook,
            ),
          ),
        });
      }
    }
  }

  if (isEnabled('classboard')) {
    offsets.classboardIdx = groups.length;
    groups.push({
      id: 'all-classboard',
      topic: '班網（聯絡簿・最新消息・行事曆・檔案下載）',
      accentBarClass: 'bg-[var(--site-primary)]',
      accentTextClass: 'text-[var(--site-primary)]',
      cards: CLASSBOARD_CARDS.map((card) => {
        const count = classBoardItems.filter(
          (item) => item.isPublished && item.category === card.id,
        ).length;
        return {
          id: `all-classboard-${card.id}`,
          accentBarClass: 'bg-[var(--site-primary)]',
          accentTextClass: 'text-[var(--site-primary)]',
          categoryLabel: `班網 · ${card.indexLabel}`,
          metaPrimary: card.kicker,
          metaSecondary: `${count} 筆資料`,
          title: card.title,
          summary: card.summary,
          footerLeft: '教師班級網頁',
          actionLabel: card.actionLabel,
          onAction: () => onOpenClassBoard?.(card.id),
        };
      }),
    });
  }

  if (isEnabled('resources') && visibleResources.length > 0) {
    offsets.resourcesIdx = groups.length;
    groups.push({
      id: 'all-resources',
      topic: '教學資源與電子書',
      accentBarClass: 'bg-amber-700',
      accentTextClass: 'text-amber-800',
      cards: visibleResources.map((res) =>
        mapResourceToDeckCard(res, onOpenResourcesHub),
      ),
    });
  }

  if (isEnabled('assessment') && publishedAssessmentQuestions.length > 0) {
    offsets.assessmentIdx = groups.length;
    const literacyItems = publishedAssessmentQuestions.filter(isLiteracyQuestion);
    const gradeGroups = sortAssessmentGradeGroups(publishedAssessmentQuestions);
    const overviewCard: SwipeDeckCard = {
      id: 'assess-all-entry',
      accentBarClass: 'bg-emerald-700',
      accentTextClass: 'text-emerald-800',
      categoryLabel: '全題庫綜合練習',
      metaPrimary: `共 ${publishedAssessmentQuestions.length} 題`,
      metaSecondary: '單選題 · 建構反應題',
      title: '國小學力檢測跨年級互動挑戰',
      summary:
        '涵蓋一至六年級數學素養試題與建構反應題，作答後立即獲得迷思診斷解析與錯題複習。',
      footerLeft: '概念理解 · 程序執行 · 情境應用',
      actionLabel: '立即練習',
      onAction: () => onOpenAssessmentBank(null, null),
    };
    const literacyCard: SwipeDeckCard | null =
      literacyItems.length > 0
        ? {
            id: 'assess-literacy-entry',
            accentBarClass: 'bg-[#1E3A8A]',
            accentTextClass: 'text-[#1E3A8A]',
            categoryLabel: '素養題專區',
            metaPrimary: `各年級 5 題 · 共 ${literacyItems.length} 題`,
            metaSecondary: '1–6 年級素養精選',
            title: '素養題（1–6 年級各 5 題）',
            summary:
              '結合生活情境、閱讀理解與圖表推理的數學素養題組，一年級至六年級各安排 5 題挑戰。',
            coverImageUrl: ASSESSMENT_LITERACY_COVER,
            footerLeft: '生活情境 · 跨單元推理',
            actionLabel: '練習素養題',
            onAction: () => onOpenAssessmentBank('素養題', null),
          }
        : null;
    const gradeCards: SwipeDeckCard[] = gradeGroups.map(({grade, items}) => {
      const sampleUnits = Array.from(
        new Set(items.map((i) => i.unitTitle).filter(Boolean)),
      ).slice(0, 3);
      return {
        id: `assess-grade-card-${grade}`,
        accentBarClass: 'bg-[#1E3A8A]',
        accentTextClass: 'text-[#1E3A8A]',
        categoryLabel: `${grade}專區`,
        metaPrimary: `${items.length} 題精選`,
        metaSecondary: '即時回饋 · 錯題複習',
        title: `${grade}數學學力檢測題庫`,
        summary:
          sampleUnits.length > 0
            ? `精選單元：${sampleUnits.join('、')}等概念理解與實作檢測題組。`
            : items[0]?.stem || '點擊進入年級互動練習與即時解析。',
        coverImageUrl: getAssessmentGradeCover(grade),
        footerLeft: `${grade}素養檢測題組`,
        actionLabel: `練習 ${grade}`,
        onAction: () => onOpenAssessmentBank(grade, null),
      };
    });
    groups.push({
      id: 'all-assessment',
      topic: '學力檢測互動題庫',
      accentBarClass: 'bg-emerald-700',
      accentTextClass: 'text-emerald-800',
      cards: [
        overviewCard,
        ...(literacyCard ? [literacyCard] : []),
        ...gradeCards,
      ],
    });
  }

  if (isEnabled('ximen')) {
    offsets.ximenIdx = groups.length;
    if (interactiveTopics.length > 0 && onOpenInteractiveTopic) {
      groups.push({
        id: 'all-interactive-topics',
        topic: '互動專題專區',
        accentBarClass: 'bg-sky-700',
        accentTextClass: 'text-sky-800',
        cards: interactiveTopics.map((topic) => {
          const locked = checkInteractiveTopicLocked
            ? checkInteractiveTopicLocked(topic)
            : false;
          return {
            id: `all-interactive-${topic.id}`,
            accentBarClass: 'bg-[#1E3A8A]',
            accentTextClass: 'text-[#1E3A8A]',
            categoryLabel: `互動專題 · ${topic.category}`,
            metaPrimary: topic.kicker,
            metaSecondary: locked ? '已鎖定' : formatResourceGradeBand(topic.gradeBand),
            title: topic.title,
            summary: topic.summary,
            footerLeft: `${topic.author} · ${topic.publishedAt}`,
            actionLabel: locked
              ? '請登入觀看'
              : topic.actionLabel || '開啟互動專題',
            isLocked: locked,
            lockedTitle: '已鎖定 · 限登入教師觀看',
            lockedSubtitle: `請登入教師 Google 帳號即可開啟「${topic.title}」`,
            onAction: () => onOpenInteractiveTopic(topic),
          };
        }),
      });
    } else {
      groups.push({
        id: 'all-ximen',
        topic: '百年西門 Scratch 互動專題',
        accentBarClass: 'bg-sky-700',
        accentTextClass: 'text-sky-800',
        cards: XIMEN_CARDS.map((c) =>
          mapInteractiveModuleToDeckCard(
            c,
            '百年西門 Scratch',
            isXimenLocked,
            () => onOpenXimenStage(c.id),
          ),
        ),
      });
    }
  }

  if (isEnabled('class403')) {
    offsets.class403Idx = groups.length;
    groups.push({
      id: 'all-class403',
      topic: '403 班級網站與聯絡簿',
      accentBarClass: 'bg-[#1E3A8A]',
      accentTextClass: 'text-[#1E3A8A]',
      cards: CLASS403_CARDS.map((c) =>
        mapInteractiveModuleToDeckCard(
          c,
          '403 班級網站',
          isClass403Locked,
          () => onOpenClass403Stage(c.id),
        ),
      ),
    });
  }

  return {
    scopeLabel: '全部精選 · 全架構快覽',
    groups,
    allChannelOffsets: offsets,
  };
}
