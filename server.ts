import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type AudienceStyle = 'teaching' | 'co-prep';
type SlideCountMode = 'auto' | 'compact' | 'standard' | 'detailed';

interface GenerateSlidesRequestBody {
  title?: string;
  summary?: string;
  content?: string;
  author?: string;
  academicYear?: string;
  category?: string;
  publishedAt?: string;
  embedUrl?: string;
  embedLabel?: string;
  coverImageUrl?: string;
  audienceStyle?: AudienceStyle;
  slideCountMode?: SlideCountMode;
}

type SlideMediaKind = 'image' | 'video' | 'link';

interface ExtractedMediaItem {
  id: string;
  kind: SlideMediaKind;
  url: string;
  caption: string;
}

interface GeneratedSlide {
  slideType: 'cover' | 'overview' | 'steps' | 'highlights' | 'takeaway';
  kicker: string;
  heading: string;
  bullets: string[];
  highlightBox: string;
  speakerNotes: string;
  mediaUrl?: string;
  mediaKind?: SlideMediaKind;
  mediaCaption?: string;
}

interface GeneratedDeck {
  deckTitle: string;
  deckSubtitle: string;
  slides: GeneratedSlide[];
}

function isSafeServerMediaUrl(raw?: string): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  if (/^(?:javascript|vbscript|data):/i.test(val)) return false;
  return val.startsWith('/') || val.startsWith('./') || /^https?:\/\//i.test(val);
}

function normalizeServerDriveImageUrl(rawUrl?: string): string {
  let trimmed = String(rawUrl ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('<') && trimmed.endsWith('>')) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  trimmed = trimmed.replace(/&amp;/gi, '&');
  if (!trimmed) return '';
  if (/^www\./i.test(trimmed)) trimmed = `https://${trimmed}`;

  if (
    !/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|embeddedfolderview)/i.test(
      trimmed,
    ) &&
    !/docs\.google\.com\/(?:document|spreadsheets|presentation|forms)\//i.test(
      trimmed,
    )
  ) {
    const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
    const lh3Match = trimmed.match(
      /lh3\.googleusercontent\.com\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i,
    );
    const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
    const fileId = fileMatch?.[1] || lh3Match?.[1] || idMatch?.[1] || null;
    if (
      fileId &&
      !/drive\.google\.com\/thumbnail\?/i.test(trimmed) &&
      !/drive\.usercontent\.google\.com\//i.test(trimmed)
    ) {
      return `https://lh3.googleusercontent.com/d/${fileId}`;
    }
  }
  return trimmed;
}

function isServerVideoUrl(rawUrl: string, label = ''): boolean {
  if (!rawUrl) return false;
  if (
    /(?:youtube\.com\/(?:watch|embed|shorts|live)|youtu\.be\/|vimeo\.com\/)/i.test(
      rawUrl,
    )
  ) {
    return true;
  }
  if (/\.(?:mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(rawUrl)) return true;
  if (/drive\.google\.com/i.test(rawUrl) && /影片|video|實錄|錄影|mp4/i.test(label)) {
    return true;
  }
  return false;
}

function extractArticleMediaCatalog(params: {
  content?: string;
  coverImageUrl?: string;
  embedUrl?: string;
  embedLabel?: string;
  title?: string;
}): ExtractedMediaItem[] {
  const results: ExtractedMediaItem[] = [];
  const seen = new Set<string>();

  const pushItem = (kind: SlideMediaKind, rawUrl: string, caption: string) => {
    const cleaned =
      kind === 'image'
        ? normalizeServerDriveImageUrl(rawUrl)
        : String(rawUrl ?? '').replace(/&amp;/gi, '&').trim();
    if (!cleaned || !isSafeServerMediaUrl(cleaned)) return;
    const key = `${kind}:${cleaned}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      id: `M${results.length + 1}`,
      kind,
      url: cleaned,
      caption:
        String(caption ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60) ||
        (kind === 'image'
          ? '文章教學圖片'
          : kind === 'video'
            ? '教學影片資源'
            : '外部教學資源連結'),
    });
  };

  const content = String(params.content ?? '');
  let match: RegExpExecArray | null;

  const mdImgRegex = /!\[([^\]]*)\]\(([^)\n]+?)(?:\s+"([^"]*)")?\)/gi;
  while ((match = mdImgRegex.exec(content)) !== null) {
    pushItem('image', match[2] || '', match[1] || match[3] || '文章內文插圖');
  }

  const htmlImgRegex = /<img\b([^>]*?)>/gi;
  while ((match = htmlImgRegex.exec(content)) !== null) {
    const attrs = match[1] || '';
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const altMatch = attrs.match(/\balt\s*=\s*["']([^"']*)["']/i);
    if (srcMatch?.[1]) {
      pushItem('image', srcMatch[1], altMatch?.[1] || '文章內文圖片');
    }
  }

  const iframeRegex = /<(?:iframe|video)\b([^>]*?)>/gi;
  while ((match = iframeRegex.exec(content)) !== null) {
    const attrs = match[1] || '';
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const titleMatch = attrs.match(/\btitle\s*=\s*["']([^"']*)["']/i);
    if (srcMatch?.[1]) {
      const cap = titleMatch?.[1] || '內嵌互動／影音資源';
      pushItem(isServerVideoUrl(srcMatch[1], cap) ? 'video' : 'link', srcMatch[1], cap);
    }
  }

  const mdLinkRegex = /(^|[^!])\[([^\]]+)\]\(([^)\n]+)\)/g;
  while ((match = mdLinkRegex.exec(content)) !== null) {
    const label = match[2] || '';
    const url = (match[3] || '').split(/\s+/)[0] || '';
    if (!url || url.startsWith('#') || /^mailto:/i.test(url)) continue;
    if (/\.(?:png|jpe?g|gif|webp|svg|bmp)(?:[?#].*)?$/i.test(url)) {
      pushItem('image', url, label);
    } else if (isServerVideoUrl(url, label)) {
      pushItem('video', url, label);
    } else {
      pushItem('link', url, label);
    }
  }

  const htmlLinkRegex = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  while ((match = htmlLinkRegex.exec(content)) !== null) {
    const url = match[1] || '';
    const label = (match[2] || '').replace(/<[^>]+>/g, ' ').trim();
    if (!url || url.startsWith('#') || /^mailto:/i.test(url)) continue;
    pushItem(isServerVideoUrl(url, label) ? 'video' : 'link', url, label || '外部連結');
  }

  const strippedForBare = content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]+\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  const bareUrlRegex = /\bhttps?:\/\/[^\s"'<>()]+/gi;
  while ((match = bareUrlRegex.exec(strippedForBare)) !== null) {
    const url = match[0];
    if (/\.(?:png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(url)) {
      pushItem('image', url, '文章附圖');
    } else if (isServerVideoUrl(url)) {
      pushItem('video', url, '教學影片連結');
    } else {
      pushItem('link', url, '外部教學連結');
    }
  }

  if (params.embedUrl && isSafeServerMediaUrl(params.embedUrl)) {
    const label = params.embedLabel || params.title || '隨附數位資源';
    pushItem(
      isServerVideoUrl(params.embedUrl, label) ? 'video' : 'link',
      params.embedUrl,
      label,
    );
  }

  if (params.coverImageUrl && isSafeServerMediaUrl(params.coverImageUrl)) {
    pushItem('image', params.coverImageUrl, `${params.title || '文章'}封面配圖`);
  }

  return results.slice(0, 24);
}

function stripNoisyHtmlToReadableText(raw: string): string {
  return String(raw ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<img\b[^>]*\balt\s*=\s*["']([^"']*)["'][^>]*>/gi, (_, alt) =>
      alt ? ` [圖片：${alt}] ` : ' [文章圖片] ',
    )
    .replace(/<img\b[^>]*>/gi, ' [文章圖片] ')
    .replace(/<iframe\b[^>]*\btitle\s*=\s*["']([^"']*)["'][^>]*>[\s\S]*?<\/iframe>/gi, (_, t) =>
      t ? ` [內嵌資源：${t}] ` : ' [內嵌互動網頁資源] ',
    )
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' [內嵌互動網頁資源] ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h1|h2|h3|h4|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface AdaptiveSlidePlan {
  charCount: number;
  headingCount: number;
  sectionCount: number;
  recommendedSlides: number;
  minSlides: number;
  maxSlides: number;
}

function estimateAdaptiveSlidePlan(params: {
  cleanedContent: string;
  summary: string;
  title: string;
  audienceStyle: AudienceStyle;
}): AdaptiveSlidePlan {
  const bodyText = params.cleanedContent || params.summary || params.title;
  const charCount = bodyText.replace(/\s+/g, '').length;
  const lines = bodyText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const headingCount = lines.filter(
    (line) =>
      /^#{1,4}\s+\S/.test(line) ||
      /^(?:[一二三四五六七八九十]+[、.]|（[一二三四五六七八九十]+）|\d+[、.)])\s*\S/.test(
        line,
      ) ||
      (line.length >= 4 &&
        line.length <= 28 &&
        !/[。！？；，,.;!?]$/.test(line)),
  ).length;

  const sectionCount = Math.max(headingCount, Math.ceil(lines.length / 3));

  let baseTarget = 6;
  if (charCount <= 450) {
    baseTarget = 5;
  } else if (charCount <= 1100) {
    baseTarget = 6 + Math.round((charCount - 450) / 210);
  } else if (charCount <= 2600) {
    baseTarget = 9 + Math.round((charCount - 1100) / 250);
  } else if (charCount <= 6000) {
    baseTarget = 15 + Math.round((charCount - 2600) / 420);
  } else if (charCount <= 12000) {
    baseTarget = 23 + Math.round((charCount - 6000) / 750);
  } else {
    baseTarget = 31 + Math.round((charCount - 12000) / 2500);
  }

  const structuralFloor =
    headingCount >= 3 ? Math.min(28, headingCount + 3) : 0;
  const paragraphFloor =
    lines.length >= 12 ? Math.min(26, Math.round(lines.length * 0.65) + 2) : 0;
  const styleBonus =
    params.audienceStyle === 'teaching' && charCount >= 1800 ? 1 : 0;

  const recommendedSlides = Math.max(
    5,
    Math.min(
      32,
      Math.max(baseTarget, structuralFloor, paragraphFloor) + styleBonus,
    ),
  );
  const minSlides = Math.max(4, Math.min(30, recommendedSlides - 2));
  const maxSlides = Math.min(35, Math.max(minSlides + 2, recommendedSlides + 3));

  return {
    charCount,
    headingCount,
    sectionCount,
    recommendedSlides,
    minSlides,
    maxSlides,
  };
}

function getSlideCountDirective(
  mode: SlideCountMode,
  plan: AdaptiveSlidePlan,
): {
  label: string;
  schemaDescription: string;
  instruction: string;
  targetMaxSlides: number;
} {
  switch (mode) {
    case 'compact':
      return {
        label: '精簡模式（目標 5 頁，範圍 4 至 5 頁）',
        schemaDescription:
          '依照報告順序排列的投影片陣列（精簡 4 至 5 張，建議剛好 5 張）',
        instruction:
          '頁數規格：嚴格產出 4 至 5 張投影片（建議剛好 5 張：第 1 張封面 → 2 至 3 張核心重點與操作步驟 → 最後 1 張本節帶走結論）。請高度濃縮，切勿拆出多餘頁面。',
        targetMaxSlides: 5,
      };
    case 'detailed':
      return {
        label: '詳盡模式（目標 12 頁，範圍 10 至 14 頁）',
        schemaDescription:
          '依照報告順序排列的投影片陣列（詳盡 10 至 14 張，建議約 12 張）',
        instruction:
          '頁數規格：嚴格產出 10 至 14 張投影片（建議 11 至 13 張：第 1 張封面 → 學習脈絡與目標 → 核心概念拆解（2 至 3 張） → 教學任務與實作步驟分段（3 至 4 張） → 課堂例子或操作亮點 → 學生常見迷思與關鍵提問 → 評量檢核與延伸收束）。請把概念與步驟拆開到各頁，保持每頁版面呼吸感與易讀性。',
        targetMaxSlides: 14,
      };
    case 'standard':
      return {
        label: '標準模式（目標 7 頁，範圍 6 至 8 頁）',
        schemaDescription:
          '依照報告順序排列的投影片陣列（標準 6 至 8 張，建議 7 張）',
        instruction:
          '頁數規格：嚴格產出 6 至 8 張投影片（建議 7 張：第 1 張封面 → 單元脈絡／核心概念 → 教學任務與實作步驟（2 至 3 張） → 課堂提問與學生觀察 → 本節帶走一句話）。',
        targetMaxSlides: 8,
      };
    case 'auto':
    default:
      return {
        label: `自動依文章篇幅調整（本篇約 ${plan.charCount} 字／${plan.sectionCount} 個脈絡段落，建議 ${plan.minSlides} 至 ${plan.maxSlides} 頁，核心目標約 ${plan.recommendedSlides} 頁）`,
        schemaDescription: `依照報告順序排列的投影片陣列（依本篇文章內容自動增減，務必產出 ${plan.minSlides} 至 ${plan.maxSlides} 張，目標約 ${plan.recommendedSlides} 張）`,
        instruction:
          `頁數規格（自動依文章篇幅與結構調整）：本篇原文約 ${plan.charCount} 字、涵蓋約 ${plan.sectionCount} 個內容脈絡段落。` +
          `請依內容份量產出 ${plan.minSlides} 至 ${plan.maxSlides} 張投影片（最佳目標約 ${plan.recommendedSlides} 張，上限 35 張）。` +
          '重要原則：絕不可被固定 10 頁限制截斷！若文章內容豐富或包含多個教學步驟、案例、師生對話與概念層次，請將每個小節與不同觀念分別獨立成頁（例如步驟（一）、步驟（二）、案例分析（一）、案例分析（二）），務必涵蓋文章從頭到尾所有重要段落，同時保持每頁單一焦點與充足留白；若篇幅較短，則精煉在建議範圍內即可，切勿硬湊空洞頁面。',
        targetMaxSlides: plan.maxSlides,
      };
  }
}

function getStyleDirective(style: AudienceStyle): string {
  switch (style) {
    case 'co-prep':
      return [
        '【共備說課模式（教師同儕共備手冊版）】',
        '對象為「校內數學領域共備與議課教師」。',
        '結構著重於「單元脈絡與學習目標 → 教材結構與設計理由 → 學生常見迷思概念預測 → 課堂任務與關鍵提問設計 → 觀課焦點與評量檢核」。',
        '內容密度規則：每張內容頁放入 3 至 5 條具體教學要點（每條約 16 至 36 字），保留關鍵教學做法與判斷依據；highlightBox 務必填寫「學生迷思概念」或「教師關鍵提問話術」（例如「關鍵提問：……｜常見迷思：……」）；speakerNotes 撰寫 2 至 3 句說課理由與共備討論引導。',
      ].join('\n');
    case 'teaching':
    default:
      return [
        '【現場投影模式（大字精簡版）】',
        '對象為「教室現場大螢幕／電子白板投影」。',
        '結構著重高視覺張力、一眼看懂的課堂投影頁（核心概念 → 關鍵步驟／操作 → 現場互動焦點 → 本節帶走一句話）。',
        '極簡大字規則：每張內容頁最多只放 3 條極精簡重點，每條嚴格控制在 8 至 18 個中文字內（短句口訣、動詞開頭、禁止長句或完整段落）；highlightBox 僅放 1 句 20 字以內的核心提問或金句（不需時留空）；把補充細節放到 speakerNotes 給主講者看，畫面保持乾淨柔和好讀。',
      ].join('\n');
  }
}

type AudioOrganizeScenario =
  | 'meeting'
  | 'observation'
  | 'workshop'
  | 'classroom';

type AudioOrganizeMode =
  | 'transcribe-and-organize'
  | 'transcribe-only'
  | 'organize-text';

interface OrganizeAudioRequestBody {
  mode?: AudioOrganizeMode;
  scenario?: AudioOrganizeScenario;
  contextHint?: string;
  siteSlug?: string;
  mimeType?: string;
  audioBase64?: string;
  transcript?: string;
  audioCount?: number;
}

interface OrganizedAudioResult {
  suggestedTitle: string;
  suggestedCategory: string;
  summary: string;
  keyHighlights: string[];
  actionItems: string[];
  organizedMarkdown: string;
}

const INLINE_AUDIO_THRESHOLD_BYTES = 14 * 1024 * 1024;
const AUDIO_UPLOAD_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_AUDIO_UPLOAD_BYTES = 200 * 1024 * 1024;
const MAX_ACTIVE_AUDIO_SESSIONS = 40;

interface AudioUploadSession {
  id: string;
  tmpPath: string;
  mimeType: string;
  fileName: string;
  ownerUid: string;
  totalBytes: number;
  createdAt: number;
}

function getFileExtensionForMime(mimeType: string): string {
  const map: Record<string, string> = {
    'audio/mp3': '.mp3',
    'audio/mp4': '.m4a',
    'audio/wav': '.wav',
    'audio/webm': '.webm',
    'audio/ogg': '.ogg',
    'audio/aac': '.aac',
    'audio/flac': '.flac',
  };
  return map[mimeType] || '.audio';
}

function buildAudioTranscribePrompt(options: {
  scenario: AudioOrganizeScenario;
  contextHint?: string;
  fileIndex?: number;
  totalFiles?: number;
  fileName?: string;
}): string {
  const scenarioMeta = getAudioScenarioDirective(options.scenario);
  const hasBatch =
    typeof options.totalFiles === 'number' && options.totalFiles > 1;
  return [
    '請將這段錄音完整、忠實地轉錄為繁體中文（台灣教育與數學教學常用語彙）逐字稿。',
    hasBatch
      ? `此檔案為多段錄音中的第 ${(options.fileIndex ?? 0) + 1} / ${options.totalFiles} 段${options.fileName ? `（檔名：${options.fileName}）` : ''}，請完整轉錄本段所有語音內容。`
      : '',
    `情境參考：${scenarioMeta.label}。`,
    options.contextHint ? `補充主題／背景資訊：${options.contextHint}` : '',
    '要求：',
    '1. 請保留完整說話脈絡並適當加上繁體中文標點符號與段落換行。',
    '2. 若有多位老師或師生對話且能明顯分辨輪替，請換行分段標示；無法分辨時維持自然分段即可，切勿自行杜撰人名或未曾說過的內容。',
    '3. 只輸出逐字稿正文，不要附加多餘前言或說明。',
  ]
    .filter(Boolean)
    .join('\n');
}

async function transcribeAudioFileWithGemini(params: {
  ai: GoogleGenAI;
  filePath: string;
  fileSize: number;
  mimeType: string;
  fileName: string;
  scenario: AudioOrganizeScenario;
  contextHint?: string;
  fileIndex?: number;
  totalFiles?: number;
}): Promise<string> {
  const {
    ai,
    filePath,
    fileSize,
    mimeType,
    fileName,
    scenario,
    contextHint,
    fileIndex,
    totalFiles,
  } = params;
  const transcribePrompt = buildAudioTranscribePrompt({
    scenario,
    contextHint,
    fileIndex,
    totalFiles,
    fileName,
  });

  if (fileSize <= INLINE_AUDIO_THRESHOLD_BYTES) {
    const audioBuffer = await fs.promises.readFile(filePath);
    const transcribeRes = await runWithTransientRetry(
      'transcribe-inline',
      () =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBuffer.toString('base64'),
                },
              },
              {text: transcribePrompt},
            ],
          },
        }),
    );
    return (transcribeRes.text ?? '').trim();
  }

  let uploadedName: string | undefined;
  try {
    const uploaded = await ai.files.upload({
      file: filePath,
      config: {
        mimeType,
        displayName: (fileName || 'audio-upload').slice(0, 120),
      },
    });
    uploadedName = uploaded.name;

    let activeFile = uploaded;
    let pollCount = 0;
    while (
      String(activeFile.state || '').toUpperCase() === 'PROCESSING' &&
      pollCount < 90
    ) {
      await new Promise((r) => setTimeout(r, 2000));
      if (!activeFile.name) break;
      activeFile = await ai.files.get({name: activeFile.name});
      pollCount += 1;
    }

    if (String(activeFile.state || '').toUpperCase() === 'FAILED') {
      throw new Error('音訊檔案雲端處理失敗，請確認音訊檔未損毀後再試。');
    }
    if (!activeFile.uri) {
      throw new Error('音訊檔案上傳逾時或未取得檔案位址，請稍後再試。');
    }

    const transcribeRes = await runWithTransientRetry(
      'transcribe-file',
      () =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                fileData: {
                  fileUri: activeFile.uri,
                  mimeType: activeFile.mimeType || mimeType,
                },
              },
              {text: transcribePrompt},
            ],
          },
        }),
    );
    return (transcribeRes.text ?? '').trim();
  } finally {
    if (uploadedName) {
      await ai.files.delete({name: uploadedName}).catch(() => {});
    }
  }
}

function parseGeminiJsonPayload<T>(rawText: string): T | null {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const candidates = [trimmed, withoutFence];
  const firstBrace = withoutFence.indexOf('{');
  const lastBrace = withoutFence.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(withoutFence.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try next candidate
    }
  }
  return null;
}

const TEXT_MODEL_FALLBACK_CHAIN: Array<{
  model: string;
  useThinkingMinimal: boolean;
  timeoutMs: number;
  maxAttempts: number;
}> = [
  {
    model: 'gemini-helium',
    useThinkingMinimal: true,
    timeoutMs: 25000,
    maxAttempts: 2,
  },
  {
    model: 'gemini-4-hydrogen',
    useThinkingMinimal: false,
    timeoutMs: 35000,
    maxAttempts: 1,
  },
  {
    model: 'gemini-3.5-flash-lite',
    useThinkingMinimal: false,
    timeoutMs: 22000,
    maxAttempts: 1,
  },
];

const sleepMs = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function extractGeminiErrorInfo(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const errorObj = err as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
    cause?: {
      status?: unknown;
      statusCode?: unknown;
      code?: unknown;
      error?: {code?: unknown; message?: unknown; status?: unknown};
    };
  };
  const rawStatus =
    typeof errorObj?.status === 'number' && errorObj.status >= 400
      ? errorObj.status
      : typeof errorObj?.statusCode === 'number' && errorObj.statusCode >= 400
        ? errorObj.statusCode
        : typeof errorObj?.cause?.statusCode === 'number' &&
            errorObj.cause.statusCode >= 400
          ? errorObj.cause.statusCode
          : typeof errorObj?.cause?.status === 'number' &&
              errorObj.cause.status >= 400
            ? errorObj.cause.status
            : 500;
  let status = rawStatus;
  let code =
    typeof errorObj?.code === 'string'
      ? errorObj.code
      : typeof errorObj?.cause?.error?.code === 'string'
        ? errorObj.cause.error.code
        : '';
  let message =
    typeof errorObj?.message === 'string'
      ? errorObj.message
      : 'AI 雲端服務發生未知錯誤';

  const trimmed = message.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: {code?: unknown; message?: unknown; status?: unknown};
      };
      if (typeof parsed?.error?.code === 'number' && parsed.error.code >= 400) {
        status = parsed.error.code;
      }
      if (typeof parsed?.error?.status === 'string') {
        code = parsed.error.status;
      }
      if (typeof parsed?.error?.message === 'string' && parsed.error.message) {
        message = parsed.error.message;
      }
    } catch {
      // keep original message
    }
  }

  return {status, code: code.toUpperCase(), message};
}

function isTransientGeminiError(err: unknown): boolean {
  const {status, code, message} = extractGeminiErrorInfo(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (
    code === 'UNAVAILABLE' ||
    code === 'RESOURCE_EXHAUSTED' ||
    code === 'INTERNAL' ||
    code === 'DEADLINE_EXCEEDED'
  ) {
    return true;
  }
  const errorCause = (err as {cause?: unknown})?.cause;
  const causeMsg =
    errorCause instanceof Error
      ? errorCause.message.toLowerCase()
      : String((errorCause as {code?: unknown})?.code ?? '').toLowerCase();
  const errName = String((err as {name?: unknown})?.name ?? '').toLowerCase();
  const lower = `${message.toLowerCase()} ${causeMsg} ${errName}`;
  return (
    errName.includes('abort') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily') ||
    lower.includes('unavailable') ||
    lower.includes('try again later') ||
    lower.includes('resource_exhausted') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed') ||
    lower.includes('timeout') ||
    lower.includes('aborted')
  );
}

function shouldFallbackToNextModel(err: unknown): boolean {
  if (isTransientGeminiError(err)) return true;
  const {status, code} = extractGeminiErrorInfo(err);
  return status === 404 || code === 'NOT_FOUND';
}

function formatFriendlyGeminiError(
  err: unknown,
  actionLabel: string,
): {status: number; error: string} {
  const {status, code, message} = extractGeminiErrorInfo(err);
  const lower = message.toLowerCase();

  if (
    status === 403 ||
    status === 401 ||
    code === 'PERMISSION_DENIED' ||
    message.includes('API_KEY')
  ) {
    return {
      status,
      error:
        'Gemini API 金鑰權限驗證失敗，請在 AI Studio 的 Settings > Secrets 檢查 GEMINI_API_KEY。',
    };
  }
  if (status === 429 || code === 'RESOURCE_EXHAUSTED') {
    return {
      status: 429,
      error: '目前 AI 請求次數已達暫時上限，請稍候幾秒後再試一次。',
    };
  }
  if (
    status === 503 ||
    code === 'UNAVAILABLE' ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      error:
        '目前 AI 雲端模型正值流量尖峰（系統暫時忙碌中），請稍候幾秒後點擊「再試一次」。',
    };
  }
  if (
    status === 502 ||
    status === 504 ||
    lower.includes('timeout') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset')
  ) {
    return {
      status: status >= 500 ? status : 504,
      error: 'AI 雲端服務連線暫時逾時，請稍候幾秒後再試一次。',
    };
  }

  return {
    status,
    error: `${actionLabel}失敗：${message}`,
  };
}

async function runWithTransientRetry<T>(
  taskLabel: string,
  fn: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientGeminiError(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 300);
      const delay = 800 * Math.pow(2, attempt - 1) + jitter;
      console.log(
        `[Gemini retry] ${taskLabel} attempt ${attempt}/${maxAttempts} busy; retrying in ${delay}ms`,
      );
      await sleepMs(delay);
    }
  }
  throw lastError;
}

async function runTextModelWithFallback<T>(
  taskLabel: string,
  invoke: (candidate: {
    model: string;
    useThinkingLow: boolean;
    useThinkingMinimal: boolean;
    signal: AbortSignal;
    timeoutMs: number;
  }) => Promise<T>,
  options?: {minTimeoutMs?: number},
): Promise<T> {
  let lastError: unknown;
  for (let idx = 0; idx < TEXT_MODEL_FALLBACK_CHAIN.length; idx += 1) {
    const candidate = TEXT_MODEL_FALLBACK_CHAIN[idx];
    const effectiveTimeoutMs = Math.max(
      candidate.timeoutMs,
      options?.minTimeoutMs ?? 0,
    );
    for (let attempt = 1; attempt <= candidate.maxAttempts; attempt += 1) {
      const controller = new AbortController();
      let didTimeout = false;
      let hardTimer: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        hardTimer = setTimeout(() => {
          didTimeout = true;
          controller.abort();
          const timeoutErr = new Error(
            `${candidate.model} exceeded ${effectiveTimeoutMs}ms`,
          );
          timeoutErr.name = 'AbortError';
          reject(timeoutErr);
        }, effectiveTimeoutMs);
      });

      try {
        const invokePromise = invoke({
          model: candidate.model,
          useThinkingLow: candidate.model === 'gemini-4-hydrogen',
          useThinkingMinimal: candidate.useThinkingMinimal,
          signal: controller.signal,
          timeoutMs: effectiveTimeoutMs,
        });
        // Prevent unhandled rejection if timeoutPromise wins and invokePromise rejects later
        void invokePromise.catch(() => {});
        return await Promise.race([invokePromise, timeoutPromise]);
      } catch (err: unknown) {
        lastError = err;
        const canRetrySameModel =
          !didTimeout &&
          isTransientGeminiError(err) &&
          attempt < candidate.maxAttempts;
        if (canRetrySameModel) {
          const delay = 750 + Math.floor(Math.random() * 350);
          console.log(
            `[Gemini retry] ${taskLabel} (${candidate.model}) attempt ${attempt} busy; retrying in ${delay}ms`,
          );
          await sleepMs(delay);
          continue;
        }
        const canFallback =
          (didTimeout || shouldFallbackToNextModel(err)) &&
          idx + 1 < TEXT_MODEL_FALLBACK_CHAIN.length;
        if (!canFallback) {
          throw err;
        }
        const nextModel = TEXT_MODEL_FALLBACK_CHAIN[idx + 1].model;
        console.log(
          `[Gemini fallback] ${taskLabel} (${candidate.model}) ${didTimeout ? `timed out after ${effectiveTimeoutMs}ms` : 'unavailable'}; switching to ${nextModel}`,
        );
        await sleepMs(250);
        break;
      } finally {
        if (hardTimer) clearTimeout(hardTimer);
      }
    }
  }
  throw lastError;
}

function normalizeAudioMimeType(
  rawMime: string,
  fileName?: string,
): string | null {
  const base = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const aliasMap: Record<string, string> = {
    'audio/webm': 'audio/webm',
    'video/webm': 'audio/webm',
    'audio/mp4': 'audio/mp4',
    'video/mp4': 'audio/mp4',
    'audio/m4a': 'audio/mp4',
    'audio/x-m4a': 'audio/mp4',
    'audio/mpeg': 'audio/mp3',
    'audio/x-mpeg': 'audio/mp3',
    'audio/mp3': 'audio/mp3',
    'audio/wav': 'audio/wav',
    'audio/x-wav': 'audio/wav',
    'audio/wave': 'audio/wav',
    'audio/vnd.wave': 'audio/wav',
    'audio/ogg': 'audio/ogg',
    'audio/opus': 'audio/ogg',
    'audio/aac': 'audio/aac',
    'audio/x-aac': 'audio/aac',
    'audio/flac': 'audio/flac',
    'audio/x-flac': 'audio/flac',
  };
  if (base && aliasMap[base]) {
    return aliasMap[base];
  }
  const ext = String(fileName || '')
    .split('.')
    .pop()
    ?.trim()
    .toLowerCase();
  const extMap: Record<string, string> = {
    mp3: 'audio/mp3',
    mpeg: 'audio/mp3',
    mpga: 'audio/mp3',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    wav: 'audio/wav',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };
  return ext ? extMap[ext] ?? null : null;
}

function getAudioScenarioDirective(scenario: AudioOrganizeScenario): {
  label: string;
  defaultCategory: string;
  instruction: string;
} {
  switch (scenario) {
    case 'observation':
      return {
        label: '公開觀議課',
        defaultCategory: '公開授課',
        instruction:
          '這是國小數學「公開觀議課（說課、觀課或議課）」的紀錄。organizedMarkdown 請依序分節整理：「## 教學設計脈絡與說課重點」、「## 課堂觀察與學生學習表現」、「## 議課回饋與亮點」、「## 後續教學調整建議」。',
      };
    case 'workshop':
      return {
        label: '研習講座筆記',
        defaultCategory: '教師研習',
        instruction:
          '這是「教師專業研習或專題講座」的錄音整理。organizedMarkdown 請依序分節整理：「## 研習核心主題與理念」、「## 關鍵方法與實務案例」、「## 可帶回教室的教學策略」、「## 後續實踐行動清單」。',
      };
    case 'classroom':
      return {
        label: '課堂教學實錄',
        defaultCategory: '教學實踐',
        instruction:
          '這是「數學課堂現場教學與師生對話」的實錄整理。organizedMarkdown 請依序分節整理：「## 本節核心概念與提問設計」、「## 師生互動與學生思考亮點」、「## 迷思概念與即時引導」、「## 教學省思與延伸練習」。',
      };
    case 'meeting':
    default:
      return {
        label: '領域共備會議',
        defaultCategory: '領域會議',
        instruction:
          '這是國小數學「領域教學研究會／教師共備會議」的錄音整理。organizedMarkdown 請依序分節整理：「## 會議核心摘要」、「## 主要討論議題與教學共識」、「## 學生迷思與教材調整方向」、「## 待辦分工與下次追蹤事項」。',
      };
  }
}

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

const OWNER_ADMIN_EMAIL = 'g.fionne@gmail.com';

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(
      fs.readFileSync(cfgPath, 'utf-8'),
    ) as Partial<FirebaseAppletConfig>;
    if (!raw.apiKey || !raw.projectId || !raw.firestoreDatabaseId) return null;
    return {
      apiKey: raw.apiKey,
      projectId: raw.projectId,
      firestoreDatabaseId: raw.firestoreDatabaseId,
    };
  } catch {
    return null;
  }
}

async function verifyAdminRequest(
  req: Request,
): Promise<
  | {ok: true; email: string; uid: string}
  | {ok: false; status: number; error: string}
> {
  const authHeader = String(req.headers.authorization || '').trim();
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: '此功能僅限已登入之管理者使用，請先登入管理者帳號。',
    };
  }

  const fbConfig = loadFirebaseConfig();
  if (!fbConfig) {
    return {
      ok: false,
      status: 500,
      error: '伺服器尚未完成 Firebase 設定，無法驗證管理者身分。',
    };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({idToken}),
      },
    );

    if (!lookupRes.ok) {
      return {
        ok: false,
        status: 401,
        error: '登入憑證已過期或無效，請重新登入管理者帳號。',
      };
    }

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const fbUser = lookupData.users?.[0];
    const uid = String(fbUser?.localId || '').trim();
    const email = String(fbUser?.email || '').trim().toLowerCase();
    const emailVerified = Boolean(fbUser?.emailVerified);

    if (!uid || !email || !emailVerified) {
      return {
        ok: false,
        status: 403,
        error: '帳號尚未完成電子郵件驗證，無權使用管理者 AI 輔助功能。',
      };
    }

    if (email === OWNER_ADMIN_EMAIL) {
      return {ok: true, email, uid};
    }

    const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbConfig.projectId)}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(uid)}`;
    const adminDocRes = await fetch(adminDocUrl, {
      headers: {Authorization: `Bearer ${idToken}`},
    });

    if (adminDocRes.ok) {
      return {ok: true, email, uid};
    }

    return {
      ok: false,
      status: 403,
      error: '目前登入的帳號不具管理者權限，僅限網站管理者使用 AI 輔助功能。',
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: '驗證管理者身分時連線失敗，請稍後再試。',
    };
  }
}

async function verifyAdminOrSiteOwnerRequest(
  req: Request,
  siteSlug?: string,
): Promise<
  | {ok: true; email: string; uid: string}
  | {ok: false; status: number; error: string}
> {
  const adminResult = await verifyAdminRequest(req);
  if (adminResult.ok) return adminResult;

  const cleanSlug = String(siteSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(cleanSlug)) {
    return adminResult;
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  const fbConfig = loadFirebaseConfig();
  if (!idToken || !fbConfig) {
    return adminResult;
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({idToken}),
      },
    );
    if (!lookupRes.ok) return adminResult;

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const fbUser = lookupData.users?.[0];
    const uid = String(fbUser?.localId || '').trim();
    const email = String(fbUser?.email || '').trim().toLowerCase();
    if (!uid || !email || !fbUser?.emailVerified) return adminResult;

    const siteDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbConfig.projectId)}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents/teacherSites/${encodeURIComponent(cleanSlug)}`;
    const siteDocRes = await fetch(siteDocUrl, {
      headers: {Authorization: `Bearer ${idToken}`},
    });
    if (!siteDocRes.ok) return adminResult;

    const siteDoc = (await siteDocRes.json()) as {
      fields?: {
        ownerUid?: {stringValue?: string};
        status?: {stringValue?: string};
      };
    };
    if (
      siteDoc.fields?.ownerUid?.stringValue === uid &&
      siteDoc.fields?.status?.stringValue === 'active'
    ) {
      return {ok: true, email, uid};
    }
    return adminResult;
  } catch {
    return adminResult;
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const audioUploadSessions = new Map<string, AudioUploadSession>();

  const cleanupExpiredAudioSessions = () => {
    const now = Date.now();
    for (const [id, session] of audioUploadSessions.entries()) {
      if (now - session.createdAt > AUDIO_UPLOAD_SESSION_TTL_MS) {
        audioUploadSessions.delete(id);
        void fs.promises.unlink(session.tmpPath).catch(() => {});
      }
    }
  };

  app.post(
    '/api/ai/organize-audio/upload-init',
    express.json({limit: '64kb'}),
    async (req: Request, res: Response) => {
      cleanupExpiredAudioSessions();
      const body = (req.body || {}) as {
        mimeType?: string;
        fileName?: string;
      };
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }

      const cleanMimeType = normalizeAudioMimeType(
        String(body.mimeType ?? ''),
        body.fileName,
      );
      if (!cleanMimeType) {
        res.status(400).json({
          error:
            '不支援的音訊格式，請使用 MP3、M4A、WAV、WEBM、OGG、AAC 或 FLAC 音訊檔。',
        });
        return;
      }

      if (audioUploadSessions.size >= MAX_ACTIVE_AUDIO_SESSIONS) {
        res.status(429).json({
          error: '目前同時進行的錄音上傳作業過多，請稍後再試。',
        });
        return;
      }

      const uploadId = crypto.randomUUID();
      const fileName = String(body.fileName ?? 'audio').trim().slice(0, 180);
      const ext = getFileExtensionForMime(cleanMimeType);
      const tmpPath = path.join(os.tmpdir(), `pesmath-audio-${uploadId}${ext}`);

      try {
        await fs.promises.writeFile(tmpPath, Buffer.alloc(0));
        audioUploadSessions.set(uploadId, {
          id: uploadId,
          tmpPath,
          mimeType: cleanMimeType,
          fileName,
          ownerUid: authCheck.uid,
          totalBytes: 0,
          createdAt: Date.now(),
        });
        res.status(200).json({uploadId});
      } catch {
        res.status(500).json({error: '建立音訊暫存空間失敗，請稍後再試。'});
      }
    },
  );

  app.post(
    '/api/ai/organize-audio/upload-chunk',
    express.raw({limit: '16mb', type: 'application/octet-stream'}),
    async (req: Request, res: Response) => {
      const uploadId = String(
        req.query.uploadId || req.headers['x-upload-id'] || '',
      ).trim();
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }

      const session = audioUploadSessions.get(uploadId);
      if (!session || session.ownerUid !== authCheck.uid) {
        res.status(404).json({
          error: '音訊上傳階段已失效或不存在，請重新選擇檔案再試。',
        });
        return;
      }

      const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (chunk.byteLength === 0) {
        res.status(400).json({error: '接收到空的音訊資料分段。'});
        return;
      }
      if (session.totalBytes + chunk.byteLength > MAX_AUDIO_UPLOAD_BYTES) {
        audioUploadSessions.delete(uploadId);
        void fs.promises.unlink(session.tmpPath).catch(() => {});
        res.status(413).json({
          error: '音訊檔案總容量超過 200 MB 上限，請剪輯或壓縮後再上傳。',
        });
        return;
      }

      try {
        await fs.promises.appendFile(session.tmpPath, chunk);
        session.totalBytes += chunk.byteLength;
        res.status(200).json({receivedBytes: session.totalBytes});
      } catch {
        res.status(500).json({error: '寫入音訊分段失敗，請重新上傳。'});
      }
    },
  );

  app.post(
    '/api/ai/organize-audio/upload-abort',
    express.json({limit: '64kb'}),
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {uploadId?: string};
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }
      const uploadId = String(body.uploadId ?? '').trim();
      const session = audioUploadSessions.get(uploadId);
      if (session && session.ownerUid === authCheck.uid) {
        audioUploadSessions.delete(uploadId);
        await fs.promises.unlink(session.tmpPath).catch(() => {});
      }
      res.status(200).json({ok: true});
    },
  );

  app.post(
    '/api/ai/organize-audio/transcribe-upload',
    express.json({limit: '128kb'}),
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        uploadId?: string;
        scenario?: AudioOrganizeScenario;
        contextHint?: string;
        fileIndex?: number;
        totalFiles?: number;
        fileName?: string;
      };
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(500).json({
          error:
            '尚未偵測到伺服器端 GEMINI_API_KEY，請於 AI Studio 的 Settings > Secrets 面板確認金鑰設定。',
        });
        return;
      }

      const uploadId = String(body.uploadId ?? '').trim();
      const session = audioUploadSessions.get(uploadId);
      if (!session || session.ownerUid !== authCheck.uid) {
        res.status(404).json({
          error: '找不到對應的音訊檔案暫存紀錄，請重新上傳。',
        });
        return;
      }
      audioUploadSessions.delete(uploadId);

      const scenario: AudioOrganizeScenario =
        body.scenario === 'observation' ||
        body.scenario === 'workshop' ||
        body.scenario === 'classroom'
          ? body.scenario
          : 'meeting';
      const contextHint = String(body.contextHint ?? '').trim().slice(0, 600);
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      try {
        const stat = await fs.promises.stat(session.tmpPath);
        if (stat.size === 0) {
          res.status(400).json({error: '音訊檔案內容為空，無法進行轉錄。'});
          return;
        }

        const transcript = await transcribeAudioFileWithGemini({
          ai,
          filePath: session.tmpPath,
          fileSize: stat.size,
          mimeType: session.mimeType,
          fileName: String(body.fileName || session.fileName || 'audio'),
          scenario,
          contextHint,
          fileIndex:
            typeof body.fileIndex === 'number' ? body.fileIndex : undefined,
          totalFiles:
            typeof body.totalFiles === 'number' ? body.totalFiles : undefined,
        });

        if (!transcript) {
          res.status(502).json({
            error:
              '語音轉錄未產生文字內容（可能音訊過於安靜或無人聲），請確認錄音內容後再試。',
          });
          return;
        }

        res.status(200).json({transcript});
      } catch (err: unknown) {
        const formatted = formatFriendlyGeminiError(err, '語音轉錄');
        console.error('Gemini transcribe-upload error:', err);
        res.status(formatted.status).json({error: formatted.error});
      } finally {
        await fs.promises.unlink(session.tmpPath).catch(() => {});
      }
    },
  );

  app.post(
    '/api/ai/organize-audio',
    express.json({limit: '16mb'}),
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as OrganizeAudioRequestBody;
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(500).json({
          error:
            '尚未偵測到伺服器端 GEMINI_API_KEY，請於 AI Studio 的 Settings > Secrets 面板確認金鑰設定。',
        });
        return;
      }

      const mode: AudioOrganizeMode =
        body.mode === 'transcribe-only' || body.mode === 'organize-text'
          ? body.mode
          : 'transcribe-and-organize';
      const scenario: AudioOrganizeScenario =
        body.scenario === 'observation' ||
        body.scenario === 'workshop' ||
        body.scenario === 'classroom'
          ? body.scenario
          : 'meeting';
      const contextHint = String(body.contextHint ?? '').trim().slice(0, 600);
      let transcript = String(body.transcript ?? '').trim().slice(0, 200000);
      const audioCount =
        typeof body.audioCount === 'number' && body.audioCount > 1
          ? Math.floor(body.audioCount)
          : 1;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      try {
        if (mode !== 'organize-text') {
          const cleanMimeType = normalizeAudioMimeType(
            String(body.mimeType ?? ''),
          );
          if (!cleanMimeType) {
            res.status(400).json({
              error:
                '不支援的音訊格式，請使用 MP3、M4A、WAV、WEBM、OGG、AAC 或 FLAC 音訊檔。',
            });
            return;
          }

          const rawBase64 = String(body.audioBase64 ?? '')
            .replace(/^data:[^;]+;base64,/i, '')
            .replace(/\s+/g, '');
          if (!rawBase64) {
            res.status(400).json({
              error: '請先錄製音訊或選擇要整理的音訊檔案。',
            });
            return;
          }

          const audioBuffer = Buffer.from(rawBase64, 'base64');
          if (audioBuffer.byteLength === 0) {
            res.status(400).json({error: '音訊內容為空，無法進行轉錄。'});
            return;
          }

          const transcribePrompt = buildAudioTranscribePrompt({
            scenario,
            contextHint,
          });

          const transcribeRes = await runWithTransientRetry(
            'organize-audio-transcribe',
            () =>
              ai.models.generateContent({
                model: 'gemini-3.5-transcribe',
                contents: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: cleanMimeType,
                        data: rawBase64,
                      },
                    },
                    {text: transcribePrompt},
                  ],
                },
              }),
          );

          transcript = (transcribeRes.text ?? '').trim();
          if (!transcript) {
            res.status(502).json({
              error:
                '語音轉錄未產生文字內容（可能音訊過於安靜或無人聲），請確認錄音內容後再試。',
            });
            return;
          }
        }

        if (mode === 'transcribe-only') {
          res.status(200).json({transcript});
          return;
        }

        if (!transcript) {
          res.status(400).json({
            error: '請先提供逐字稿或文字紀錄，再進行重點整理。',
          });
          return;
        }

        const scenarioMeta = getAudioScenarioDirective(scenario);
        const organizePrompt = [
          `整理情境：${scenarioMeta.label}`,
          audioCount > 1
            ? `音訊數量：共 ${audioCount} 段錄音檔合併轉錄，請完整整合各段重點與討論脈絡。`
            : '',
          contextHint ? `主題／備註線索：${contextHint}` : '',
          '',
          '【完整逐字稿與原始筆記內容】',
          transcript.slice(0, 180000),
        ]
          .filter(Boolean)
          .join('\n');

        const organizeRes = await runTextModelWithFallback(
          'organize-audio',
          ({model, useThinkingLow, signal}) =>
            ai.models.generateContent({
              model,
              contents: organizePrompt,
              config: {
                abortSignal: signal,
                ...(useThinkingLow
                  ? {
                      thinkingConfig: {
                        thinkingLevel: ThinkingLevel.LOW,
                      },
                    }
                  : {}),
                systemInstruction:
                  '你是一位專精於台灣國小數學教育社群、公開觀議課與教師共備紀錄的資深編輯。' +
                  '請將提供的語音逐字稿（或筆記草稿）整理成可直接發布於教師教學社群網站的結構化文章與會議／課堂重點紀錄。' +
                  '一律使用繁體中文（台灣教育用語），語氣專業、清晰、具體，不可憑空捏造逐字稿中不存在的數字或決議。' +
                  scenarioMeta.instruction +
                  '\n補充格式規範：\n' +
                  '1. suggestedTitle：提供 1 個精煉、具體、適合刊登的標題（12 至 32 字內）。\n' +
                  '2. suggestedCategory：從「領域會議、公開授課、教學實踐、教師研習、數位工具、素養評量」中選出最適合的 1 至 2 個分類，若兩個請以半形逗號分隔。\n' +
                  '3. summary：以 40 至 90 字簡明概括本次錄音核心重點。\n' +
                  '4. keyHighlights：提煉 3 至 6 條最關鍵的教學發現、概念共識或課堂亮點。\n' +
                  '5. actionItems：整理 2 至 5 條具體可執行的後續待辦事項或教學調整（若逐字稿無明確分工，可寫成具體追蹤建議）。\n' +
                  '6. organizedMarkdown：產出排版美觀、條理分明的完整 Markdown 文章正文（使用 `##` 次標題、條列與重點粗體），可直接放入網站編輯器發布。',
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    suggestedTitle: {
                      type: Type.STRING,
                      description: '建議的文章或會議紀錄標題',
                    },
                    suggestedCategory: {
                      type: Type.STRING,
                      description:
                        '建議分類，例如「領域會議」、「公開授課」、「教師研習」或「教學實踐」',
                    },
                    summary: {
                      type: Type.STRING,
                      description: '40 至 90 字的核心摘要',
                    },
                    keyHighlights: {
                      type: Type.ARRAY,
                      items: {type: Type.STRING},
                      description: '3 至 6 條核心重點與亮點',
                    },
                    actionItems: {
                      type: Type.ARRAY,
                      items: {type: Type.STRING},
                      description: '2 至 5 條後續行動事項或教學建議',
                    },
                    organizedMarkdown: {
                      type: Type.STRING,
                      description: '可直接發布的完整繁體中文 Markdown 整理正文',
                    },
                  },
                  required: [
                    'suggestedTitle',
                    'suggestedCategory',
                    'summary',
                    'keyHighlights',
                    'actionItems',
                    'organizedMarkdown',
                  ],
                },
              },
            }),
        );

        const rawJson = (organizeRes.text ?? '').trim();
        if (!rawJson) {
          res.status(502).json({
            error: 'AI 整理重點時未回傳內容，請點擊「重新整理」再試一次。',
          });
          return;
        }

        const parsed =
          parseGeminiJsonPayload<Partial<OrganizedAudioResult>>(rawJson);
        if (!parsed) {
          res.status(502).json({
            error: 'AI 回傳的結構化格式異常，請點擊「重新整理」再試一次。',
          });
          return;
        }

        const keyHighlights = Array.isArray(parsed.keyHighlights)
          ? parsed.keyHighlights
              .map((s) => String(s ?? '').trim())
              .filter(Boolean)
              .slice(0, 8)
          : [];
        const actionItems = Array.isArray(parsed.actionItems)
          ? parsed.actionItems
              .map((s) => String(s ?? '').trim())
              .filter(Boolean)
              .slice(0, 8)
          : [];

        const summaryText =
          String(parsed.summary ?? '').trim() || transcript.slice(0, 85);
        const fallbackMarkdown = [
          summaryText ? `## 核心摘要\n\n${summaryText}` : '',
          keyHighlights.length > 0
            ? `## 關鍵亮點與共識\n\n${keyHighlights.map((item) => `- ${item}`).join('\n')}`
            : '',
          actionItems.length > 0
            ? `## 後續待辦與調整方向\n\n${actionItems.map((item) => `- ${item}`).join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const organized: OrganizedAudioResult = {
          suggestedTitle:
            String(parsed.suggestedTitle ?? '').trim() ||
            contextHint ||
            `${scenarioMeta.label}整理紀錄`,
          suggestedCategory:
            String(parsed.suggestedCategory ?? '').trim() ||
            scenarioMeta.defaultCategory,
          summary: summaryText,
          keyHighlights,
          actionItems,
          organizedMarkdown:
            String(parsed.organizedMarkdown ?? '').trim() ||
            fallbackMarkdown ||
            transcript,
        };

        res.status(200).json({transcript, organized});
      } catch (err: unknown) {
        const formatted = formatFriendlyGeminiError(err, '錄音整理');
        console.error('Gemini organize-audio error:', err);
        res.status(formatted.status).json({error: formatted.error});
      }
    },
  );

  app.post(
    '/api/ai/analyze-resource-pdf',
    express.json({limit: '12mb'}),
    async (req: Request, res: Response) => {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(500).json({
          error:
            '尚未偵測到伺服器端 GEMINI_API_KEY，請於 AI Studio 的 Settings > Secrets 面板確認金鑰設定。',
        });
        return;
      }

      const body = (req.body || {}) as {
        mode?: 'single-pass' | 'extract-pages' | 'synthesize';
        title?: string;
        resourceType?: string;
        gradeBand?: string;
        author?: string;
        publishedAt?: string;
        totalPages?: number;
        existingSummary?: string;
        pages?: Array<{
          pageNumber?: number;
          textSnippet?: string;
          imageBase64?: string;
          mimeType?: string;
        }>;
        extractedPages?: Array<{
          pageNumber?: number;
          title?: string;
          brief?: string;
        }>;
        metadataNotes?: string[];
      };

      const mode =
        body.mode === 'extract-pages' || body.mode === 'synthesize'
          ? body.mode
          : 'single-pass';
      const title = String(body.title ?? '').trim().slice(0, 200);
      const resourceType = String(body.resourceType ?? '專題講座')
        .trim()
        .slice(0, 40);
      const gradeBand = String(body.gradeBand ?? '').trim().slice(0, 40);
      const author = String(body.author ?? '').trim().slice(0, 80);
      const publishedAt = String(body.publishedAt ?? '').trim().slice(0, 40);
      const totalPages = Math.max(
        1,
        Math.min(500, Math.round(Number(body.totalPages) || 0)),
      );
      const existingSummary = String(body.existingSummary ?? '')
        .trim()
        .slice(0, 800);

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const sanitizeBase64Image = (raw?: string): string => {
        const s = String(raw ?? '').trim();
        if (!s) return '';
        const commaIdx = s.indexOf(',');
        const cleaned = commaIdx >= 0 && s.startsWith('data:')
          ? s.slice(commaIdx + 1)
          : s;
        return /^[A-Za-z0-9+/=\s]+$/.test(cleaned)
          ? cleaned.replace(/\s+/g, '')
          : '';
      };

      const buildMultimodalInputs = (
        pagesInput: NonNullable<typeof body.pages>,
        headerText: string,
      ) => {
        const parts: Array<
          | {type: 'text'; text: string}
          | {type: 'image'; mime_type: string; data: string}
        > = [{type: 'text', text: headerText}];

        let validImageCount = 0;
        let validTextCount = 0;

        for (const p of pagesInput.slice(0, 12)) {
          const pageNum = Math.max(1, Math.round(Number(p.pageNumber) || 1));
          const snippet = String(p.textSnippet ?? '').trim().slice(0, 900);
          const imageData = sanitizeBase64Image(p.imageBase64);
          const mimeType =
            p.mimeType === 'image/png' || p.mimeType === 'image/webp'
              ? p.mimeType
              : 'image/jpeg';

          parts.push({
            type: 'text',
            text: snippet
              ? `【第 ${pageNum} 頁】文字層摘要：\n${snippet}`
              : `【第 ${pageNum} 頁】（純圖片／簡報頁面，請直接閱讀圖片內容）`,
          });
          if (snippet) validTextCount += 1;
          if (imageData && imageData.length < 1_500_000) {
            parts.push({
              type: 'image',
              mime_type: mimeType,
              data: imageData,
            });
            validImageCount += 1;
          }
        }

        return {parts, validImageCount, validTextCount};
      };

      try {
        if (mode === 'extract-pages') {
          const rawPages = Array.isArray(body.pages) ? body.pages : [];
          if (rawPages.length === 0) {
            res.status(400).json({error: '未收到可供辨識的 PDF 頁面資料。'});
            return;
          }
          const headerText = [
            `請閱讀以下教學簡報／文件（${resourceType}：${title || '未命名資源'}，全 ${totalPages} 頁）的部份頁面，為「每一頁」萃取出清楚、精準的繁體中文目錄標題與簡短重點。`,
            '規則：',
            '1. 必須保留每一頁原本的 pageNumber，不可跳漏任何一頁。',
            '2. title 請用台灣教育現場習慣的繁體中文精簡表述（約 10～36 字），例如「封面：...」、「講座大綱：...」、「01 自我介紹：...」、「實作步驟：...」。',
            '3. brief 用 1 句簡短說明該頁重點（供後續彙整摘要使用）。',
            '4. 若本批頁面出現明確的講題、日期、對象、講者、地點、單位、講師經歷、主辦/網站等實際資訊，請列在 metadataNotes 中（嚴禁猜測或捏造沒看到的資訊）。',
          ].join('\n');

          const {parts, validImageCount, validTextCount} = buildMultimodalInputs(
            rawPages,
            headerText,
          );
          if (validImageCount === 0 && validTextCount === 0) {
            res.status(400).json({error: '此批頁面沒有可用的圖片或文字內容。'});
            return;
          }

          const interaction = await runTextModelWithFallback(
            'analyze-pdf-pages',
            ({model, useThinkingLow, useThinkingMinimal, signal, timeoutMs}) =>
              ai.interactions.create(
                {
                  model,
                  input: parts,
                  store: false,
                  system_instruction:
                    '你是一位擅長整理台灣國小教育專題講座簡報與電子書的課程編輯。請嚴格依據看到的頁面文字與畫面內容萃取出每一頁的標題與重點，使用繁體中文，絕對不可憑空編造人名、日期、校名或頁碼。',
                  ...(useThinkingMinimal
                    ? {generation_config: {thinking_level: 'minimal'}}
                    : useThinkingLow
                      ? {generation_config: {thinking_level: 'low'}}
                      : {}),
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: {
                      type: 'object',
                      properties: {
                        pageEntries: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              pageNumber: {type: 'integer'},
                              title: {type: 'string'},
                              brief: {type: 'string'},
                            },
                            required: ['pageNumber', 'title', 'brief'],
                          },
                        },
                        metadataNotes: {
                          type: 'array',
                          items: {type: 'string'},
                        },
                      },
                      required: ['pageEntries', 'metadataNotes'],
                    },
                  },
                },
                {
                  timeout_ms: timeoutMs,
                  retries: {strategy: 'none'},
                  fetch_options: {signal},
                },
              ),
          );

          const parsed = parseGeminiJsonPayload<{
            pageEntries?: Array<{
              pageNumber?: number;
              title?: string;
              brief?: string;
            }>;
            metadataNotes?: string[];
          }>((interaction.output_text ?? '').trim());

          const pageEntries = Array.isArray(parsed?.pageEntries)
            ? parsed.pageEntries
                .map((e) => ({
                  pageNumber: Math.max(1, Math.round(Number(e.pageNumber) || 0)),
                  title: String(e.title ?? '').trim().slice(0, 80),
                  brief: String(e.brief ?? '').trim().slice(0, 180),
                }))
                .filter((e) => e.pageNumber >= 1 && e.title.length > 0)
            : [];
          const metadataNotes = Array.isArray(parsed?.metadataNotes)
            ? parsed.metadataNotes
                .map((n) => String(n ?? '').trim().slice(0, 160))
                .filter(Boolean)
            : [];

          if (pageEntries.length === 0) {
            res.status(502).json({
              error: 'AI 未能順利辨識此批 PDF 頁面的標題，請稍後再試一次。',
            });
            return;
          }

          res.status(200).json({pageEntries, metadataNotes});
          return;
        }

        // 'single-pass' or 'synthesize'
        const isSinglePass = mode === 'single-pass';
        const contextLines = [
          `資源標題：${title || '未命名資源'}`,
          `資源分類：${resourceType}`,
          gradeBand ? `適用年段：${gradeBand}` : '',
          author ? `作者／講者欄位：${author}` : '',
          publishedAt ? `發布日期欄位：${publishedAt}` : '',
          `PDF 總頁數：全 ${totalPages} 頁`,
          existingSummary ? `原有摘要參考：${existingSummary}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        let promptParts: Array<
          | {type: 'text'; text: string}
          | {type: 'image'; mime_type: string; data: string}
        >;

        if (isSinglePass) {
          const rawPages = Array.isArray(body.pages) ? body.pages : [];
          if (rawPages.length === 0) {
            res.status(400).json({error: '未收到可供分析的 PDF 頁面資料。'});
            return;
          }
          const headerText = [
            '請參考以下教學資源 PDF 的每一頁畫面與文字內容，整理成與專業專題講座導讀完全一致的結構化資料：',
            contextLines,
            '',
            '輸出欄位規範：',
            '1. summary：一段精煉、有條理的繁體中文總覽摘要（約 120～240 字），說明主題背景、頁數（全 N 頁）、主講／作者（僅限畫面或欄位明確出現者）與涵蓋的核心重點。不要使用 Markdown 符號。',
            '2. infoBullets：陣列（3～8 項），每項含 label 與 value（例如 label="講題" / "日期" / "對象" / "講者" / "單位" / "適用年段" / "核心工具" 等），僅填寫有明確依據的資訊，絕不捏造。',
            '3. pageEntries：陣列，必須為每一頁產生一筆精準目錄（pageNumber 對應原頁碼，title 約 10～36 字，例如「封面：...」、「01 單元介紹：...」、「實作流程：...」）。',
            '4. keyTakeaways：陣列（3～5 項），每項含 heading（2～10 字主題）與 description（1～2 句精煉說明）。',
            '5. suggestedTags：逗號分隔的 4～6 個繁體中文標籤（例如：跨領域, Scratch, 素養導向）。',
          ].join('\n');

          const built = buildMultimodalInputs(rawPages, headerText);
          if (built.validImageCount === 0 && built.validTextCount === 0) {
            res.status(400).json({error: 'PDF 沒有可用的圖片或文字內容可供分析。'});
            return;
          }
          promptParts = built.parts;
        } else {
          const extractedPages = Array.isArray(body.extractedPages)
            ? body.extractedPages
            : [];
          const metadataNotes = Array.isArray(body.metadataNotes)
            ? body.metadataNotes
            : [];
          if (extractedPages.length === 0) {
            res.status(400).json({error: '缺少逐頁辨識資料，無法彙整導讀。'});
            return;
          }
          const pageLines = extractedPages
            .map(
              (p) =>
                `- 第 ${Math.max(1, Math.round(Number(p.pageNumber) || 1))} 頁：${String(p.title ?? '').trim()}${p.brief ? `（${String(p.brief).trim()}）` : ''}`,
            )
            .join('\n');
          const metaLines = metadataNotes
            .map((m) => `- ${String(m ?? '').trim()}`)
            .filter((m) => m.length > 2)
            .join('\n');

          promptParts = [
            {
              type: 'text',
              text: [
                '請依據下列逐頁辨識結果，彙整成專業的繁體中文專題講座／教學資源導讀資料：',
                contextLines,
                metaLines ? `\n【畫面萃取出之基本資訊線索】\n${metaLines}` : '',
                `\n【逐頁辨識結果】\n${pageLines}`,
                '',
                '輸出欄位規範：',
                '1. summary：一段精煉、流暢的繁體中文總覽摘要（約 120～240 字），說明主題脈絡、頁數（全 N 頁）、主講／對象（僅限線索或欄位明確出現者）與涵蓋的核心章節重點。不要使用 Markdown 符號。',
                '2. infoBullets：陣列（3～8 項），每項含 label 與 value（例如「講題」「日期」「對象」「講者」「單位」「適用年段」「重點工具」），嚴格依據已知線索撰寫，絕不可臆測或捏造。',
                '3. pageEntries：保留並微調全部頁碼（pageNumber 與 title），讓每一頁標題語氣統一、精簡有重點（約 10～36 字），呈現如正式簡報目錄導覽般的質感。',
                '4. keyTakeaways：陣列（3～5 項），每項含 heading 與 description，提煉整份簡報／電子書的核心教學重點。',
                '5. suggestedTags：逗號分隔的 4～6 個繁體中文標籤。',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ];
        }

        const interaction = await runTextModelWithFallback(
          'synthesize-pdf-guide',
          ({model, useThinkingLow, useThinkingMinimal, signal, timeoutMs}) =>
            ai.interactions.create(
              {
                model,
                input: promptParts,
                store: false,
                system_instruction:
                  '你是一位任職於台灣國小的資深課程編輯，擅長將專題講座簡報與教學電子書整理成結構清晰、可直接作為網站導讀與跳頁目錄的高品質繁體中文指南。絕對不可憑空編造資料中沒有的人名、年份、校名、網址或數據。',
                ...(useThinkingMinimal
                  ? {generation_config: {thinking_level: 'minimal'}}
                  : useThinkingLow
                    ? {generation_config: {thinking_level: 'low'}}
                    : {}),
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: {
                    type: 'object',
                    properties: {
                      summary: {type: 'string'},
                      infoBullets: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            label: {type: 'string'},
                            value: {type: 'string'},
                          },
                          required: ['label', 'value'],
                        },
                      },
                      pageEntries: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            pageNumber: {type: 'integer'},
                            title: {type: 'string'},
                          },
                          required: ['pageNumber', 'title'],
                        },
                      },
                      keyTakeaways: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            heading: {type: 'string'},
                            description: {type: 'string'},
                          },
                          required: ['heading', 'description'],
                        },
                      },
                      suggestedTags: {type: 'string'},
                    },
                    required: [
                      'summary',
                      'infoBullets',
                      'pageEntries',
                      'keyTakeaways',
                      'suggestedTags',
                    ],
                  },
                },
              },
              {
                timeout_ms: timeoutMs,
                retries: {strategy: 'none'},
                fetch_options: {signal},
              },
            ),
        );

        const parsed = parseGeminiJsonPayload<{
          summary?: string;
          infoBullets?: Array<{label?: string; value?: string}>;
          pageEntries?: Array<{pageNumber?: number; title?: string}>;
          keyTakeaways?: Array<{heading?: string; description?: string}>;
          suggestedTags?: string;
        }>((interaction.output_text ?? '').trim());

        const summary = String(parsed?.summary ?? '').trim();
        const infoBullets = Array.isArray(parsed?.infoBullets)
          ? parsed.infoBullets
              .map((b) => ({
                label: String(b.label ?? '').trim().slice(0, 24),
                value: String(b.value ?? '').trim().slice(0, 180),
              }))
              .filter((b) => b.label && b.value)
          : [];
        const pageEntries = Array.isArray(parsed?.pageEntries)
          ? parsed.pageEntries
              .map((e) => ({
                pageNumber: Math.max(1, Math.round(Number(e.pageNumber) || 0)),
                title: String(e.title ?? '').trim().slice(0, 90),
              }))
              .filter((e) => e.pageNumber >= 1 && e.title)
              .sort((a, b) => a.pageNumber - b.pageNumber)
          : [];
        const keyTakeaways = Array.isArray(parsed?.keyTakeaways)
          ? parsed.keyTakeaways
              .map((k) => ({
                heading: String(k.heading ?? '').trim().slice(0, 32),
                description: String(k.description ?? '').trim().slice(0, 240),
              }))
              .filter((k) => k.heading && k.description)
          : [];
        const suggestedTags = String(parsed?.suggestedTags ?? '').trim();

        if (!summary && pageEntries.length === 0) {
          res.status(502).json({
            error: 'AI 整理未產生有效摘要與目錄，請再試一次。',
          });
          return;
        }

        res.status(200).json({
          summary,
          infoBullets,
          pageEntries,
          keyTakeaways,
          suggestedTags,
        });
      } catch (err: unknown) {
        const formatted = formatFriendlyGeminiError(err, 'AI PDF 導讀目錄分析');
        console.error('Gemini analyze-resource-pdf error:', err);
        res.status(formatted.status).json({error: formatted.error});
      }
    },
  );

  app.use(express.json({limit: '1mb'}));

  app.post('/api/ai/generate-slides', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({error: authCheck.error});
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error:
          '尚未偵測到伺服器端 GEMINI_API_KEY，請於 AI Studio 的 Settings > Secrets 面板確認金鑰設定。',
      });
      return;
    }

    const body = (req.body || {}) as GenerateSlidesRequestBody;
    const rawContent = String(body.content ?? '');
    const title = String(body.title ?? '').trim();
    const summary = stripNoisyHtmlToReadableText(String(body.summary ?? ''));
    const cleanedContent = stripNoisyHtmlToReadableText(rawContent).slice(0, 36000);
    const author = String(body.author ?? '').trim();
    const academicYear = String(body.academicYear ?? '').trim();
    const category = String(body.category ?? '').trim();
    const publishedAt = String(body.publishedAt ?? '').trim();
    const embedUrl = String(body.embedUrl ?? '').trim();
    const embedLabel = String(body.embedLabel ?? '').trim();
    const coverImageUrl = String(body.coverImageUrl ?? '').trim();
    const audienceStyle: AudienceStyle =
      body.audienceStyle === 'co-prep' ? 'co-prep' : 'teaching';
    const slideCountMode: SlideCountMode =
      body.slideCountMode === 'compact' ||
      body.slideCountMode === 'standard' ||
      body.slideCountMode === 'detailed'
        ? body.slideCountMode
        : 'auto';
    const mediaCatalog = extractArticleMediaCatalog({
      content: rawContent,
      coverImageUrl,
      embedUrl,
      embedLabel,
      title,
    });
    const mediaById = new Map(
      mediaCatalog.map((item) => [item.id.toUpperCase(), item]),
    );
    const adaptivePlan = estimateAdaptiveSlidePlan({
      cleanedContent,
      summary,
      title,
      audienceStyle,
    });
    const countDirective = getSlideCountDirective(slideCountMode, adaptivePlan);

    if (!title && !cleanedContent && !summary) {
      res.status(400).json({
        error: '這篇文章目前沒有足夠的文字內容可供整理為簡報。',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const mediaCatalogText =
      mediaCatalog.length > 0
        ? [
            '【文章圖文／影片／外部連結清單（請積極配對到最對應的投影片上）】',
            ...mediaCatalog.map(
              (m) =>
                `- ${m.id} [${m.kind === 'image' ? '圖片' : m.kind === 'video' ? '影片' : '外部連結'}] ${m.caption}（網址：${m.url}）`,
            ),
          ].join('\n')
        : '';

    const userPrompt = [
      `簡報風格定位：${getStyleDirective(audienceStyle)}`,
      `簡報頁數設定：${countDirective.label}`,
      countDirective.instruction,
      '',
      '【期刊文章基本資料】',
      `標題：${title || '未命名文章'}`,
      academicYear ? `學年度：${academicYear}` : '',
      category ? `分類：${category}` : '',
      author ? `撰稿與彙整：${author}` : '',
      publishedAt ? `發布日期：${publishedAt}` : '',
      embedLabel ? `隨附數位資源：${embedLabel}` : '',
      summary ? `文章摘要：${summary}` : '',
      mediaCatalogText,
      '',
      '【期刊全文內容】',
      cleanedContent || summary || title,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const minTimeoutMs =
        countDirective.targetMaxSlides >= 18
          ? 45000
          : countDirective.targetMaxSlides >= 12
            ? 35000
            : 25000;
      const interaction = await runTextModelWithFallback(
        'generate-slides',
        ({model, useThinkingLow, useThinkingMinimal, signal, timeoutMs}) =>
          ai.interactions.create(
            {
              model,
              input: userPrompt,
              store: false,
              system_instruction:
                '你是一位專精於台灣國小數學教學與公開授課的教學設計顧問與簡報架構師。' +
                '請使用繁體中文（台灣教育用語），嚴格依照使用者指定的「簡報模式」（現場投影大字精簡版 vs 共備說課詳細手冊版）決定每頁字數密度，並嚴格遵守使用者指定的「簡報頁數設定」來決定總投影片數量，將單篇教學期刊內容完整轉化為投影片。' +
                `\n${countDirective.instruction}\n` +
                '共通規則：\n' +
                '1. 第 1 張投影片必須是 slideType="cover" 的封面頁，heading 為精煉簡報主標題，bullets 放入 2 至 3 個核心聚焦詞句（不要冗長句子）。\n' +
                '2. 後續投影片請依教學邏輯編排（overview / steps / highlights / takeaway），最後一張建議使用 slideType="takeaway" 做總結，每張只講一個明確主題。\n' +
                '3. 若是「現場投影模式」，每張 bullets 嚴格限制 2 至 3 條、每條 8 至 18 字，方便從教室最後一排清楚閱讀，切忌把長文章塞在同一頁，遇到大量重點時請拆分成多張連續投影片。\n' +
                '4. 若是「共備說課模式」，每張 bullets 放 3 至 5 條完整教學分析（16 至 36 字），並在 highlightBox 具體點出「學生迷思」與「關鍵提問」。\n' +
                '5. speakerNotes 提供給講者在講台或共備時的口頭提醒（2 至 3 句）。\n' +
                '6. 若【文章圖文／影片／外部連結清單】中有圖片、影片或互動資源，請務必在講解該段概念、示範步驟或案例的投影片填上對應編號（例如 mediaRef="M1"，搭配簡短說明 mediaCaption），讓簡報同時呈現原文章的圖解、影片與外部工具，不要只做純文字簡報；若該頁不需要媒體則將 mediaRef 留空字串 ""。',
              ...(useThinkingMinimal
                ? {
                    generation_config: {
                      thinking_level: 'minimal',
                    },
                  }
                : useThinkingLow
                  ? {
                      generation_config: {
                        thinking_level: 'low',
                      },
                    }
                  : {}),
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    deckTitle: {
                      type: 'string',
                      description: '整份簡報的精簡主標題',
                    },
                    deckSubtitle: {
                      type: 'string',
                      description: '簡報副標題，點出單元對象或核心教學主軸',
                    },
                    slides: {
                      type: 'array',
                      description: countDirective.schemaDescription,
                      items: {
                        type: 'object',
                        properties: {
                          slideType: {
                            type: 'string',
                            description:
                              '投影片版型類型，必須為 cover, overview, steps, highlights, takeaway 其一',
                          },
                          kicker: {
                            type: 'string',
                            description: '投影片頂部的簡短段落標籤（2 至 8 字）',
                          },
                          heading: {
                            type: 'string',
                            description: '該張投影片的清晰大標題',
                          },
                          bullets: {
                            type: 'array',
                            items: {type: 'string'},
                            description: '3 至 5 條精簡投影重點，每條不超過 36 字',
                          },
                          highlightBox: {
                            type: 'string',
                            description:
                              '該頁的一句核心提示、教學金句或學生思考提問（選填，可為空字串）',
                          },
                          speakerNotes: {
                            type: 'string',
                            description: '給主講者參考的 2 至 3 句口頭講稿',
                          },
                          mediaRef: {
                            type: 'string',
                            description:
                              '對應【文章圖文／影片／外部連結清單】的編號（例如 M1、M2），不配圖或無媒體時留空字串 ""',
                          },
                          mediaCaption: {
                            type: 'string',
                            description:
                              '若指定了 mediaRef，填入 6 至 24 字的圖說、影片標題或資源用途提示，否則留空字串 ""',
                          },
                        },
                        required: [
                          'slideType',
                          'kicker',
                          'heading',
                          'bullets',
                          'highlightBox',
                          'speakerNotes',
                          'mediaRef',
                          'mediaCaption',
                        ],
                      },
                    },
                  },
                  required: ['deckTitle', 'deckSubtitle', 'slides'],
                },
              },
            },
            {
              timeout_ms: timeoutMs,
              retries: {strategy: 'none'},
              fetch_options: {signal},
            },
          ),
        {minTimeoutMs},
      );

      const rawJson = (interaction.output_text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'AI 未回傳有效簡報內容，請再試一次。',
        });
        return;
      }

      const parsed = parseGeminiJsonPayload<
        Partial<{
          deckTitle: string;
          deckSubtitle: string;
          slides: Array<
            Partial<GeneratedSlide> & {
              mediaRef?: string;
            }
          >;
        }>
      >(rawJson);
      if (!parsed) {
        res.status(502).json({
          error: 'AI 回傳的投影片格式不完整，請點擊「重新生成」再試一次。',
        });
        return;
      }
      const validTypes = new Set([
        'cover',
        'overview',
        'steps',
        'highlights',
        'takeaway',
      ]);

      const slides: GeneratedSlide[] = Array.isArray(parsed.slides)
        ? parsed.slides
            .filter((s) => s && (s.heading || (s.bullets && s.bullets.length)))
            .map((s, idx) => {
              const rawRef = String(s.mediaRef ?? '')
                .replace(/[\[\]]/g, '')
                .trim()
                .toUpperCase();
              const matchedMedia = rawRef ? mediaById.get(rawRef) : undefined;
              const customCap = String(s.mediaCaption ?? '').trim().slice(0, 80);
              return {
                slideType:
                  idx === 0
                    ? 'cover'
                    : validTypes.has(String(s.slideType))
                      ? (s.slideType as GeneratedSlide['slideType'])
                      : 'highlights',
                kicker: String(s.kicker ?? '').trim() || `第 ${idx + 1} 頁`,
                heading: String(s.heading ?? '').trim() || title || '教學重點',
                bullets: Array.isArray(s.bullets)
                  ? s.bullets
                      .map((b) => String(b ?? '').trim())
                      .filter(Boolean)
                      .slice(0, 6)
                  : [],
                highlightBox: String(s.highlightBox ?? '').trim(),
                speakerNotes: String(s.speakerNotes ?? '').trim(),
                ...(matchedMedia
                  ? {
                      mediaUrl: matchedMedia.url,
                      mediaKind: matchedMedia.kind,
                      mediaCaption: customCap || matchedMedia.caption,
                    }
                  : {}),
              };
            })
            .slice(0, 35)
        : [];

      // Deterministic backfill: if article had real images/videos/links and AI left all content slides text-only,
      // evenly map the extracted media items onto content slides so multimedia articles remain rich and visual.
      if (slides.length > 1 && mediaCatalog.length > 0) {
        const contentSlidesWithMedia = slides
          .slice(1)
          .filter((s) => Boolean(s.mediaUrl)).length;
        if (contentSlidesWithMedia === 0) {
          const contentCount = slides.length - 1;
          const itemsToAttach = mediaCatalog.slice(0, contentCount);
          itemsToAttach.forEach((mediaItem, mIdx) => {
            const targetIdx =
              1 +
              Math.min(
                contentCount - 1,
                Math.floor((mIdx * contentCount) / itemsToAttach.length),
              );
            if (!slides[targetIdx].mediaUrl) {
              slides[targetIdx].mediaUrl = mediaItem.url;
              slides[targetIdx].mediaKind = mediaItem.kind;
              slides[targetIdx].mediaCaption = mediaItem.caption;
            }
          });
        }
      }

      if (slides.length === 0) {
        res.status(502).json({
          error: 'AI 回傳的投影片格式不完整，請點擊「重新生成」再試一次。',
        });
        return;
      }

      const result: GeneratedDeck = {
        deckTitle: String(parsed.deckTitle ?? '').trim() || title,
        deckSubtitle:
          String(parsed.deckSubtitle ?? '').trim() ||
          summary ||
          'PesMath 數學教學社群 · 單篇精華簡報',
        slides,
      };

      res.status(200).json(result);
    } catch (err: unknown) {
      const formatted = formatFriendlyGeminiError(err, '生成簡報');
      console.error('Gemini generate-slides error:', err);
      res.status(formatted.status).json({error: formatted.error});
    }
  });

  app.post(
    '/api/ai/organize-meeting-minutes',
    async (req: Request, res: Response) => {
      const authCheck = await verifyAdminRequest(req);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({error: authCheck.error});
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(500).json({
          error:
            '尚未偵測到伺服器端 GEMINI_API_KEY，請於 AI Studio 的 Settings > Secrets 面板確認金鑰設定。',
        });
        return;
      }

      const body = (req.body || {}) as {
        title?: string;
        summary?: string;
        content?: string;
        academicYear?: string;
        category?: string;
        author?: string;
        meetingDate?: string;
        location?: string;
      };

      const title = String(body.title ?? '').trim();
      const summary = String(body.summary ?? '').trim();
      const cleanedContent = stripNoisyHtmlToReadableText(
        String(body.content ?? ''),
      ).slice(0, 20000);
      const academicYear = String(body.academicYear ?? '').trim();
      const category = String(body.category ?? '').trim();
      const author = String(body.author ?? '').trim();
      const meetingDate = String(body.meetingDate ?? '').trim();
      const location = String(body.location ?? '').trim();

      if (!title && !summary && !cleanedContent) {
        res.status(400).json({
          error: '這篇文章目前沒有足夠的文字內容可供整理會議摘要與討論緣起。',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const userPrompt = [
        '請根據下列國小教學社群紀錄／文章內容，分別撰寫正式會議記錄中「（一）會議摘要」與「（二）討論緣起」兩段文字：',
        '',
        `文章 / 會議名稱：${title || '未命名會議紀錄'}`,
        academicYear ? `學年度：${academicYear}` : '',
        category ? `分類：${category}` : '',
        author ? `紀錄 / 作者：${author}` : '',
        meetingDate ? `時間：${meetingDate}` : '',
        location ? `地點：${location}` : '',
        summary ? `原文摘要欄位：${summary}` : '',
        '',
        '【正文內容】',
        cleanedContent || summary || title,
      ]
        .filter(Boolean)
        .join('\n');

      try {
        const interaction = await runTextModelWithFallback(
          'organize-meeting-minutes',
          ({model, useThinkingLow, useThinkingMinimal, signal, timeoutMs}) =>
            ai.interactions.create(
              {
                model,
                input: userPrompt,
                store: false,
                system_instruction:
                  '你是一位任職於台灣國小教務處與數學教學研究會的資深行政與課程編輯。' +
                  '請嚴格依據提供的資料，整理成可正式歸檔呈核的公文體會議記錄前置段落，使用繁體中文（台灣教育公文慣用語），語氣精煉、客觀、流暢。' +
                  '絕對不可憑空捏造原文沒有的人名、日期、班級、量化成績或具體決議。' +
                  '\n欄位撰寫規範：\n' +
                  '1. meetingSummary（會議摘要，約 60 至 120 字）：簡明扼要總結本次會議或研討涵蓋的核心主軸、重點流程與主要產出或共識，不要只複製貼上片段文字，也不要包含 Markdown 符號。\n' +
                  '2. discussionOrigin（討論緣起，約 70 至 140 字）：說明召開本次會議或共備的背景脈絡、教育／現場教學需求與欲解決之課題，與會議摘要有所區隔而非重複同一段話，不要包含 Markdown 符號。',
                ...(useThinkingMinimal
                  ? {
                      generation_config: {
                        thinking_level: 'minimal',
                      },
                    }
                  : useThinkingLow
                    ? {
                        generation_config: {
                          thinking_level: 'low',
                        },
                      }
                    : {}),
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: {
                    type: 'object',
                    properties: {
                      meetingSummary: {
                        type: 'string',
                        description: '60至120字的正式公文體會議摘要（純文字）',
                      },
                      discussionOrigin: {
                        type: 'string',
                        description: '70至140字的正式公文體討論緣起（純文字）',
                      },
                    },
                    required: ['meetingSummary', 'discussionOrigin'],
                  },
                },
              },
              {
                timeout_ms: timeoutMs,
                retries: {strategy: 'none'},
                fetch_options: {signal},
              },
            ),
        );

        const rawJson = (interaction.output_text ?? '').trim();
        const parsed = parseGeminiJsonPayload<{
          meetingSummary?: string;
          discussionOrigin?: string;
        }>(rawJson);

        const meetingSummary = String(parsed?.meetingSummary ?? '').trim();
        const discussionOrigin = String(parsed?.discussionOrigin ?? '').trim();

        if (!meetingSummary || !discussionOrigin) {
          res.status(502).json({
            error: 'AI 整理未產生完整段落，請點擊「AI 智慧潤飾」再試一次。',
          });
          return;
        }

        res.status(200).json({meetingSummary, discussionOrigin});
      } catch (err: unknown) {
        const formatted = formatFriendlyGeminiError(err, 'AI 潤飾整理');
        console.error('Gemini organize-meeting-minutes error:', err);
        res.status(formatted.status).json({error: formatted.error});
      }
    },
  );

  interface GuideCatalogCandidateInput {
    id?: string;
    kind?: string;
    title?: string;
    category?: string;
    gradeBand?: string;
    tags?: string;
    summary?: string;
    chapterMatches?: string;
    isFeatured?: boolean;
    hasDeck?: boolean;
  }

  interface GuideHistoryTurnInput {
    role?: string;
    text?: string;
  }

  interface GuideAssistantResponsePayload {
    reply: string;
    recommendations: Array<{
      id: string;
      reason: string;
    }>;
    followUpPrompts: string[];
    matchedKeywords: string[];
  }

  const GUIDE_RATE_WINDOW_MS = 60_000;
  const GUIDE_RATE_MAX_REQUESTS = 24;
  const guideRateBuckets = new Map<string, number[]>();

  const checkGuideRateLimit = (clientKey: string): boolean => {
    const now = Date.now();
    const cutoff = now - GUIDE_RATE_WINDOW_MS;
    const prev = guideRateBuckets.get(clientKey) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= GUIDE_RATE_MAX_REQUESTS) {
      guideRateBuckets.set(clientKey, recent);
      return false;
    }
    recent.push(now);
    guideRateBuckets.set(clientKey, recent);
    if (guideRateBuckets.size > 500) {
      for (const [k, list] of guideRateBuckets.entries()) {
        if (list.every((ts) => ts <= cutoff)) {
          guideRateBuckets.delete(k);
        }
      }
    }
    return true;
  };

  const applyGuideCorsHeaders = (res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  };

  app.options('/api/ai/guide-assistant', (_req: Request, res: Response) => {
    applyGuideCorsHeaders(res);
    res.status(204).end();
  });

  app.post('/api/ai/guide-assistant', async (req: Request, res: Response) => {
    applyGuideCorsHeaders(res);
    const clientIp =
      String(req.headers['x-forwarded-for'] || '')
        .split(',')[0]
        .trim() ||
      req.ip ||
      'unknown';
    if (!checkGuideRateLimit(clientIp)) {
      res.status(429).json({
        error: '詢問次數較頻繁，請稍候約 30 秒後再向 AI 教學導覽夥伴提問。',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({
        error:
          '尚未偵測到伺服器端 GEMINI_API_KEY，請於 Settings > Secrets 面板確認金鑰設定。',
      });
      return;
    }

    const body = (req.body || {}) as {
      query?: string;
      queryMode?: string;
      exactTerms?: string[];
      siteTitle?: string;
      history?: GuideHistoryTurnInput[];
      catalog?: GuideCatalogCandidateInput[];
    };

    const query = String(body.query ?? '').trim().slice(0, 300);
    if (!query) {
      res.status(400).json({error: '請先輸入想找的年級、單元或教學主題。'});
      return;
    }

    const exactTerms = (Array.isArray(body.exactTerms) ? body.exactTerms : [])
      .map((t) => String(t ?? '').trim().slice(0, 30))
      .filter(Boolean)
      .slice(0, 8);
    const queryMode: 'exact-phrase' | 'any-spaced' =
      body.queryMode === 'any-spaced' || exactTerms.length > 1
        ? 'any-spaced'
        : 'exact-phrase';

    const siteTitle =
      String(body.siteTitle ?? '國小數學教學知識庫').trim().slice(0, 60) ||
      '國小數學教學知識庫';

    const rawCatalog = Array.isArray(body.catalog) ? body.catalog : [];
    const allowedKinds = new Set([
      'post',
      'resource',
      'assessment',
      'interactive',
      'deck',
      'classboard',
    ]);
    const sanitizedCatalog = rawCatalog
      .slice(0, 64)
      .map((item) => {
        const id = String(item?.id ?? '').trim().slice(0, 120);
        const kind = String(item?.kind ?? '').trim();
        const title = String(item?.title ?? '').trim().slice(0, 120);
        if (!id || !title || !allowedKinds.has(kind)) return null;
        return {
          id,
          kind,
          title,
          category: String(item?.category ?? '').trim().slice(0, 60),
          gradeBand: String(item?.gradeBand ?? '').trim().slice(0, 40),
          tags: String(item?.tags ?? '').trim().slice(0, 120),
          summary: String(item?.summary ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 180),
          chapterMatches: String(item?.chapterMatches ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 160),
          isFeatured: Boolean(item?.isFeatured),
          hasDeck: Boolean(item?.hasDeck),
        };
      })
      .filter(
        (item): item is NonNullable<typeof item> => item !== null,
      );

    if (sanitizedCatalog.length === 0) {
      res.status(400).json({
        error: '目前畫面上沒有可供搜尋的公開教學內容目錄。',
      });
      return;
    }

    const validIds = new Set(sanitizedCatalog.map((item) => item.id));
    const historyTurns = (Array.isArray(body.history) ? body.history : [])
      .slice(-6)
      .map((turn) => {
        const roleLabel = turn?.role === 'assistant' ? 'AI夥伴' : '使用者';
        const text = String(turn?.text ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 260);
        return text ? `${roleLabel}：${text}` : '';
      })
      .filter(Boolean);

    const catalogLines = sanitizedCatalog.map((item) => {
      const metaParts = [
        item.kind,
        item.gradeBand || '',
        item.category || '',
        item.isFeatured ? '精選' : '',
        item.hasDeck ? '含簡報' : '',
      ].filter(Boolean);
      return [
        `- ID: ${item.id} | [${metaParts.join(' · ')}] ${item.title}`,
        item.tags ? `  標籤：${item.tags}` : '',
        item.chapterMatches ? `  收錄章節：${item.chapterMatches}` : '',
        item.summary ? `  摘要：${item.summary}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    });

    const userPrompt = [
      `目前網站名稱：${siteTitle}`,
      historyTurns.length > 0
        ? `【近期對話脈絡】\n${historyTurns.join('\n')}`
        : '',
      `【使用者本次詢問】\n${query}`,
      exactTerms.length > 0
        ? `【比對模式】${
            queryMode === 'exact-phrase'
              ? `嚴格連字詞組比對（不可拆字）：「${exactTerms[0]}」必須完整相連出現`
              : `空格多關鍵字比對（符合任一即可，同時符合多項優先）：${exactTerms.join(' / ')}`
          }`
        : '',
      '',
      `【站內可前往的公開教學資源清單（僅限從下列 ID 挑選最符合的項目）】\n${catalogLines.join('\n')}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    try {
      const interaction = await runTextModelWithFallback(
        'guide-assistant',
        ({model, useThinkingLow, useThinkingMinimal, signal, timeoutMs}) =>
          ai.interactions.create(
            {
              model,
              input: userPrompt,
              store: false,
              system_instruction:
                '你是台灣國小數學與跨領域 STEAM 教學網站的「AI 教學導覽夥伴」。' +
                '使用者（老師、家長或學生）會輸入關鍵字或疑問尋找教學內容。' +
                '你的任務是嚴格依據「比對模式」與「站內可前往的公開教學資源清單」，挑出最符合的項目（0 至 6 筆），並用親切簡潔的繁體中文回覆。' +
                '\n關鍵字連字與空格嚴格規則（最高優先級，務必遵守）：\n' +
                '- 若使用者查詢為**未含空格的連續詞組**（例如「素養評量」），代表必須找到「素養評量」這幾個字**完整相連在一起**的內容，**絕對不可拆開字詞**去把僅含「素養」或僅含「評量」的項目充數推薦；`matchedKeywords` 也必須維持完整詞組（例如 `["素養評量"]`），不可拆成 `["素養","評量"]`。\n' +
                '- 若清單中確實沒有完整連字的項目，請誠實回覆「目前站內沒有出現該連字詞組的項目」，`recommendations` 回傳空陣列，並在 `followUpPrompts` 提供加空格的搜尋建議（例如「素養 評量」）。\n' +
                '- 唯有當使用者**用空格分隔多個關鍵字**（例如「素養 評量」、「三年級 面積」）或明確為多個詞時，才可分別比對各關鍵字，符合任一即可納入並優先排列同時符合多項者。\n' +
                '\n台灣國小數學課綱與年段對應參考：\n' +
                '1. 年段對應：「低年級」對應一年級、二年級 (1-2)；「中年級」對應三年級、四年級 (3-4)；「高年級」對應五年級、六年級 (5-6)。\n' +
                '2. 主題參考：角度（直角、量角器）、面積（平方公分、周長、多邊形面積）、STEAM / Scratch / XR 互動專題。\n' +
                '\n回覆規範：\n' +
                '- 只能使用清單中真實存在的 ID，絕對不可自行編造 ID 或網址。\n' +
                '- reply：2 至 3 句親切精煉的繁體中文（不使用 Markdown 符號、不加條列編號）。\n' +
                '- recommendations：選出 1 至 6 個符合規則的 ID（若無符合條件項目則回傳空陣列 `[]`），每筆附 12 至 38 字具體推薦理由（reason）。\n' +
                '- followUpPrompts：提供 2 至 3 個簡短自然的延伸提問建議（各 4 至 16 字）。\n' +
                '- matchedKeywords：列出 1 至 6 個本次實際命中的核心關鍵詞（連字查詢不可拆字），供前端以醒目字體標示。',
              ...(useThinkingMinimal
                ? {
                    generation_config: {
                      thinking_level: 'minimal',
                    },
                  }
                : useThinkingLow
                  ? {
                      generation_config: {
                        thinking_level: 'low',
                      },
                    }
                  : {}),
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    reply: {
                      type: 'string',
                      description: '給使用者的親切簡潔繁體中文導覽說明（純文字，2至3句）',
                    },
                    recommendations: {
                      type: 'array',
                      description: '挑出的 1 至 6 筆站內資源 ID 與推薦理由',
                      items: {
                        type: 'object',
                        properties: {
                          id: {
                            type: 'string',
                            description: '必須完全符合輸入清單中的 ID',
                          },
                          reason: {
                            type: 'string',
                            description: '12至38字說明為何適合本次查詢的具體理由',
                          },
                        },
                        required: ['id', 'reason'],
                      },
                    },
                    followUpPrompts: {
                      type: 'array',
                      items: {type: 'string'},
                      description: '2 至 3 個簡短自然的延伸提問建議',
                    },
                    matchedKeywords: {
                      type: 'array',
                      items: {type: 'string'},
                      description: '2 至 6 個本次實際對應命中的核心關鍵詞（供醒目標示）',
                    },
                  },
                  required: [
                    'reply',
                    'recommendations',
                    'followUpPrompts',
                    'matchedKeywords',
                  ],
                },
              },
            },
            {
              timeout_ms: timeoutMs,
              retries: {strategy: 'none'},
              fetch_options: {signal},
            },
          ),
      );

      const rawJson = (interaction.output_text ?? '').trim();
      const parsed = parseGeminiJsonPayload<Partial<GuideAssistantResponsePayload>>(
        rawJson,
      );

      if (!parsed || typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
        res.status(502).json({
          error: 'AI 導覽夥伴暫時未回傳完整建議，請再試一次。',
        });
        return;
      }

      const seenRecIds = new Set<string>();
      const verifiedRecommendations = Array.isArray(parsed.recommendations)
        ? parsed.recommendations
            .map((rec) => {
              const id = String(rec?.id ?? '').trim();
              const reason = String(rec?.reason ?? '').trim().slice(0, 90);
              if (!id || !validIds.has(id) || seenRecIds.has(id)) return null;
              seenRecIds.add(id);
              return {
                id,
                reason: reason || '符合您詢問的年段與教學主題，可直接點選前往。',
              };
            })
            .filter(
              (rec): rec is {id: string; reason: string} => rec !== null,
            )
            .slice(0, 6)
        : [];

      const followUpPrompts = Array.isArray(parsed.followUpPrompts)
        ? parsed.followUpPrompts
            .map((p) => String(p ?? '').trim().slice(0, 28))
            .filter(Boolean)
            .slice(0, 3)
        : [];

      const singlePhraseLower =
        queryMode === 'exact-phrase' && exactTerms.length === 1
          ? exactTerms[0].toLowerCase()
          : '';
      const seenKwLower = new Set<string>();
      const matchedKeywords = Array.isArray(parsed.matchedKeywords)
        ? parsed.matchedKeywords
            .map((kw) => String(kw ?? '').trim().slice(0, 20))
            .filter((kw) => {
              if (kw.length < 2) return false;
              const lower = kw.toLowerCase();
              if (
                singlePhraseLower &&
                singlePhraseLower.length > lower.length &&
                singlePhraseLower.includes(lower)
              ) {
                return false;
              }
              if (seenKwLower.has(lower)) return false;
              seenKwLower.add(lower);
              return true;
            })
            .slice(0, 8)
        : [];

      res.status(200).json({
        reply: parsed.reply.trim(),
        recommendations: verifiedRecommendations,
        followUpPrompts,
        matchedKeywords,
      });
    } catch (err: unknown) {
      const formatted = formatFriendlyGeminiError(err, 'AI 教學導覽');
      console.error('Gemini guide-assistant error:', err);
      res.status(formatted.status).json({error: formatted.error});
    }
  });

  const DRIVE_PDF_CACHE_TTL_MS = 30 * 60 * 1000;
  const DRIVE_PDF_MAX_FILE_BYTES = 35 * 1024 * 1024;
  const DRIVE_PDF_MAX_CACHE_BYTES = 100 * 1024 * 1024;

  type DrivePdfCacheEntry = {
    buffer: Buffer;
    cachedAt: number;
  };
  type DrivePdfFetchResult =
    | {kind: 'buffer'; buffer: Buffer}
    | {kind: 'too-large'}
    | {kind: 'error'; status: number; error: string};

  const drivePdfCache = new Map<string, DrivePdfCacheEntry>();
  const drivePdfInFlight = new Map<string, Promise<DrivePdfFetchResult>>();
  let drivePdfCacheTotalBytes = 0;

  const isAllowedGoogleRedirectHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase();
    return (
      h === 'drive.google.com' ||
      h === 'drive.usercontent.google.com' ||
      h.endsWith('.googleusercontent.com') ||
      h.endsWith('.google.com')
    );
  };

  const setDrivePdfCache = (fileId: string, buffer: Buffer): void => {
    const prev = drivePdfCache.get(fileId);
    if (prev) {
      drivePdfCacheTotalBytes -= prev.buffer.byteLength;
      drivePdfCache.delete(fileId);
    }
    while (
      drivePdfCache.size > 0 &&
      drivePdfCacheTotalBytes + buffer.byteLength > DRIVE_PDF_MAX_CACHE_BYTES
    ) {
      const oldestKey = drivePdfCache.keys().next().value;
      if (!oldestKey) break;
      const oldestEntry = drivePdfCache.get(oldestKey);
      if (oldestEntry) {
        drivePdfCacheTotalBytes -= oldestEntry.buffer.byteLength;
      }
      drivePdfCache.delete(oldestKey);
    }
    if (buffer.byteLength <= DRIVE_PDF_MAX_CACHE_BYTES) {
      drivePdfCache.set(fileId, {buffer, cachedAt: Date.now()});
      drivePdfCacheTotalBytes += buffer.byteLength;
    }
  };

  const getCachedDrivePdf = (fileId: string): Buffer | null => {
    const entry = drivePdfCache.get(fileId);
    if (!entry) return null;
    if (Date.now() - entry.cachedAt > DRIVE_PDF_CACHE_TTL_MS) {
      drivePdfCacheTotalBytes -= entry.buffer.byteLength;
      drivePdfCache.delete(fileId);
      return null;
    }
    // Refresh LRU order
    drivePdfCache.delete(fileId);
    drivePdfCache.set(fileId, entry);
    return entry.buffer;
  };

  const requestDriveHttps = (
    targetUrl: string,
    headers: Record<string, string> = {},
    redirectsLeft = 5,
  ): Promise<http.IncomingMessage> => {
    return new Promise((resolve, reject) => {
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch {
        reject(new Error('Invalid Drive URL'));
        return;
      }
      if (parsed.protocol !== 'https:' || !isAllowedGoogleRedirectHost(parsed.hostname)) {
        reject(new Error('Disallowed redirect host'));
        return;
      }

      const req = https.get(
        parsed,
        {
          family: 4,
          headers: {
            'User-Agent': 'Mozilla/5.0',
            ...headers,
          },
          timeout: 60000,
        },
        (upstreamRes) => {
          const code = upstreamRes.statusCode || 0;
          const loc = upstreamRes.headers.location;
          if (
            [301, 302, 303, 307, 308].includes(code) &&
            loc &&
            redirectsLeft > 0
          ) {
            upstreamRes.resume();
            const nextUrl = new URL(loc, parsed).toString();
            requestDriveHttps(nextUrl, headers, redirectsLeft - 1)
              .then(resolve)
              .catch(reject);
            return;
          }
          resolve(upstreamRes);
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error('Drive upstream timeout'));
      });
      req.on('error', reject);
    });
  };

  const fetchDrivePdfToCache = async (fileId: string): Promise<DrivePdfFetchResult> => {
    const cached = getCachedDrivePdf(fileId);
    if (cached) {
      return {kind: 'buffer', buffer: cached};
    }

    const existingPromise = drivePdfInFlight.get(fileId);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async (): Promise<DrivePdfFetchResult> => {
      const candidateUrls = [
        `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
        `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`,
      ];

      for (const candidateUrl of candidateUrls) {
        try {
          const upstream = await requestDriveHttps(candidateUrl);
          const status = upstream.statusCode || 502;
          const contentType = String(
            upstream.headers['content-type'] || '',
          ).toLowerCase();
          const contentLength = Number(upstream.headers['content-length'] || 0);

          if (status >= 400 || contentType.includes('text/html')) {
            upstream.resume();
            if (status === 401 || status === 403 || contentType.includes('text/html')) {
              return {
                kind: 'error',
                status: status >= 400 ? status : 403,
                error: '此 Google Drive 檔案尚未設為公開檢視或非直接 PDF 檔。',
              };
            }
            continue;
          }

          if (contentLength > DRIVE_PDF_MAX_FILE_BYTES) {
            upstream.destroy();
            return {kind: 'too-large'};
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          let exceededMax = false;

          await new Promise<void>((resolve, reject) => {
            upstream.on('data', (chunk: Buffer) => {
              totalBytes += chunk.length;
              if (totalBytes > DRIVE_PDF_MAX_FILE_BYTES) {
                exceededMax = true;
                upstream.destroy();
                resolve();
                return;
              }
              chunks.push(chunk);
            });
            upstream.on('end', () => resolve());
            upstream.on('error', (err) => reject(err));
          });

          if (exceededMax) {
            return {kind: 'too-large'};
          }

          const buffer = Buffer.concat(chunks, totalBytes);
          const headText = buffer.subarray(0, 1024).toString('latin1');
          if (!headText.includes('%PDF-')) {
            return {
              kind: 'error',
              status: 403,
              error: '此 Google Drive 檔案尚未設為公開檢視或非直接 PDF 檔。',
            };
          }

          setDrivePdfCache(fileId, buffer);
          return {kind: 'buffer', buffer};
        } catch {
          // Try next candidate URL
        }
      }

      return {
        kind: 'error',
        status: 502,
        error: '代理讀取雲端 PDF 逾時或失敗。',
      };
    })();

    drivePdfInFlight.set(fileId, promise);
    try {
      return await promise;
    } finally {
      drivePdfInFlight.delete(fileId);
    }
  };

  const applyDrivePdfCorsHeaders = (res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Accept-Ranges, Content-Type',
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  };

  app.options('/api/drive-pdf/:fileId', (_req: Request, res: Response) => {
    applyDrivePdfCorsHeaders(res);
    res.status(204).end();
  });

  app.get('/api/drive-pdf/:fileId', async (req: Request, res: Response) => {
    applyDrivePdfCorsHeaders(res);
    const fileId = String(req.params.fileId || '').trim();
    if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
      res.status(400).json({error: '無效的 Google Drive 檔案代碼'});
      return;
    }

    try {
      const result = await fetchDrivePdfToCache(fileId);

      if (result.kind === 'buffer') {
        const buffer = result.buffer;
        const totalSize = buffer.byteLength;
        const rangeHeader = String(req.headers.range || '').trim();

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'public, max-age=3600');

        if (rangeHeader) {
          const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
          if (match) {
            const start = match[1] ? Number(match[1]) : 0;
            const end = match[2]
              ? Math.min(totalSize - 1, Number(match[2]))
              : totalSize - 1;

            if (
              Number.isInteger(start) &&
              Number.isInteger(end) &&
              start >= 0 &&
              start <= end &&
              start < totalSize
            ) {
              const slice = buffer.subarray(start, end + 1);
              res.status(206);
              res.setHeader(
                'Content-Range',
                `bytes ${start}-${end}/${totalSize}`,
              );
              res.setHeader('Content-Length', String(slice.byteLength));
              if (req.method === 'HEAD') {
                res.end();
              } else {
                res.send(slice);
              }
              return;
            }
          }
        }

        res.status(200);
        res.setHeader('Content-Length', String(totalSize));
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.send(buffer);
        }
        return;
      }

      if (result.kind === 'error') {
        res.status(result.status).json({error: result.error});
        return;
      }

      // Stream very large PDFs (>35MB) directly via IPv4 HTTPS
      const targetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
      const forwardHeaders: Record<string, string> = {};
      const rangeHeader = req.headers.range;
      if (typeof rangeHeader === 'string' && /^bytes=\d+-\d*$/i.test(rangeHeader.trim())) {
        forwardHeaders.Range = rangeHeader.trim();
      }
      const upstream = await requestDriveHttps(targetUrl, forwardHeaders);
      const status = upstream.statusCode || 502;
      const contentType = String(upstream.headers['content-type'] || '').toLowerCase();
      if (status >= 400 || contentType.includes('text/html')) {
        upstream.resume();
        res.status(status >= 400 ? status : 403).json({
          error: '此 Google Drive 檔案尚未設為公開檢視或非直接 PDF 檔。',
        });
        return;
      }

      res.status(status);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      const contentLength = upstream.headers['content-length'];
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers['content-range'];
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (req.method === 'HEAD') {
        upstream.destroy();
        res.end();
        return;
      }
      upstream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({error: '代理讀取雲端 PDF 逾時或失敗。'});
      }
    }
  });

  const IMAGE_RESOLVE_MAX_BYTES = 8 * 1024 * 1024;
  const IMAGE_RESOLVE_HTML_MAX_BYTES = 1.5 * 1024 * 1024;
  const ALLOWED_RASTER_IMAGE_MIMES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
  ]);

  const isPublicIpv4Address = (ip: string): boolean => {
    const parts = ip.split('.').map((p) => Number(p));
    if (
      parts.length !== 4 ||
      parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
    ) {
      return false;
    }
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
    if (a === 192 && b === 168) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && c === 100) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    if (a >= 224) return false;
    return true;
  };

  const expandIpv6Hextets = (rawIp: string): number[] | null => {
    const clean = rawIp.split('%')[0].toLowerCase();
    const halves = clean.split('::');
    if (halves.length > 2) return null;

    const parseGroupList = (segment: string): number[] | null => {
      if (!segment) return [];
      const tokens = segment.split(':');
      const out: number[] = [];
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.includes('.')) {
          if (i !== tokens.length - 1 || !net.isIPv4(tok)) return null;
          const octets = tok.split('.').map(Number);
          out.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
        } else {
          if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
          out.push(parseInt(tok, 16));
        }
      }
      return out;
    };

    const left = parseGroupList(halves[0]);
    const right = halves.length === 2 ? parseGroupList(halves[1]) : [];
    if (!left || !right) return null;

    if (halves.length === 1) {
      return left.length === 8 ? left : null;
    }
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    return [...left, ...Array<number>(missing).fill(0), ...right];
  };

  const isPublicIpAddress = (ip: string): boolean => {
    if (net.isIPv4(ip)) {
      return isPublicIpv4Address(ip);
    }
    if (net.isIPv6(ip)) {
      const hextets = expandIpv6Hextets(ip);
      if (!hextets) return false;
      const isAllZero = hextets.every((h) => h === 0);
      if (isAllZero) return false;
      const isLoopback =
        hextets.slice(0, 7).every((h) => h === 0) && hextets[7] === 1;
      if (isLoopback) return false;
      const isMappedV4 =
        hextets.slice(0, 5).every((h) => h === 0) && hextets[5] === 0xffff;
      if (isMappedV4) {
        const ipv4 = [
          hextets[6] >> 8,
          hextets[6] & 0xff,
          hextets[7] >> 8,
          hextets[7] & 0xff,
        ].join('.');
        return isPublicIpv4Address(ipv4);
      }
      const h0 = hextets[0];
      const h1 = hextets[1];
      if ((h0 & 0xffc0) === 0xfe80) return false; // Link-local fe80::/10
      if ((h0 & 0xffc0) === 0xfec0) return false; // Deprecated site-local fec0::/10
      if ((h0 & 0xfe00) === 0xfc00) return false; // Unique local fc00::/7
      if ((h0 & 0xff00) === 0xff00) return false; // Multicast ff00::/8
      if (h0 === 0x2001 && h1 === 0x0db8) return false; // Documentation 2001:db8::/32
      return true;
    }
    return false;
  };

  const resolvePinnedPublicTarget = async (
    rawUrl: string,
  ): Promise<{url: URL; address: string; family: 4 | 6}> => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('圖片網址格式無效，請確認包含完整 http:// 或 https:// 路徑。');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('僅支援讀取 http:// 或 https:// 開頭的公開圖片網址。');
    }
    if (parsed.username || parsed.password) {
      throw new Error('網址不可包含帳號或密碼憑證資訊。');
    }

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      throw new Error('基於安全限制，不可讀取本機或內部網路位址。');
    }

    if (net.isIP(host)) {
      if (!isPublicIpAddress(host)) {
        throw new Error('基於安全限制，不可讀取私有網路或保留網段位址。');
      }
      return {
        url: parsed,
        address: host,
        family: net.isIPv6(host) ? 6 : 4,
      };
    }

    const records = await dns.promises.lookup(host, {all: true, verbatim: true});
    if (!records || records.length === 0) {
      throw new Error('找不到該網址對應的網域伺服器。');
    }

    for (const rec of records) {
      if (!isPublicIpAddress(rec.address)) {
        throw new Error('該網址解析至非公開網路位址，基於安全考量已攔截。');
      }
    }

    const preferred =
      records.find((r) => r.family === 4) ?? records[0];
    return {
      url: parsed,
      address: preferred.address,
      family: preferred.family === 6 ? 6 : 4,
    };
  };

  const fetchPublicUrlBuffer = async (
    initialUrl: string,
    redirectsLeft = 5,
    refererUrl?: string,
  ): Promise<{
    finalUrl: string;
    status: number;
    contentType: string;
    buffer: Buffer;
  }> => {
    const pinned = await resolvePinnedPublicTarget(initialUrl);
    const client = pinned.url.protocol === 'https:' ? https : http;

    return new Promise((resolve, reject) => {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept:
          'image/avif,image/webp,image/png,image/jpeg,image/gif,text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
      };
      if (refererUrl) {
        headers.Referer = refererUrl;
      }

      const req = client.request(
        pinned.url,
        {
          method: 'GET',
          headers,
          timeout: 12000,
          lookup: (_hostname, _opts, cb) => {
            cb(null, pinned.address, pinned.family);
          },
        },
        (upstream) => {
          const status = upstream.statusCode || 502;
          const location = upstream.headers.location;
          if (
            [301, 302, 303, 307, 308].includes(status) &&
            location &&
            redirectsLeft > 0
          ) {
            upstream.resume();
            let nextUrl = '';
            try {
              nextUrl = new URL(location, pinned.url).toString();
            } catch {
              reject(new Error('來源網址重新導向格式無效。'));
              return;
            }
            fetchPublicUrlBuffer(nextUrl, redirectsLeft - 1, pinned.url.origin)
              .then(resolve)
              .catch(reject);
            return;
          }

          const contentType = String(
            upstream.headers['content-type'] || '',
          )
            .split(';')[0]
            .trim()
            .toLowerCase();
          const isHtml =
            contentType.includes('text/html') ||
            contentType.includes('application/xhtml+xml');
          const maxBytes = isHtml
            ? IMAGE_RESOLVE_HTML_MAX_BYTES
            : IMAGE_RESOLVE_MAX_BYTES;
          const declaredLen = Number(upstream.headers['content-length'] || 0);
          if (declaredLen > maxBytes) {
            upstream.destroy();
            reject(
              new Error(
                isHtml
                  ? '來源網頁內容過大，無法解析圖片。'
                  : '目標圖片檔案超過 8 MB 上限，建議改從本機壓縮後上傳。',
              ),
            );
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          let abortedForSize = false;

          upstream.on('data', (chunk: Buffer) => {
            totalBytes += chunk.byteLength;
            if (totalBytes > maxBytes) {
              abortedForSize = true;
              upstream.destroy();
              reject(
                new Error(
                  isHtml
                    ? '來源網頁內容過大，無法解析圖片。'
                    : '目標圖片檔案超過 8 MB 上限，建議改從本機壓縮後上傳。',
                ),
              );
              return;
            }
            chunks.push(chunk);
          });

          upstream.on('end', () => {
            if (abortedForSize) return;
            resolve({
              finalUrl: pinned.url.toString(),
              status,
              contentType,
              buffer: Buffer.concat(chunks, totalBytes),
            });
          });

          upstream.on('error', (err) => {
            if (!abortedForSize) reject(err);
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error('連線至圖片來源伺服器逾時，請稍後再試。'));
      });
      req.on('error', (err) => reject(err));
      req.end();
    });
  };

  const detectRasterImageMimeFromBuffer = (
    buf: Buffer,
    declaredMime: string,
  ): string | null => {
    if (buf.byteLength >= 4) {
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return 'image/png';
      }
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
      }
      if (
        buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
        buf.subarray(0, 6).toString('ascii') === 'GIF89a'
      ) {
        return 'image/gif';
      }
      if (
        buf.byteLength >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      ) {
        return 'image/webp';
      }
    }
    const cleanDeclared =
      declaredMime === 'image/jpg' ? 'image/jpeg' : declaredMime;
    if (ALLOWED_RASTER_IMAGE_MIMES.has(cleanDeclared)) {
      return cleanDeclared;
    }
    return null;
  };

  const extractMetaImageCandidatesFromHtml = (
    html: string,
    pageUrl: string,
  ): string[] => {
    const candidates: string[] = [];
    const seen = new Set<string>();
    const pushCandidate = (raw?: string) => {
      if (!raw) return;
      const decoded = raw
        .replace(/&amp;/gi, '&')
        .replace(/\\u0026/gi, '&')
        .replace(/\\u003d/gi, '=')
        .replace(/\\\//g, '/')
        .trim();
      if (!decoded || decoded.startsWith('data:')) return;
      try {
        const abs = new URL(decoded, pageUrl).toString();
        if (!/^https?:\/\//i.test(abs)) return;
        if (!seen.has(abs)) {
          seen.add(abs);
          candidates.push(abs);
        }
      } catch {
        // Ignore invalid URL
      }
    };

    const metaPatterns = [
      /<meta[^>]+(?:property|name)\s*=\s*["']og:image:secure_url["'][^>]*content\s*=\s*["']([^"']+)["']/gi,
      /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*(?:property|name)\s*=\s*["']og:image:secure_url["']/gi,
      /<meta[^>]+(?:property|name)\s*=\s*["']og:image["'][^>]*content\s*=\s*["']([^"']+)["']/gi,
      /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*(?:property|name)\s*=\s*["']og:image["']/gi,
      /<meta[^>]+(?:property|name)\s*=\s*["']twitter:image(?::src)?["'][^>]*content\s*=\s*["']([^"']+)["']/gi,
      /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*(?:property|name)\s*=\s*["']twitter:image(?::src)?["']/gi,
      /<link[^>]+rel\s*=\s*["']image_src["'][^>]*href\s*=\s*["']([^"']+)["']/gi,
    ];

    for (const pattern of metaPatterns) {
      let m: RegExpExecArray | null;
      while ((m = pattern.exec(html)) !== null) {
        pushCandidate(m[1]);
      }
    }

    // For Google Photos shared links, try a full-width version of og:image before the thumbnail
    const upgradedGooglePhotos: string[] = [];
    for (const c of candidates) {
      if (/googleusercontent\.com/i.test(c) && /=[whs]\d+/i.test(c)) {
        upgradedGooglePhotos.push(c.replace(/=[^/?#]+$/, '=w1920-no'));
      }
    }
    return [...upgradedGooglePhotos, ...candidates];
  };

  const suggestFilenameFromUrlAndMime = (
    targetUrl: string,
    mimeType: string,
  ): string => {
    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/avif': '.avif',
    };
    const ext = extMap[mimeType] || '.jpg';
    try {
      const parsed = new URL(targetUrl);
      const base = path.basename(parsed.pathname).replace(/[^\w.\-\u4e00-\u9fff]/g, '_');
      if (base && /\.(jpe?g|png|webp|gif|avif)$/i.test(base)) {
        return base.slice(0, 80);
      }
    } catch {
      // Fallback name below
    }
    return `imported_image_${Date.now()}${ext}`;
  };

  app.post('/api/images/resolve-url', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {url?: string; siteSlug?: string};
    const authCheck = await verifyAdminOrSiteOwnerRequest(req, body.siteSlug);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({error: authCheck.error});
      return;
    }

    const rawUrl = String(body.url ?? '').trim();
    if (!rawUrl) {
      res.status(400).json({error: '請先輸入欲擷取的圖片或分享網址。'});
      return;
    }

    let fetchTargetUrl = rawUrl;
    const isDriveFolderOrDoc =
      /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|embeddedfolderview)/i.test(
        rawUrl,
      ) ||
      /docs\.google\.com\/(?:document|spreadsheets|presentation|forms)\//i.test(
        rawUrl,
      );
    if (!isDriveFolderOrDoc && /(?:drive\.google\.com|drive\.usercontent\.google\.com|docs\.google\.com)/i.test(rawUrl)) {
      const driveIdMatch =
        rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i) ||
        rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
      if (driveIdMatch?.[1]) {
        fetchTargetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
          driveIdMatch[1],
        )}&export=download&confirm=t`;
      }
    }

    try {
      const firstFetch = await fetchPublicUrlBuffer(fetchTargetUrl);

      if (firstFetch.finalUrl.includes('accounts.google.com')) {
        res.status(422).json({
          error:
            '此連結需要登入 Google 帳號才能存取。請將雲端檔案或相簿權限設為「知道連結的任何人均可檢視」，或改用「選擇本機圖片上傳」。',
        });
        return;
      }

      if (firstFetch.status === 401 || firstFetch.status === 403) {
        res.status(422).json({
          error:
            '來源網站拒絕存取（HTTP ' +
            firstFetch.status +
            '），可能未設為公開權限或禁止外部下載，請改存至裝置後使用「選擇本機圖片上傳」。',
        });
        return;
      }

      if (firstFetch.status >= 400) {
        res.status(422).json({
          error: `無法開啟此網址（HTTP ${firstFetch.status}），請確認連結有效且為公開狀態。`,
        });
        return;
      }

      const directMime = detectRasterImageMimeFromBuffer(
        firstFetch.buffer,
        firstFetch.contentType,
      );
      if (directMime) {
        res.status(200).json({
          ok: true,
          mimeType: directMime,
          base64: firstFetch.buffer.toString('base64'),
          suggestedName: suggestFilenameFromUrlAndMime(
            firstFetch.finalUrl,
            directMime,
          ),
          resolvedUrl: firstFetch.finalUrl,
          resolvedFromPage: false,
        });
        return;
      }

      const isHtmlPage =
        firstFetch.contentType.includes('text/html') ||
        firstFetch.contentType.includes('application/xhtml+xml') ||
        firstFetch.buffer
          .subarray(0, 512)
          .toString('utf8')
          .toLowerCase()
          .includes('<html');

      if (isHtmlPage) {
        const htmlText = firstFetch.buffer.toString('utf8');
        if (
          /accounts\.google\.com|ServiceLogin/i.test(htmlText) ||
          /Access Denied|需要存取權|要求存取權/i.test(htmlText)
        ) {
          res.status(422).json({
            error:
              '此連結屬於未公開的私人檔案或相簿，系統無法代為讀取。請在原處開啟「知道連結的任何人均可檢視」後再試，或改用「選擇本機圖片上傳」。',
          });
          return;
        }

        const pageCandidates = extractMetaImageCandidatesFromHtml(
          htmlText,
          firstFetch.finalUrl,
        );
        for (const imgCandidate of pageCandidates.slice(0, 5)) {
          try {
            const subFetch = await fetchPublicUrlBuffer(
              imgCandidate,
              4,
              firstFetch.finalUrl,
            );
            if (subFetch.status >= 400) continue;
            const subMime = detectRasterImageMimeFromBuffer(
              subFetch.buffer,
              subFetch.contentType,
            );
            if (subMime) {
              res.status(200).json({
                ok: true,
                mimeType: subMime,
                base64: subFetch.buffer.toString('base64'),
                suggestedName: suggestFilenameFromUrlAndMime(
                  subFetch.finalUrl,
                  subMime,
                ),
                resolvedUrl: subFetch.finalUrl,
                resolvedFromPage: true,
              });
              return;
            }
          } catch {
            // Try next og:image candidate
          }
        }
      }

      res.status(422).json({
        error:
          '無法從此網址擷取公開圖片（可能不是單張圖片連結，或受網站登入／防護限制）。建議先將圖片存入手機或電腦，再使用「選擇本機圖片上傳」。',
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : '擷取外部圖片時發生連線錯誤，請稍後再試。';
      res.status(422).json({error: message});
    }
  });

  app.post('/api/save-site-config', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({error: authCheck.error});
      return;
    }

    try {
      const targetPath = path.resolve(__dirname, 'site-config.json');
      const existing = fs.existsSync(targetPath)
        ? (JSON.parse(fs.readFileSync(targetPath, 'utf-8')) as Record<string, unknown>)
        : {};
      const parsed = (req.body || {}) as Record<string, unknown>;

      const normalizeStringArray = (
        incomingVal: unknown,
        fallbackVal: unknown,
        maxItems: number,
        maxLen: number,
      ): string[] => {
        const src = Array.isArray(incomingVal)
          ? incomingVal
          : Array.isArray(fallbackVal)
            ? fallbackVal
            : [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const item of src) {
          if (typeof item !== 'string') continue;
          const clean = item.trim().slice(0, maxLen);
          if (!clean || seen.has(clean)) continue;
          seen.add(clean);
          out.push(clean);
          if (out.length >= maxItems) break;
        }
        return out;
      };

      const pickString = (key: string, fallback: string, maxLen = 500): string => {
        if (parsed[key] !== undefined) {
          return String(parsed[key] ?? '').trim().slice(0, maxLen) || fallback;
        }
        if (typeof existing[key] === 'string' && existing[key].trim()) {
          return existing[key].trim().slice(0, maxLen);
        }
        return fallback;
      };

      const allowedTemplates = new Set([
        'editorial',
        'modern-nordic',
        'campus-warm',
        'classic-museum',
        'dark-chalkboard',
      ]);
      const candidateTemplate = String(
        parsed.siteTemplate !== undefined
          ? parsed.siteTemplate
          : existing.siteTemplate || '',
      )
        .trim()
        .toLowerCase();
      const siteTemplate = allowedTemplates.has(candidateTemplate)
        ? candidateTemplate
        : 'editorial';

      const candidateColor = String(
        parsed.sitePrimaryColor !== undefined
          ? parsed.sitePrimaryColor
          : existing.sitePrimaryColor || '',
      ).trim();
      const sitePrimaryColor = /^#[0-9a-fA-F]{6}$/.test(candidateColor)
        ? candidateColor.toUpperCase()
        : '#1E3A8A';

      const optionalTrimmed = (key: string, maxLen: number): string | undefined => {
        const raw =
          parsed[key] !== undefined ? parsed[key] : existing[key];
        if (typeof raw !== 'string') return undefined;
        const clean = raw.trim().slice(0, maxLen);
        return clean || undefined;
      };

      const footerTitle = optionalTrimmed('footerTitle', 4000);
      const rawFooterTitleColor =
        parsed.footerTitleColor !== undefined
          ? String(parsed.footerTitleColor ?? '').trim()
          : typeof existing.footerTitleColor === 'string'
            ? existing.footerTitleColor.trim()
            : '';
      const footerTitleColor = /^#[0-9a-fA-F]{6}$/.test(rawFooterTitleColor)
        ? rawFooterTitleColor.toUpperCase()
        : undefined;
      const footerCopyright = optionalTrimmed('footerCopyright', 4000);
      const footerContactEmail = optionalTrimmed('footerContactEmail', 160);
      const footerExtraNote = optionalTrimmed('footerExtraNote', 6000);

      const nextConfig = {
        spreadsheetId:
          parsed.spreadsheetId !== undefined
            ? String(parsed.spreadsheetId ?? '').trim().slice(0, 200)
            : String(existing.spreadsheetId ?? '').trim().slice(0, 200),
        tabName: pickString('tabName', 'Posts', 120),
        siteTitle: pickString('siteTitle', 'PesMath 數學期刊', 200),
        siteSubtitle: pickString(
          'siteSubtitle',
          'PesMath 數學教學社群 · 期刊與知識專欄',
          300,
        ),
        heroHeading: pickString('heroHeading', 'AI領航 徜徉酷數', 200),
        heroDescription: pickString(
          'heroDescription',
          '網站彙整pes在數學教育上的設計、開發與研究，結合數位學習工具、ＡＩ模組規劃而建立雲端教案資源；供西門社群教師及班級親師生使用為主。',
          1000,
        ),
        sitePrimaryColor,
        siteTemplate,
        autoDynamicTitle:
          typeof parsed.autoDynamicTitle === 'boolean'
            ? parsed.autoDynamicTitle
            : typeof existing.autoDynamicTitle === 'boolean'
              ? existing.autoDynamicTitle
              : true,
        autoTitleFromSheet:
          typeof parsed.autoTitleFromSheet === 'boolean'
            ? parsed.autoTitleFromSheet
            : typeof existing.autoTitleFromSheet === 'boolean'
              ? existing.autoTitleFromSheet
              : true,
        lockedCategories: normalizeStringArray(
          parsed.lockedCategories,
          existing.lockedCategories,
          40,
          80,
        ),
        ...(Array.isArray(parsed.customCategories) ||
        Array.isArray(existing.customCategories)
          ? {
              customCategories: normalizeStringArray(
                parsed.customCategories,
                existing.customCategories,
                30,
                40,
              ),
            }
          : {}),
        ...(Array.isArray(parsed.customTopicTags) ||
        Array.isArray(existing.customTopicTags)
          ? {
              customTopicTags: normalizeStringArray(
                parsed.customTopicTags,
                existing.customTopicTags,
                30,
                40,
              ),
            }
          : {}),
        ...(Array.isArray(parsed.customInteractiveTags) ||
        Array.isArray(existing.customInteractiveTags)
          ? {
              customInteractiveTags: normalizeStringArray(
                parsed.customInteractiveTags,
                existing.customInteractiveTags,
                30,
                40,
              ),
            }
          : {}),
        lockedNavOptions: normalizeStringArray(
          parsed.lockedNavOptions,
          existing.lockedNavOptions,
          20,
          60,
        ),
        ...(footerTitle ? {footerTitle} : {}),
        ...(footerTitleColor ? {footerTitleColor} : {}),
        ...(footerCopyright ? {footerCopyright} : {}),
        ...(footerContactEmail ? {footerContactEmail} : {}),
        ...(footerExtraNote ? {footerExtraNote} : {}),
      };

      const content = JSON.stringify(nextConfig, null, 2) + '\n';
      await fs.promises.writeFile(targetPath, content, 'utf-8');
      res.status(200).json({success: true, ...nextConfig});
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : '儲存 site-config.json 失敗';
      res.status(500).json({error: message});
    }
  });

  const httpServer = http.createServer(app);

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
