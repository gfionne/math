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

export interface ScratchShowcaseProject {
  id: string;
  title: string;
  embedUrl: string;
  sourceUrl: string;
  projectId: string;
}

const SCRATCH_URL_PATTERN =
  /https?:\/\/(?:www\.)?scratch\.mit\.edu\/projects\/(\d+)(?:[^\s)>\]"']*)/i;
const TURBOWARP_URL_PATTERN =
  /https?:\/\/(?:www\.)?turbowarp\.org\/(\d+)(?:[^\s)>\]"']*)/i;
const SCRATCH_WALL_HEADING = '## Scratch 互動作品清單';

export function isScratchOrTurboWarpUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  return (
    SCRATCH_URL_PATTERN.test(rawUrl.trim()) ||
    TURBOWARP_URL_PATTERN.test(rawUrl.trim())
  );
}

export function normalizeScratchProjectEntry(
  rawUrl: string,
  titleHint?: string,
  fallbackIndex = 1,
): ScratchShowcaseProject | null {
  const trimmedUrl = rawUrl.trim().replace(/[),.;]+$/, '');
  if (!trimmedUrl) return null;

  const cleanHint = (titleHint || '')
    .replace(/[\s|｜:：\-–—]+$/g, '')
    .replace(/^[\s|｜:：\-–—]+/g, '')
    .trim();

  const scratchMatch = trimmedUrl.match(SCRATCH_URL_PATTERN);
  if (scratchMatch) {
    const projectId = scratchMatch[1];
    const embedUrl = `https://scratch.mit.edu/projects/${projectId}/embed`;
    const sourceUrl = `https://scratch.mit.edu/projects/${projectId}/`;
    const cleanTitle =
      cleanHint || `Scratch 作品 #${projectId}（第 ${fallbackIndex} 件）`;
    return {
      id: `scratch-${projectId}`,
      title: cleanTitle,
      embedUrl,
      sourceUrl,
      projectId,
    };
  }

  const turboMatch = trimmedUrl.match(TURBOWARP_URL_PATTERN);
  if (turboMatch) {
    const projectId = turboMatch[1];
    const embedUrl = `https://turbowarp.org/${projectId}/embed`;
    const sourceUrl = `https://turbowarp.org/${projectId}`;
    const cleanTitle =
      cleanHint || `Scratch 作品 #${projectId}（第 ${fallbackIndex} 件）`;
    return {
      id: `turbowarp-${projectId}`,
      title: cleanTitle,
      embedUrl,
      sourceUrl,
      projectId,
    };
  }

  return null;
}

export function extractScratchProjectsFromText(
  text?: string,
  options?: {joinSplitTitleLines?: boolean},
): ScratchShowcaseProject[] {
  if (!text?.trim()) return [];

  const results: ScratchShowcaseProject[] = [];
  const seenEmbeds = new Set<string>();
  const lines = text.replace(/\r\n|\r/g, '\n').split('\n');
  let pendingTitleHint = '';

  const pushUnique = (entry: ScratchShowcaseProject | null) => {
    if (!entry) return;
    if (seenEmbeds.has(entry.embedUrl)) return;
    seenEmbeds.add(entry.embedUrl);
    results.push(entry);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      pendingTitleHint = '';
      continue;
    }

    // 1. Markdown links: [title](url) (also strips leading list marker if present)
    const mdRegex = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
    let mdMatch: RegExpExecArray | null;
    let matchedAnyMd = false;
    while ((mdMatch = mdRegex.exec(line)) !== null) {
      const candidate = normalizeScratchProjectEntry(
        mdMatch[2],
        mdMatch[1],
        results.length + 1,
      );
      if (candidate) {
        matchedAnyMd = true;
        pushUnique(candidate);
      }
    }
    if (matchedAnyMd) {
      pendingTitleHint = '';
      continue;
    }

    // 2. Pipe / delimiter / inline text before URL: "404子翔、博凱_戲服街 | https://..."
    // Only strip explicit bullet prefixes or "1. " / "2) " list prefixes — never strip numeric class codes like 404.
    const cleanedLine = line
      .replace(/^(?:[-*•]\s+|\d{1,2}[.)、]\s+)/, '')
      .trim();
    const urlMatch =
      cleanedLine.match(SCRATCH_URL_PATTERN) ||
      cleanedLine.match(TURBOWARP_URL_PATTERN);

    if (!urlMatch || urlMatch.index === undefined) {
      if (options?.joinSplitTitleLines && !cleanedLine.startsWith('#')) {
        const candidatePending = cleanedLine
          .replace(/[\s|｜]+$/g, '')
          .trim();
        pendingTitleHint = candidatePending;
      } else {
        pendingTitleHint = '';
      }
      continue;
    }

    const rawUrl = urlMatch[0];
    const beforeUrl = cleanedLine
      .slice(0, urlMatch.index)
      .replace(/[\s|｜:：\-–—]+$/g, '')
      .replace(/^[\s|｜:：\-–—]+/g, '')
      .trim();
    const afterUrl = cleanedLine
      .slice(urlMatch.index + rawUrl.length)
      .replace(/^[\s|｜:：\-–—]+/g, '')
      .replace(/[\s|｜:：\-–—]+$/g, '')
      .trim();
    const titleHint = beforeUrl || afterUrl || pendingTitleHint || '';
    pendingTitleHint = '';
    pushUnique(
      normalizeScratchProjectEntry(rawUrl, titleHint, results.length + 1),
    );
  }

  return results;
}

export function extractScratchProjectsFromTopic(topic: InteractiveTopic): Array<
  ScratchShowcaseProject & {
    topicId: string;
    groupTitle: string;
    author: string;
    gradeBand: string;
  }
> {
  const seen = new Set<string>();
  const combined: Array<
    ScratchShowcaseProject & {
      topicId: string;
      groupTitle: string;
      author: string;
      gradeBand: string;
    }
  > = [];

  const fromContent = extractScratchProjectsFromText(topic.content);
  const contentEmbeds = new Set(fromContent.map((p) => p.embedUrl));
  const fromTopicUrl = normalizeScratchProjectEntry(
    topic.topicUrl || '',
    fromContent.length === 0 ? topic.title : undefined,
    1,
  );

  // Preserve titled entries parsed from topic.content so item #1 keeps its real title
  // instead of being shadowed by the untitled topic.topicUrl embed URL.
  const ordered = [
    ...(fromTopicUrl && !contentEmbeds.has(fromTopicUrl.embedUrl)
      ? [fromTopicUrl]
      : []),
    ...fromContent,
  ];

  for (const proj of ordered) {
    if (seen.has(proj.embedUrl)) continue;
    seen.add(proj.embedUrl);
    combined.push({
      ...proj,
      topicId: topic.id,
      groupTitle: topic.title,
      author: topic.author,
      gradeBand: topic.gradeBand,
    });
  }

  return combined;
}

export function parseBulkScratchLinesToProjects(
  rawInput: string,
): ScratchShowcaseProject[] {
  return extractScratchProjectsFromText(rawInput, {joinSplitTitleLines: true});
}

export function formatScratchProjectsToBulkInput(
  projects: ScratchShowcaseProject[],
): string {
  return projects
    .map((p) => `${p.title} | ${p.sourceUrl}`)
    .join('\n');
}

export function formatScratchProjectsMarkdown(
  projects: ScratchShowcaseProject[],
): string {
  if (projects.length === 0) return '';
  const listLines = projects.map((p) => {
    const safeTitle = p.title.replace(/[\[\]]/g, '');
    return `- [${safeTitle}](${p.sourceUrl})`;
  });
  return `${SCRATCH_WALL_HEADING}\n${listLines.join('\n')}`;
}

export function stripGeneratedScratchWallSection(content?: string): string {
  if (!content?.trim()) return '';
  const lines = content.replace(/\r\n|\r/g, '\n').split('\n');
  const kept: string[] = [];
  let inWallSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === SCRATCH_WALL_HEADING) {
      inWallSection = true;
      continue;
    }
    if (inWallSection) {
      if (
        /^[-*•]\s+.*(?:scratch\.mit\.edu\/projects\/\d+|turbowarp\.org\/\d+)/i.test(
          trimmed,
        ) ||
        trimmed === ''
      ) {
        continue;
      }
      inWallSection = false;
    }
    kept.push(line);
  }

  return kept.join('\n').trim();
}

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
