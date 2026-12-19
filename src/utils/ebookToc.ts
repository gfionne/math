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

  return entries.sort((a, b) => a.startPage - b.startPage);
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

  const rawContent = (resource.content || '').trim();
  if (!rawContent) {
    return {
      sourceLabel: '資源導覽',
      entries: [],
    };
  }

  const lines = rawContent.split(/\r?\n/);
  const headingEntries: EbookTocEntry[] = [];
  const bulletEntries: EbookTocEntry[] = [];
  let inCodeFence = false;
  let sectionOrder = 0;
  let bulletOrder = 0;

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
      if (!cleanTitle) continue;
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
      if (!label) continue;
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

  if (bulletEntries.length >= 2) {
    return {
      sourceLabel: `重點目錄（共 ${bulletEntries.length} 項）`,
      entries: bulletEntries,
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
  return {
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
  'file:_________4__6772eea7.pdf': {pages: 8, chars: 0, minutes: 16},
  'id:res-steam-math-ebook': {pages: 8, chars: 0, minutes: 16},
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
