import {jsPDF} from 'jspdf';
import {JournalPost} from '../types/journal';
import {formatCategoryDisplay} from './postFormatting';

export type AudienceStyle = 'teaching' | 'co-prep';
export type SlideCountMode = 'compact' | 'standard' | 'detailed';

export interface ArticleSlideItem {
  slideType: 'cover' | 'overview' | 'steps' | 'highlights' | 'takeaway';
  kicker: string;
  heading: string;
  bullets: string[];
  highlightBox: string;
  speakerNotes: string;
}

export interface GeneratedArticleDeck {
  deckTitle: string;
  deckSubtitle: string;
  slides: ArticleSlideItem[];
}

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
): Promise<void> {
  const qrImg = qrDataUrl ? await loadImage(qrDataUrl) : null;
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'px',
    format: [SLIDE_W, SLIDE_H],
    compress: true,
  });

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
        // Soft warm parchment cover slide
        const bgGrad = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H);
        bgGrad.addColorStop(0, '#FAF6EE');
        bgGrad.addColorStop(1, '#F1EAE0');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

        // Gentle sage accent corner glow
        ctx.fillStyle = 'rgba(107, 142, 120, 0.08)';
        ctx.beginPath();
        ctx.arc(SLIDE_W - 140, 140, 320, 0, Math.PI * 2);
        ctx.fill();

        // Top metadata strip
        ctx.fillStyle = '#476589';
        ctx.font = `700 22px ${FONT_SANS}`;
        const metaLine = [
          siteTitle,
          isStageMode ? '現場投影模式' : '共備說課模式',
          post.academicYear,
          categoryText,
        ]
          .filter(Boolean)
          .join('  ·  ');
        ctx.fillText(metaLine, 96, 110);

        // Cover title
        const maxTitleW = qrImg ? 1040 : 1400;
        ctx.fillStyle = '#292524';
        ctx.font = `700 ${isStageMode ? 62 : 54}px ${FONT_SERIF}`;
        const titleLines = wrapLines(ctx, deck.deckTitle || slide.heading, maxTitleW, 3);
        let curY = 210;
        for (const line of titleLines) {
          ctx.fillText(line, 96, curY);
          curY += isStageMode ? 84 : 74;
        }

        // Subtitle
        ctx.fillStyle = '#57534E';
        ctx.font = `500 28px ${FONT_SANS}`;
        const subLines = wrapLines(ctx, deck.deckSubtitle, maxTitleW, 2);
        curY += 16;
        for (const line of subLines) {
          ctx.fillText(line, 96, curY);
          curY += 42;
        }

        // Cover key focus points
        curY += 36;
        for (const bullet of slide.bullets.slice(0, 3)) {
          ctx.fillStyle = '#6B8E78';
          ctx.beginPath();
          ctx.arc(108, curY - 9, 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#3F3A36';
          ctx.font = `500 26px ${FONT_SANS}`;
          const bLines = wrapLines(ctx, bullet, maxTitleW - 44, 2);
          for (const bLine of bLines) {
            ctx.fillText(bLine, 134, curY);
            curY += 38;
          }
          curY += 10;
        }

        // QR card on right
        if (qrImg) {
          drawRoundedRect(ctx, 1216, 220, 288, 360, 28);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#E7E0D5';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.drawImage(qrImg, 1248, 248, 224, 224);
          ctx.fillStyle = '#355C7D';
          ctx.font = `700 20px ${FONT_SANS}`;
          ctx.textAlign = 'center';
          ctx.fillText('掃碼閱讀期刊原文', 1360, 520);
          ctx.fillStyle = '#78716C';
          ctx.font = `500 16px ${FONT_SANS}`;
          ctx.fillText(post.slug, 1360, 550);
          ctx.textAlign = 'left';
        }

        // Footer
        ctx.strokeStyle = '#E4DDD2';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(96, 800);
        ctx.lineTo(1504, 800);
        ctx.stroke();

        ctx.fillStyle = '#78716C';
        ctx.font = `500 20px ${FONT_SANS}`;
        ctx.fillText(
          `撰稿與彙整：${post.author || 'Pes'}   ·   ${post.publishedAt || ''}`,
          96,
          844,
        );
        ctx.fillStyle = '#355C7D';
        ctx.font = `700 20px ${FONT_SANS}`;
        ctx.textAlign = 'right';
        ctx.fillText(`01 / ${String(total).padStart(2, '0')}`, 1504, 844);
        ctx.textAlign = 'left';
      } else if (isStageMode) {
        // 現場投影模式：柔和暖白紙感布幕、清爽高辨識度大字、舒緩柔焦重點色
        const bgGrad = ctx.createLinearGradient(0, 0, 0, SLIDE_H);
        bgGrad.addColorStop(0, '#FFFFFF');
        bgGrad.addColorStop(1, '#FAF7F1');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

        // Subtle soft accent bar
        drawRoundedRect(ctx, 96, 66, 72, 6, 3);
        ctx.fillStyle = '#7C9885';
        ctx.fill();

        // Kicker
        ctx.fillStyle = '#476589';
        ctx.font = `700 24px ${FONT_SANS}`;
        ctx.fillText(slide.kicker, 96, 114);

        // Big Readable Projector Heading
        ctx.fillStyle = '#292524';
        ctx.font = `700 52px ${FONT_SERIF}`;
        const headLines = wrapLines(ctx, slide.heading, 1408, 2);
        let curY = 186;
        for (const hLine of headLines) {
          ctx.fillText(hLine, 96, curY);
          curY += 72;
        }

        // Hairline divider
        ctx.strokeStyle = '#EAE3D8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(96, curY + 10);
        ctx.lineTo(1504, curY + 10);
        ctx.stroke();

        curY += 90;
        const isSteps = slide.slideType === 'steps';
        const stageBullets = slide.bullets.filter(Boolean).slice(0, 3);
        for (let bIdx = 0; bIdx < stageBullets.length; bIdx++) {
          if (isSteps) {
            drawRoundedRect(ctx, 96, curY - 38, 52, 52, 16);
            ctx.fillStyle = '#E8EFF6';
            ctx.fill();
            ctx.fillStyle = '#355C7D';
            ctx.font = `700 26px ${FONT_SANS}`;
            ctx.textAlign = 'center';
            ctx.fillText(String(bIdx + 1), 122, curY - 4);
            ctx.textAlign = 'left';
          } else {
            ctx.fillStyle = '#7C9885';
            ctx.beginPath();
            ctx.arc(116, curY - 12, 8, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = '#292524';
          ctx.font = `600 38px ${FONT_SANS}`;
          const bLines = wrapLines(ctx, stageBullets[bIdx], 1300, 2);
          for (const bLine of bLines) {
            ctx.fillText(bLine, 174, curY);
            curY += 54;
          }
          curY += 34;
        }

        if (slide.highlightBox) {
          const boxY = Math.max(curY + 8, 675);
          if (boxY < 765) {
            drawRoundedRect(ctx, 96, boxY, 1408, 92, 22);
            ctx.fillStyle = '#F3ECE1';
            ctx.fill();

            ctx.fillStyle = '#6B4E2E';
            ctx.font = `600 28px ${FONT_SANS}`;
            const hlLines = wrapLines(ctx, slide.highlightBox, 1344, 1);
            if (hlLines[0]) {
              ctx.fillText(hlLines[0], 132, boxY + 56);
            }
          }
        }

        // Slide Footer
        ctx.strokeStyle = '#EAE3D8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(96, 814);
        ctx.lineTo(1504, 814);
        ctx.stroke();

        ctx.fillStyle = '#78716C';
        ctx.font = `500 18px ${FONT_SANS}`;
        ctx.fillText(`${siteTitle}  ·  ${post.title}`, 96, 854);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#355C7D';
        ctx.font = `700 20px ${FONT_SANS}`;
        ctx.fillText(
          `${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
          1504,
          854,
        );
        ctx.textAlign = 'left';
      } else {
        // 共備說課模式：溫潤林間紙本講義結構、迷思概念與關鍵提問柔焦框
        ctx.fillStyle = '#FAF7F2';
        ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);

        // Soft botanical sage accent bar
        drawRoundedRect(ctx, 96, 56, 72, 6, 3);
        ctx.fillStyle = '#4B7262';
        ctx.fill();

        // Kicker
        ctx.fillStyle = '#3E6B5C';
        ctx.font = `700 22px ${FONT_SANS}`;
        ctx.fillText(`共備說課 · ${slide.kicker}`, 96, 98);

        // Slide Heading
        ctx.fillStyle = '#292524';
        ctx.font = `700 44px ${FONT_SERIF}`;
        const headLines = wrapLines(ctx, slide.heading, 1408, 2);
        let curY = 160;
        for (const hLine of headLines) {
          ctx.fillText(hLine, 96, curY);
          curY += 58;
        }

        // Hairline divider
        ctx.strokeStyle = '#E6DFD4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(96, curY + 8);
        ctx.lineTo(1504, curY + 8);
        ctx.stroke();

        curY += 62;
        const isSteps = slide.slideType === 'steps';

        // Bullets
        const bullets = slide.bullets.filter(Boolean).slice(0, 5);
        for (let bIdx = 0; bIdx < bullets.length; bIdx++) {
          if (isSteps) {
            drawRoundedRect(ctx, 96, curY - 28, 38, 38, 12);
            ctx.fillStyle = '#E6EFEA';
            ctx.fill();
            ctx.fillStyle = '#3E6B5C';
            ctx.font = `700 19px ${FONT_SANS}`;
            ctx.textAlign = 'center';
            ctx.fillText(String(bIdx + 1), 115, curY - 3);
            ctx.textAlign = 'left';
          } else {
            ctx.fillStyle = '#6B8E78';
            ctx.beginPath();
            ctx.arc(112, curY - 10, 7, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = '#3F3A36';
          ctx.font = `500 26px ${FONT_SANS}`;
          const bLines = wrapLines(ctx, bullets[bIdx], 1320, 2);
          for (const bLine of bLines) {
            ctx.fillText(bLine, 158, curY);
            curY += 38;
          }
          curY += 18;
        }

        // Highlight callout cushion at bottom if present
        if (slide.highlightBox) {
          const boxY = Math.max(curY + 8, 646);
          if (boxY < 755) {
            drawRoundedRect(ctx, 96, boxY, 1408, 112, 22);
            ctx.fillStyle = '#EFE8DC';
            ctx.fill();

            ctx.fillStyle = '#7C5A34';
            ctx.font = `700 18px ${FONT_SANS}`;
            ctx.fillText('共備焦點 · 學生迷思與關鍵提問', 128, boxY + 38);

            ctx.fillStyle = '#292524';
            ctx.font = `600 24px ${FONT_SANS}`;
            const hlLines = wrapLines(ctx, slide.highlightBox, 1344, 2);
            let hlY = boxY + 74;
            for (const hl of hlLines) {
              ctx.fillText(hl, 128, hlY);
              hlY += 32;
            }
          }
        }

        // Slide Footer
        ctx.strokeStyle = '#E6DFD4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(96, 810);
        ctx.lineTo(1504, 810);
        ctx.stroke();

        ctx.fillStyle = '#78716C';
        ctx.font = `500 18px ${FONT_SANS}`;
        ctx.fillText(`${siteTitle}  ·  ${post.title}`, 96, 850);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#3E6B5C';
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
