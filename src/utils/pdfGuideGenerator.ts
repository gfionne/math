import type * as pdfjsLib from 'pdfjs-dist';
import {auth, getAccessToken} from '../services/googleAuth';
import {ResourceType, TeachingResource} from '../types/journal';
import {
  InThreadPdfWorkerHandle,
  loadPdfDocumentWithFallback,
} from './pdfWorkerFallback';
import {extractGoogleDriveFileId} from './postFormatting';

export interface PdfGuideInfoBullet {
  label: string;
  value: string;
}

export interface PdfGuidePageEntry {
  pageNumber: number;
  title: string;
}

export interface PdfGuideTakeaway {
  heading: string;
  description: string;
}

export interface GeneratedPdfGuideResult {
  summary: string;
  contentMarkdown: string;
  suggestedTags: string;
  pageEntries: PdfGuidePageEntry[];
  totalPages: number;
}

interface RenderedPagePayload {
  pageNumber: number;
  textSnippet: string;
  imageBase64: string;
  mimeType: 'image/jpeg';
}

const MAX_ANALYZE_PAGES = 36;
const BATCH_SIZE = 8;
const MAX_IMAGE_DIM = 768;

function getSectionLabelsByType(resourceType: ResourceType): {
  infoHeading: string;
  tocHeading: string;
  takeawayHeading: string;
} {
  if (resourceType === '專題講座') {
    return {
      infoHeading: '專題講座資訊',
      tocHeading: '簡報章節目錄導覽',
      takeawayHeading: '核心教學重點摘要',
    };
  }
  if (resourceType === '研習心得筆記') {
    return {
      infoHeading: '研習資訊',
      tocHeading: '簡報／筆記章節目錄導覽',
      takeawayHeading: '核心重點摘要',
    };
  }
  if (resourceType === '電子書') {
    return {
      infoHeading: '電子書資訊',
      tocHeading: '電子書章節目錄導覽',
      takeawayHeading: '核心內容重點摘要',
    };
  }
  if (resourceType === '自製教案 / 學習單') {
    return {
      infoHeading: '教案／學習單資訊',
      tocHeading: '內容章節目錄導覽',
      takeawayHeading: '教學實施重點摘要',
    };
  }
  return {
    infoHeading: '教學資源資訊',
    tocHeading: '內容章節目錄導覽',
    takeawayHeading: '核心重點摘要',
  };
}

export function formatStructuredPdfGuideMarkdown(params: {
  resourceType: ResourceType;
  totalPages: number;
  infoBullets: PdfGuideInfoBullet[];
  pageEntries: PdfGuidePageEntry[];
  keyTakeaways: PdfGuideTakeaway[];
}): string {
  const {infoHeading, tocHeading, takeawayHeading} = getSectionLabelsByType(
    params.resourceType,
  );
  const sections: string[] = [];

  if (params.infoBullets.length > 0) {
    const infoLines = params.infoBullets.map(
      (b) => `* **${b.label.replace(/\*\*/g, '').trim()}**：${b.value.trim()}`,
    );
    sections.push(`## ${infoHeading}\n\n${infoLines.join('\n')}`);
  }

  if (params.pageEntries.length > 0) {
    const tocLines = params.pageEntries.map((entry, idx) => {
      const cleanTitle = entry.title.replace(/\*\*/g, '').trim();
      return `${idx + 1}. **第 ${entry.pageNumber} 頁**：${cleanTitle}`;
    });
    const pageCountLabel =
      params.totalPages > 0 ? `（全 ${params.totalPages} 頁）` : '';
    sections.push(`## ${tocHeading}${pageCountLabel}\n\n${tocLines.join('\n')}`);
  }

  if (params.keyTakeaways.length > 0) {
    const takeawayLines = params.keyTakeaways.map(
      (k) =>
        `* **${k.heading.replace(/\*\*/g, '').trim()}**：${k.description.trim()}`,
    );
    sections.push(`## ${takeawayHeading}\n\n${takeawayLines.join('\n')}`);
  }

  return sections.join('\n\n---\n\n');
}

async function fetchPdfBytesForGuide(rawUrl: string): Promise<Uint8Array> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('找不到可用的 PDF 連結。');
  }
  const driveFileId = extractGoogleDriveFileId(trimmed);
  const candidates: Array<{url: string; headers?: Record<string, string>}> = [];

  if (driveFileId) {
    const token = getAccessToken();
    if (token) {
      candidates.push({
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
        headers: {Authorization: `Bearer ${token}`},
      });
    }
    const isGitHubPages =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io');
    if (!isGitHubPages) {
      candidates.push({
        url: `/api/drive-pdf/${encodeURIComponent(driveFileId)}`,
      });
    }
  } else {
    candidates.push({url: trimmed});
  }

  let lastError = '無法讀取此 PDF 檔案，請確認連結是否可公開存取或已登入雲端硬碟。';
  for (const cand of candidates) {
    try {
      const res = await fetch(cand.url, {
        headers: cand.headers,
        cache: 'no-store',
      });
      if (!res.ok) {
        lastError = `讀取 PDF 失敗 (HTTP ${res.status})`;
        continue;
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 100) {
        return new Uint8Array(buf);
      }
    } catch (err) {
      if (err instanceof Error && err.message) {
        lastError = err.message;
      }
    }
  }
  throw new Error(lastError);
}

async function renderPageToPayload(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
): Promise<RenderedPagePayload> {
  const page = await pdfDoc.getPage(pageNumber);
  let textSnippet = '';
  try {
    const tc = await page.getTextContent();
    textSnippet = (tc.items as Array<{str?: string}>)
      .map((it) => (it.str || '').trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .slice(0, 900);
  } catch {
    textSnippet = '';
  }

  let imageBase64 = '';
  try {
    const baseViewport = page.getViewport({scale: 1});
    const maxEdge = Math.max(baseViewport.width, baseViewport.height, 1);
    const scale = Math.min(1.6, Math.max(0.35, MAX_IMAGE_DIM / maxEdge));
    const viewport = page.getViewport({scale});
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({canvasContext: ctx, viewport, canvas}).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
      const commaIdx = dataUrl.indexOf(',');
      imageBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    }
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    imageBase64 = '';
  }

  return {
    pageNumber,
    textSnippet,
    imageBase64,
    mimeType: 'image/jpeg',
  };
}

async function callAnalyzePdfEndpoint(
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch('/api/ai/analyze-resource-pdf', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      String(data.error || `AI PDF 分析失敗 (HTTP ${res.status})`),
    );
  }
  return data;
}

export async function analyzePdfAndBuildResourceGuide(params: {
  resource: Pick<
    TeachingResource,
    'title' | 'resourceType' | 'gradeBand' | 'author' | 'publishedAt' | 'summary'
  >;
  pdfDoc?: pdfjsLib.PDFDocumentProxy | null;
  pdfFile?: File | null;
  pdfUrl?: string | null;
  onProgress?: (message: string) => void;
}): Promise<GeneratedPdfGuideResult> {
  const {resource, onProgress} = params;
  let activeDoc: pdfjsLib.PDFDocumentProxy | null = params.pdfDoc ?? null;
  let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let ownsDoc = false;
  let fallbackWorker: InThreadPdfWorkerHandle | null = null;

  try {
    if (!activeDoc) {
      let bytes: Uint8Array;
      if (params.pdfFile) {
        onProgress?.('正在讀取本機 PDF 檔案...');
        bytes = new Uint8Array(await params.pdfFile.arrayBuffer());
      } else if (params.pdfUrl) {
        onProgress?.('正在下載 PDF 頁面供 AI 辨識...');
        bytes = await fetchPdfBytesForGuide(params.pdfUrl);
      } else {
        throw new Error('找不到可供分析的 PDF 檔案或連結。');
      }
      const loaded = await loadPdfDocumentWithFallback({
        buildSourceParams: () => ({data: bytes.slice()}),
        onTaskChange: (task) => {
          activeTask = task;
        },
        onFallbackWorkerChange: (handle) => {
          fallbackWorker = handle;
        },
      });
      activeDoc = loaded.doc;
      ownsDoc = true;
    }

    if (!activeDoc || activeDoc.numPages <= 0) {
      throw new Error('此 PDF 檔案沒有可讀取的頁面。');
    }

    const totalPages = activeDoc.numPages;
    const targetPageNumbers: number[] = [];
    if (totalPages <= MAX_ANALYZE_PAGES) {
      for (let i = 1; i <= totalPages; i += 1) {
        targetPageNumbers.push(i);
      }
    } else {
      // Sample evenly while keeping page 1 and last page
      const step = (totalPages - 1) / (MAX_ANALYZE_PAGES - 1);
      const seen = new Set<number>();
      for (let i = 0; i < MAX_ANALYZE_PAGES; i += 1) {
        const p = Math.min(totalPages, Math.max(1, Math.round(1 + i * step)));
        if (!seen.has(p)) {
          seen.add(p);
          targetPageNumbers.push(p);
        }
      }
    }

    const baseContext = {
      title: resource.title,
      resourceType: resource.resourceType,
      gradeBand: resource.gradeBand,
      author: resource.author,
      publishedAt: resource.publishedAt,
      totalPages,
      existingSummary: resource.summary || '',
    };

    if (targetPageNumbers.length <= 10) {
      onProgress?.(
        `正在擷取並以 AI 辨識全部 ${targetPageNumbers.length} 頁內容...`,
      );
      const rendered: RenderedPagePayload[] = [];
      for (const pageNum of targetPageNumbers) {
        rendered.push(await renderPageToPayload(activeDoc, pageNum));
      }
      onProgress?.('正在生成專題資訊、逐頁目錄與重點摘要...');
      const data = await callAnalyzePdfEndpoint({
        mode: 'single-pass',
        ...baseContext,
        pages: rendered,
      });

      const summary = String(data.summary ?? '').trim();
      const infoBullets = (
        Array.isArray(data.infoBullets) ? data.infoBullets : []
      ) as PdfGuideInfoBullet[];
      const pageEntries = (
        Array.isArray(data.pageEntries) ? data.pageEntries : []
      ) as PdfGuidePageEntry[];
      const keyTakeaways = (
        Array.isArray(data.keyTakeaways) ? data.keyTakeaways : []
      ) as PdfGuideTakeaway[];
      const suggestedTags = String(data.suggestedTags ?? '').trim();

      return {
        summary,
        contentMarkdown: formatStructuredPdfGuideMarkdown({
          resourceType: resource.resourceType,
          totalPages,
          infoBullets,
          pageEntries,
          keyTakeaways,
        }),
        suggestedTags,
        pageEntries,
        totalPages,
      };
    }

    // Multi-batch path for 11+ page slide decks / ebooks
    const allExtractedPages: Array<{
      pageNumber: number;
      title: string;
      brief: string;
    }> = [];
    const allMetadataNotes: string[] = [];

    for (let i = 0; i < targetPageNumbers.length; i += BATCH_SIZE) {
      const batchNums = targetPageNumbers.slice(i, i + BATCH_SIZE);
      const rangeLabel = `${batchNums[0]}–${batchNums[batchNums.length - 1]}`;
      onProgress?.(`正在以 AI 辨識第 ${rangeLabel} 頁（共 ${totalPages} 頁）...`);
      const rendered: RenderedPagePayload[] = [];
      for (const pageNum of batchNums) {
        rendered.push(await renderPageToPayload(activeDoc, pageNum));
      }
      const batchData = await callAnalyzePdfEndpoint({
        mode: 'extract-pages',
        ...baseContext,
        pages: rendered,
      });
      const entries = (
        Array.isArray(batchData.pageEntries) ? batchData.pageEntries : []
      ) as Array<{pageNumber: number; title: string; brief: string}>;
      allExtractedPages.push(...entries);
      if (Array.isArray(batchData.metadataNotes)) {
        for (const note of batchData.metadataNotes) {
          const clean = String(note ?? '').trim();
          if (clean && !allMetadataNotes.includes(clean)) {
            allMetadataNotes.push(clean);
          }
        }
      }
    }

    onProgress?.('正在彙整講座資訊、摘要與完整逐頁目錄...');
    const synthData = await callAnalyzePdfEndpoint({
      mode: 'synthesize',
      ...baseContext,
      extractedPages: allExtractedPages.sort(
        (a, b) => a.pageNumber - b.pageNumber,
      ),
      metadataNotes: allMetadataNotes,
    });

    const summary = String(synthData.summary ?? '').trim();
    const infoBullets = (
      Array.isArray(synthData.infoBullets) ? synthData.infoBullets : []
    ) as PdfGuideInfoBullet[];
    const pageEntries = (
      Array.isArray(synthData.pageEntries) && synthData.pageEntries.length > 0
        ? synthData.pageEntries
        : allExtractedPages.map((e) => ({
            pageNumber: e.pageNumber,
            title: e.title,
          }))
    ) as PdfGuidePageEntry[];
    const keyTakeaways = (
      Array.isArray(synthData.keyTakeaways) ? synthData.keyTakeaways : []
    ) as PdfGuideTakeaway[];
    const suggestedTags = String(synthData.suggestedTags ?? '').trim();

    return {
      summary,
      contentMarkdown: formatStructuredPdfGuideMarkdown({
        resourceType: resource.resourceType,
        totalPages,
        infoBullets,
        pageEntries,
        keyTakeaways,
      }),
      suggestedTags,
      pageEntries,
      totalPages,
    };
  } finally {
    if (ownsDoc && activeDoc) {
      await activeDoc.cleanup(false).catch(() => {});
    }
    if (activeTask) {
      await (activeTask as pdfjsLib.PDFDocumentLoadingTask)
        .destroy()
        .catch(() => {});
    }
    if (fallbackWorker) {
      (fallbackWorker as InThreadPdfWorkerHandle).destroy();
    }
  }
}
