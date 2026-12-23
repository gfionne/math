import {
  ResourceGradeBand,
  ResourceSourceOrigin,
  ResourceType,
  TeachingResource,
} from '../types/journal';
import {
  COMPETENCY_ASSESSMENT_CANONICAL_CONTENT,
  COMPETENCY_ASSESSMENT_CANONICAL_SUMMARY,
  COMPETENCY_ASSESSMENT_CANONICAL_TAGS,
  CONSTRUCTED_RESPONSE_CANONICAL_CONTENT,
  CONSTRUCTED_RESPONSE_CANONICAL_SUMMARY,
  CONSTRUCTED_RESPONSE_CANONICAL_TAGS,
  FOUNDATIONAL_MATH_CANONICAL_CONTENT,
  FOUNDATIONAL_MATH_CANONICAL_SUMMARY,
  FOUNDATIONAL_MATH_CANONICAL_TAGS,
  MATH_PICTURE_BOOK_CANONICAL_CONTENT,
  MATH_PICTURE_BOOK_CANONICAL_SUMMARY,
  MATH_PICTURE_BOOK_CANONICAL_TAGS,
  TAKE10_MATH_CANONICAL_CONTENT,
  TAKE10_MATH_CANONICAL_SUMMARY,
  TAKE10_MATH_CANONICAL_TAGS,
} from '../utils/ebookToc';
import googleAiWorkshopCoverImg from '../assets/images/google_ai_workshop_cover_1797253188607.jpg';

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
  '專題講座',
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
    id: 'res-competency-assessment-examples-ebook',
    title: '數學領域素養導向評量示例彙編（電子書）',
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '公開精選',
    topicTags: COMPETENCY_ASSESSMENT_CANONICAL_TAGS,
    summary: COMPETENCY_ASSESSMENT_CANONICAL_SUMMARY,
    content: COMPETENCY_ASSESSMENT_CANONICAL_CONTENT,
    resourceUrl: './assets/aistudio/05___________________________________ca456282.pdf',
    coverImageUrl: './assets/ebooks/competency-assessment-2021-cover.png',
    author: '臺北市國民教育輔導團國小數學領域輔導小組',
    publishedAt: '2026-12-18',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-math-picture-book-2020-ebook',
    title: '數學繪本素養導向教學活動設計（電子書）',
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '公開精選',
    topicTags: MATH_PICTURE_BOOK_CANONICAL_TAGS,
    summary: MATH_PICTURE_BOOK_CANONICAL_SUMMARY,
    content: MATH_PICTURE_BOOK_CANONICAL_CONTENT,
    resourceUrl:
      'https://drive.google.com/file/d/1Aq1-Cr0Dj9fpXpAvyDJaKQiJoLgitgoF/view?usp=drive_link',
    coverImageUrl: './assets/ebooks/math-picture-book-2020-cover.png',
    author: '臺北市國民教育輔導團國小數學領域輔導小組',
    publishedAt: '2026-12-18',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-foundational-math-2019-ebook',
    title: '奠基活動融入數學領域素養教學活動設計（電子書）',
    gradeBand: '跨年級通用',
    resourceType: '電子書',
    sourceOrigin: '公開精選',
    topicTags: FOUNDATIONAL_MATH_CANONICAL_TAGS,
    summary: FOUNDATIONAL_MATH_CANONICAL_SUMMARY,
    content: FOUNDATIONAL_MATH_CANONICAL_CONTENT,
    resourceUrl: './assets/aistudio/02___________________e2336a77.pdf',
    coverImageUrl: './assets/ebooks/foundational-math-2019-cover.png',
    author: '臺北市國民教育輔導團國小數學領域輔導小組',
    publishedAt: '2026-12-18',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-take10-math-2018-ebook',
    title: '身體活動融入數學領域教學活動設計（電子書）',
    gradeBand: '中年級 (3-4)',
    resourceType: '電子書',
    sourceOrigin: '公開精選',
    topicTags: TAKE10_MATH_CANONICAL_TAGS,
    summary: TAKE10_MATH_CANONICAL_SUMMARY,
    content: TAKE10_MATH_CANONICAL_CONTENT,
    resourceUrl: './assets/aistudio/01___________________af36b5ba.pdf',
    coverImageUrl: './assets/ebooks/take10-math-2018-cover.png',
    author: '臺北市國民教育輔導團國小數學領域輔導小組',
    publishedAt: '2026-12-18',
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
    id: 'res-1151019-pes-open-class',
    title: '1151019_pes公開授課',
    gradeBand: '中年級 (3-4)',
    resourceType: '自製教案 / 學習單',
    sourceOrigin: '原創自製',
    topicTags:
      '公開授課, 數位學習, 四學模式, 因材網, e度學習夥伴, 除法, 自創教案',
    summary:
      '115學年度pes校內公開授課（南一版四年級數學第四單元除法），結合「皮克敏探索隊：PES-403 星球物資大分配」情境任務，使用因材網與 e 度學科領域學習夥伴導入四學模式教學，完整收錄自學影片題目、任務三／四教案流程與組間互評表。',
    content: `## 課程基本資料與情境設計

本教案為 **115 學年度 PES 校內公開授課**（南一版四年級數學第四單元「除法」），運用 **因材網** 與 **e 度學科領域學習夥伴**，導入「學生自學、組內共學、組間互學、教師導學」四學模式進行課室實踐。

> **情境設計｜皮克敏探索隊：PES-403 星球物資大分配**：叮噹隊長與救援隊降落未知星球 PES-403，必須指揮不同種類的皮克敏（紅、黃、藍、岩石皮克敏等）搬運寶物、分配能量花蜜，並修復飛船！

---

## 一、學生自學（課前任務）

課前登入「因材網」學習平台，完成老師指派之兩項前導任務：

### （一）任務一與任務二：前測診斷暨數位影片學習
1. **任務一**：完成課前診斷測驗。
2. **任務二**：觀看臺北酷課雲教學影片「四位數除以一位數的除法」（YouTube 約 5 分鐘）：[開啟教學影片（youtu.be/oQMfVkB4GcE）](https://www.youtube.com/watch?v=oQMfVkB4GcE)
3. 完成影片中檢核點的答案。

### （二）影片隨堂練習題組
* **a.** 要把 \`5314\` 個橡皮擦平分成 \`5\` 盒，每盒可以分到幾個橡皮擦呢？
* **b.** 每 \`7\` 支鉛筆要裝一盒，\`5347\` 支鉛筆最多可以裝滿幾盒呢？
* **c.** 除了鉛筆之外，志工叔叔決定捐出 \`4593\` 元購買每支 \`8\` 元的口紅膠，請問最多可以買幾支口紅膠？

---

## 二、課中教學活動：任務三（整除之四位數除以一位數）

### （一）組內共學｜討論直式算則與驗算
1. 登錄因材網進行 **任務三**，討論「四位數除以一位數（商為四位數且無餘數）」的直式計算步驟與意義。
2. 先寫出「橫式」，再用「除法直式」計算答案，並進行「驗算」（除法直式書寫於定位板白板，橫式與驗算書寫在空白白板）。

> **任務三題目**：爸爸買了一臺 \`9642\` 元的空氣清淨機，用信用卡消費，平分成 \`6\` 期繳款，每期要繳幾元？

### （二）組間互學｜拍照上傳與發表質疑
* 各組將討論結果拍照上傳，針對他組答案進行討論、質疑與互評（由教師指定其中一組學生進行公開發表）。

### （三）教師導學｜核心概念與整除驗算歸納
針對任務三（商為四位數，且無餘數）進行概念統整：
* **a.** 用除法直式計算（聚焦被除數、除數、商與位值概念的計算）。
* **b.** 瞭解「幾千」、「幾百」、「幾十」、「幾個一」的分層運算意義。
* **c.** 整除驗算方法：\`除數 × 商 ＝ 被除數\` 或 \`商 × 除數 ＝ 被除數\`。

---

## 三、課中進階任務：任務四（跨位值換算與有餘數除法）

> **教師命題（因材網～任務四）**：環保球衣是以寶特瓶材質做成的球衣，每 \`8\` 個可製作 \`1\` 件上衣，\`4809\` 個寶特瓶共可製作幾件上衣？還剩下幾個？

### （一）組內共學｜提示鷹架與 AI 學習夥伴協作
1. 請各組依據下列提示，討論算式列式及計算歷程：
   * **提示一**：\`4809\` 有幾個千？幾個百？幾個十？幾個一？
   * **提示二**：幾個千有辦法分裝嗎？接下來該怎麼辦？
2. 各組使用 **「e 度學科領域學習夥伴」** 進行討論與思辨。
3. 將列式（橫式）、除法直式計算與驗算方式書寫於附件白板，並拍照上傳至因材網任務四（除法直式書寫於定位板白板，橫式與驗算書寫在空白白板）。

### （二）教師導學｜跨位值換算與餘數驗算
* **a.** 當「幾個千」無法分裝時，要換成位值較低的「幾個百」再進行分裝。
* **b.** 利用有餘數除法的驗算規則，檢核計算結果是否正確。

---

## 四、組間互評規範與全課總結

### （一）組間互學｜任務四白板互評表
小組將任務四完成的白板計算結果交給下一組別進行互評，並依下列四項指標評分（滿分 10 分），最後由各組指派一名代表針對受評組別提出說明、建議、修正或讚美：

1. **除法橫式**（\`1\` 分）：□ 正確　□ 錯誤
2. **直式書寫有對齊定位板位值**（\`2\` 分）：□ 正確　□ 錯誤
3. **無法平分或分裝時，會換成位值低的進行運算**（\`4\` 分）：□ 正確　□ 錯誤
4. **驗算完整**（\`3\` 分）：□ 正確　□ 錯誤
5. **互評總分記錄**：\`(　　) 分\`

### （二）教師導學｜全課學習目標總結
1. 教師針對本單元學習目標進行總結：
   * **a.** 被除數是四位數時，可以分成幾個千、幾個百、幾個十、幾個一，分別進行除法運算。
   * **b.** 當被除數無法透過較高位值進行除法運算時，要換成較低位值的方式運算。
   * **c.** 除法計算可以透過驗算檢驗正確性。
2. 教師針對本節課學生的學習內容表現與學習態度進行回饋總結。`,
    resourceUrl: '',
    coverImageUrl: 'https://lh3.googleusercontent.com/d/1hdZBm8fPgo53f4aDaMpg2-fTHiMmkTg3',
    author: 'Pes',
    publishedAt: '2026-10-19',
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
    id: 'res-google-ai-tools-luo-2026',
    title: 'Google AI 教學與行政實務研習：Gemini、NotebookLM 與 Vibe Coding',
    gradeBand: '跨年級通用',
    resourceType: '研習心得筆記',
    sourceOrigin: '研習筆記',
    topicTags: 'AI 融入教學, 數位工具, 跨領域 STEAM, 素養導向',
    summary:
      '整理自內湖高中羅玗貞老師主講研習，涵蓋 Gemini 與 NotebookLM 定位差異、PARTS 提示詞框架、Chrome「問問 Gemini」網頁讀屏與程式除錯、AI 幻覺與深偽資安辨識、Google Workspace `@` 串接日曆與 GAS 自動出題建表單、Skills 與 Storybook、Canvas（Vibe Coding）製作教具，以及 NotebookLM 搭配 BananaNL 與 Canva 魔法圖層簡報製作流程。',
    content: `## 研習整理說明

本次研習由 **內湖高中 羅玗貞 老師** 主講，針對教師在教學與行政上的需求，介紹多項免費的 **Google AI 工具** 與進階應用技巧，包含 **Gemini**、**NotebookLM**、**Google Apps Script（GAS）**、**Canvas（Vibe Coding）** 及相關擴充工具的實務操作。

---

## 重點討論

### 1. Gemini 與 NotebookLM 的定位差異
* **Gemini**：偏向發散性與創意思考，適合腦力激盪；建議在電腦版 Chrome 瀏覽器登入使用以獲得完整功能（iPadOS 或 App 版功能較受限）。
* **NotebookLM**：限制 AI 僅依據使用者上傳的檔案或指定網頁進行整理與回答，適合需要嚴謹資料來源的整理與研究工作。

### 2. 提示詞（Prompt）撰寫與 PARTS 框架
* 與 AI 對話需具體明確且進行多輪互動。可運用 Google 提出的 **PARTS 框架**：
  * **P（Persona）角色**
  * **A（Action）行動**（如 5E 教學法）
  * **R（Recipient）對象**
  * **T（Topic）主題**
  * **S（Structure）架構**

### 3. Chrome「問問 Gemini」（Ask Gemini）應用
* 登入 Chrome 設定檔後可於右上角啟用（部分學校管理員帳號可能未開放），AI 可直接讀取當前網頁畫面並協助處理：
  * 整理外文新聞重點（如 CNN）、介紹書籍內容或協助比對購物規格（如 PChome 選購筆電）。
  * 協助資訊課程進行第一層程式除錯（如檢查 C++ 語法漏掉分號或括號），減輕教師逐一檢查的負擔。

### 4. AI 核心能力、幻覺風險與資安提醒
* AI 最強大的兩大核心能力為 **「辨識」** 與 **「預測」**。
* AI 仍存在幻覺問題（如錯誤的學校統一編號、誤判旅遊免簽資訊），產出的內容與考題務必經過教師專業查證；同時應避免上傳個人隱私或敏感資料。
* 順帶宣導 **深偽技術（Deepfake）** 辨識技巧（如請對方在臉前揮手或轉頭觀察破綻）及物聯網資安重要性。

### 5. Google Workspace 整合與自動化教學工具
* **\`@\` 連結服務**：在 Gemini 設定開啟 Google Workspace 連結後，可使用 \`@\` 呼叫 Google 日曆、Gmail 與雲端硬碟；實作上傳研習海報或學校單月行事曆圖片，自動辨識並匯入 Google 日曆。
* **Google Apps Script（GAS）生成表單**：上傳教材（如深偽技術宣導 PDF）請 Gemini 產出測驗題目（教師須先審題），再請 AI 撰寫 GAS 程式碼，貼入 Google Apps Script 專案並授權執行，即可自動建立 Google 表單。

### 6. 自訂「技能（Skills）」與「Storybook」
* **技能（Skills，原 Gem 功能）**：可將高頻率使用的指令打包成專屬小幫手（如符合行政院格式的「公文小幫手」、英文信件、家長回覆或概念圖卡助手），並透過斜線 \`/\` 呼叫使用。
* **Storybook**：可依教材內容生成十頁的互動有聲故事書（如柯南風格資安故事），並支援匯出 PDF 或圖文檔。

### 7. Vibe Coding（Gemini Canvas）製作教具與互動程式
* 開啟 Canvas 模式即可透過對話生成網頁互動程式，不須具備深厚程式背景。
* 講師展示自製的影像處理核心矩陣教具（磨皮、柔焦、浮雕運算視覺化）及馬年紅包刮刮樂；與會老師亦現場實作「斜向拋射實驗室」物理模擬教具與自動分組器。
* 分享學生透過 Vibe Coding 製作的各類作品（遊戲、飲食抽籤、職棒球員資料庫查詢、NAS 模擬器、複習工具），並強調這有助於教師了解學生興趣並建立情感連結（SEL）。

### 8. NotebookLM 進階簡報製作流程
* 建立筆記本並匯入資料來源（若網頁受限可另存為 PDF 上傳；務必移除失敗來源），先生成文字報告或摘要，再搭配「工作室」功能產出語音摘要（雙人對話 Podcast）或簡報。
* 安裝 Chrome 擴充功能 **BananaNL**，可套用多樣化的日系簡報風格提示詞，產出更具美感的簡報。
* 若須修改下載後的簡報文字，可將投影片存成圖片上傳至 **Canva**，使用「魔法圖層（Magic Layers）」功能將圖文分離後即可編輯文字或修正錯字。

### 9. 結語與教學省思
* 強調 **「學習都是在情緒層面上進行」**，在 AI 時代下，教師更應扮演「人師」的角色，重視學生情緒連結、團隊合作引導與 STEAM 跨科教學推動。

---

## 待辦事項

1. **與會老師**：練習使用 Gemini \`@\` 連結 Google 日曆匯入活動資訊、利用 GAS 將教材考題自動轉為 Google 表單，以及建立個人常用的「技能（Skills）」。
2. **與會老師**：使用 Gemini Canvas（Vibe Coding）製作互動程式或教學輔助工具，並將雲端硬碟分享連結貼至 Google Classroom 進行分享。
3. **與會老師**：至 Chrome 線上應用程式商店安裝「BananaNL」擴充功能，於 NotebookLM 選擇主題生成簡報，並可搭配 Canva 魔法圖層進行後製練習。`,
    resourceUrl: '',
    coverImageUrl: googleAiWorkshopCoverImg,
    author: 'pes huang',
    publishedAt: '2026-12-14',
    isPublic: true,
    isPinned: true,
  },
  {
    id: 'res-ntue-lecture-1131128',
    title: '國小高年級數學探究教學實作設計（113.11.28 國北教大專題講座）',
    gradeBand: '高年級 (5-6)',
    resourceType: '專題講座',
    sourceOrigin: '原創自製',
    topicTags: '探究教學篇, 素養導向, 教學活動設計, 高年級, 108 課綱',
    summary:
      '113 年 11 月 28 日於國立臺北教育大學教育系大四分享之專題講座簡報（全 18 頁）。由黃佩詩老師（西門國小教師、因材網數位學習講師 A1/A2/A3、台北酷課 AI 講師）主講，從 108 課綱與十二年國教演進切入，解析數學領域四大主題、NAEP 能力三向度與 9 項數學核心素養，進一步說明「引入－探索－分享－討論」實作探究架構，並分享西門國小公開授課（五下綜合單元、六上分數除法、六上扇形弧長與面積）與輔導團素養評量實例及高年級學習地圖。',
    content: `## 專題講座資訊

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
* 108 課綱延伸影片：[YouTube 參考連結](https://youtu.be/V6zDk5hNJWY?feature=shared)`,
    resourceUrl: './assets/ebooks/ntue-lecture-1131128.pdf?v=4',
    coverImageUrl: './assets/ebooks/ntue-lecture-1131128-cover.png?v=3',
    author: '黃佩詩 老師 (PesMath)',
    publishedAt: '2024-11-28',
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
