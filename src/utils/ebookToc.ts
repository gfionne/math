import {JournalPost, ResourceGradeBand, TeachingResource} from '../types/journal';
import {estimateReadMinutes} from './postFormatting';

export interface EbookTocEntry {
  id: string;
  order?: string;
  category?: string;
  grade?: string;
  title: string;
  designer?: string;
  startPage: number;
  endPage?: number;
  pageNote?: string;
  bookPageNote?: string;
  resourceKind?: string;
  level?: number;
}

export interface EbookCrossTopicStrand {
  id: string;
  label: string;
  description: string;
  chapterOrders: string[];
}

export interface EbookTocBookMeta {
  sourceLabel: string;
  entries: EbookTocEntry[];
  categoryDescriptions?: Record<string, string>;
  crossTopicStrands?: EbookCrossTopicStrand[];
}

export interface PdfOutlineLike {
  id: string;
  title: string;
  pageNumber: number | null;
  level: number;
}

export type PedagogicalTypeGroup =
  | '探究教學篇'
  | '形成性評量篇'
  | '導覽與附錄';

export function mapChapterGradeToGradeBand(grade?: string): ResourceGradeBand {
  const g = (grade || '').trim();
  if (g === '一年級' || g === '二年級') return '低年級 (1-2)';
  if (g === '三年級' || g === '四年級') return '中年級 (3-4)';
  if (g === '五年級' || g === '六年級') return '高年級 (5-6)';
  return '跨年級通用';
}

export function doesChapterGradeMatchBand(
  grade: string | undefined,
  targetBand: ResourceGradeBand,
): boolean {
  const g = (grade || '').trim();
  if (!g || g === '通用') return false;
  if (targetBand === '低年級 (1-2)') {
    return (
      g.includes('一') ||
      g.includes('二') ||
      /1|2/.test(g)
    );
  }
  if (targetBand === '中年級 (3-4)') {
    return (
      g.includes('三') ||
      g.includes('四') ||
      g.includes('一～四') ||
      /3|4/.test(g)
    );
  }
  if (targetBand === '高年級 (5-6)') {
    return (
      g.includes('五') ||
      g.includes('六') ||
      g.includes('四～六') ||
      /5|6/.test(g)
    );
  }
  return true;
}

export function getPedagogicalTypeGroup(
  category?: string,
): PedagogicalTypeGroup {
  const c = (category || '').trim();
  if (c.startsWith('探究教學篇')) return '探究教學篇';
  if (c.startsWith('形成性評量篇')) return '形成性評量篇';
  return '導覽與附錄';
}

export function isConstructedResponseBookResource(
  resource?: Pick<TeachingResource, 'id' | 'title'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-constructed-response-math-ebook') return true;
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  return normalizedTitle.includes('建構反應題融入數學領域素養教學活動設計');
}

export function isCompetencyAssessmentBookResource(
  resource?: Pick<TeachingResource, 'id' | 'title'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-competency-assessment-examples-ebook') return true;
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  return normalizedTitle.includes('數學領域素養導向評量示例彙編');
}

export function isMathPictureBookResource(
  resource?: Pick<TeachingResource, 'id' | 'title'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-math-picture-book-2020-ebook') return true;
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  return normalizedTitle.includes('數學繪本素養導向教學活動設計');
}

export function isFoundationalMathBookResource(
  resource?: Pick<TeachingResource, 'id' | 'title'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-foundational-math-2019-ebook') return true;
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  return normalizedTitle.includes('奠基活動融入數學領域素養教學活動設計');
}

export function isTake10MathBookResource(
  resource?: Pick<TeachingResource, 'id' | 'title'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-take10-math-2018-ebook') return true;
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  return normalizedTitle.includes('身體活動融入數學領域教學活動設計');
}

export function isNtueLecture1131128Resource(
  resource?: Pick<TeachingResource, 'id' | 'title'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-ntue-lecture-1131128') return true;
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  return normalizedTitle.includes('國小高年級數學探究教學實作設計');
}

export function isXimenScratchLectureResource(
  resource?: Pick<TeachingResource, 'id' | 'title' | 'resourceType'> | null,
): boolean {
  if (!resource) return false;
  if (resource.id === 'res-ximen-scratch-lecture-115') return true;
  const normalizedTitle = (resource.title || '')
    .replace(/\s+/g, '')
    .toLowerCase();
  return (
    normalizedTitle.includes('百年西門') &&
    (normalizedTitle.includes('校訂') ||
      normalizedTitle.includes('課程成果') ||
      (resource.resourceType === '專題講座' &&
        normalizedTitle.includes('scratch'))) &&
    !normalizedTitle.includes('互動學習網')
  );
}

export const CONSTRUCTED_RESPONSE_BOOK_META: EbookTocBookMeta = {
  sourceLabel: '篇章結構目錄（20 篇）',
  categoryDescriptions: {
    導覽與前言: '封面、序、專文、目次與篇名頁索引（PDF 1～11）。',
    '探究教學篇（擴展式）':
      '以單一核心問題為起點，透過引入、探索、分享討論與結論四階段逐步追問延伸（01～06 篇，涵蓋二、四、五、六年級）。',
    '探究教學篇（題組式）':
      '以環環相扣的題組任務引導學生逐題探索與對話表徵（07～08 篇，聚焦四年級分數概念）。',
    形成性評量篇:
      '運用建構反應題進行「先評量、後討論」形成性評量與教學整合（09～18 篇，涵蓋一、三、四、五年級），含評閱標準、學生常見錯誤分析與解題舉隅。',
    書末版權與附錄:
      '全書出版資訊、編撰群與臺北市國民教育輔導團國小數學領域輔導小組名單。',
  },
  crossTopicStrands: [
    {
      id: 'strand-fraction-division',
      label: '分數、除法與比率',
      description:
        '從四年級「兩數相除是分數」、「畫圖表徵分數」、「分數」、「分數為兩整數相除結果」延伸至五年級「比率與百分率（折扣問題）」',
      chapterOrders: ['03', '07', '08', '13', '17'],
    },
    {
      id: 'strand-estimation-ops',
      label: '運算規則／估算／去零餘數',
      description:
        '串聯四年級「四捨五入」、「取概數」、「整數四則」與五年級「連除併式」、「去零除法」餘數還原',
      chapterOrders: ['02', '05', '11', '12', '16'],
    },
    {
      id: 'strand-geometry-measure',
      label: '幾何構成與測量',
      description:
        '橫跨三至五年級「周界和周長」、「周長與面積」、「角度」、「容積的應用」與「扇形」構成要素判斷',
      chapterOrders: ['04', '10', '14', '15', '18'],
    },
    {
      id: 'strand-data-strategy',
      label: '資料整理與解題策略',
      description: '一年級「分類整理」基礎到六年級「怎樣解題」多元解題策略表達',
      chapterOrders: ['06', '09'],
    },
  ],
  entries: [
    {
      id: 'cr-00',
      order: '00',
      category: '導覽與前言',
      grade: '通用',
      title: '封面、序、專文、目次、篇名頁',
      designer: '—',
      startPage: 1,
      endPage: 11,
      pageNote: '1～11',
      bookPageNote: '前導頁',
      resourceKind: '導讀與目錄索引',
    },
    {
      id: 'cr-01',
      order: '01',
      category: '探究教學篇（擴展式）',
      grade: '二年級',
      title: '錢幣換算',
      designer: '李孟柔',
      startPage: 12,
      endPage: 24,
      pageNote: '12～24',
      bookPageNote: '原書 001～013',
      resourceKind: '探究教案、學習單與教學資源',
    },
    {
      id: 'cr-02',
      order: '02',
      category: '探究教學篇（擴展式）',
      grade: '四年級',
      title: '四捨五入',
      designer: '翁嘉聲',
      startPage: 25,
      endPage: 35,
      pageNote: '25～35',
      bookPageNote: '原書 014～024',
      resourceKind: '探究教案、學習單與教學資源',
    },
    {
      id: 'cr-03',
      order: '03',
      category: '探究教學篇（擴展式）',
      grade: '四年級',
      title: '兩數相除是分數',
      designer: '孫德蘭',
      startPage: 36,
      endPage: 44,
      pageNote: '36～44',
      bookPageNote: '原書 025～033',
      resourceKind: '探究教案、學習單與教學資源',
    },
    {
      id: 'cr-04',
      order: '04',
      category: '探究教學篇（擴展式）',
      grade: '五年級',
      title: '容積的應用',
      designer: '石玫芳',
      startPage: 45,
      endPage: 53,
      pageNote: '45～53',
      bookPageNote: '原書 034～042',
      resourceKind: '探究教案、學習單與教學資源',
    },
    {
      id: 'cr-05',
      order: '05',
      category: '探究教學篇（擴展式）',
      grade: '五年級',
      title: '連除併式',
      designer: '李孟柔',
      startPage: 54,
      endPage: 66,
      pageNote: '54～66',
      bookPageNote: '原書 043～055',
      resourceKind: '探究教案、學習單與教學資源',
    },
    {
      id: 'cr-06',
      order: '06',
      category: '探究教學篇（擴展式）',
      grade: '六年級',
      title: '怎樣解題',
      designer: '陳滄智、石玫芳',
      startPage: 67,
      endPage: 79,
      pageNote: '67～79',
      bookPageNote: '原書 056～068',
      resourceKind: '探究教案、學習單與教學資源',
    },
    {
      id: 'cr-07',
      order: '07',
      category: '探究教學篇（題組式）',
      grade: '四年級',
      title: '畫圖表徵分數',
      designer: '石玫芳',
      startPage: 82,
      endPage: 90,
      pageNote: '82～90',
      bookPageNote: '原書 071～079',
      resourceKind: '題組式探究教案、學習單與資源',
    },
    {
      id: 'cr-08',
      order: '08',
      category: '探究教學篇（題組式）',
      grade: '四年級',
      title: '分數',
      designer: '曾婉菁',
      startPage: 91,
      endPage: 101,
      pageNote: '91～101',
      bookPageNote: '原書 080～090',
      resourceKind: '題組式探究教案、學習單與資源',
    },
    {
      id: 'cr-09',
      order: '09',
      category: '形成性評量篇',
      grade: '一年級',
      title: '分類整理',
      designer: '林旭霓',
      startPage: 104,
      endPage: 113,
      pageNote: '104～113',
      bookPageNote: '原書 093～102',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-10',
      order: '10',
      category: '形成性評量篇',
      grade: '三年級',
      title: '周界和周長',
      designer: '孫德蘭',
      startPage: 114,
      endPage: 124,
      pageNote: '114～124',
      bookPageNote: '原書 103～113',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-11',
      order: '11',
      category: '形成性評量篇',
      grade: '四年級',
      title: '取概數',
      designer: '房昔梅',
      startPage: 125,
      endPage: 136,
      pageNote: '125～136',
      bookPageNote: '原書 114～125',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-12',
      order: '12',
      category: '形成性評量篇',
      grade: '四年級',
      title: '整數四則',
      designer: '張雅文',
      startPage: 137,
      endPage: 148,
      pageNote: '137～148',
      bookPageNote: '原書 126～137',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-13',
      order: '13',
      category: '形成性評量篇',
      grade: '四年級',
      title: '分數為兩整數相除結果',
      designer: '駱美如',
      startPage: 149,
      endPage: 158,
      pageNote: '149～158',
      bookPageNote: '原書 138～147',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-14',
      order: '14',
      category: '形成性評量篇',
      grade: '四年級',
      title: '周長與面積',
      designer: '石玫芳',
      startPage: 159,
      endPage: 169,
      pageNote: '159～169',
      bookPageNote: '原書 148～158',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-15',
      order: '15',
      category: '形成性評量篇',
      grade: '四年級',
      title: '角度',
      designer: '胡詩菁',
      startPage: 170,
      endPage: 182,
      pageNote: '170～182',
      bookPageNote: '原書 159～171',
      resourceKind: '形成性評量題組、評量說明與附件',
    },
    {
      id: 'cr-16',
      order: '16',
      category: '形成性評量篇',
      grade: '五年級',
      title: '去零除法（101年度基測附件與解題舉隅）',
      designer: '李孟柔',
      startPage: 183,
      endPage: 195,
      pageNote: '183～195',
      bookPageNote: '原書 172～184',
      resourceKind: '形成性評量教案、檢測結果說明與解題舉隅',
    },
    {
      id: 'cr-17',
      order: '17',
      category: '形成性評量篇',
      grade: '五年級',
      title: '比率與百分率（折扣問題，康軒版第5節）',
      designer: '孫德蘭（指導：鍾靜）',
      startPage: 196,
      endPage: 206,
      pageNote: '196～206',
      bookPageNote: '原書 185～195',
      resourceKind: '形成性評量教案、評量單與101基測附件',
    },
    {
      id: 'cr-18',
      order: '18',
      category: '形成性評量篇',
      grade: '五年級',
      title: '扇形（冰淇淋外包裝判斷，南一版第1節）',
      designer: '吳欣悅（指導：鍾靜）',
      startPage: 207,
      endPage: 217,
      pageNote: '207～217',
      bookPageNote: '原書 196～206',
      resourceKind: '形成性評量教案、評量單與自編試題附件',
    },
    {
      id: 'cr-19',
      order: '19',
      category: '書末版權與附錄',
      grade: '通用',
      title: '版權頁與臺北市國小數學輔導小組名單',
      designer: '陳滄智等',
      startPage: 218,
      endPage: 219,
      pageNote: '218～219',
      bookPageNote: '原書 207～208',
      resourceKind: '出版資訊與輔導團名單',
    },
  ],
};

export const CONSTRUCTED_RESPONSE_CANONICAL_TAGS =
  '探究教學篇, 形成性評量篇, 建構反應題, 素養導向, 分數與小數, 幾何與空間, 比率與百分率';

export const CONSTRUCTED_RESPONSE_CANONICAL_SUMMARY =
  '全書 219 頁收錄 1～6 年級共 18 篇教學設計，精確劃分為「探究教學篇（擴展式 6 篇、題組式 2 篇）」與「形成性評量篇（10 篇）」，支援依資源類型、年級與數學單元直達對應 PDF 頁碼。';

export const CONSTRUCTED_RESPONSE_CANONICAL_CONTENT = `## 全書篇章分類架構與年級單元映射（全書 219 頁）

本書依教學型態精確劃分為三大教學模組與前後附錄，並已完成 1～6 年級單元與 PDF／原書頁碼對齊：

### 一、探究教學篇 — 擴展式（01～06 篇｜PDF 12～79 頁／原書 001～068 頁）
* **01 二年級｜錢幣換算**（李孟柔 · PDF 12～24／原書 001～013）
* **02 四年級｜四捨五入**（翁嘉聲 · PDF 25～35／原書 014～024）
* **03 四年級｜兩數相除是分數**（孫德蘭 · PDF 36～44／原書 025～033）
* **04 五年級｜容積的應用**（石玫芳 · PDF 45～53／原書 034～042）
* **05 五年級｜連除併式**（李孟柔 · PDF 54～66／原書 043～055）
* **06 六年級｜怎樣解題**（陳滄智、石玫芳 · PDF 67～79／原書 056～068）

### 二、探究教學篇 — 題組式（07～08 篇｜PDF 82～101 頁／原書 071～090 頁）
* **07 四年級｜畫圖表徵分數**（石玫芳 · PDF 82～90／原書 071～079）
* **08 四年級｜分數**（曾婉菁 · PDF 91～101／原書 080～090）

### 三、形成性評量篇（09～18 篇｜PDF 104～217 頁／原書 093～206 頁）
* **09 一年級｜分類整理**（林旭霓 · PDF 104～113／原書 093～102）
* **10 三年級｜周界和周長**（孫德蘭 · PDF 114～124／原書 103～113）
* **11 四年級｜取概數**（房昔梅 · PDF 125～136／原書 114～125）
* **12 四年級｜整數四則**（張雅文 · PDF 137～148／原書 126～137）
* **13 四年級｜分數為兩整數相除結果**（駱美如 · PDF 149～158／原書 138～147）
* **14 四年級｜周長與面積**（石玫芳 · PDF 159～169／原書 148～158）
* **15 四年級｜角度**（胡詩菁 · PDF 170～182／原書 159～171）
* **16 五年級｜去零除法**（李孟柔 · PDF 183～195／原書 172～184）
* **17 五年級｜比率與百分率（折扣問題）**（孫德蘭 · PDF 196～206／原書 185～195）
* **18 五年級｜扇形（冰淇淋外包裝判斷）**（吳欣悅 · PDF 207～217／原書 196～206）

### 四、導覽前言與書末附錄（00、19｜PDF 1～11、218～219 頁）
* **00 通用｜封面、序、專文、目次、篇名頁**（PDF 1～11）
* **19 通用｜版權頁與臺北市國小數學輔導小組名單**（PDF 218～219／原書 207～208）`;

export const COMPETENCY_ASSESSMENT_BOOK_META: EbookTocBookMeta = {
  sourceLabel: '篇章結構目錄（38 題示例）',
  categoryDescriptions: {
    導覽與前言: '封面、局長的話、編者序、指導教授序、目次與兩大篇篇名頁（PDF 1～11、90～91）。',
    '一、數學基本能力（輔導小組編擬）':
      '數學領域輔導小組編擬之基本能力素養評量示例（01～10 題，涵蓋三、四、六及四～六年級），含評量目標、試題情境與評分說明。',
    '一、數學基本能力（學力檢測建構反應題）':
      '臺北市國小數學基本學力檢測基本能力建構反應題（11～18 題，涵蓋三至六年級），呈現學生常見作答類型與教學建議。',
    '二、數學應用能力（輔導小組編擬）':
      '結合真實生活情境之數學應用能力素養評量示例（19～30 題，涵蓋三、四、五、六年級），培養數學建模與解題溝通。',
    '二、數學應用能力（學力檢測建構反應題）':
      '臺北市國小數學基本學力檢測應用能力建構反應題（31～38 題，涵蓋一至六年級），剖析生活情境解題迷思與評閱規準。',
    書末版權與附錄:
      '臺北市國小數學領域系列出版品一覽、版權頁（ISBN 978-986-5464-55-4）與封底（PDF 184～187）。',
  },
  crossTopicStrands: [
    {
      id: 'strand-number-ops',
      label: '數感、四則與比例換算',
      description:
        '橫跨秤面刻度、四則運算規則、分數逆推、購物優惠、分喜餅、平分彈珠與估算重量等基礎數與量評量示例',
      chapterOrders: [
        '01',
        '02',
        '05',
        '12',
        '14',
        '16',
        '20',
        '23',
        '24',
        '31',
        '33',
        '34',
        '35',
        '36',
      ],
    },
    {
      id: 'strand-pattern-strategy',
      label: '規律推理與解題策略',
      description:
        '串聯疊杯高度、月曆規律、雞兔同籠、黑白三角形、餐桌座位、扶梯速度與數形規律知多少',
      chapterOrders: ['03', '04', '10', '18', '19', '28', '30'],
    },
    {
      id: 'strand-geometry-measure',
      label: '幾何空間、周長與面積',
      description:
        '涵蓋面積比較、圓錐展開圖、複合周長、白色卡片周長、三角形撕角、曬衣夾、粉刷牆壁、跑道起跑線、正方形切割與線對稱',
      chapterOrders: [
        '06',
        '09',
        '11',
        '13',
        '15',
        '21',
        '25',
        '27',
        '37',
        '38',
      ],
    },
    {
      id: 'strand-rate-data',
      label: '速率、表格與生活應用',
      description:
        '聚焦平均速率、BMI 計算判讀、生活表格、廣告中的數學、坐捷運與電器行統計表等資料與生活推理',
      chapterOrders: ['07', '08', '22', '26', '29', '32'],
    },
  ],
  entries: [
    {
      id: 'ca-00',
      order: '00',
      category: '導覽與前言',
      grade: '通用',
      title: '封面、局長的話、編者序、指導教授序、目次與篇名頁',
      designer: '曾燦金、陳滄智、楊瑞智等',
      startPage: 1,
      endPage: 11,
      pageNote: '1～11',
      bookPageNote: '前導頁與第一篇篇名頁',
      resourceKind: '導讀與目錄索引',
    },
    {
      id: 'ca-01',
      order: '01',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '三年級',
      title: '1 公斤秤面',
      designer: '蘇映亘',
      startPage: 12,
      endPage: 19,
      pageNote: '12～19',
      bookPageNote: '原書 001～008',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-02',
      order: '02',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '四年級',
      title: '四則混合計算規則',
      designer: '張雅文',
      startPage: 20,
      endPage: 23,
      pageNote: '20～23',
      bookPageNote: '原書 009～012',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-03',
      order: '03',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '四～六年級',
      title: '疊杯高度',
      designer: '陳蕙菁',
      startPage: 24,
      endPage: 33,
      pageNote: '24～33',
      bookPageNote: '原書 013～022',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-04',
      order: '04',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: '月曆上的規律',
      designer: '林旭霓',
      startPage: 34,
      endPage: 37,
      pageNote: '34～37',
      bookPageNote: '原書 023～026',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-05',
      order: '05',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: '原緞帶的長度',
      designer: '李孟柔',
      startPage: 38,
      endPage: 43,
      pageNote: '38～43',
      bookPageNote: '原書 027～032',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-06',
      order: '06',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: '面積比一比',
      designer: '吳欣悅',
      startPage: 44,
      endPage: 47,
      pageNote: '44～47',
      bookPageNote: '原書 033～036',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-07',
      order: '07',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: '往返二地的平均速率',
      designer: '吳政達',
      startPage: 48,
      endPage: 51,
      pageNote: '48～51',
      bookPageNote: '原書 037～040',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-08',
      order: '08',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: 'BMI 計算與判讀',
      designer: '吳政達',
      startPage: 52,
      endPage: 55,
      pageNote: '52～55',
      bookPageNote: '原書 041～044',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-09',
      order: '09',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: '圓錐展開圖',
      designer: '胡詩菁',
      startPage: 56,
      endPage: 61,
      pageNote: '56～61',
      bookPageNote: '原書 045～050',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-10',
      order: '10',
      category: '一、數學基本能力（輔導小組編擬）',
      grade: '六年級',
      title: '生活中的雞兔同籠',
      designer: '石玫芳',
      startPage: 62,
      endPage: 67,
      pageNote: '62～67',
      bookPageNote: '原書 051～056',
      resourceKind: '輔導小組編擬素養試題與評分解析',
    },
    {
      id: 'ca-11',
      order: '11',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '三、四年級',
      title: '複合圖形的周長',
      designer: '翁嘉聲',
      startPage: 68,
      endPage: 69,
      pageNote: '68～69',
      bookPageNote: '原書 057～058',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-12',
      order: '12',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '三、四年級',
      title: '喝果汁',
      designer: '林旭霓',
      startPage: 70,
      endPage: 73,
      pageNote: '70～73',
      bookPageNote: '原書 059～062',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-13',
      order: '13',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '白色卡片排成的圖形周長',
      designer: '駱美如',
      startPage: 74,
      endPage: 77,
      pageNote: '74～77',
      bookPageNote: '原書 063～066',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-14',
      order: '14',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '由概數逆推原來的數（內頁題名：組成五位數取概數）',
      designer: '石玫芳',
      startPage: 78,
      endPage: 79,
      pageNote: '78～79',
      bookPageNote: '原書 067～068',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-15',
      order: '15',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '三角形中撕去角的角度',
      designer: '曾婉菁',
      startPage: 80,
      endPage: 81,
      pageNote: '80～81',
      bookPageNote: '原書 069～070',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-16',
      order: '16',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '分喜餅',
      designer: '胡詩菁',
      startPage: 82,
      endPage: 83,
      pageNote: '82～83',
      bookPageNote: '原書 071～072',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-17',
      order: '17',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '五、六年級',
      title: '爸爸買西瓜',
      designer: '張雅文',
      startPage: 84,
      endPage: 87,
      pageNote: '84～87',
      bookPageNote: '原書 073～076',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-18',
      order: '18',
      category: '一、數學基本能力（學力檢測建構反應題）',
      grade: '五、六年級',
      title: '怎樣解題 - 黑白三角形',
      designer: '陳滄智',
      startPage: 88,
      endPage: 89,
      pageNote: '88～89',
      bookPageNote: '原書 077～078',
      resourceKind: '學力檢測建構反應題與作答分析',
    },
    {
      id: 'ca-18b',
      category: '導覽與前言',
      grade: '通用',
      title: '第二篇篇名頁：數學應用能力素養題',
      designer: '—',
      startPage: 90,
      endPage: 91,
      pageNote: '90～91',
      bookPageNote: '原書 079～080',
      resourceKind: '篇章分隔頁',
    },
    {
      id: 'ca-19',
      order: '19',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '三年級',
      title: '餐桌座位的秘密',
      designer: '石玫芳',
      startPage: 92,
      endPage: 97,
      pageNote: '92～97',
      bookPageNote: '原書 081～086',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-20',
      order: '20',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '三年級',
      title: '該付多少餐費',
      designer: '曾婉菁',
      startPage: 98,
      endPage: 105,
      pageNote: '98～105',
      bookPageNote: '原書 087～094',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-21',
      order: '21',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '四年級',
      title: '曬衣夾',
      designer: '胡詩菁',
      startPage: 106,
      endPage: 111,
      pageNote: '106～111',
      bookPageNote: '原書 095～100',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-22',
      order: '22',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '五年級',
      title: '生活中的表格',
      designer: '孫德蘭',
      startPage: 112,
      endPage: 117,
      pageNote: '112～117',
      bookPageNote: '原書 101～106',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-23',
      order: '23',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '五年級',
      title: '團體優惠門票問題',
      designer: '李孟柔',
      startPage: 118,
      endPage: 121,
      pageNote: '118～121',
      bookPageNote: '原書 107～110',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-24',
      order: '24',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '五年級',
      title: '就要最划算',
      designer: '張雅文',
      startPage: 122,
      endPage: 127,
      pageNote: '122～127',
      bookPageNote: '原書 111～116',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-25',
      order: '25',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '五年級',
      title: '粉刷牆壁',
      designer: '蘇映亘',
      startPage: 128,
      endPage: 131,
      pageNote: '128～131',
      bookPageNote: '原書 117～120',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-26',
      order: '26',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '六年級',
      title: '廣告中的數學',
      designer: '孫德蘭',
      startPage: 132,
      endPage: 137,
      pageNote: '132～137',
      bookPageNote: '原書 121～126',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-27',
      order: '27',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '六年級',
      title: '不同跑道的起跑線為何不同',
      designer: '林旭霓',
      startPage: 138,
      endPage: 143,
      pageNote: '138～143',
      bookPageNote: '原書 127～132',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-28',
      order: '28',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '六年級',
      title: '扶梯速度',
      designer: '陳蕙菁',
      startPage: 144,
      endPage: 149,
      pageNote: '144～149',
      bookPageNote: '原書 133～138',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-29',
      order: '29',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '六年級',
      title: 'Go！坐捷運',
      designer: '吳欣悅',
      startPage: 150,
      endPage: 155,
      pageNote: '150～155',
      bookPageNote: '原書 139～144',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-30',
      order: '30',
      category: '二、數學應用能力（輔導小組編擬）',
      grade: '六年級',
      title: '數形規律知多少',
      designer: '曾婉菁',
      startPage: 156,
      endPage: 167,
      pageNote: '156～167',
      bookPageNote: '原書 145～156',
      resourceKind: '輔導小組編擬應用素養試題與解析',
    },
    {
      id: 'ca-31',
      order: '31',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '一～四年級',
      title: '錢包裡的硬幣',
      designer: '李孟柔',
      startPage: 168,
      endPage: 169,
      pageNote: '168～169',
      bookPageNote: '原書 157～158',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-32',
      order: '32',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '三～五年級',
      title: '電器行賣出商品統計表',
      designer: '陳欣儀',
      startPage: 170,
      endPage: 171,
      pageNote: '170～171',
      bookPageNote: '原書 159～160',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-33',
      order: '33',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '哥哥吃糖果',
      designer: '陳心怡',
      startPage: 172,
      endPage: 173,
      pageNote: '172～173',
      bookPageNote: '原書 161～162',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-34',
      order: '34',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '早餐店買早餐',
      designer: '吳欣悅',
      startPage: 174,
      endPage: 175,
      pageNote: '174～175',
      bookPageNote: '原書 163～164',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-35',
      order: '35',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '四、五年級',
      title: '平分彈珠數量',
      designer: '吳政達',
      startPage: 176,
      endPage: 177,
      pageNote: '176～177',
      bookPageNote: '原書 165～166',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-36',
      order: '36',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '五、六年級',
      title: '估算重量',
      designer: '孫德蘭',
      startPage: 178,
      endPage: 179,
      pageNote: '178～179',
      bookPageNote: '原書 167～168',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-37',
      order: '37',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '五、六年級',
      title: '正方形塑膠布的切割',
      designer: '蘇映亘',
      startPage: 180,
      endPage: 181,
      pageNote: '180～181',
      bookPageNote: '原書 169～170',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-38',
      order: '38',
      category: '二、數學應用能力（學力檢測建構反應題）',
      grade: '五、六年級',
      title: '組合圖形成線對稱圖形',
      designer: '陳蕙菁',
      startPage: 182,
      endPage: 183,
      pageNote: '182～183',
      bookPageNote: '原書 171～172',
      resourceKind: '學力檢測應用建構反應題與解析',
    },
    {
      id: 'ca-39',
      order: '39',
      category: '書末版權與附錄',
      grade: '通用',
      title: '系列出版品、版權頁（ISBN 978-986-5464-55-4）與封底',
      designer: '陳滄智等',
      startPage: 184,
      endPage: 187,
      pageNote: '184～187',
      bookPageNote: '書末附錄',
      resourceKind: '出版資訊與系列書目',
    },
  ],
};

export const COMPETENCY_ASSESSMENT_CANONICAL_TAGS =
  '素養導向, 建構反應題, 數學基本能力, 數學應用能力, 學力檢測, 分數與小數, 幾何與空間';

export const COMPETENCY_ASSESSMENT_CANONICAL_SUMMARY =
  '《臺北市國小數學領域素養系列專書（五）》全書 187 頁收錄 1～6 年級共 38 題素養導向評量示例，劃分為「數學基本能力素養題（輔導小組 10 題、學力檢測 8 題）」與「數學應用能力素養題（輔導小組 12 題、學力檢測 8 題）」，支援依題型篇別、年級與數學單元直達對應 PDF 頁碼。';

export const COMPETENCY_ASSESSMENT_CANONICAL_CONTENT = `## 全書篇章分類架構與評量示例索引（全書 187 頁）

本書為 **臺北市國小數學領域素養系列專書（五）《臺北市國民小學數學領域素養導向評量示例彙編》**（指導教授：楊瑞智；總編輯：陳滄智；執行編輯：廖寬儒、石玫芳、楊淨雯），依數學能力向度劃分為兩大篇、共 38 題素養評量示例，並已完成 1～6 年級與 PDF／原書頁碼精準對應：

### 一、數學基本能力素養題 — 輔導小組編擬試題（01～10 題｜PDF 12～67 頁／原書 001～056 頁）
* **01 三年級｜1 公斤秤面**（蘇映亘 · PDF 12～19／原書 001～008）
* **02 四年級｜四則混合計算規則**（張雅文 · PDF 20～23／原書 009～012）
* **03 四～六年級｜疊杯高度**（陳蕙菁 · PDF 24～33／原書 013～022）
* **04 六年級｜月曆上的規律**（林旭霓 · PDF 34～37／原書 023～026）
* **05 六年級｜原緞帶的長度**（李孟柔 · PDF 38～43／原書 027～032）
* **06 六年級｜面積比一比**（吳欣悅 · PDF 44～47／原書 033～036）
* **07 六年級｜往返二地的平均速率**（吳政達 · PDF 48～51／原書 037～040）
* **08 六年級｜BMI 計算與判讀**（吳政達 · PDF 52～55／原書 041～044）
* **09 六年級｜圓錐展開圖**（胡詩菁 · PDF 56～61／原書 045～050）
* **10 六年級｜生活中的雞兔同籠**（石玫芳 · PDF 62～67／原書 051～056）

### 一、數學基本能力素養題 — 臺北市國小數學基本學力檢測建構反應題（11～18 題｜PDF 68～89 頁／原書 057～078 頁）
* **11 三、四年級｜複合圖形的周長**（翁嘉聲 · PDF 68～69／原書 057～058）
* **12 三、四年級｜喝果汁**（林旭霓 · PDF 70～73／原書 059～062）
* **13 四、五年級｜白色卡片排成的圖形周長**（駱美如 · PDF 74～77／原書 063～066）
* **14 四、五年級｜由概數逆推原來的數（內頁題名：組成五位數取概數）**（石玫芳 · PDF 78～79／原書 067～068）
* **15 四、五年級｜三角形中撕去角的角度**（曾婉菁 · PDF 80～81／原書 069～070）
* **16 四、五年級｜分喜餅**（胡詩菁 · PDF 82～83／原書 071～072）
* **17 五、六年級｜爸爸買西瓜**（張雅文 · PDF 84～87／原書 073～076）
* **18 五、六年級｜怎樣解題 - 黑白三角形**（陳滄智 · PDF 88～89／原書 077～078）

### 二、數學應用能力素養題 — 輔導小組編擬試題（19～30 題｜PDF 92～167 頁／原書 081～156 頁）
* **19 三年級｜餐桌座位的秘密**（石玫芳 · PDF 92～97／原書 081～086）
* **20 三年級｜該付多少餐費**（曾婉菁 · PDF 98～105／原書 087～094）
* **21 四年級｜曬衣夾**（胡詩菁 · PDF 106～111／原書 095～100）
* **22 五年級｜生活中的表格**（孫德蘭 · PDF 112～117／原書 101～106）
* **23 五年級｜團體優惠門票問題**（李孟柔 · PDF 118～121／原書 107～110）
* **24 五年級｜就要最划算**（張雅文 · PDF 122～127／原書 111～116）
* **25 五年級｜粉刷牆壁**（蘇映亘 · PDF 128～131／原書 117～120）
* **26 六年級｜廣告中的數學**（孫德蘭 · PDF 132～137／原書 121～126）
* **27 六年級｜不同跑道的起跑線為何不同**（林旭霓 · PDF 138～143／原書 127～132）
* **28 六年級｜扶梯速度**（陳蕙菁 · PDF 144～149／原書 133～138）
* **29 六年級｜Go！坐捷運**（吳欣悅 · PDF 150～155／原書 139～144）
* **30 六年級｜數形規律知多少**（曾婉菁 · PDF 156～167／原書 145～156）

### 二、數學應用能力素養題 — 臺北市國小數學基本學力檢測建構反應題（31～38 題｜PDF 168～183 頁／原書 157～172 頁）
* **31 一～四年級｜錢包裡的硬幣**（李孟柔 · PDF 168～169／原書 157～158）
* **32 三～五年級｜電器行賣出商品統計表**（陳欣儀 · PDF 170～171／原書 159～160）
* **33 四、五年級｜哥哥吃糖果**（陳心怡 · PDF 172～173／原書 161～162）
* **34 四、五年級｜早餐店買早餐**（吳欣悅 · PDF 174～175／原書 163～164）
* **35 四、五年級｜平分彈珠數量**（吳政達 · PDF 176～177／原書 165～166）
* **36 五、六年級｜估算重量**（孫德蘭 · PDF 178～179／原書 167～168）
* **37 五、六年級｜正方形塑膠布的切割**（蘇映亘 · PDF 180～181／原書 169～170）
* **38 五、六年級｜組合圖形成線對稱圖形**（陳蕙菁 · PDF 182～183／原書 171～172）

### 三、導覽前言、篇名頁與書末附錄（PDF 1～11、90～91、184～187 頁）
* **00 通用｜封面、局長的話、編者序、指導教授序、目次與第一篇篇名頁**（PDF 1～11）
* **通用｜第二篇篇名頁：數學應用能力素養題**（PDF 90～91／原書 079～080）
* **39 通用｜系列出版品、版權頁（ISBN 978-986-5464-55-4）與封底**（PDF 184～187）`;

export const MATH_PICTURE_BOOK_META: EbookTocBookMeta = {
  sourceLabel: '篇章結構目錄（25 篇繪本教案）',
  categoryDescriptions: {
    導覽與專文:
      '封面、目次、陳滄智校長序、鍾靜教授指導序與兩篇數學繪本教學專文（PDF 1～35／原書 001～032）。',
    低年級繪本教案:
      '一年級 4 篇、二年級 4 篇共 8 篇數學繪本素養教學活動設計，涵蓋 30 以內數數、加減、分類、資料預測、乘法、千以內位值與月曆時間（01～08 篇）。',
    中年級繪本教案:
      '三年級 9 篇、四年級 5 篇共 14 篇數學繪本素養教學活動設計，涵蓋乘法排列、除法、奇偶數、分數、時間、面積周長、規律、統計圖表、位值與概數（09～22 篇）。',
    高年級繪本教案:
      '五年級 2 篇、六年級 1 篇共 3 篇數學繪本素養教學活動設計，聚焦比率與百分率、鑲嵌多邊形與可能性（23～25 篇）。',
    附錄與版權頁:
      '附錄一〈閱讀或解題策略說明〉、附錄二〈數學繪本與出版社〉、版權頁與封底（PDF 258～261／原書 255～257）。',
  },
  crossTopicStrands: [
    {
      id: 'mpb-number-calc',
      label: '數與計算',
      description:
        '涵蓋數數、加減、乘除、奇偶數、分數、大數位值、概數心算與百分率等繪本教學活動',
      chapterOrders: [
        '01',
        '02',
        '05',
        '06',
        '07',
        '09',
        '10',
        '11',
        '12',
        '13',
        '18',
        '19',
        '23',
      ],
    },
    {
      id: 'mpb-measure-space',
      label: '量與實測／空間與形狀',
      description:
        '串聯月曆時間、一維至三維度、周長與面積關係，以及鑲嵌多邊形探究',
      chapterOrders: ['08', '14', '15', '20', '24'],
    },
    {
      id: 'mpb-relations-data',
      label: '關係／資料與不確定性',
      description:
        '橫跨分類、規律推理、統計表、統計圖、長條圖與可能性（預測糖果）等主題',
      chapterOrders: ['03', '04', '16', '17', '21', '22', '25'],
    },
  ],
  entries: [
    {
      id: 'mpb-00',
      order: '00',
      category: '導覽與專文',
      grade: '通用',
      title: '封面、目次、序與指導教授序（繪本與數學）',
      designer: '陳滄智、鍾 靜',
      startPage: 1,
      endPage: 7,
      pageNote: '1～7',
      bookPageNote: '前導頁與原書 001～004',
      resourceKind: '導讀與目錄索引',
    },
    {
      id: 'mpb-00b',
      category: '導覽與專文',
      grade: '通用',
      title: '專文：數學繪本的閱讀與教學',
      designer: '鍾 靜',
      startPage: 8,
      endPage: 17,
      pageNote: '8～17',
      bookPageNote: '原書 005～014',
      resourceKind: '理論與實務專文',
    },
    {
      id: 'mpb-00c',
      category: '導覽與專文',
      grade: '通用',
      title: '專文：數學繪本在國小閱讀課或數學課之運用',
      designer: '鍾 靜',
      startPage: 18,
      endPage: 35,
      pageNote: '18～35',
      bookPageNote: '原書 015～032',
      resourceKind: '理論與實務專文',
    },
    {
      id: 'mpb-01',
      order: '01',
      category: '低年級繪本教案',
      grade: '一年級',
      title: '睡不著，一起來數數吧！（《小羊睡不著》）',
      designer: '石玫芳',
      startPage: 36,
      endPage: 47,
      pageNote: '36～47',
      bookPageNote: '原書 033～044',
      resourceKind: '一上 30 以內的數 · 數與計算',
    },
    {
      id: 'mpb-02',
      order: '02',
      category: '低年級繪本教案',
      grade: '一年級',
      title: '貓咪來來去去學加減（《哎，貓咪數不完》）',
      designer: '孫德蘭',
      startPage: 48,
      endPage: 55,
      pageNote: '48～55',
      bookPageNote: '原書 045～052',
      resourceKind: '一下 減法 · 數與計算',
    },
    {
      id: 'mpb-03',
      order: '03',
      category: '低年級繪本教案',
      grade: '一年級',
      title: '看看消防隊員怎麼解決分類（《小小消防隊員》）',
      designer: '張雅文',
      startPage: 56,
      endPage: 63,
      pageNote: '56～63',
      bookPageNote: '原書 053～060',
      resourceKind: '一下 圖形與分類 · 資料與不確定性',
    },
    {
      id: 'mpb-04',
      order: '04',
      category: '低年級繪本教案',
      grade: '一年級',
      title: '我知道你要買什麼糖果（《蜘蛛與糖果店》）',
      designer: '李孟柔',
      startPage: 64,
      endPage: 69,
      pageNote: '64～69',
      bookPageNote: '原書 061～066',
      resourceKind: '一下 圖形與分類 · 資料與不確定性',
    },
    {
      id: 'mpb-05',
      order: '05',
      category: '低年級繪本教案',
      grade: '二年級',
      title: '善用方法來數數（《總共有幾個》）',
      designer: '張雅文',
      startPage: 70,
      endPage: 77,
      pageNote: '70～77',
      bookPageNote: '原書 067～074',
      resourceKind: '二上 兩步驟的加減與估算 · 數與計算',
    },
    {
      id: 'mpb-06',
      order: '06',
      category: '低年級繪本教案',
      grade: '二年級',
      title: '煮一鍋乘法的宇宙無敵湯（《哈！宇宙無敵湯》）',
      designer: '蘇映亘',
      startPage: 78,
      endPage: 85,
      pageNote: '78～85',
      bookPageNote: '原書 075～082',
      resourceKind: '二上 2.5.4.8 的乘法 · 數與計算',
    },
    {
      id: 'mpb-07',
      order: '07',
      category: '低年級繪本教案',
      grade: '二年級',
      title: '消失的門牌號碼（《嗚，地址不見了》）',
      designer: '李孟柔',
      startPage: 86,
      endPage: 91,
      pageNote: '86～91',
      bookPageNote: '原書 083～088',
      resourceKind: '二下 1000 以內的數 · 數與計算',
    },
    {
      id: 'mpb-08',
      order: '08',
      category: '低年級繪本教案',
      grade: '二年級',
      title: '3 月 6 日星期一小貓出生囉！（《小胡椒日記》）',
      designer: '石玫芳',
      startPage: 92,
      endPage: 101,
      pageNote: '92～101',
      bookPageNote: '原書 089～098',
      resourceKind: '二下 幾月幾日星期幾 · 量與實測',
    },
    {
      id: 'mpb-09',
      order: '09',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '遇見園遊會的乘法聖代（《冰淇淋聖代》）',
      designer: '孫德蘭',
      startPage: 102,
      endPage: 109,
      pageNote: '102～109',
      bookPageNote: '原書 099～106',
      resourceKind: '三上 乘法 · 數與計算',
    },
    {
      id: 'mpb-10',
      order: '10',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '小小客人分餅乾（《門鈴又響了》）',
      designer: '鄧玉芬',
      startPage: 110,
      endPage: 117,
      pageNote: '110～117',
      bookPageNote: '原書 107～114',
      resourceKind: '三上 除法 · 數與計算',
    },
    {
      id: 'mpb-11',
      order: '11',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '揭開奇偶數的祕密花園（《噹！奇數撞偶數》）',
      designer: '吳政達',
      startPage: 118,
      endPage: 127,
      pageNote: '118～127',
      bookPageNote: '原書 115～124',
      resourceKind: '三上 除法 · 數與計算',
    },
    {
      id: 'mpb-12',
      order: '12',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '樂於分享的好鄰居（《感情和睦好鄰居》）',
      designer: '胡詩菁',
      startPage: 128,
      endPage: 137,
      pageNote: '128～137',
      bookPageNote: '原書 125～134',
      resourceKind: '三上 分數 · 數與計算',
    },
    {
      id: 'mpb-13',
      order: '13',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '藏在披薩裡的分數祕密（《噢！披薩》）',
      designer: '曾婉菁',
      startPage: 138,
      endPage: 145,
      pageNote: '138～145',
      bookPageNote: '原書 135～142',
      resourceKind: '三上 分數 · 數與計算',
    },
    {
      id: 'mpb-14',
      order: '14',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '時間是一首小詩（《時間的故事》）',
      designer: '胡詩菁',
      startPage: 146,
      endPage: 153,
      pageNote: '146～153',
      bookPageNote: '原書 143～150',
      resourceKind: '三下 時間 · 量與實測',
    },
    {
      id: 'mpb-15',
      order: '15',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '一維、二維或三維？（《三維求體積·二維算面積·一維量長度》）',
      designer: '曾婉菁',
      startPage: 154,
      endPage: 163,
      pageNote: '154～163',
      bookPageNote: '原書 151～160',
      resourceKind: '三下 面積 · 空間與形狀',
    },
    {
      id: 'mpb-16',
      order: '16',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '通往女巫城堡的數學規律（《亂七八糟女巫的城堡》）',
      designer: '駱美如',
      startPage: 164,
      endPage: 171,
      pageNote: '164～171',
      bookPageNote: '原書 161～168',
      resourceKind: '三上 有趣的排列關係 · 關係',
    },
    {
      id: 'mpb-17',
      order: '17',
      category: '中年級繪本教案',
      grade: '三年級',
      title: '妙用表格享受 Fun 假趣（《最棒的假期》）',
      designer: '陳蕙菁',
      startPage: 172,
      endPage: 179,
      pageNote: '172～179',
      bookPageNote: '原書 169～176',
      resourceKind: '三下 統計表 · 資料與不確定性',
    },
    {
      id: 'mpb-18',
      order: '18',
      category: '中年級繪本教案',
      grade: '四年級',
      title: '藏在世界地球日裡的位值概念（《地球日，萬歲》）',
      designer: '駱美如',
      startPage: 180,
      endPage: 185,
      pageNote: '180～185',
      bookPageNote: '原書 177～182',
      resourceKind: '四上 一億以內的數 · 數與計算',
    },
    {
      id: 'mpb-19',
      order: '19',
      category: '中年級繪本教案',
      grade: '四年級',
      title: '金頭腦～概數心算高手（《郊狼四處竄》）',
      designer: '林旭霓',
      startPage: 186,
      endPage: 197,
      pageNote: '186～197',
      bookPageNote: '原書 183～194',
      resourceKind: '四下 概數 · 數與計算',
    },
    {
      id: 'mpb-20',
      order: '20',
      category: '中年級繪本教案',
      grade: '四年級',
      title: '八張桌子變變變（《義大利麵與肉丸子》）',
      designer: '蘇映亘',
      startPage: 198,
      endPage: 207,
      pageNote: '198～207',
      bookPageNote: '原書 195～204',
      resourceKind: '四下 周長與面積 · 量與實測',
    },
    {
      id: 'mpb-21',
      order: '21',
      category: '中年級繪本教案',
      grade: '四年級',
      title: '統計的奧妙（《統計》）',
      designer: '林旭霓',
      startPage: 208,
      endPage: 215,
      pageNote: '208～215',
      bookPageNote: '原書 205～212',
      resourceKind: '四上 統計圖 · 資料與不確定性',
    },
    {
      id: 'mpb-22',
      order: '22',
      category: '中年級繪本教案',
      grade: '四年級',
      title: '賣檸檬汁學畫長條圖（《檸檬汁大拍賣》）',
      designer: '陳蕙菁',
      startPage: 216,
      endPage: 225,
      pageNote: '216～225',
      bookPageNote: '原書 213～222',
      resourceKind: '四上 統計圖 · 資料與不確定性',
    },
    {
      id: 'mpb-23',
      order: '23',
      category: '高年級繪本教案',
      grade: '五年級',
      title: '報報百分率（《灰熊特報》）',
      designer: '吳欣悅',
      startPage: 226,
      endPage: 235,
      pageNote: '226～235',
      bookPageNote: '原書 223～232',
      resourceKind: '五下 比率和百分率 · 數與計算',
    },
    {
      id: 'mpb-24',
      order: '24',
      category: '高年級繪本教案',
      grade: '五年級',
      title: '披風的秘密 ~ 鑲嵌多邊形（《夢想家的披風》）',
      designer: '吳欣悅',
      startPage: 236,
      endPage: 245,
      pageNote: '236～245',
      bookPageNote: '原書 233～242',
      resourceKind: '五上 多邊形 · 空間與形狀',
    },
    {
      id: 'mpb-25',
      order: '25',
      category: '高年級繪本教案',
      grade: '六年級',
      title: '神機妙算之可能性（《蜘蛛與糖果店》）',
      designer: '廖寬儒、陳滄智',
      startPage: 246,
      endPage: 257,
      pageNote: '246～257',
      bookPageNote: '原書 243～254',
      resourceKind: '六年級 可能性 · 資料與不確定性',
    },
    {
      id: 'mpb-26',
      order: '26',
      category: '附錄與版權頁',
      grade: '通用',
      title: '附錄一：閱讀或解題策略說明',
      designer: '編輯小組',
      startPage: 258,
      endPage: 258,
      pageNote: '258',
      bookPageNote: '原書 255',
      resourceKind: '附錄與參考資訊',
    },
    {
      id: 'mpb-27',
      order: '27',
      category: '附錄與版權頁',
      grade: '通用',
      title: '附錄二：數學繪本與出版社',
      designer: '編輯小組',
      startPage: 259,
      endPage: 259,
      pageNote: '259',
      bookPageNote: '原書 256',
      resourceKind: '附錄與書目索引',
    },
    {
      id: 'mpb-28',
      order: '28',
      category: '附錄與版權頁',
      grade: '通用',
      title: '版權頁與封底',
      designer: '臺北市政府教育局／永樂國小',
      startPage: 260,
      endPage: 261,
      pageNote: '260～261',
      bookPageNote: '原書 257 與封底',
      resourceKind: '出版資訊',
    },
  ],
};

export const MATH_PICTURE_BOOK_CANONICAL_TAGS =
  '數學繪本, 素養導向, 低年級, 中年級, 高年級, 數與計算, 空間與形狀, 資料與不確定性, 教學活動設計';

export const MATH_PICTURE_BOOK_CANONICAL_SUMMARY =
  '《臺北市國小數學領域素養系列專書（四）》全書 261 頁收錄鍾靜教授兩篇數學繪本教學專文與 1～6 年級共 25 篇繪本素養教學活動設計（低年級 8 篇、中年級 14 篇、高年級 3 篇），完整支援依年級、繪本名稱與 PDF／原書頁碼直達閱讀。';

export const MATH_PICTURE_BOOK_CANONICAL_CONTENT = `## 全書篇章分類架構與繪本教案索引（全書 261 頁）

本書為 **臺北市國小數學領域素養系列專書（四）《數學繪本素養導向教學活動設計》**（民國 109 年 11 月發行｜指導委員：鍾靜教授；總編輯：陳滄智；執行編輯：廖寬儒、石玫芳、楊淨雯），收錄 2 篇理論與實務專文與 25 篇數學繪本教學活動設計，並已完成 PDF／原書頁碼精準對應（原書高畫質檔：[Google 雲端硬碟原始檔](https://drive.google.com/file/d/1Aq1-Cr0Dj9fpXpAvyDJaKQiJoLgitgoF/view?usp=drive_link)）：

### 導覽與專文（PDF 1～35 頁／原書 001～032 頁）
* **00 通用｜封面、目次、序與指導教授序**（陳滄智、鍾 靜 · PDF 1～7）
* **通用｜專文：數學繪本的閱讀與教學**（鍾 靜 · PDF 8～17／原書 005～014）
* **通用｜專文：數學繪本在國小閱讀課或數學課之運用**（鍾 靜 · PDF 18～35／原書 015～032）

### 低年級繪本教案（01～08 篇｜PDF 36～101 頁／原書 033～098 頁）
* **01 一年級｜睡不著，一起來數數吧！**（《小羊睡不著》· 石玫芳 · PDF 36～47／原書 033～044）
* **02 一年級｜貓咪來來去去學加減**（《哎，貓咪數不完》· 孫德蘭 · PDF 48～55／原書 045～052）
* **03 一年級｜看看消防隊員怎麼解決分類**（《小小消防隊員》· 張雅文 · PDF 56～63／原書 053～060）
* **04 一年級｜我知道你要買什麼糖果**（《蜘蛛與糖果店》· 李孟柔 · PDF 64～69／原書 061～066）
* **05 二年級｜善用方法來數數**（《總共有幾個》· 張雅文 · PDF 70～77／原書 067～074）
* **06 二年級｜煮一鍋乘法的宇宙無敵湯**（《哈！宇宙無敵湯》· 蘇映亘 · PDF 78～85／原書 075～082）
* **07 二年級｜消失的門牌號碼**（《嗚，地址不見了》· 李孟柔 · PDF 86～91／原書 083～088）
* **08 二年級｜3 月 6 日星期一小貓出生囉！**（《小胡椒日記》· 石玫芳 · PDF 92～101／原書 089～098）

### 中年級繪本教案（09～22 篇｜PDF 102～225 頁／原書 099～222 頁）
* **09 三年級｜遇見園遊會的乘法聖代**（《冰淇淋聖代》· 孫德蘭 · PDF 102～109／原書 099～106）
* **10 三年級｜小小客人分餅乾**（《門鈴又響了》· 鄧玉芬 · PDF 110～117／原書 107～114）
* **11 三年級｜揭開奇偶數的祕密花園**（《噹！奇數撞偶數》· 吳政達 · PDF 118～127／原書 115～124）
* **12 三年級｜樂於分享的好鄰居**（《感情和睦好鄰居》· 胡詩菁 · PDF 128～137／原書 125～134）
* **13 三年級｜藏在披薩裡的分數祕密**（《噢！披薩》· 曾婉菁 · PDF 138～145／原書 135～142）
* **14 三年級｜時間是一首小詩**（《時間的故事》· 胡詩菁 · PDF 146～153／原書 143～150）
* **15 三年級｜一維、二維或三維？**（《三維求體積·二維算面積·一維量長度》· 曾婉菁 · PDF 154～163／原書 151～160）
* **16 三年級｜通往女巫城堡的數學規律**（《亂七八糟女巫的城堡》· 駱美如 · PDF 164～171／原書 161～168）
* **17 三年級｜妙用表格享受 Fun 假趣**（《最棒的假期》· 陳蕙菁 · PDF 172～179／原書 169～176）
* **18 四年級｜藏在世界地球日裡的位值概念**（《地球日，萬歲》· 駱美如 · PDF 180～185／原書 177～182）
* **19 四年級｜金頭腦～概數心算高手**（《郊狼四處竄》· 林旭霓 · PDF 186～197／原書 183～194）
* **20 四年級｜八張桌子變變變**（《義大利麵與肉丸子》· 蘇映亘 · PDF 198～207／原書 195～204）
* **21 四年級｜統計的奧妙**（《統計》· 林旭霓 · PDF 208～215／原書 205～212）
* **22 四年級｜賣檸檬汁學畫長條圖**（《檸檬汁大拍賣》· 陳蕙菁 · PDF 216～225／原書 213～222）

### 高年級繪本教案（23～25 篇｜PDF 226～257 頁／原書 223～254 頁）
* **23 五年級｜報報百分率**（《灰熊特報》· 吳欣悅 · PDF 226～235／原書 223～232）
* **24 五年級｜披風的秘密 ~ 鑲嵌多邊形**（《夢想家的披風》· 吳欣悅 · PDF 236～245／原書 233～242）
* **25 六年級｜神機妙算之可能性**（《蜘蛛與糖果店》· 廖寬儒、陳滄智 · PDF 246～257／原書 243～254）

### 附錄與版權頁（PDF 258～261 頁／原書 255～257 頁）
* **26 通用｜附錄一：閱讀或解題策略說明**（PDF 258／原書 255）
* **27 通用｜附錄二：數學繪本與出版社**（PDF 259／原書 256）
* **28 通用｜版權頁與封底**（中華民國 109 年 11 月發行 · PDF 260～261／原書 257）`;

export const FOUNDATIONAL_MATH_BOOK_META: EbookTocBookMeta = {
  sourceLabel: '篇章結構目錄（14 篇奠基教案）',
  categoryDescriptions: {
    導覽與序言:
      '封面、陳滄智召集人序、黃敏晃教授〈寫在前面〉、目次與模組編號說明表（PDF 1～7）。',
    高年級奠基教案:
      '六年級 6 篇、五年級 1 篇共 7 篇奠基活動融入素養教學活動設計，涵蓋可能性、質數合數、質因數分解、比與比值、數字賓果、相似圖形與線對稱（01～07 篇）。',
    中年級奠基教案:
      '四年級 4 篇、三年級 3 篇共 7 篇奠基活動融入素養教學活動設計，涵蓋小數加減、三角形、四邊形、周長與面積、佔地圍王與撲克牌整數倍除法（08～14 篇）。',
    版權頁與封底:
      '中華民國 108 年 3 月版權頁、筆記頁與臺北市國民教育輔導團國小數學領域輔導小組名單（PDF 167～170）。',
  },
  crossTopicStrands: [
    {
      id: 'fm-number-calc',
      label: '數與計算',
      description:
        '涵蓋質數與合數、質因數分解、比與比值、小數加減與撲克牌整數倍除法等奠基教學活動',
      chapterOrders: ['02', '03', '04', '08', '14'],
    },
    {
      id: 'fm-geometry-measure',
      label: '幾何與空間／量與實測',
      description:
        '串聯縮圖與相似、線對稱摺痕、三角形與四邊形探究、連方塊周長面積關係與佔地圍王',
      chapterOrders: ['06', '07', '09', '10', '11', '12', '13'],
    },
    {
      id: 'fm-pattern-prob',
      label: '察覺規律／統計與機率',
      description:
        '透過不確定情境探究可能性與數字賓果解題，培養學生規律推理與機率直覺',
      chapterOrders: ['01', '05'],
    },
  ],
  entries: [
    {
      id: 'fm-00',
      order: '00',
      category: '導覽與序言',
      grade: '通用',
      title: '封面、序、寫在前面、目次與模組編號說明表',
      designer: '陳滄智、黃敏晃',
      startPage: 1,
      endPage: 7,
      pageNote: '1～7',
      bookPageNote: '前導頁',
      resourceKind: '導讀、目錄與 JUST DO MATH 模組說明',
    },
    {
      id: 'fm-01',
      order: '01',
      category: '高年級奠基教案',
      grade: '六年級',
      title: '猜猜看！誰比較多？（在不確定性的情境中探究可能性）',
      designer: '陳滄智（濱江國小）',
      startPage: 8,
      endPage: 21,
      pageNote: '8～21',
      bookPageNote: '原書 001～014',
      resourceKind: '模組 II_D_01 · 1 節（A/B 兩版）',
    },
    {
      id: 'fm-02',
      order: '02',
      category: '高年級奠基教案',
      grade: '六年級',
      title: '質數和合數（參考奠基：長方形數）',
      designer: '吳政達（濱江國小）',
      startPage: 22,
      endPage: 31,
      pageNote: '22～31',
      bookPageNote: '原書 015～024',
      resourceKind: '模組 II_N_02 · 1 節（共 7 節）',
    },
    {
      id: 'fm-03',
      order: '03',
      category: '高年級奠基教案',
      grade: '六年級',
      title: '質因數分解（參考奠基：終極密碼）',
      designer: '林旭霓（龍安國小）',
      startPage: 32,
      endPage: 41,
      pageNote: '32～41',
      bookPageNote: '原書 025～034',
      resourceKind: '模組 II_A_01 · 1 節（共 8 節）',
    },
    {
      id: 'fm-04',
      order: '04',
      category: '高年級奠基教案',
      grade: '六年級',
      title: '比一比（參考奠基：綠色市集）',
      designer: '吳欣悅（文昌國小）',
      startPage: 42,
      endPage: 49,
      pageNote: '42～49',
      bookPageNote: '原書 035～042',
      resourceKind: '模組 II_N_03 · 1 節（共 5 節）',
    },
    {
      id: 'fm-05',
      order: '05',
      category: '高年級奠基教案',
      grade: '六年級',
      title: '賓果「隻」多少？（參考奠基：數字賓果）',
      designer: '陳欣儀（國語實小）',
      startPage: 50,
      endPage: 59,
      pageNote: '50～59',
      bookPageNote: '原書 043～052',
      resourceKind: '模組 II_R_02 · 1 節（共 7 節）',
    },
    {
      id: 'fm-06',
      order: '06',
      category: '高年級奠基教案',
      grade: '六年級',
      title: '揭開「相似」之祕（參考奠基：三角族趴趴熊傳奇）',
      designer: '蘇映亘（金華國小）',
      startPage: 60,
      endPage: 71,
      pageNote: '60～71',
      bookPageNote: '原書 053～064',
      resourceKind: '模組 II_S_07 · 2 節（共 6 節）',
    },
    {
      id: 'fm-07',
      order: '07',
      category: '高年級奠基教案',
      grade: '五年級',
      title: '摺痕知多少（參考奠基：線對稱之多胞胎會戰）',
      designer: '陳蕙菁（濱江國小）',
      startPage: 72,
      endPage: 85,
      pageNote: '72～85',
      bookPageNote: '原書 065～078',
      resourceKind: '模組 II_S_05 · 2 節（共 5 節）',
    },
    {
      id: 'fm-08',
      order: '08',
      category: '中年級奠基教案',
      grade: '四年級',
      title: '小數的加法（參考奠基：小數拆合遊戲）',
      designer: '曾婉菁（南湖國小）',
      startPage: 86,
      endPage: 97,
      pageNote: '86～97',
      bookPageNote: '原書 079～090',
      resourceKind: '模組 I_N_22 · 含第 3、4 節',
    },
    {
      id: 'fm-09',
      order: '09',
      category: '中年級奠基教案',
      grade: '四年級',
      title: '三角形大車拼（參考奠基：三角形 72 變）',
      designer: '石玫芳（福德國小）',
      startPage: 98,
      endPage: 109,
      pageNote: '98～109',
      bookPageNote: '原書 091～102',
      resourceKind: '模組 I_S_01 · 2 節（共 5 節）',
    },
    {
      id: 'fm-10',
      order: '10',
      category: '中年級奠基教案',
      grade: '四年級',
      title: '四邊形家族找基因（參考奠基：四邊形 36 變）',
      designer: '張雅文（民族國小）',
      startPage: 110,
      endPage: 125,
      pageNote: '110～125',
      bookPageNote: '原書 103～118',
      resourceKind: '模組 I_S_02 · 2 節（共 4 節）',
    },
    {
      id: 'fm-11',
      order: '11',
      category: '中年級奠基教案',
      grade: '四年級',
      title: '解題：面積與周長（參考奠基：面積與周長）',
      designer: '駱美如（芝山國小）',
      startPage: 126,
      endPage: 135,
      pageNote: '126～135',
      bookPageNote: '原書 119～128',
      resourceKind: '模組 I_S_05 · 1 節（共 5 節）',
    },
    {
      id: 'fm-12',
      order: '12',
      category: '中年級奠基教案',
      grade: '三年級',
      title: '連方塊遊戲（參考奠基：面積與周長的關係）',
      designer: '李孟柔（劍潭國小）',
      startPage: 136,
      endPage: 147,
      pageNote: '136～147',
      bookPageNote: '原書 129～140',
      resourceKind: '模組 I_S_06 · 1 節（共 6 節）',
    },
    {
      id: 'fm-13',
      order: '13',
      category: '中年級奠基教案',
      grade: '三年級',
      title: '三隻小豬的數學故事（參考奠基：佔地圍王）',
      designer: '胡詩菁（國語實小）',
      startPage: 148,
      endPage: 157,
      pageNote: '148～157',
      bookPageNote: '原書 141～150',
      resourceKind: '模組 I_S_12 · 1 節（共 6 節）',
    },
    {
      id: 'fm-14',
      order: '14',
      category: '中年級奠基教案',
      grade: '三年級',
      title: '除法（參考奠基：撲克牌整數倍）',
      designer: '孫德蘭（社子國小）',
      startPage: 158,
      endPage: 166,
      pageNote: '158～166',
      bookPageNote: '原書 151～159',
      resourceKind: '模組 I_N_02 · 2 節（共 6 節）',
    },
    {
      id: 'fm-15',
      order: '15',
      category: '版權頁與封底',
      grade: '通用',
      title: '版權頁、筆記頁與封底（輔導小組名單）',
      designer: '臺北市政府教育局／濱江國小',
      startPage: 167,
      endPage: 170,
      pageNote: '167～170',
      bookPageNote: '書末附錄與封底',
      resourceKind: '出版資訊（108 年 3 月發行）',
    },
  ],
};

export const FOUNDATIONAL_MATH_CANONICAL_TAGS =
  '數學奠基活動, JUST DO MATH, 素養導向, 中年級, 高年級, 數與計算, 幾何與空間, 教學活動設計';

export const FOUNDATIONAL_MATH_CANONICAL_SUMMARY =
  '《臺北市國小數學領域素養系列專書（二）》全書 170 頁，參考國立臺灣師範大學數學教育中心「就是要學好數學 (JUST DO MATH)」計畫，收錄 3～6 年級共 14 篇奠基活動融入素養教學活動設計（高年級 7 篇、中年級 7 篇），完整支援依年級、模組編號與 PDF／原書頁碼直達閱讀。';

export const FOUNDATIONAL_MATH_CANONICAL_CONTENT = `## 全書篇章分類架構與奠基教案索引（全書 170 頁）

本書為 **臺北市國小數學領域素養系列專書（二）《奠基活動融入數學領域素養教學活動設計》**（副標：～參考自國立臺灣師範大學數學教育中心「就是要學好數學 (JUST DO MATH)」計畫～｜民國 108 年 3 月發行｜指導委員：黃敏晃教授；發行人／總編輯：陳滄智；執行編輯：李依娟、石玫芳、楊淨雯），收錄 14 篇跨三至六年級奠基教學活動設計，並已完成 PDF／原書頁碼精準對應（\`PDF 頁碼 = 原書頁碼 + 7\`）：

### 導覽與序言（PDF 1～7 頁）
* **00 通用｜封面、序、寫在前面、目次與模組編號說明表**（陳滄智、黃敏晃 · PDF 1～7）

### 高年級奠基教案（01～07 篇｜PDF 8～85 頁／原書 001～078 頁）
* **01 六年級｜猜猜看！誰比較多？**（在不確定性的情境中探究可能性 · 陳滄智 · \`II_D_01\` · PDF 8～21／原書 001～014）
* **02 六年級｜質數和合數**（參考奠基：長方形數 · 吳政達 · \`II_N_02\` · PDF 22～31／原書 015～024）
* **03 六年級｜質因數分解**（參考奠基：終極密碼 · 林旭霓 · \`II_A_01\` · PDF 32～41／原書 025～034）
* **04 六年級｜比一比**（參考奠基：綠色市集 · 吳欣悅 · \`II_N_03\` · PDF 42～49／原書 035～042）
* **05 六年級｜賓果「隻」多少？**（參考奠基：數字賓果 · 陳欣儀 · \`II_R_02\` · PDF 50～59／原書 043～052）
* **06 六年級｜揭開「相似」之祕**（參考奠基：三角族趴趴熊傳奇 · 蘇映亘 · \`II_S_07\` · PDF 60～71／原書 053～064）
* **07 五年級｜摺痕知多少**（參考奠基：線對稱之多胞胎會戰 · 陳蕙菁 · \`II_S_05\` · PDF 72～85／原書 065～078）

### 中年級奠基教案（08～14 篇｜PDF 86～166 頁／原書 079～159 頁）
* **08 四年級｜小數的加法**（參考奠基：小數拆合遊戲 · 曾婉菁 · \`I_N_22\` · PDF 86～97／原書 079～090）
* **09 四年級｜三角形大車拼**（參考奠基：三角形 72 變 · 石玫芳 · \`I_S_01\` · PDF 98～109／原書 091～102）
* **10 四年級｜四邊形家族找基因**（參考奠基：四邊形 36 變 · 張雅文 · \`I_S_02\` · PDF 110～125／原書 103～118）
* **11 四年級｜解題：面積與周長**（參考奠基：面積與周長 · 駱美如 · \`I_S_05\` · PDF 126～135／原書 119～128）
* **12 三年級｜連方塊遊戲**（參考奠基：面積與周長的關係 · 李孟柔 · \`I_S_06\` · PDF 136～147／原書 129～140）
* **13 三年級｜三隻小豬的數學故事**（參考奠基：佔地圍王 · 胡詩菁 · \`I_S_12\` · PDF 148～157／原書 141～150）
* **14 三年級｜除法**（參考奠基：撲克牌整數倍 · 孫德蘭 · \`I_N_02\` · PDF 158～166／原書 151～159）

### 版權頁與封底（PDF 167～170 頁）
* **15 通用｜版權頁、筆記頁與封底（輔導小組名單）**（中華民國 108 年 3 月發行 · PDF 167～170）`;

export const TAKE10_MATH_BOOK_META: EbookTocBookMeta = {
  sourceLabel: '篇章結構目錄（8 單元共 48 節課）',
  categoryDescriptions: {
    導覽與序言:
      '封面、陳滄智召集人序（2018 年 11 月）、四年級上學期目次與空白分隔頁（PDF 1～5）。',
    '數與計算（四年級）':
      '整數除法、分數、小數、整數四則共 4 個單元（每單元含設計理念與 6 節課，共 24 節課；PDF 6～107／原書 001～102）。',
    '量與實測／幾何（四年級）':
      '角度、容量與重量、體積、三角形共 4 個單元（每單元含設計理念與 6 節課，共 24 節課；PDF 108～188／原書 103～183）。',
    版權頁與封底:
      '中華民國 107 年 12 月版權頁（濱江國小出版）與封底（臺北市國民教育輔導團國小數學領域輔導小組名單；PDF 189～190）。',
  },
  crossTopicStrands: [
    {
      id: 't10-number-calc',
      label: '數與計算',
      description:
        '串聯四年級整數除法、分數、小數與整數四則計算，將身體活動融入運算概念與解題策略（24 節課）',
      chapterOrders: ['01', '02', '03', '04'],
    },
    {
      id: 't10-measure',
      label: '量與實測',
      description:
        '透過動態操作與生活情境建立角度、容量與重量及體積之量感與單位換算（18 節課）',
      chapterOrders: ['05', '06', '07'],
    },
    {
      id: 't10-geometry',
      label: '幾何與空間',
      description:
        '結合角度觀察與三角形分類、性質探究，深化空間表徵與幾何思維（12 節課）',
      chapterOrders: ['05', '08'],
    },
  ],
  entries: [
    {
      id: 't10-00',
      order: '00',
      category: '導覽與序言',
      grade: '通用',
      title: '封面、序（陳滄智召集人）、目次與空白分隔頁',
      designer: '陳滄智',
      startPage: 1,
      endPage: 5,
      pageNote: '1～5',
      bookPageNote: '前導頁',
      resourceKind: '導讀與目錄索引（TAKE10 教學實驗計畫）',
    },
    {
      id: 't10-01',
      order: '01',
      category: '數與計算（四年級）',
      grade: '四年級',
      title: '整數除法',
      designer: '房昔梅（國北教大實小）、林旭霓（龍安國小）、駱美如（大安國小）',
      startPage: 6,
      endPage: 29,
      pageNote: '6～29',
      bookPageNote: '原書 001～024',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-02',
      order: '02',
      category: '數與計算（四年級）',
      grade: '四年級',
      title: '分數',
      designer: '張雅文（民族國小）',
      startPage: 30,
      endPage: 55,
      pageNote: '30～55',
      bookPageNote: '原書 025～050',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-03',
      order: '03',
      category: '數與計算（四年級）',
      grade: '四年級',
      title: '小數',
      designer: '吳欣悅（文昌國小）、陳欣儀（國語實小）',
      startPage: 56,
      endPage: 85,
      pageNote: '56～85',
      bookPageNote: '原書 051～080（p.85 分隔頁）',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-04',
      order: '04',
      category: '數與計算（四年級）',
      grade: '四年級',
      title: '整數四則（內頁題名：整數四則計算）',
      designer: '石玫芳（福德國小）',
      startPage: 86,
      endPage: 107,
      pageNote: '86～107',
      bookPageNote: '原書 081～102',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-05',
      order: '05',
      category: '量與實測／幾何（四年級）',
      grade: '四年級',
      title: '角度',
      designer: '曾婉菁（南湖國小）',
      startPage: 108,
      endPage: 129,
      pageNote: '108～129',
      bookPageNote: '原書 103～124',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-06',
      order: '06',
      category: '量與實測／幾何（四年級）',
      grade: '四年級',
      title: '容量與重量',
      designer: '鄧玉芬（大橋國小）、吳政達（濱江國小）',
      startPage: 130,
      endPage: 151,
      pageNote: '130～151',
      bookPageNote: '原書 125～146',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-07',
      order: '07',
      category: '量與實測／幾何（四年級）',
      grade: '四年級',
      title: '體積',
      designer: '李孟柔（劍潭國小）、孫德蘭（社子國小）',
      startPage: 152,
      endPage: 173,
      pageNote: '152～173',
      bookPageNote: '原書 147～168',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-08',
      order: '08',
      category: '量與實測／幾何（四年級）',
      grade: '四年級',
      title: '三角形',
      designer: '胡詩菁（國語實小）',
      startPage: 174,
      endPage: 188,
      pageNote: '174～188',
      bookPageNote: '原書 169～183',
      resourceKind: '設計理念＋6 節課（共 240 分鐘）',
    },
    {
      id: 't10-09',
      order: '09',
      category: '版權頁與封底',
      grade: '通用',
      title: '版權頁與封底（輔導小組名單）',
      designer: '臺北市中山區濱江國小／臺北市國小數學輔導小組',
      startPage: 189,
      endPage: 190,
      pageNote: '189～190',
      bookPageNote: '原書 184 與封底',
      resourceKind: '出版資訊（107 年 12 月發行）',
    },
  ],
};

export const TAKE10_MATH_CANONICAL_TAGS =
  'TAKE10, 身體活動融入數學, 素養導向, 四年級, 數與計算, 量與實測, 幾何與空間, 教學活動設計';

export const TAKE10_MATH_CANONICAL_SUMMARY =
  '《臺北市國小數學領域素養系列專書（一）》全書 190 頁，為「TAKE10 教學實驗計畫」參考專書（以四年級為例），收錄整數除法、分數、小數、整數四則、角度、容量與重量、體積、三角形共 8 大單元（每單元 6 節課、合計 48 節課），完整支援依單元與 PDF／原書頁碼直達閱讀。';

export const TAKE10_MATH_CANONICAL_CONTENT = `## 全書篇章分類架構與教學單元索引（全書 190 頁）

本書為 **臺北市國小數學領域數學素養系列專書（一）《身體活動融入數學領域教學活動設計》**（副標：～「TAKE10 教學實驗計畫」參考專書｜以四年級為例｜中華民國 107 年 12 月發行｜指導委員：臺北市立大學運動教育研究所 王文宜教授；發行人／總編輯：陳滄智；執行編輯：李依娟、石玫芳、楊淨雯；出版單位：臺北市中山區濱江國民小學），收錄四年級上學期 8 個單元主題（每單元設計理念＋6 節課，共 48 節課），並已完成 PDF／原書頁碼精準對應（\`PDF 頁碼 = 原書頁碼 + 5\`）：

### 導覽與序言（PDF 1～5 頁）
* **00 通用｜封面、序（陳滄智召集人）、目次與空白分隔頁**（PDF 1～5）

### 數與計算 — 四年級（01～04 單元｜PDF 6～107 頁／原書 001～102 頁）
* **01 四年級｜整數除法**（房昔梅、林旭霓、駱美如 · 6 節課 240 分鐘 · PDF 6～29／原書 001～024）
* **02 四年級｜分數**（張雅文 · 6 節課 240 分鐘 · PDF 30～55／原書 025～050）
* **03 四年級｜小數**（吳欣悅、陳欣儀 · 6 節課 240 分鐘 · PDF 56～85／原書 051～080，p.85 分隔插畫頁）
* **04 四年級｜整數四則（內頁題名：整數四則計算）**（石玫芳 · 6 節課 240 分鐘 · PDF 86～107／原書 081～102）

### 量與實測／幾何 — 四年級（05～08 單元｜PDF 108～188 頁／原書 103～183 頁）
* **05 四年級｜角度**（曾婉菁 · 6 節課 240 分鐘 · PDF 108～129／原書 103～124）
* **06 四年級｜容量與重量**（鄧玉芬、吳政達 · 6 節課 240 分鐘 · PDF 130～151／原書 125～146）
* **07 四年級｜體積**（李孟柔、孫德蘭 · 6 節課 240 分鐘 · PDF 152～173／原書 147～168）
* **08 四年級｜三角形**（胡詩菁 · 6 節課 240 分鐘 · PDF 174～188／原書 169～183）

### 版權頁與封底（PDF 189～190 頁）
* **09 通用｜版權頁與封底（輔導小組名單）**（中華民國 107 年 12 月發行 · PDF 189～190／原書 184 與封底）`;

export const NTUE_LECTURE_1131128_PDF_URL =
  './assets/ebooks/ntue-lecture-1131128.pdf?v=4';

export const NTUE_LECTURE_1131128_COVER_URL =
  './assets/ebooks/ntue-lecture-1131128-cover.png?v=3';

export const NTUE_LECTURE_1131128_CANONICAL_TAGS =
  '探究教學篇, 素養導向, 教學活動設計, 高年級, 108 課綱';

export const NTUE_LECTURE_1131128_CANONICAL_SUMMARY =
  '113 年 11 月 28 日於國立臺北教育大學教育系大四分享之專題講座簡報（全 18 頁）。由黃佩詩老師（西門國小教師、因材網數位學習講師 A1/A2/A3、台北酷課 AI 講師）主講，從 108 課綱與十二年國教演進切入，解析數學領域四大主題、NAEP 能力三向度與 9 項數學核心素養，進一步說明「引入－探索－分享－討論」實作探究架構，並分享西門國小公開授課（五下綜合單元、六上分數除法、六上扇形弧長與面積）與輔導團素養評量實例及高年級學習地圖。';

export const NTUE_LECTURE_1131128_CANONICAL_CONTENT = `## 專題講座資訊

* **講題**：國小高年級數學探究教學實作設計
* **日期**：113 年 11 月 28 日（星期四）
* **對象**：國立臺北教育大學 教育學系 大四
* **講者**：黃佩詩 老師（臺北市西門國小六年級導師暨校內數學領域領召）
* **講師經歷**：因材網數位學習講師（A1、A2、A3）、台北酷課 AI 講師
* **學經歷**：臺北市立師範學院數理教育學系 88 級畢、國立臺灣師範大學資訊教育所碩士（25 年教職）
* **領域社群網站**：[西門國小數學領域社群](https://ximen-math.blogspot.com/)

---

## 簡報章節目錄導覽（全 18 頁）

1. **第 1 頁**：封面：國小高年級數學探究教學實作設計（113.11.28）
2. **第 2 頁**：講座大綱（01 自我介紹、02 教材說明、03 實作探究教學設計、04 交流時間）與開場影片
3. **第 3 頁**：01 自我介紹：學經歷、任教歷程與講師經歷（因材網數位學習講師 A1、A2、A3／台北酷課 AI 講師）
4. **第 4 頁**：02 教材說明：108 課綱十二年國教引言與 Slido 互動（#2363 813）
5. **第 5 頁**：108 課綱主軸（核心素養、三面九項）、構想（自主／互動／共好）與資訊素養／生成式 AI 演進
6. **第 6 頁**：12 年國教課綱 vs 九年一貫課綱比較表（八大領域、彈性學習課程、19 項議題）
7. **第 7 頁**：西門國小 113 學年度各領域節數分配與彈性課程架構（走讀世界、西門樂章、科學專題、探索學習）
8. **第 8 頁**：【互動】國小該學什麼數學知識（Slido #2363 813）
9. **第 9 頁**：數學領域四大主題與 NAEP 數學能力三向度（概念性了解／程序性知識／應用解題）
10. **第 10 頁**：四大主題內容細目：數與量、空間與形狀、關係、資料與不確定性
11. **第 11 頁**：素養導向教學四大原則與臺北市國小數學素養導向教學評量架構
12. **第 12 頁**：全球趨勢核心素養輪狀圖與 9 項數學核心素養（數-A1～C3）
13. **第 13 頁**：03 實作探究教學設計：【互動】什麼是實作？探究的歷程？（Slido #233 74630）
14. **第 14 頁**：實作探究教學流程（引入－探索－分享－討論）與具體／半抽象／抽象原則（Chapman, 2007）
15. **第 15 頁**：四則實例探討（五下綜合單元、六上分數除法、輔導團三角形面積與比和比值、六上扇形弧長與面積）
16. **第 16 頁**：國小高年級數學學習地圖（4 上～6 下）
17. **第 17 頁**：國小高年級數學課程架構（4 上～6 下各單元重點）
18. **第 18 頁**：04 交流時間：實作探索教學設計練習（含練習 QR Code）

---

## 核心教學重點摘要

* **課綱與教材脈絡**：對照九年一貫與 108 課綱差異，強調「素養導向」、「彈性學習課程」與資訊素養／生成式 AI 等當代議題融入。
* **數學四大主題與能力向度**：涵蓋數與量、空間與形狀、關係、資料與不確定性，並對應概念性了解、程序性知識與應用解題三向度。
* **實作探究三層表徵**：引述 Chapman (2007)（摘自李源順教授），從具體物動手操作出發，過渡至畫圖半抽象表徵，最後邁向書寫與口說的抽象解題。
* **課堂四步驟與公開授課實例**：以「引入 → 探索 → 分享 → 討論（結論）」串聯故事情境任務，展示五下期末綜合、六上分數除法（柯南情境）與六上扇形等實務教案。

### 參考影片與互動資源
* 開場影片：[2018 年 Prince ea 對教育制度的控訴](https://m.youtube.com/watch?v=dqTTojTija8)
* 108 課綱延伸影片：[YouTube 參考連結](https://youtu.be/V6zDk5hNJWY?feature=shared)`;

export const XIMEN_SCRATCH_LECTURE_PDF_URL =
  './assets/aistudio/resource_1798866229957______Scratch____________________2eaad4ba.pdf';

export const XIMEN_SCRATCH_LECTURE_CANONICAL_TAGS =
  '數位工具, 校本課程, 素養導向, 探究教學篇, 跨領域 STEAM';

export const XIMEN_SCRATCH_LECTURE_CANONICAL_SUMMARY =
  '中年級 (3-4)｜從實體劇場、西門町踏查到程式舞台的五階段學習歷程（全 10 頁）。結合文山劇場觀演體驗、西門町街區實地踏查、酷AI智慧夥伴查證與修辭協作、雙人說唱劇本創作及 Scratch 舞台程式展演，呈現四年級跨領域校訂課程之完整實作成果與教學反思。';

export const XIMEN_SCRATCH_LECTURE_CANONICAL_CONTENT = `## 專題講座資訊

* **講題**：百年西門 Scratch 舞台秀：四年級跨領域校訂課程成果
* **年段**：中年級 (3-4)｜校訂跨領域課程
* **設計與編撰**：pes建置 / 115四年級教師群設計
* **課程主軸**：看懂舞台 → 走進現場 → 提問查證 → 編寫節奏 → 程式重現

---

## 簡報章節目錄導覽（全 10 頁）

1. **第 1 頁**：封面與內容提要：百年西門 Scratch 舞台秀跨領域校訂課程成果
2. **第 2 頁**：摘要與一、緒論：課程緣起與設計邏輯（五階段螺旋式設計）
3. **第 3 頁**：二、課程五階段實踐歷程詳述（五階段螺旋圖與第一階段：劇場初體驗）
4. **第 4 頁**：行前探索示意圖與酷AI單元「探索－劇場初體驗」
5. **第 5 頁**：酷AI子單元架構與劇場種類及空間配置（觀眾席、舞臺區、燈光、音效）
6. **第 6 頁**：《小氣財神》文本導覽、第二階段「來去文山劇場」與第三階段「西門町街道探險」
7. **第 7 頁**：西門町街道探險紀錄單（找一找、看一看、查一查、想一想）與酷AI智慧夥伴
8. **第 8 頁**：第四階段：西門町雙人說唱劇本創作 × Scratch 舞台秀（酷AI課程模組）
9. **第 9 頁**：雙人說唱劇本填寫表、第五階段「程式製作與跨媒材轉譯」暨三、課程亮點與教學反思
10. **第 10 頁**：後續優化建議與四、結語

---

## 核心教學重點摘要

* **五階段螺旋式進程**：以劇場入門與《小氣財神》衝突文本奠定敘事文法，再藉文山劇場觀演與西門町街區踏查累積真實素材。
* **人機協作與查證**：結合「酷AI智慧夥伴」進行街道線索查證及雙人說唱押韻修辭協作，強調工具使用與現場核對的判斷力。
* **跨媒材轉譯展演**：引導學生將街道視覺意象與說唱對話節奏，轉譯為 Scratch 背景、廣播事件與多角色同步舞台。`;

export function enrichTeachingResourceMetadata(
  resource: TeachingResource,
): TeachingResource {
  const normalizedTitle = (resource.title || '').replace(/\s+/g, '');
  const isWorkshopNoteMisclassifiedAsEbook =
    resource.resourceType === '電子書' &&
    (resource.sourceOrigin === '研習筆記' ||
      normalizedTitle.includes('打破學科界線') ||
      (resource.topicTags || '').includes('教師研習'));

  const baseResource: TeachingResource = isWorkshopNoteMisclassifiedAsEbook
    ? {
        ...resource,
        resourceType: '研習心得筆記',
        sourceOrigin: resource.sourceOrigin || '研習筆記',
      }
    : resource;

  if (isCompetencyAssessmentBookResource(baseResource)) {
    const rawSummary = (baseResource.summary || '').trim();
    const rawContent = (baseResource.content || '').trim();
    const existingTags = (baseResource.topicTags || '')
      .split(/[,，、;；|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const canonicalTags = COMPETENCY_ASSESSMENT_CANONICAL_TAGS.split(',').map(
      (t) => t.trim(),
    );
    const mergedTags = Array.from(
      new Set([...canonicalTags, ...existingTags]),
    ).join(', ');

    return {
      ...baseResource,
      summary: rawSummary || COMPETENCY_ASSESSMENT_CANONICAL_SUMMARY,
      content: rawContent || COMPETENCY_ASSESSMENT_CANONICAL_CONTENT,
      resourceUrl:
        (baseResource.resourceUrl || '').trim() ||
        './assets/aistudio/05___________________________________ca456282.pdf',
      coverImageUrl:
        (baseResource.coverImageUrl || '').trim() ||
        './assets/ebooks/competency-assessment-2021-cover.png',
      topicTags: mergedTags,
    };
  }

  if (isMathPictureBookResource(baseResource)) {
    const rawSummary = (baseResource.summary || '').trim();
    const rawContent = (baseResource.content || '').trim();
    const existingTags = (baseResource.topicTags || '')
      .split(/[,，、;；|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const canonicalTags = MATH_PICTURE_BOOK_CANONICAL_TAGS.split(',').map((t) =>
      t.trim(),
    );
    const mergedTags = Array.from(
      new Set([...canonicalTags, ...existingTags]),
    ).join(', ');

    return {
      ...baseResource,
      summary: rawSummary || MATH_PICTURE_BOOK_CANONICAL_SUMMARY,
      content: rawContent || MATH_PICTURE_BOOK_CANONICAL_CONTENT,
      resourceUrl:
        (baseResource.resourceUrl || '').trim() ||
        './assets/ebooks/math-picture-book-2020.pdf',
      coverImageUrl:
        (baseResource.coverImageUrl || '').trim() ||
        './assets/ebooks/math-picture-book-2020-cover.png',
      topicTags: mergedTags,
    };
  }

  if (isFoundationalMathBookResource(baseResource)) {
    const rawSummary = (baseResource.summary || '').trim();
    const rawContent = (baseResource.content || '').trim();
    const existingTags = (baseResource.topicTags || '')
      .split(/[,，、;；|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const canonicalTags = FOUNDATIONAL_MATH_CANONICAL_TAGS.split(',').map((t) =>
      t.trim(),
    );
    const mergedTags = Array.from(
      new Set([...canonicalTags, ...existingTags]),
    ).join(', ');

    return {
      ...baseResource,
      summary: rawSummary || FOUNDATIONAL_MATH_CANONICAL_SUMMARY,
      content: rawContent || FOUNDATIONAL_MATH_CANONICAL_CONTENT,
      resourceUrl:
        (baseResource.resourceUrl || '').trim() ||
        './assets/aistudio/02___________________e2336a77.pdf',
      coverImageUrl:
        (baseResource.coverImageUrl || '').trim() ||
        './assets/ebooks/foundational-math-2019-cover.png',
      topicTags: mergedTags,
    };
  }

  if (isTake10MathBookResource(baseResource)) {
    const rawSummary = (baseResource.summary || '').trim();
    const rawContent = (baseResource.content || '').trim();
    const existingTags = (baseResource.topicTags || '')
      .split(/[,，、;；|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const canonicalTags = TAKE10_MATH_CANONICAL_TAGS.split(',').map((t) =>
      t.trim(),
    );
    const mergedTags = Array.from(
      new Set([...canonicalTags, ...existingTags]),
    ).join(', ');

    return {
      ...baseResource,
      summary: rawSummary || TAKE10_MATH_CANONICAL_SUMMARY,
      content: rawContent || TAKE10_MATH_CANONICAL_CONTENT,
      resourceUrl:
        (baseResource.resourceUrl || '').trim() ||
        './assets/aistudio/01___________________af36b5ba.pdf',
      coverImageUrl:
        (baseResource.coverImageUrl || '').trim() ||
        './assets/ebooks/take10-math-2018-cover.png',
      topicTags: mergedTags,
    };
  }

  if (isNtueLecture1131128Resource(baseResource)) {
    const rawResourceUrl = (baseResource.resourceUrl || '').trim();
    const isKnownStalePdfUrl =
      !rawResourceUrl ||
      rawResourceUrl.includes('12so5bcWti0VuhWyN44c9x2jW6CtvJAlu') ||
      (rawResourceUrl.includes('ntue-lecture-1131128.pdf') &&
        !rawResourceUrl.includes('v=4'));

    const rawCoverUrl = (baseResource.coverImageUrl || '').trim();
    const isKnownStaleCoverUrl =
      !rawCoverUrl ||
      rawCoverUrl.includes('18Kj4Kc1lDP-O2Lftb35EjaM7d8Y_qDYz') ||
      (rawCoverUrl.includes('ntue-lecture-1131128-cover.png') &&
        !rawCoverUrl.includes('v=3'));

    const rawSummary = (baseResource.summary || '').trim();
    let enrichedSummary = rawSummary || NTUE_LECTURE_1131128_CANONICAL_SUMMARY;
    if (
      rawSummary &&
      !rawSummary.includes('因材網') &&
      !rawSummary.includes('台北酷課')
    ) {
      enrichedSummary = rawSummary
        .replace(/（全\s*18\s*頁[，,]\s*由/g, '（全 18 頁）。由')
        .replace(
          /由黃佩詩老師主講/g,
          '由黃佩詩老師（因材網數位學習講師 A1/A2/A3、台北酷課 AI 講師）主講',
        );
      if (enrichedSummary === rawSummary) {
        enrichedSummary = `${rawSummary}（講者兼任因材網數位學習講師 A1/A2/A3、台北酷課 AI 講師）`;
      }
    }

    const rawContent = (baseResource.content || '').trim();
    let enrichedContent = rawContent || NTUE_LECTURE_1131128_CANONICAL_CONTENT;
    if (
      rawContent &&
      !rawContent.includes('因材網') &&
      !rawContent.includes('台北酷課')
    ) {
      const lecturerLine =
        '* **講師經歷**：因材網數位學習講師（A1、A2、A3）、台北酷課 AI 講師';
      if (/\*\s*\*\*講者\*\*[：:]/.test(enrichedContent)) {
        enrichedContent = enrichedContent.replace(
          /(\*\s*\*\*講者\*\*[：:][^\n]*)/,
          `$1\n${lecturerLine}`,
        );
      } else if (/\*\s*\*\*學經歷\*\*[：:]/.test(enrichedContent)) {
        enrichedContent = enrichedContent.replace(
          /(\*\s*\*\*學經歷\*\*[：:])/,
          `${lecturerLine}\n$1`,
        );
      }
      enrichedContent = enrichedContent.replace(
        /3\.\s*\*\*第\s*3\s*頁\*\*[：:][^\n]*/,
        '3. **第 3 頁**：01 自我介紹：學經歷、任教歷程與講師經歷（因材網數位學習講師 A1、A2、A3／台北酷課 AI 講師）',
      );
    }

    const existingTags = (baseResource.topicTags || '')
      .split(/[,，、;；|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const canonicalTags = NTUE_LECTURE_1131128_CANONICAL_TAGS.split(',').map(
      (t) => t.trim(),
    );
    const mergedTags = Array.from(
      new Set([...canonicalTags, ...existingTags]),
    ).join(', ');

    return {
      ...baseResource,
      summary: enrichedSummary,
      content: enrichedContent,
      resourceUrl: isKnownStalePdfUrl
        ? NTUE_LECTURE_1131128_PDF_URL
        : rawResourceUrl,
      coverImageUrl: isKnownStaleCoverUrl
        ? NTUE_LECTURE_1131128_COVER_URL
        : rawCoverUrl,
      topicTags: mergedTags,
    };
  }

  if (isXimenScratchLectureResource(baseResource)) {
    const rawResourceUrl = (baseResource.resourceUrl || '').trim();
    const shouldUseLocalMirror =
      !rawResourceUrl || /drive\.google\.com/i.test(rawResourceUrl);
    const rawSummary = (baseResource.summary || '').trim();
    const rawContent = (baseResource.content || '').trim();
    const existingTags = (baseResource.topicTags || '')
      .split(/[,，、;；|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const canonicalTags = XIMEN_SCRATCH_LECTURE_CANONICAL_TAGS.split(',').map(
      (t) => t.trim(),
    );
    const mergedTags = Array.from(
      new Set([...existingTags, ...canonicalTags]),
    ).join(', ');

    return {
      ...baseResource,
      summary: rawSummary || XIMEN_SCRATCH_LECTURE_CANONICAL_SUMMARY,
      content: rawContent || XIMEN_SCRATCH_LECTURE_CANONICAL_CONTENT,
      resourceUrl: shouldUseLocalMirror
        ? XIMEN_SCRATCH_LECTURE_PDF_URL
        : rawResourceUrl,
      topicTags: mergedTags,
    };
  }

  if (!isConstructedResponseBookResource(baseResource)) {
    return baseResource;
  }

  const rawSummary = (baseResource.summary || '').trim();
  const isOutdatedPlaceholderSummary =
    !rawSummary ||
    rawSummary.startsWith('跨年級通用｜電子書：') ||
    rawSummary.includes('20 區間') ||
    rawSummary.includes('形成性評量／素養教案');

  const rawContent = (baseResource.content || '').trim();
  const isOutdatedContent =
    !rawContent ||
    rawContent.includes('本文件為一套數學科建構反應題的教學活動設計指南') ||
    rawContent.includes('形成性評量篇與五年級素養教案') ||
    rawContent.includes('暫歸');

  const existingTags = (baseResource.topicTags || '')
    .split(/[,，、;；|/]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const canonicalTags = CONSTRUCTED_RESPONSE_CANONICAL_TAGS.split(',').map(
    (t) => t.trim(),
  );
  const mergedTags = Array.from(new Set([...canonicalTags, ...existingTags])).join(
    ', ',
  );

  return {
    ...baseResource,
    summary: isOutdatedPlaceholderSummary
      ? CONSTRUCTED_RESPONSE_CANONICAL_SUMMARY
      : rawSummary,
    content: isOutdatedContent
      ? CONSTRUCTED_RESPONSE_CANONICAL_CONTENT
      : rawContent,
    topicTags: mergedTags,
  };
}

function parsePageRangeToken(raw: string): {
  startPage: number;
  endPage?: number;
  pageNote: string;
} | null {
  const cleaned = raw.replace(/\*\*/g, '').trim();
  // Support forms like: "169（接170）～182", "183～219*", "12-24", "第 1–3 頁", "P.25"
  const contMatch = cleaned.match(/(\d+)\s*[（(]接\s*(\d+)[)）]\s*[～~–\-－—]\s*(\d+)/);
  if (contMatch) {
    const startPage = parseInt(contMatch[2], 10);
    const endPage = parseInt(contMatch[3], 10);
    if (startPage > 0) {
      return {startPage, endPage, pageNote: cleaned};
    }
  }
  const rangeMatch = cleaned.match(/(\d+)\s*[～~–\-－—]\s*(\d+)/);
  if (rangeMatch) {
    const startPage = parseInt(rangeMatch[1], 10);
    const endPage = parseInt(rangeMatch[2], 10);
    if (startPage > 0) {
      return {
        startPage,
        endPage: endPage >= startPage ? endPage : undefined,
        pageNote: cleaned,
      };
    }
  }
  const singleMatch = cleaned.match(/(\d+)/);
  if (singleMatch) {
    const startPage = parseInt(singleMatch[1], 10);
    if (startPage > 0) {
      return {startPage, pageNote: String(startPage)};
    }
  }
  return null;
}

/**
 * Parses page-indexed chapter entries from a resource's Markdown content:
 * 1) Markdown tables containing page range columns (e.g. | 01 | 探究教學篇 | 二年級 | 錢幣換算 | 李孟柔 | 12～24 | ...)
 * 2) Bullet or numbered lines with explicit page markers (e.g. "1. **第 1–3 頁**：..." or "- P.12 錢幣換算")
 */
export function parseTocEntriesFromContent(content?: string): EbookTocEntry[] {
  if (!content || !content.trim()) return [];
  const lines = content.split(/\r?\n/);
  const entries: EbookTocEntry[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Case 1: Markdown table row
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cells.length >= 3) {
        if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
        if (
          cells.some((c) => /^(次序|單元主題|PDF\s*頁碼|頁碼|章節)$/i.test(c))
        ) {
          continue;
        }
        // Locate a cell that looks like a page number or range
        const pageCellIdx = cells.findIndex(
          (c) =>
            /^\d{1,4}(?:\s*[（(]接\s*\d+[)）])?(?:\s*[～~–\-－—]\s*\d{1,4})?\*?$/.test(
              c,
            ) || /^(?:p\.?\s*|第\s*)\d+/i.test(c),
        );
        // Avoid matching the leading "00"/"01" order column when a later range column exists
        let resolvedPageIdx = pageCellIdx;
        for (let cIdx = cells.length - 1; cIdx >= 0; cIdx--) {
          if (
            /\d+\s*[～~–\-－—]\s*\d+/.test(cells[cIdx]) ||
            /^(?:p\.?\s*|第\s*)\d+/i.test(cells[cIdx])
          ) {
            resolvedPageIdx = cIdx;
            break;
          }
        }
        if (resolvedPageIdx > 0) {
          const parsedRange = parsePageRangeToken(cells[resolvedPageIdx]);
          if (parsedRange) {
            const hasOrderCol = /^\d{1,2}$/.test(cells[0]);
            const order = hasOrderCol ? cells[0].padStart(2, '0') : undefined;
            const category =
              cells.length >= 6 && hasOrderCol ? cells[1] : undefined;
            const grade =
              cells.length >= 6 && hasOrderCol ? cells[2] : undefined;
            const title =
              cells.length >= 6 && hasOrderCol
                ? cells[3]
                : cells[resolvedPageIdx === 1 ? 0 : 1] || cells[0];
            const designer =
              cells.length >= 6 && hasOrderCol ? cells[4] : undefined;
            const resourceKind =
              cells.length >= 7 && hasOrderCol ? cells[6] : undefined;

            const cleanTitle = title.replace(/\*\*/g, '').trim();
            if (cleanTitle) {
              const dedupeKey = `${parsedRange.startPage}::${cleanTitle}`;
              if (!seenKeys.has(dedupeKey)) {
                seenKeys.add(dedupeKey);
                entries.push({
                  id: `parsed-tbl-${i}`,
                  order,
                  category: category || undefined,
                  grade: grade === '—' ? '通用' : grade || undefined,
                  title: cleanTitle,
                  designer: designer || undefined,
                  startPage: parsedRange.startPage,
                  endPage: parsedRange.endPage,
                  pageNote: parsedRange.pageNote,
                  resourceKind: resourceKind || undefined,
                });
              }
            }
          }
        }
      }
      continue;
    }

    // Case 2: Numbered / bulleted lines mentioning "第 X 頁" / "第 X–Y 頁" / "P.X"
    const bulletMatch = line.match(
      /^(?:\d+[.)、]\s*|[-*•]\s*)(?:\*\*)?(?:第\s*(\d+(?:\s*[–\-～~]\s*\d+)?)\s*頁|P\.?\s*(\d+(?:\s*[–\-～~]\s*\d+)?))(?:\*\*)?\s*[：:｜|—\-\s]+(.+)$/i,
    );
    if (bulletMatch) {
      const pageToken = bulletMatch[1] || bulletMatch[2];
      const rawTitle = bulletMatch[3]
        .replace(/\*\*/g, '')
        .replace(/`/g, '')
        .trim();
      const parsedRange = parsePageRangeToken(pageToken);
      if (parsedRange && rawTitle) {
        const dedupeKey = `${parsedRange.startPage}::${rawTitle}`;
        if (!seenKeys.has(dedupeKey)) {
          seenKeys.add(dedupeKey);
          entries.push({
            id: `parsed-line-${i}`,
            title: rawTitle,
            startPage: parsedRange.startPage,
            endPage: parsedRange.endPage,
            pageNote: parsedRange.pageNote,
          });
        }
      }
    }
  }

  const cleanedEntries = entries.filter((e) => {
    const t = e.title.replace(/\*\*/g, '').trim();
    return t.length > 0 && t !== '電子書章節目錄';
  });
  const hasRealNonStubEntry = cleanedEntries.some((e) => {
    const t = e.title.replace(/\*\*/g, '').trim();
    return t !== '封面與內容提要';
  });
  if (!hasRealNonStubEntry) return [];

  return cleanedEntries.sort((a, b) => a.startPage - b.startPage);
}

const GENERATED_EBOOK_TOC_HEADING = '## 電子書章節目錄';

export function stripGeneratedEbookTocSection(content: string): string {
  const raw = (content || '').trim();
  if (!raw) return '';
  // Remove any previously generated "## / ### 電子書章節目錄 ... (---)?" block cleanly.
  const pattern =
    /(?:^|\n)#{2,3}\s*電子書章節目錄(?:導覽)?[^\n]*\n+(?:(?:\d+[.)、]\s*|[-*•]\s*).+\n?)*(?:\n*---\s*\n*)?/g;
  return raw
    .replace(pattern, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s*---\s*\n+/, '')
    .trim();
}

export function upsertGeneratedEbookTocSection(
  content: string,
  tocEntries: EbookTocEntry[],
): string {
  const body = stripGeneratedEbookTocSection(content);
  const effectiveEntries = tocEntries.filter((e) => {
    const t = e.title.replace(/\*\*/g, '').trim();
    return e.startPage > 0 && t.length > 0 && t !== '電子書章節目錄';
  });
  if (effectiveEntries.length === 0) return body;

  const lines = effectiveEntries.map((entry, idx) => {
    const cleanTitle = entry.title.replace(/\*\*/g, '').trim();
    const pageLabel = entry.pageNote || String(entry.startPage);
    return `${idx + 1}. **第 ${pageLabel} 頁**：${cleanTitle}`;
  });
  const tocBlock = `${GENERATED_EBOOK_TOC_HEADING}\n\n${lines.join('\n')}`;
  return body ? `${tocBlock}\n\n---\n\n${body}` : tocBlock;
}

export function hasBuiltInStaticToc(
  resource: TeachingResource | null,
): boolean {
  if (!resource) return false;
  return (
    isConstructedResponseBookResource(resource) ||
    isCompetencyAssessmentBookResource(resource) ||
    isMathPictureBookResource(resource) ||
    isFoundationalMathBookResource(resource) ||
    isTake10MathBookResource(resource)
  );
}

export function resolveBookTocMeta(
  resource: TeachingResource | null,
  pdfOutline: PdfOutlineLike[],
): EbookTocBookMeta {
  if (!resource) {
    return {sourceLabel: '目錄', entries: []};
  }

  if (isConstructedResponseBookResource(resource)) {
    return CONSTRUCTED_RESPONSE_BOOK_META;
  }

  if (isCompetencyAssessmentBookResource(resource)) {
    return COMPETENCY_ASSESSMENT_BOOK_META;
  }

  if (isMathPictureBookResource(resource)) {
    return MATH_PICTURE_BOOK_META;
  }

  if (isFoundationalMathBookResource(resource)) {
    return FOUNDATIONAL_MATH_BOOK_META;
  }

  if (isTake10MathBookResource(resource)) {
    return TAKE10_MATH_BOOK_META;
  }

  const parsedFromContent = parseTocEntriesFromContent(resource.content);
  if (parsedFromContent.length > 0) {
    return {
      sourceLabel: '導讀章節目錄',
      entries: parsedFromContent,
    };
  }

  if (pdfOutline.length > 0) {
    const mapped: EbookTocEntry[] = pdfOutline
      .filter((node) => node.pageNumber !== null && node.pageNumber > 0)
      .map((node) => ({
        id: node.id,
        title: node.title,
        startPage: node.pageNumber as number,
        pageNote: String(node.pageNumber),
        level: node.level,
      }));
    if (mapped.length > 0) {
      return {
        sourceLabel: 'PDF 書籤大綱',
        entries: mapped,
      };
    }
  }

  return {sourceLabel: '目錄', entries: []};
}

/**
 * Builds a unified directory / Table of Contents for the resource "說明" modal
 * so every resource consistently displays structured chapters/sections in "說明",
 * leaving full detailed content to the "電子書" / primary resource viewer.
 */
export function buildResourceDirectoryOverview(
  resource: TeachingResource | null,
): EbookTocBookMeta {
  if (!resource) {
    return {sourceLabel: '資源目錄', entries: []};
  }

  const pageMeta = resolveBookTocMeta(resource, []);
  if (pageMeta.entries.length > 0) {
    return pageMeta;
  }

  const rawContent = stripGeneratedEbookTocSection(resource.content || '');
  if (!rawContent) {
    return {
      sourceLabel: '資源導覽',
      entries: [],
    };
  }

  const lines = rawContent.split(/\r?\n/);
  const headingEntries: EbookTocEntry[] = [];
  const chineseSectionEntries: EbookTocEntry[] = [];
  const bulletEntries: EbookTocEntry[] = [];
  let inCodeFence = false;
  let sectionOrder = 0;
  let zhOrder = 0;
  let bulletOrder = 0;

  const isStubHeading = (title: string): boolean => {
    const t = title.trim();
    return !t || t === '電子書章節目錄' || t === '封面與內容提要';
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length >= 3 ? 2 : 1;
      const cleanTitle = headingMatch[2]
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*|__|\*|_|`/g, '')
        .trim();
      if (isStubHeading(cleanTitle)) continue;
      if (level === 1) {
        sectionOrder += 1;
      }
      headingEntries.push({
        id: `dir-h-${i}`,
        order:
          level === 1 ? String(sectionOrder).padStart(2, '0') : undefined,
        title: cleanTitle,
        startPage: 0,
        level,
      });
      continue;
    }

    const zhMatch = trimmed.match(
      /^[（(]?([一二三四五六七八九十]+)[)）]?[、.．]\s*(.{2,42})$/,
    );
    if (zhMatch && !/[。！？]$/.test(trimmed)) {
      const cleanTitle = zhMatch[2]
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*|__|\*|_|`/g, '')
        .trim();
      if (!isStubHeading(cleanTitle)) {
        zhOrder += 1;
        chineseSectionEntries.push({
          id: `dir-zh-${i}`,
          order: String(zhOrder).padStart(2, '0'),
          title: cleanTitle,
          startPage: 0,
          level: 1,
        });
        continue;
      }
    }

    const standaloneBoldMatch = trimmed.match(/^\*\*([^*]{2,36})\*\*$/);
    if (
      standaloneBoldMatch &&
      !/[：:。！？]$/.test(standaloneBoldMatch[1].trim())
    ) {
      const cleanTitle = standaloneBoldMatch[1].trim();
      if (!isStubHeading(cleanTitle)) {
        headingEntries.push({
          id: `dir-bold-${i}`,
          title: cleanTitle,
          startPage: 0,
          level: 2,
        });
        continue;
      }
    }

    const listMatch = trimmed.match(
      /^(?:\d+[.)、]\s*|[-*•]\s+)(?:\*\*([^*\n]+)\*\*|([^：:\n]{2,36}))/,
    );
    if (listMatch) {
      const label = (listMatch[1] || listMatch[2] || '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[`*_]/g, '')
        .replace(/^\d+[.)、]\s*/, '')
        .replace(/[：:]\s*$/, '')
        .trim();
      if (isStubHeading(label)) continue;
      bulletOrder += 1;
      bulletEntries.push({
        id: `dir-b-${i}`,
        order: String(bulletOrder).padStart(2, '0'),
        title: label,
        startPage: 0,
        level: 1,
      });
    }
  }

  if (headingEntries.length >= 2) {
    return {
      sourceLabel: `內容目錄（共 ${headingEntries.length} 節）`,
      entries: headingEntries,
    };
  }

  if (chineseSectionEntries.length >= 2) {
    return {
      sourceLabel: `內容目錄（共 ${chineseSectionEntries.length} 節）`,
      entries: chineseSectionEntries,
    };
  }

  if (bulletEntries.length >= 2) {
    return {
      sourceLabel: `重點目錄（共 ${bulletEntries.length} 項）`,
      entries: bulletEntries,
    };
  }

  if (headingEntries.length === 1) {
    return {
      sourceLabel: '內容目錄（共 1 節）',
      entries: headingEntries,
    };
  }

  return {
    sourceLabel: '資源導覽',
    entries: [],
  };
}

function formatResourceGradeBandShort(
  gradeBand: TeachingResource['gradeBand'],
): string {
  if (gradeBand === '跨年級通用') return '全部年段';
  return gradeBand || '通用';
}

export function findActiveTocEntry(
  entries: EbookTocEntry[],
  pageNumber: number,
  secondPageNumber?: number | null,
): EbookTocEntry | null {
  if (entries.length === 0 || pageNumber <= 0) return null;

  const sorted = [...entries].sort((a, b) => a.startPage - b.startPage);
  const checkPage = (p: number): EbookTocEntry | null => {
    // Prefer exact [startPage, endPage] range match
    for (const entry of sorted) {
      if (
        entry.endPage !== undefined &&
        p >= entry.startPage &&
        p <= entry.endPage
      ) {
        return entry;
      }
    }
    // Otherwise pick the last entry with startPage <= p
    let best: EbookTocEntry | null = null;
    for (const entry of sorted) {
      if (entry.startPage <= p) {
        best = entry;
      } else {
        break;
      }
    }
    return best;
  };

  return (
    checkPage(pageNumber) ||
    (secondPageNumber ? checkPage(secondPageNumber) : null)
  );
}

export function isPdfOrDriveFileUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^data:application\/pdf/i.test(trimmed)) return true;
  if (/\.pdf(?:[?#].*)?$/i.test(trimmed)) return true;
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, base);
    if (/\.pdf$/i.test(parsed.pathname)) return true;
    if (
      parsed.hostname.includes('drive.google.com') ||
      parsed.hostname.includes('drive.usercontent.google.com')
    ) {
      if (parsed.pathname.includes('/folders/')) return false;
      if (/\/file\/d\/[a-zA-Z0-9_-]+/i.test(parsed.pathname)) return true;
      const idParam = parsed.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isEmbeddedReaderDocumentUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (isPdfOrDriveFileUrl(trimmed)) return true;
  if (/\.(epub|md|markdown)(?:[?#].*)?$/i.test(trimmed)) return true;
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, base);
    if (/\.(epub|md|markdown)$/i.test(parsed.pathname)) return true;
    if (
      parsed.hostname.includes('docs.google.com') &&
      /\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/[a-zA-Z0-9_-]+/i.test(
        parsed.pathname,
      )
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isResourceEbookReadable(
  resource?: Pick<
    TeachingResource,
    'resourceType' | 'resourceUrl' | 'content'
  > | null,
): boolean {
  if (!resource) return false;
  const url = (resource.resourceUrl || '').trim();
  const isInteractive =
    url.includes('ximen-scratch.html') || url.includes('class-403.html');
  if (isInteractive) return false;
  if (isEmbeddedReaderDocumentUrl(url)) return true;
  if (Boolean(resource.content && resource.content.trim().length > 0)) {
    return true;
  }
  return resource.resourceType === '電子書' && Boolean(url);
}

export function journalPostToEbookResource(post: JournalPost): TeachingResource {
  const enriched = enrichTeachingResourceMetadata({
    id: post.slug || `post-${post.publishedAt}`,
    title: post.title,
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '研習筆記',
    topicTags: post.category,
    summary: post.summary || '',
    content: post.content || '',
    resourceUrl: post.embedUrl,
    author: post.author,
    publishedAt: post.publishedAt,
    isPublic: post.status === 'Published',
    isPinned: Boolean(post.isFeatured),
  });
  return {
    ...enriched,
    resourceType: '電子書',
  };
}

export function classBoardItemToEbookResource(
  item: {
    id: string;
    category: string;
    title: string;
    date: string;
    summary?: string;
    content?: string;
    fileUrl?: string;
    isPinned?: boolean;
    isPublished?: boolean;
  },
  ownerName = '班級教師',
): TeachingResource {
  return {
    id: `cb-${item.id}`,
    title: item.title,
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '原創自製',
    topicTags: item.category,
    summary: item.summary || '',
    content: item.content || '',
    resourceUrl: item.fileUrl,
    author: ownerName,
    publishedAt: item.date,
    isPublic: Boolean(item.isPublished),
    isPinned: Boolean(item.isPinned),
  };
}

export interface PdfReadMetricEntry {
  pages: number;
  chars: number;
  minutes: number;
  updatedAt?: number;
}

export const PDF_READ_METRICS_UPDATED_EVENT = 'pesmath-pdf-metrics-updated';
const PDF_READ_METRICS_STORAGE_KEY = 'pesmath_pdf_read_metrics_v1';
const PDF_READ_CHARS_PER_MINUTE = 260;

const KNOWN_PDF_METRICS_BY_KEY: Record<string, PdfReadMetricEntry> = {
  'file:constructed-response-math.pdf': {pages: 219, chars: 150600, minutes: 579},
  'drive:1QGX7XWqy3ZmtElQZQ9JCyCl2EYelTufv': {
    pages: 219,
    chars: 150600,
    minutes: 579,
  },
  'id:res-constructed-response-math-ebook': {
    pages: 219,
    chars: 150600,
    minutes: 579,
  },
  'file:steam-education-guide.pdf': {pages: 9, chars: 4226, minutes: 16},
  'drive:1ulefjKBs05u5mIfkzBw0q2HLO4uXyl3M': {
    pages: 9,
    chars: 4226,
    minutes: 16,
  },
  'drive:1SPlRj74Jz5Riji7RHuc8HD9vGCLQoeMy': {
    pages: 9,
    chars: 4226,
    minutes: 16,
  },
  'file:steam-teaching-methods-2026.pdf': {pages: 8, chars: 5281, minutes: 20},
  'id:res-steam-teaching-methods-2026': {pages: 8, chars: 5281, minutes: 20},
  'file:aigc-to-xr-steam-2026.pdf': {pages: 5, chars: 2675, minutes: 10},
  'id:res-aigc-to-xr-steam-2026': {pages: 5, chars: 2675, minutes: 10},
  'file:steam-science-programming-2026.pdf': {
    pages: 7,
    chars: 4573,
    minutes: 18,
  },
  'id:res-steam-science-programming-2026': {pages: 7, chars: 4573, minutes: 18},
  'file:05___________________________________ca456282.pdf': {
    pages: 187,
    chars: 128000,
    minutes: 492,
  },
  'id:res-competency-assessment-examples-ebook': {
    pages: 187,
    chars: 128000,
    minutes: 492,
  },
  'file:math-picture-book-2020.pdf': {
    pages: 261,
    chars: 185000,
    minutes: 620,
  },
  'id:res-math-picture-book-2020-ebook': {
    pages: 261,
    chars: 185000,
    minutes: 620,
  },
  'file:02___________________e2336a77.pdf': {
    pages: 170,
    chars: 101654,
    minutes: 391,
  },
  'id:res-foundational-math-2019-ebook': {
    pages: 170,
    chars: 101654,
    minutes: 391,
  },
  'file:01___________________af36b5ba.pdf': {
    pages: 190,
    chars: 109501,
    minutes: 421,
  },
  'id:res-take10-math-2018-ebook': {
    pages: 190,
    chars: 109501,
    minutes: 421,
  },
  'file:ntue-lecture-1131128.pdf': {pages: 18, chars: 2595, minutes: 36},
  'drive:12so5bcWti0VuhWyN44c9x2jW6CtvJAlu': {
    pages: 18,
    chars: 2595,
    minutes: 36,
  },
  'id:res-ntue-lecture-1131128': {pages: 18, chars: 2595, minutes: 36},
  'file:_________4__6772eea7.pdf': {pages: 8, chars: 0, minutes: 16},
  'id:res-steam-math-ebook': {pages: 8, chars: 0, minutes: 16},
  'file:resource_1798866229957______scratch____________________2eaad4ba.pdf': {
    pages: 10,
    chars: 4200,
    minutes: 12,
  },
  'id:res-ximen-scratch-lecture-115': {
    pages: 10,
    chars: 4200,
    minutes: 12,
  },
};

function extractDriveIdForMetrics(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  const pathMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (pathMatch?.[1]) return pathMatch[1];
  try {
    const base =
      typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    const parsed = new URL(trimmed, base);
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) return idParam;
  } catch {
    // ignore malformed url
  }
  return null;
}

function extractResourcePdfMetricKeys(
  resource?: Pick<TeachingResource, 'id' | 'resourceUrl'> | null,
): string[] {
  if (!resource) return [];
  const keys: string[] = [];
  if (resource.id) {
    keys.push(`id:${resource.id.trim()}`);
  }
  const rawUrl = (resource.resourceUrl || '').trim();
  if (rawUrl) {
    const driveId = extractDriveIdForMetrics(rawUrl);
    if (driveId) {
      keys.push(`drive:${driveId}`);
    }
    const cleanPath = rawUrl.split('#')[0].split('?')[0];
    const lastSeg = cleanPath.split('/').pop();
    if (lastSeg && /\.pdf$/i.test(lastSeg)) {
      keys.push(`file:${decodeURIComponent(lastSeg).toLowerCase()}`);
    }
    keys.push(`url:${cleanPath}`);
  }
  return keys;
}

function normalizeTitleForMetricLookup(title?: string): string {
  return (title || '').replace(/[\s：:｜|（）()「」『』、，,。·\-—]/g, '');
}

function matchKnownPdfMetrics(
  resource?: Pick<TeachingResource, 'id' | 'title' | 'resourceUrl'> | null,
): PdfReadMetricEntry | null {
  if (!resource) return null;
  const keys = extractResourcePdfMetricKeys(resource);
  for (const key of keys) {
    if (KNOWN_PDF_METRICS_BY_KEY[key]) {
      return KNOWN_PDF_METRICS_BY_KEY[key];
    }
  }
  const normTitle = normalizeTitleForMetricLookup(resource.title);
  if (normTitle.includes('建構反應題融入數學領域素養教學活動設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-constructed-response-math-ebook'];
  }
  if (normTitle.includes('數學領域素養導向評量示例彙編')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-competency-assessment-examples-ebook'];
  }
  if (normTitle.includes('數學繪本素養導向教學活動設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-math-picture-book-2020-ebook'];
  }
  if (normTitle.includes('奠基活動融入數學領域素養教學活動設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-foundational-math-2019-ebook'];
  }
  if (normTitle.includes('身體活動融入數學領域教學活動設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-take10-math-2018-ebook'];
  }
  if (normTitle.includes('國小高年級數學探究教學實作設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-ntue-lecture-1131128'];
  }
  if (normTitle.includes('STEAM教學方法從真實問題到跨域課程設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-steam-teaching-methods-2026'];
  }
  if (normTitle.includes('從AIGC到XR的STEAM教案')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-aigc-to-xr-steam-2026'];
  }
  if (normTitle.includes('STEAM科學實驗與程式設計')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-steam-science-programming-2026'];
  }
  if (normTitle.includes('跨域玩數學')) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-steam-math-ebook'];
  }
  if (normTitle.includes('打破學科界線')) {
    return KNOWN_PDF_METRICS_BY_KEY['file:steam-education-guide.pdf'];
  }
  if (
    normTitle.includes('百年西門') &&
    (normTitle.includes('校訂') || normTitle.includes('課程成果')) &&
    !normTitle.includes('互動學習網')
  ) {
    return KNOWN_PDF_METRICS_BY_KEY['id:res-ximen-scratch-lecture-115'];
  }
  return null;
}

function readObservedPdfMetricsMap(): Record<string, PdfReadMetricEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PDF_READ_METRICS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PdfReadMetricEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function recordObservedPdfMetrics(
  resource: Pick<TeachingResource, 'id' | 'title' | 'resourceUrl'> | null | undefined,
  numPages: number,
  estimatedTotalChars: number,
): void {
  if (typeof window === 'undefined' || !resource || numPages <= 0) return;
  const keys = extractResourcePdfMetricKeys(resource);
  if (keys.length === 0) return;

  const cleanChars = Math.max(0, Math.round(estimatedTotalChars));
  const textMins =
    cleanChars >= 120
      ? Math.max(1, Math.round(cleanChars / PDF_READ_CHARS_PER_MINUTE))
      : 0;
  const isSlideOrScannedPdf = cleanChars < numPages * 120;
  const minutes = isSlideOrScannedPdf
    ? Math.max(textMins, numPages * 2)
    : Math.max(1, textMins);

  try {
    const existing = readObservedPdfMetricsMap();
    const entry: PdfReadMetricEntry = {
      pages: numPages,
      chars: cleanChars,
      minutes,
      updatedAt: Date.now(),
    };
    let changed = false;
    for (const key of keys) {
      const prev = existing[key];
      if (!prev || prev.pages !== entry.pages || prev.minutes !== entry.minutes) {
        existing[key] = entry;
        changed = true;
      }
    }
    if (!changed) return;
    window.localStorage.setItem(
      PDF_READ_METRICS_STORAGE_KEY,
      JSON.stringify(existing),
    );
    window.dispatchEvent(new CustomEvent(PDF_READ_METRICS_UPDATED_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

function formatReadMinutesText(mins: number): string {
  if (mins >= 90) {
    return `約 ${Math.round(mins / 60)} 小時閱讀`;
  }
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const remainder = mins % 60;
    return remainder === 0
      ? `約 ${hours} 小時閱讀`
      : `${hours} 小時 ${remainder} 分閱讀`;
  }
  return `${mins} 分鐘閱讀`;
}

export function estimateResourceReadMinutes(
  resource?: Partial<
    Pick<
      TeachingResource,
      'id' | 'title' | 'summary' | 'content' | 'resourceUrl' | 'resourceType'
    >
  > | null,
): number | null {
  if (!resource) return null;

  const known = matchKnownPdfMetrics(resource as TeachingResource);
  if (known) return known.minutes;

  const observedMap = readObservedPdfMetricsMap();
  for (const key of extractResourcePdfMetricKeys(resource as TeachingResource)) {
    const observed = observedMap[key];
    if (observed && observed.minutes > 0) {
      return observed.minutes;
    }
  }

  const contentText = (resource.content || '').trim();
  const contentChars = contentText.replace(/\s+/g, '').length;
  const url = (resource.resourceUrl || '').trim();
  const isPdfDoc = isPdfOrDriveFileUrl(url);

  if (isPdfDoc) {
    const tocMeta = resolveBookTocMeta(resource as TeachingResource, []);
    const maxTocPage = tocMeta.entries.reduce(
      (max, entry) => Math.max(max, entry.endPage ?? entry.startPage ?? 0),
      0,
    );
    const textMins =
      contentChars > 0 ? estimateReadMinutes(contentText) : 0;
    if (maxTocPage >= 2) {
      return Math.max(textMins, Math.round(maxTocPage * 2));
    }
    if (contentChars >= 450) {
      return textMins;
    }
    return null;
  }

  const isToolOrSiteLink =
    resource.resourceType === '數位互動工具' ||
    resource.resourceType === '公開好站精選' ||
    url.includes('ximen-scratch.html') ||
    url.includes('class-403.html');

  if (isToolOrSiteLink && contentChars < 450) {
    return null;
  }

  const combinedText = (
    resource.content ||
    resource.summary ||
    resource.title ||
    ''
  ).trim();
  if (!combinedText) return null;
  return estimateReadMinutes(combinedText);
}

export function formatResourceReadTimeLabel(
  resource?: Partial<
    Pick<
      TeachingResource,
      'id' | 'title' | 'summary' | 'content' | 'resourceUrl' | 'resourceType'
    >
  > | null,
): string | null {
  const mins = estimateResourceReadMinutes(resource);
  if (mins === null) return null;
  return formatReadMinutesText(mins);
}

export function formatPostReadTimeLabel(
  post?: JournalPost | null,
): string {
  if (!post) return '1 分鐘閱讀';
  if (post.embedUrl && isPdfOrDriveFileUrl(post.embedUrl)) {
    const asResource = journalPostToEbookResource(post);
    const known = matchKnownPdfMetrics(asResource);
    if (known) {
      return formatReadMinutesText(known.minutes);
    }
    const observedMap = readObservedPdfMetricsMap();
    for (const key of extractResourcePdfMetricKeys(asResource)) {
      const observed = observedMap[key];
      if (observed && observed.minutes > 0) {
        return formatReadMinutesText(observed.minutes);
      }
    }
  }
  const text = (post.content || post.summary || post.title || '').trim();
  return formatReadMinutesText(estimateReadMinutes(text));
}
