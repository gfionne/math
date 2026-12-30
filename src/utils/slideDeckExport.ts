import {jsPDF} from 'jspdf';
import {JournalPost} from '../types/journal';
import {formatCategoryDisplay} from './postFormatting';

export type AudienceStyle = 'teaching' | 'co-prep';
export type SlideCountMode = 'auto' | 'compact' | 'standard' | 'detailed';
export type DeckThemeId = 'slate-navy' | 'sage-chalk' | 'obsidian-stage';

export interface AdaptiveSlidePlan {
  charCount: number;
  headingCount: number;
  sectionCount: number;
  recommendedSlides: number;
  minSlides: number;
  maxSlides: number;
  rangeText: string;
}

export function stripHtmlForSlideEstimation(raw: string): string {
  return String(raw ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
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

export function estimateAdaptiveSlidePlan(params: {
  content?: string;
  summary?: string;
  title?: string;
  audienceStyle?: AudienceStyle;
}): AdaptiveSlidePlan {
  const cleanedContent = stripHtmlForSlideEstimation(params.content ?? '');
  const cleanedSummary = stripHtmlForSlideEstimation(params.summary ?? '');
  const cleanedTitle = String(params.title ?? '').trim();
  const bodyText = cleanedContent || cleanedSummary || cleanedTitle;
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
    rangeText: `約 ${minSlides}–${maxSlides} 頁`,
  };
}

export interface ArticleSlideItem {
  slideType: 'cover' | 'overview' | 'steps' | 'highlights' | 'takeaway';
  kicker: string;
  heading: string;
  bullets: string[];
  highlightBox: string;
  speakerNotes: string;
  mediaUrl?: string;
  mediaKind?: 'image' | 'video' | 'link';
  mediaCaption?: string;
}

export interface GeneratedArticleDeck {
  deckTitle: string;
  deckSubtitle: string;
  slides: ArticleSlideItem[];
}

interface PdfThemePalette {
  coverTop: string;
  coverBottom: string;
  coverAccent: string;
  coverGlow: string;
  coverMeta: string;
  coverTitle: string;
  coverSub: string;
  coverBullet: string;
  coverBulletDot: string;
  coverDivider: string;
  coverFooterText: string;
  coverPageNum: string;
  slideTop: string;
  slideBottom: string;
  accentBar: string;
  kicker: string;
  heading: string;
  divider: string;
  stepBg: string;
  stepText: string;
  dot: string;
  body: string;
  calloutBg: string;
  calloutBorder: string;
  calloutLabel: string;
  calloutText: string;
  footerText: string;
  footerPageNum: string;
}

const PDF_THEME_PALETTES: Record<DeckThemeId, PdfThemePalette> = {
  'slate-navy': {
    coverTop: '#102542',
    coverBottom: '#1D3E6E',
    coverAccent: '#F59E0B',
    coverGlow: 'rgba(147, 197, 253, 0.12)',
    coverMeta: '#93C5FD',
    coverTitle: '#FFFFFF',
    coverSub: '#DCE8F7',
    coverBullet: '#E2ECFA',
    coverBulletDot: '#60A5FA',
    coverDivider: 'rgba(255, 255, 255, 0.18)',
    coverFooterText: '#B8CCE6',
    coverPageNum: '#93C5FD',
    slideTop: '#FFFFFF',
    slideBottom: '#F6F9FC',
    accentBar: '#1E40AF',
    kicker: '#1E40AF',
    heading: '#0F172A',
    divider: '#E2E8F0',
    stepBg: '#DBEAFE',
    stepText: '#1E3A8A',
    dot: '#2563EB',
    body: '#1E293B',
    calloutBg: '#EFF6FF',
    calloutBorder: '#BFDBFE',
    calloutLabel: '#1E40AF',
    calloutText: '#1E3A8A',
    footerText: '#64748B',
    footerPageNum: '#1E40AF',
  },
  'sage-chalk': {
    coverTop: '#15332B',
    coverBottom: '#214E41',
    coverAccent: '#E9C46A',
    coverGlow: 'rgba(134, 239, 172, 0.10)',
    coverMeta: '#A7F3D0',
    coverTitle: '#FFFFFF',
    coverSub: '#DDF0E7',
    coverBullet: '#E7F5EE',
    coverBulletDot: '#6EE7B7',
    coverDivider: 'rgba(255, 255, 255, 0.18)',
    coverFooterText: '#B8D8CA',
    coverPageNum: '#A7F3D0',
    slideTop: '#FFFFFF',
    slideBottom: '#F6FAF8',
    accentBar: '#2D6A4F',
    kicker: '#2D6A4F',
    heading: '#132A22',
    divider: '#DDE8E2',
    stepBg: '#DCF2E7',
    stepText: '#1B4D38',
    dot: '#2D6A4F',
    body: '#1F2937',
    calloutBg: '#ECF6F1',
    calloutBorder: '#B7DEC9',
    calloutLabel: '#1B4D38',
    calloutText: '#133A2A',
    footerText: '#64746C',
    footerPageNum: '#2D6A4F',
  },
  'obsidian-stage': {
    coverTop: '#0B1220',
    coverBottom: '#162238',
    coverAccent: '#38BDF8',
    coverGlow: 'rgba(56, 189, 248, 0.11)',
    coverMeta: '#7DD3FC',
    coverTitle: '#F8FAFC',
    coverSub: '#CBD5E1',
    coverBullet: '#E2E8F0',
    coverBulletDot: '#38BDF8',
    coverDivider: 'rgba(148, 163, 184, 0.22)',
    coverFooterText: '#94A3B8',
    coverPageNum: '#7DD3FC',
    slideTop: '#111827',
    slideBottom: '#172235',
    accentBar: '#38BDF8',
    kicker: '#7DD3FC',
    heading: '#F8FAFC',
    divider: '#2A3950',
    stepBg: '#1E3A5F',
    stepText: '#7DD3FC',
    dot: '#38BDF8',
    body: '#E2E8F0',
    calloutBg: '#1C2C44',
    calloutBorder: '#2D4A73',
    calloutLabel: '#7DD3FC',
    calloutText: '#F1F5F9',
    footerText: '#94A3B8',
    footerPageNum: '#7DD3FC',
  },
};

const SLIDE_W = 1600;
const SLIDE_H = 900;
const FONT_SANS =
  '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
const FONT_SERIF =
  '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const lines: string[] = [];
  let current = '';

  for (const ch of Array.from(clean)) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) {
        break;
      }
    } else {
      current = next;
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  } else if (lines.length === maxLines && current) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > 2 ? `${last.slice(0, -1)}…` : `${last}…`;
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function exportArticleDeckPdf(
  deck: GeneratedArticleDeck,
  post: JournalPost,
  siteTitle: string,
  qrDataUrl?: string,
  audienceStyle: AudienceStyle = 'teaching',
  themeId: DeckThemeId = 'slate-navy',
): Promise<void> {
  const qrImg = qrDataUrl ? await loadImage(qrDataUrl) : null;
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'px',
    format: [SLIDE_W, SLIDE_H],
    compress: true,
  });

  const palette = PDF_THEME_PALETTES[themeId] || PDF_THEME_PALETTES['slate-navy'];
  const categoryText = formatCategoryDisplay(post.category);
  const total = deck.slides.length;
  const isStageMode = audienceStyle === 'teaching';

  for (let i = 0; i < total; i++) {
    const slide = deck.slides[i];
    const canvas = document.createElement('canvas');
    try {
      canvas.width = SLIDE_W;
      canvas.height = SLIDE_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      if (i === 0 || slide.slideType === 'cover') {
        const bgGrad = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H);
        bgGrad.addColorStop(0, palette.coverTop);
        bgGrad.addColorStop(1, palette.coverBottom);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

        ctx.fillStyle = palette.coverGlow;
        ctx.beginPath();
        ctx.arc(SLIDE_W - 140, 140, 320, 0, Math.PI * 2);
        ctx.fill();

        // Top Accent Rule
        drawRoundedRect(ctx, 96, 66, 84, 6, 3);
        ctx.fillStyle = palette.coverAccent;
        ctx.fill();

        // Top metadata strip
        ctx.fillStyle = palette.coverMeta;
        ctx.font = `700 22px ${FONT_SANS}`;
        const metaLine = [
          siteTitle,
          isStageMode ? '現場投影簡報' : '共備說課簡報',
          post.academicYear,
          categoryText,
        ]
          .filter(Boolean)
          .join('  ·  ');
        ctx.fillText(metaLine, 96, 114);

        // Cover title
        const maxTitleW = qrImg ? 1040 : 1400;
        ctx.fillStyle = palette.coverTitle;
        ctx.font = `700 ${isStageMode ? 60 : 54}px ${FONT_SERIF}`;
        const titleLines = wrapLines(ctx, deck.deckTitle || slide.heading, maxTitleW, 3);
        let curY = 210;
        for (const line of titleLines) {
          ctx.fillText(line, 96, curY);
          curY += isStageMode ? 84 : 74;
        }

        // Subtitle
        ctx.fillStyle = palette.coverSub;
        ctx.font = `500 27px ${FONT_SANS}`;
        const subLines = wrapLines(ctx, deck.deckSubtitle, maxTitleW, 2);
        curY += 16;
        for (const line of subLines) {
          ctx.fillText(line, 96, curY);
          curY += 42;
        }

        // Cover key focus points
        curY += 34;
        for (const bullet of slide.bullets.slice(0, 3)) {
          ctx.fillStyle = palette.coverBulletDot;
          ctx.beginPath();
          ctx.arc(108, curY - 9, 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = palette.coverBullet;
          ctx.font = `500 25px ${FONT_SANS}`;
          const bLines = wrapLines(ctx, bullet, maxTitleW - 44, 2);
          for (const bLine of bLines) {
            ctx.fillText(bLine, 134, curY);
            curY += 38;
          }
          curY += 10;
        }

        if (qrImg) {
          drawRoundedRect(ctx, 1216, 220, 288, 360, 24);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.drawImage(qrImg, 1248, 248, 224, 224);
          ctx.fillStyle = '#0F172A';
          ctx.font = `700 20px ${FONT_SANS}`;
          ctx.textAlign = 'center';
          ctx.fillText('掃碼閱讀期刊原文', 1360, 520);
          ctx.fillStyle = '#64748B';
          ctx.font = `500 16px ${FONT_SANS}`;
          ctx.fillText(post.slug, 1360, 550);
          ctx.textAlign = 'left';
        }

        ctx.strokeStyle = palette.coverDivider;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(96, 800);
        ctx.lineTo(1504, 800);
        ctx.stroke();

        ctx.fillStyle = palette.coverFooterText;
        ctx.font = `500 20px ${FONT_SANS}`;
        ctx.fillText(
          `撰稿與彙整：${post.author || 'Pes'}   ·   ${post.publishedAt || ''}`,
          96,
          844,
        );
        ctx.fillStyle = palette.coverPageNum;
        ctx.font = `700 20px ${FONT_SANS}`;
        ctx.textAlign = 'right';
        ctx.fillText(`01 / ${String(total).padStart(2, '0')}`, 1504, 844);
        ctx.textAlign = 'left';
      } else if (isStageMode) {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, SLIDE_H);
        bgGrad.addColorStop(0, palette.slideTop);
        bgGrad.addColorStop(1, palette.slideBottom);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

        drawRoundedRect(ctx, 96, 66, 72, 6, 3);
        ctx.fillStyle = palette.accentBar;
        ctx.fill();

        ctx.fillStyle = palette.kicker;
        ctx.font = `700 24px ${FONT_SANS}`;
        ctx.fillText(slide.kicker, 96, 114);

        ctx.fillStyle = palette.heading;
        ctx.font = `700 50px ${FONT_SERIF}`;
        const headLines = wrapLines(ctx, slide.heading, 1408, 2);
        let curY = 186;
        for (const hLine of headLines) {
          ctx.fillText(hLine, 96, curY);
          curY += 70;
        }

        ctx.strokeStyle = palette.divider;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(96, curY + 10);
        ctx.lineTo(1504, curY + 10);
        ctx.stroke();

        const hasMedia = Boolean(slide.mediaUrl && slide.mediaKind);
        const mediaImg =
          hasMedia && slide.mediaKind === 'image' && slide.mediaUrl
            ? await loadImage(slide.mediaUrl)
            : null;
        const textMaxW = hasMedia ? 820 : 1300;

        curY += 90;
        const isSteps = slide.slideType === 'steps';
        const stageBullets = slide.bullets.filter(Boolean).slice(0, 3);
        for (let bIdx = 0; bIdx < stageBullets.length; bIdx++) {
          if (isSteps) {
            drawRoundedRect(ctx, 96, curY - 38, 52, 52, 14);
            ctx.fillStyle = palette.stepBg;
            ctx.fill();
            ctx.fillStyle = palette.stepText;
            ctx.font = `700 26px ${FONT_SANS}`;
            ctx.textAlign = 'center';
            ctx.fillText(String(bIdx + 1), 122, curY - 4);
            ctx.textAlign = 'left';
          } else {
            ctx.fillStyle = palette.dot;
            ctx.beginPath();
            ctx.arc(116, curY - 12, 7, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = palette.body;
          ctx.font = `600 ${hasMedia ? 32 : 36}px ${FONT_SANS}`;
          const bLines = wrapLines(ctx, stageBullets[bIdx], textMaxW, 2);
          for (const bLine of bLines) {
            ctx.fillText(bLine, 174, curY);
            curY += hasMedia ? 48 : 54;
          }
          curY += 28;
        }

        if (hasMedia && slide.mediaUrl) {
          const panelX = 1044;
          const panelY = 248;
          const panelW = 460;
          const panelH = 380;
          drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 22);
          ctx.fillStyle = palette.calloutBg;
          ctx.fill();
          ctx.strokeStyle = palette.calloutBorder;
          ctx.lineWidth = 2;
          ctx.stroke();

          if (mediaImg) {
            ctx.save();
            drawRoundedRect(ctx, panelX + 12, panelY + 12, panelW - 24, 290, 16);
            ctx.clip();
            const scale = Math.min(
              (panelW - 24) / mediaImg.width,
              290 / mediaImg.height,
            );
            const dw = mediaImg.width * scale;
            const dh = mediaImg.height * scale;
            ctx.drawImage(
              mediaImg,
              panelX + 12 + (panelW - 24 - dw) / 2,
              panelY + 12 + (290 - dh) / 2,
              dw,
              dh,
            );
            ctx.restore();
          } else {
            ctx.fillStyle = palette.calloutLabel;
            ctx.font = `700 22px ${FONT_SANS}`;
            const kindBadge =
              slide.mediaKind === 'video'
                ? '影片示範資源'
                : slide.mediaKind === 'link'
                  ? '外部互動資源'
                  : '文章附圖說明';
            ctx.fillText(kindBadge, panelX + 28, panelY + 62);

            ctx.fillStyle = palette.calloutText;
            ctx.font = `600 24px ${FONT_SANS}`;
            const urlLines = wrapLines(ctx, slide.mediaUrl, panelW - 56, 4);
            let uy = panelY + 120;
            for (const ul of urlLines) {
              ctx.fillText(ul, panelX + 28, uy);
              uy += 36;
            }
          }

          ctx.fillStyle = palette.calloutText;
          ctx.font = `600 20px ${FONT_SANS}`;
          const capLines = wrapLines(
            ctx,
            slide.mediaCaption || '隨附教學媒體',
            panelW - 40,
            2,
          );
          let cy = panelY + 332;
          for (const cl of capLines) {
            ctx.fillText(cl, panelX + 20, cy);
            cy += 28;
          }
        }

        if (slide.highlightBox) {
          const boxY = Math.max(curY + 8, 675);
          if (boxY < 765) {
            drawRoundedRect(ctx, 96, boxY, 1408, 92, 20);
            ctx.fillStyle = palette.calloutBg;
            ctx.fill();
            ctx.strokeStyle = palette.calloutBorder;
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.fillStyle = palette.calloutText;
            ctx.font = `600 27px ${FONT_SANS}`;
            const hlLines = wrapLines(ctx, slide.highlightBox, 1344, 1);
            if (hlLines[0]) {
              ctx.fillText(hlLines[0], 132, boxY + 56);
            }
          }
        }

        ctx.strokeStyle = palette.divider;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(96, 814);
        ctx.lineTo(1504, 814);
        ctx.stroke();

        ctx.fillStyle = palette.footerText;
        ctx.font = `500 18px ${FONT_SANS}`;
        ctx.fillText(`${siteTitle}  ·  ${post.title}`, 96, 854);
        ctx.textAlign = 'right';
        ctx.fillStyle = palette.footerPageNum;
        ctx.font = `700 20px ${FONT_SANS}`;
        ctx.fillText(
          `${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
          1504,
          854,
        );
        ctx.textAlign = 'left';
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, SLIDE_H);
        bgGrad.addColorStop(0, palette.slideTop);
        bgGrad.addColorStop(1, palette.slideBottom);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

        drawRoundedRect(ctx, 96, 56, 72, 6, 3);
        ctx.fillStyle = palette.accentBar;
        ctx.fill();

        ctx.fillStyle = palette.kicker;
        ctx.font = `700 22px ${FONT_SANS}`;
        ctx.fillText(`共備說課 · ${slide.kicker}`, 96, 98);

        ctx.fillStyle = palette.heading;
        ctx.font = `700 44px ${FONT_SERIF}`;
        const headLines = wrapLines(ctx, slide.heading, 1408, 2);
        let curY = 160;
        for (const hLine of headLines) {
          ctx.fillText(hLine, 96, curY);
          curY += 58;
        }

        ctx.strokeStyle = palette.divider;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(96, curY + 8);
        ctx.lineTo(1504, curY + 8);
        ctx.stroke();

        const hasMedia = Boolean(slide.mediaUrl && slide.mediaKind);
        const mediaImg =
          hasMedia && slide.mediaKind === 'image' && slide.mediaUrl
            ? await loadImage(slide.mediaUrl)
            : null;
        const textMaxW = hasMedia ? 830 : 1320;

        curY += 62;
        const isSteps = slide.slideType === 'steps';
        const bullets = slide.bullets.filter(Boolean).slice(0, 5);
        for (let bIdx = 0; bIdx < bullets.length; bIdx++) {
          if (isSteps) {
            drawRoundedRect(ctx, 96, curY - 28, 38, 38, 12);
            ctx.fillStyle = palette.stepBg;
            ctx.fill();
            ctx.fillStyle = palette.stepText;
            ctx.font = `700 19px ${FONT_SANS}`;
            ctx.textAlign = 'center';
            ctx.fillText(String(bIdx + 1), 115, curY - 3);
            ctx.textAlign = 'left';
          } else {
            ctx.fillStyle = palette.dot;
            ctx.beginPath();
            ctx.arc(112, curY - 10, 6.5, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = palette.body;
          ctx.font = `500 26px ${FONT_SANS}`;
          const bLines = wrapLines(ctx, bullets[bIdx], textMaxW, 2);
          for (const bLine of bLines) {
            ctx.fillText(bLine, 158, curY);
            curY += 38;
          }
          curY += 18;
        }

        if (hasMedia && slide.mediaUrl) {
          const panelX = 1044;
          const panelY = 220;
          const panelW = 460;
          const panelH = 390;
          drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 22);
          ctx.fillStyle = palette.calloutBg;
          ctx.fill();
          ctx.strokeStyle = palette.calloutBorder;
          ctx.lineWidth = 2;
          ctx.stroke();

          if (mediaImg) {
            ctx.save();
            drawRoundedRect(ctx, panelX + 12, panelY + 12, panelW - 24, 300, 16);
            ctx.clip();
            const scale = Math.min(
              (panelW - 24) / mediaImg.width,
              300 / mediaImg.height,
            );
            const dw = mediaImg.width * scale;
            const dh = mediaImg.height * scale;
            ctx.drawImage(
              mediaImg,
              panelX + 12 + (panelW - 24 - dw) / 2,
              panelY + 12 + (300 - dh) / 2,
              dw,
              dh,
            );
            ctx.restore();
          } else {
            ctx.fillStyle = palette.calloutLabel;
            ctx.font = `700 20px ${FONT_SANS}`;
            const kindBadge =
              slide.mediaKind === 'video'
                ? '影片示範資源'
                : slide.mediaKind === 'link'
                  ? '外部互動資源'
                  : '文章附圖說明';
            ctx.fillText(kindBadge, panelX + 28, panelY + 58);

            ctx.fillStyle = palette.calloutText;
            ctx.font = `500 22px ${FONT_SANS}`;
            const urlLines = wrapLines(ctx, slide.mediaUrl, panelW - 56, 5);
            let uy = panelY + 114;
            for (const ul of urlLines) {
              ctx.fillText(ul, panelX + 28, uy);
              uy += 34;
            }
          }

          ctx.fillStyle = palette.calloutText;
          ctx.font = `600 19px ${FONT_SANS}`;
          const capLines = wrapLines(
            ctx,
            slide.mediaCaption || '隨附教學媒體',
            panelW - 40,
            2,
          );
          let cy = panelY + 340;
          for (const cl of capLines) {
            ctx.fillText(cl, panelX + 20, cy);
            cy += 26;
          }
        }

        if (slide.highlightBox) {
          const boxY = Math.max(curY + 8, 646);
          if (boxY < 755) {
            drawRoundedRect(ctx, 96, boxY, 1408, 112, 20);
            ctx.fillStyle = palette.calloutBg;
            ctx.fill();
            ctx.strokeStyle = palette.calloutBorder;
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.fillStyle = palette.calloutLabel;
            ctx.font = `700 18px ${FONT_SANS}`;
            ctx.fillText('共備焦點 · 學生迷思與關鍵提問', 128, boxY + 38);

            ctx.fillStyle = palette.calloutText;
            ctx.font = `600 24px ${FONT_SANS}`;
            const hlLines = wrapLines(ctx, slide.highlightBox, 1344, 2);
            let hlY = boxY + 74;
            for (const hl of hlLines) {
              ctx.fillText(hl, 128, hlY);
              hlY += 32;
            }
          }
        }

        ctx.strokeStyle = palette.divider;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(96, 810);
        ctx.lineTo(1504, 810);
        ctx.stroke();

        ctx.fillStyle = palette.footerText;
        ctx.font = `500 18px ${FONT_SANS}`;
        ctx.fillText(`${siteTitle}  ·  ${post.title}`, 96, 850);
        ctx.textAlign = 'right';
        ctx.fillStyle = palette.footerPageNum;
        ctx.font = `700 20px ${FONT_SANS}`;
        ctx.fillText(
          `${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
          1504,
          850,
        );
        ctx.textAlign = 'left';
      }

      const imgData = canvas.toDataURL('image/jpeg', 0.9);
      if (i > 0) {
        pdf.addPage([SLIDE_W, SLIDE_H], 'landscape');
      }
      pdf.addImage(imgData, 'JPEG', 0, 0, SLIDE_W, SLIDE_H);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  const suffix = isStageMode ? 'stage-slides' : 'coprep-handbook';
  const safeFileName = `${(post.slug || 'article').replace(/[^a-zA-Z0-9_-]/g, '_')}-${suffix}.pdf`;
  pdf.save(safeFileName);
}
