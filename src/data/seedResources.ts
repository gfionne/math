import {
  ResourceGradeBand,
  ResourceSourceOrigin,
  ResourceType,
  TeachingResource,
} from '../types/journal';
import {
  CONSTRUCTED_RESPONSE_CANONICAL_CONTENT,
  CONSTRUCTED_RESPONSE_CANONICAL_SUMMARY,
  CONSTRUCTED_RESPONSE_CANONICAL_TAGS,
} from '../utils/ebookToc';

export const RESOURCE_GRADE_BANDS: ResourceGradeBand[] = [
  '低年級 (1-2)',
  '中年級 (3-4)',
  '高年級 (5-6)',
  '跨年級通用',
];

export function formatResourceGradeBand(
  gradeBand: ResourceGradeBand | '全部年段',
): string {
  if (gradeBand === '跨年級通用') return '全部年段';
  return gradeBand;
}

export const RESOURCE_TYPES: ResourceType[] = [
  '自製教案 / 學習單',
  '數位互動工具',
  '電子書',
  '研習心得筆記',
  '公開好站精選',
];

export const RESOURCE_SOURCE_ORIGINS: ResourceSourceOrigin[] = [
  '原創自製',
  '研習筆記',
  '公開精選',
];

export const SUGGESTED_TOPIC_TAGS = [
  '探究教學篇',
  '形成性評量篇',
  '建構反應題',
  '分數與小數',
  '比率與百分率',
  '幾何與空間',
  '因數與倍數',
  '時間與測量',
  '數學桌遊',
  '數位工具',
  'AI 融入教學',
  '素養導向',
  '差異化學習',
  '跨領域 STEAM',
];

export const SEED_TEACHING_RESOURCES: TeachingResource[] = [
  {
    id: 'res-ximen-scratch-tool',
    title: '百年西門 Scratch 舞台秀跨領域互動學習網',
    gradeBand: '中年級 (3-4)',
    resourceType: '數位互動工具',
    sourceOrigin: '原創自製',
    topicTags: '座標概念, Scratch, 跨領域 STEAM, 數位工具',
    summary:
      '結合街區平面座標與角色移動積木的課堂互動平台，含標準圖庫素材匯出、分組命名檢核與教師拖曳示範模式。',
    content: `## 教學應用說明

本工具原本為四年級跨領域資訊與數學「位置與座標」延伸實作設計，適合教師在課堂投影示範，或讓學生分組操作。

### 課堂引導建議
1. 先從「互動商圈地圖」觀察不同地標的 \`(x, y)\` 座標象限位置，建立正向與負向移動的空間直覺。
2. 利用「專案圖庫中心」匯出符合 Scratch 畫布比例的圖片素材，減少學生美編搜尋時間。
3. 最後搭配「命名規範與檢核」培養檔案管理與任務自我檢核習慣。`,
    resourceUrl: './ximen-scratch.html',
    author: '黃佩詩 老師 (PesMath)',
    publishedAt: '2026-11-19',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-steam-math-ebook',
    title: '跨域玩數學：AI 賦能與 STEAM 新視界（數位電子書）',
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '原創自製',
    topicTags: '跨領域 STEAM, AI 融入教學, 素養導向',
    summary:
      '收錄四年級除法情境教案、自然演化數學、黃金比例與名畫密碼學等跨領域探索內容，支援站內單頁與雙頁跨頁閱讀。',
    content: `## 電子書導讀建議

本電子書適合教師於領域共備或高年級專題探索課程直接內嵌投影導讀：
1. **第 1–3 頁**：從生活情境出發，拆解「皮克敏探索隊物資分配」的除法任務設計。
2. **第 4–5 頁**：引導學生觀察自然界中的質數週期與生命縮放規律。
3. **第 6–8 頁**：結合文藝復興透視法與幻方密碼，體驗數學與藝術的跨界連結。`,
    resourceUrl: './assets/aistudio/_________4__6772eea7.pdf',
    author: '黃佩詩 老師 (PesMath)',
    publishedAt: '2026-11-24',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-constructed-response-math-ebook',
    title: '建構反應題融入數學領域素養教學活動設計（電子書）',
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '公開精選',
    topicTags: CONSTRUCTED_RESPONSE_CANONICAL_TAGS,
    summary: CONSTRUCTED_RESPONSE_CANONICAL_SUMMARY,
    content: CONSTRUCTED_RESPONSE_CANONICAL_CONTENT,
    resourceUrl: './assets/ebooks/constructed-response-math.pdf',
    author: '臺北市國民教育輔導團國小數學領域輔導小組',
    publishedAt: '2026-11-26',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-fraction-division-worksheet',
    title: '高年級「異分母分數與分數除法」視覺化圖解任務學習單',
    gradeBand: '高年級 (5-6)',
    resourceType: '自製教案 / 學習單',
    sourceOrigin: '原創自製',
    topicTags: '分數與小數, 視覺表徵, 差異化學習, 學習單',
    summary:
      '從「單位分數的個數」與線段圖切割出發，拆解高年級學生最容易混淆的通分與顛倒相乘迷思概念，附三段式提問鷹架。',
    content: `## 設計理念

學生在計算「除以一個分數等於乘以它的倒數」時，往往只背誦口訣而無法解釋為什麼商會變大。本學習單透過「分裝情境」與「單位分數轉換」，讓學生用畫圖方式說出算式背後的意義。

### 課室實施三步驟
* **步驟一（具體分裝）**：先用 \`2 ÷ 1/2\` 與 \`3 ÷ 3/4\` 畫出線段圖，確認「包含除」的意義。
* **步驟二（對齊單位）**：引導學生將被除數與除數通分至相同分母，觀察「同分母後只需比較分子」的規律。
* **步驟三（雙向檢核）**：鼓勵學生口語發表圖解策略，再對照標準算式步驟。`,
    resourceUrl: '',
    author: 'PesMath 數學領域社群',
    publishedAt: '2026-09-18',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-ai-prompt-workshop-note',
    title: '研習筆記：運用生成式 AI 設計國小數學素養題組與誘答選項',
    gradeBand: '跨年級通用',
    resourceType: '研習心得筆記',
    sourceOrigin: '研習筆記',
    topicTags: 'AI 融入教學, 素養導向, 命題診斷',
    summary:
      '整理市級數學領域研習實作重點：如何透過「迷思概念角色設定」與「條件限制提示詞」，產出貼近國小生活情境的多層次試題。',
    content: `## 研習核心收穫

在設計評量或課堂暖身題時，AI 最大的價值不只是快速出題，而是協助教師系統化檢查「錯誤選項是否對應到真實的學生迷思」。

### 實務提示詞結構（可直接複製微調）
1. **年級與單元**：明確指定適用年段（例如：國小四年級下學期「周長與面積」）。
2. **生活情境限制**：要求使用校園或日常購物情境，避免超出該年段字彙量。
3. **誘答選項規範**：請為每個錯誤選項標註其對應的常見迷思（如「周長與面積公式混淆」、「忘記單位換算」）。

### 教師人工審題檢核點
* 數字設計是否刻意出現「整除假象」或過度繁瑣的小數運算。
* 圖形輔助標註是否精準無歧義（幾何圖形建議由教師用 GeoGebra 自行截圖補上）。`,
    resourceUrl: '',
    author: '黃佩詩 老師',
    publishedAt: '2026-08-25',
    isPublic: true,
    isPinned: false,
  },
  {
    id: 'res-steam-teaching-methods-2026',
    title: 'STEAM教學方法：從真實問題到跨域課程設計',
    gradeBand: '跨年級通用',
    resourceType: '研習心得筆記',
    sourceOrigin: '研習筆記',
    topicTags: '跨領域 STEAM, 素養導向, 工程設計, 問題與專題導向',
    summary:
      '整理自115/09/06臺北市STEAM課程地圖與種子教師培訓（國立屏東大學古芷蓉博士主講），涵蓋杜威《經驗與教育》三層檢視、十二年國教總綱彈性課程與臺北市STEAM學校認證指標、沙拉／燉菜／蛋糕三層統整光譜、S-T-E-A-M五大學科角色分工、Inquiry／PBL／PjBL／EDP四大教學途徑比較，並以「一張A4紙手機支架」8項限制條件與五問反思反推可落地的跨域課程設計三原則。',
    content: `## 研習整理說明

本資源整理自 **115/09/06 臺北市 STEAM 課程地圖與種子教師培訓實施計畫**（主講：國立屏東大學大武山學院／STEM 教育中心執行長 **古芷蓉 博士**），從教學現場最常見的迷思出發，協助教師釐清「有動手做」與「真正的素養導向 STEAM 課程」之間的關鍵差異。

### 電子書章節目錄導覽

1. **第 2 頁**：導論：培訓目標、杜威有效經驗檢視與臺北市 STEAM 認證規範
2. **第 3 頁**：跨領域深度光譜：多學科（沙拉）、科際（燉菜）與超學科（蛋糕）整合
3. **第 4 頁**：S-T-E-A-M 五大學科課程定位與 MagSafe 設計思考案例
4. **第 5 頁**：四大常用教學途徑對照：Inquiry、PBL、PjBL 與 EDP（附校園降溫 A/B 情境比較）
5. **第 6 頁**：課堂實作案例與「一張 A4 紙手機支架」8 項限制條件及五問反思
6. **第 7 頁**：STEAM 課程設計黃金三原則、跨學習階段深度調整與多元歷程評量
7. **第 8 頁**：結語金句（素養教育與 STEAM 的關係）、五點自我檢核與 ERIC 延伸閱讀`,
    resourceUrl: './assets/ebooks/steam-teaching-methods-2026.pdf',
    coverImageUrl: './assets/ebooks/steam-teaching-methods-2026-cover.png',
    author: 'pes huang',
    publishedAt: '2026-09-06',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-aigc-to-xr-steam-2026',
    title: '點亮課堂的跨域魔法：從 AIGC 到 XR 的 STEAM 教案',
    gradeBand: '跨年級通用',
    resourceType: '研習心得筆記',
    sourceOrigin: '研習筆記',
    topicTags: '跨領域 STEAM, AI 融入教學, 素養導向, 數位工具',
    summary:
      '整理自115/09/06臺北市STEAM教師團專題講座（國立臺北科技大學互動設計系/所曹篠玥教授主講），涵蓋LED多屏展演與白天戶外白底黑圖高對比設計、新莊保元宮VR《碳火之溪》性別包容與屏東五溝水客家聚落數位還原（米蘭MEET展演）、ChatGPT×Leonardo.ai×Meshy AI（Full body／White background／T-pose）2D轉3D工作流、AI零件協作與商用配樂授權界線、北科大×NVIDIA Omniverse與Audio2Face技術、鼠夾車實作誤差驗證、課堂AI討論歷程紀錄與Local AI資安治理，並附工作坊「作品二」實作規範。',
    content: `## 研習整理說明

本資源整理自 **115/09/06 臺北市 STEAM 教師團專題講座**（主講：國立臺北科技大學互動設計系/所專任教授、廣達文教基金會董事、巨弘電子獨立董事 **曹篠玥 教授**），聚焦如何融合美感、科技、性別包容與元宇宙體驗，將生成式 AI 與 XR 技術轉化為課堂可落地的跨域創客教案。

### 電子書章節目錄導覽

1. **第 2 頁**：文化轉譯與多媒體／VR 科技之在地應用
2. **第 3 頁**：AIGC 角色與 3D 建模工作流、智財權暨 XR 中心技術
3. **第 4 頁**：STEAM Maker 實務演進與課堂 AI 資安管理
4. **第 5 頁**：課程革新方向、工作坊作業規範與講者資訊`,
    resourceUrl: './assets/ebooks/aigc-to-xr-steam-2026.pdf',
    coverImageUrl: './assets/ebooks/aigc-to-xr-steam-2026-cover.png',
    author: 'pes huang',
    publishedAt: '2026-09-06',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-steam-science-programming-2026',
    title: 'STEAM 科學實驗與程式設計：從實驗誤差到 WebEJS 模擬',
    gradeBand: '跨年級通用',
    resourceType: '研習心得筆記',
    sourceOrigin: '研習筆記',
    topicTags: '跨領域 STEAM, 數位工具, 探究教學篇, 素養導向',
    summary:
      '整理自2026/09/16中山女高 STEAM Lab 專題研習（黃福坤教授主講），涵蓋可證偽科學本質、理論/實驗/計算物理、近端遠端實驗四象限、誤差精密度與常態分佈、二進位猜數與室溫25°C吸管排笛聲學、尺度物理與行車煞車平方比、Phyphox 手機感測器量測、WebEJS 互動模擬程式架構與 PlanetMotion 誤差警示，以及化繁為簡的教學反思。',
    content: `## 研習整理說明

本資源整理自 **2026/09/16 中山女高 莊敬樓 3 樓 STEAM Lab 跨學段共備研習**（主講：**黃福坤 教授 Fu-Kwun Hwang**），從科學可證偽本質與實驗誤差處理出發，串聯二進位猜數、吸管排笛、生活尺度物理與 Phyphox 手機量測，並實作無須安裝的 WebEJS 互動物理模擬。

### 電子書章節目錄導覽

1. **第 2 頁**：科學本質、科學革命與實驗模擬四象限
2. **第 3 頁**：科學實驗控制變因、精密度與數據常態分析
3. **第 4 頁**：跨領域課堂破冰：二進位猜數、吸管排笛與光學錯覺
4. **第 5 頁**：物理知識四分法、尺度概念與手機感測器實測
5. **第 6 頁**：WebEJS 互動模擬程式設計架構與誤差警示
6. **第 7 頁**：科展評審視角、化繁為簡教學法與反思結語`,
    resourceUrl: './assets/ebooks/steam-science-programming-2026.pdf',
    coverImageUrl: './assets/ebooks/steam-science-programming-2026-cover.png',
    author: 'pes huang',
    publishedAt: '2026-09-16',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-geogebra-elementary-collection',
    title: 'GeoGebra 國小數學幾何與分數動態操作精選集',
    gradeBand: '跨年級通用',
    resourceType: '公開好站精選',
    sourceOrigin: '公開精選',
    topicTags: '幾何與空間, 分數與小數, 數位工具',
    summary:
      '精選免登入即可於平板或大屏直接拖曳操作的公開 GeoGebra 數學模組，涵蓋角度量測、三角形內角和剪拼、分數牆與立體展開圖。',
    content: `## 課堂大屏與平板使用建議

GeoGebra 網頁版支援觸控拖曳，非常適合教師在課堂上先請學生猜測結果，再拖曳滑桿驗證：
* **量角器與角度估測**：可隱藏刻度先讓學生估測銳角／鈍角，再開啟量角器檢核。
* **正方體 11 種展開圖**：支援 3D 摺疊動畫，解決部分學生無法在腦中翻轉平面的困難。`,
    resourceUrl: 'https://www.geogebra.org/m/h4k4w7z9',
    author: '公開資源策展',
    publishedAt: '2026-05-12',
    isPublic: true,
    isPinned: false,
  },
  {
    id: 'res-low-grade-clock-boardgame',
    title: '低年級「幾點幾分大富翁」桌遊卡與時間線操作教案',
    gradeBand: '低年級 (1-2)',
    resourceType: '自製教案 / 學習單',
    sourceOrigin: '原創自製',
    topicTags: '時間與測量, 數學桌遊, 差異化學習',
    summary:
      '針對一、二年級學生常在鐘面「接近整點時誤讀時針」設計的配對桌遊，搭配可撕式時間線卡條練習經過時間計算。',
    content: `## 常見迷思對策

例如「7 時 55 分」，低年級學生常因為時針已經非常靠近 8，而誤讀為「8 時 55 分」。透過先撥「7 時 00 分」再一格一格轉動分針觀察時針微幅移動，配合桌遊搶答卡片，能有效建立聯動概念。`,
    resourceUrl: '',
    author: '低年級共備小組',
    publishedAt: '2025-11-04',
    isPublic: true,
    isPinned: false,
  },
  {
    id: 'res-junyi-elementary-diagnostics',
    title: '均一教育平台・國小數學分年級補救與預習單元索引',
    gradeBand: '跨年級通用',
    resourceType: '公開好站精選',
    sourceOrigin: '公開精選',
    topicTags: '差異化學習, 數位工具, 素養導向',
    summary:
      '彙整公開免費影片與基礎練習題庫入口，適合教師派發課後自主複習或針對落後單元進行一對一補救練習。',
    resourceUrl: 'https://www.junyiacademy.org/course-compare/math-elem',
    author: '公開資源策展',
    publishedAt: '2025-09-01',
    isPublic: true,
    isPinned: false,
  },
];
