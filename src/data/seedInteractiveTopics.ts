import {InteractiveTopic} from '../types/journal';

export const INTERACTIVE_TOPIC_CATEGORIES: string[] = [
  '跨領域 STEAM',
  '數學互動實驗',
  'Scratch 程式專題',
  'GeoGebra 動態幾何',
  '數位遊戲學習',
  'AI 賦能專題',
  '校本特色課程',
];

export const SUGGESTED_INTERACTIVE_TOPIC_TAGS: string[] = [
  'AI 輔助學習',
  '課堂投影操作',
  '數學教具',
  '幾何探索',
  '空間座標',
  '程式積木',
  '遊戲化闖關',
  '自主練習',
  '小組共備實作',
  '數位評量',
];

export function parseInteractiveTopicList(raw?: string): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[,，、\n]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}

export const SEED_INTERACTIVE_TOPICS: InteractiveTopic[] = [
  {
    id: 'topic-ximen-scratch',
    title: '百年西門 Scratch 舞台秀互動學習網',
    category: '跨領域 STEAM, Scratch 程式專題',
    tags: '程式積木, 空間座標, 課堂投影操作',
    gradeBand: '中年級 (3-4)',
    kicker: '互動商圈地圖 × 標準圖庫中心 × Scratch 積木教學 × 補充教材',
    summary:
      '整合西門町空間座標探索、主題角色與背景素材圖庫匯出、Scratch 3.0 互動敘事積木教學、分班作品命名檢核與補充教材資源。',
    content: `## 專題課程導引

本互動專題結合四年級資訊科技與數學「位置與座標」概念，讓學生從熟悉的生活街區出發完成互動舞台創作。

### 內含五大互動模組
1. **互動商圈地圖**：透過空間座標與導覽點位微調，認識西門町歷史街區與文化地標。
2. **專案圖庫中心**：彙整百年西門標準角色與場景素材，可直接檢視並匯出用於 Scratch 專案。
3. **Scratch 積木教學**：提供分步驟事件控制與舞台對話互動積木範例。
4. **命名規範與檢核**：快速對照 401–404 各班級作業命名格式。
5. **補充教材**：彙整空間座標延伸概念、廣播接力除錯檢查卡與課堂分鏡構想參考。`,
    topicUrl: './ximen-scratch.html',
    actionLabel: '開啟互動專題',
    author: '黃佩詩 老師 (PesMath)',
    publishedAt: '2026-11-19',
    isPublic: true,
    isFeatured: false,
    builtInKind: 'ximen-scratch',
  },
];

export function normalizeInteractiveTopicEmbedUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Scratch project link -> embeddable player URL
  const scratchMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?scratch\.mit\.edu\/projects\/(\d+)/i,
  );
  if (scratchMatch && !trimmed.includes('/embed')) {
    return `https://scratch.mit.edu/projects/${scratchMatch[1]}/embed`;
  }

  // TurboWarp Scratch mirror -> embeddable player URL
  const turbowarpMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?turbowarp\.org\/(\d+)/i,
  );
  if (turbowarpMatch && !trimmed.includes('/embed')) {
    return `https://turbowarp.org/${turbowarpMatch[1]}/embed`;
  }

  // GeoGebra material -> iframe player URL
  const ggbMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?geogebra\.org\/m\/([a-zA-Z0-9_-]+)/i,
  );
  if (ggbMatch) {
    return `https://www.geogebra.org/material/iframe/id/${ggbMatch[1]}`;
  }

  // Google Slides / Docs / Drive preview normalization
  const driveFileMatch = trimmed.match(
    /https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i,
  );
  if (driveFileMatch) {
    return `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`;
  }

  const slidesMatch = trimmed.match(
    /^(https?:\/\/docs\.google\.com\/presentation\/d\/[a-zA-Z0-9_-]+)/i,
  );
  if (slidesMatch && !trimmed.includes('/embed')) {
    return `${slidesMatch[1]}/embed?start=false&loop=false&delayms=3000`;
  }

  return trimmed;
}

const SANDBOX_STORAGE_SHIM =
  '<script>(function(){try{var s=window.localStorage;if(s)s.getItem("__pes_chk");}catch(_e){var mk=function(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null;},setItem:function(k,v){d[String(k)]=String(v);},removeItem:function(k){delete d[String(k)];},clear:function(){d={};},key:function(i){return Object.keys(d)[i]||null;},get length(){return Object.keys(d).length;}};};try{Object.defineProperty(window,"localStorage",{value:mk(),configurable:true});}catch(_){}try{Object.defineProperty(window,"sessionStorage",{value:mk(),configurable:true});}catch(_){}}})();</script>';

export function prepareInteractiveHtmlSrcDoc(rawHtml: string): string {
  const trimmed = rawHtml.trim();
  if (!trimmed) return '';

  const hasFullDoc = /<!doctype|<html[\s>]/i.test(trimmed);
  const baseDoc = hasFullDoc
    ? trimmed
    : `<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n</head>\n<body>\n${trimmed}\n</body>\n</html>`;

  if (/<head(\s[^>]*)?>/i.test(baseDoc)) {
    return baseDoc.replace(/<head(\s[^>]*)?>/i, `$&\n${SANDBOX_STORAGE_SHIM}`);
  }
  if (/<html(\s[^>]*)?>/i.test(baseDoc)) {
    return baseDoc.replace(
      /<html(\s[^>]*)?>/i,
      `$&\n<head>${SANDBOX_STORAGE_SHIM}</head>`,
    );
  }
  return `${SANDBOX_STORAGE_SHIM}\n${baseDoc}`;
}
