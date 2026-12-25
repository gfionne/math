import siteConfig from '../../site-config.json';
import {SiteSettings, SiteTemplateId} from '../types/journal';
import {sanitizeRichInlineHtml} from '../utils/richInlineText';

export const DEFAULT_SITE_PRIMARY_COLOR = '#1E3A8A';
export const DEFAULT_SITE_TEMPLATE: SiteTemplateId = 'editorial';

export interface SiteTemplateDefinition {
  id: SiteTemplateId;
  name: string;
  badge: string;
  description: string;
  recommendedColor: string;
  isDark: boolean;
  bg: string;
  bgTranslucent: string;
  surface: string;
  surfaceAlt: string;
  surfaceHover: string;
  heroBg: string;
  border: string;
  cardBorder: string;
  divider: string;
  ink: string;
  inkSecondary: string;
  inkMuted: string;
  fontDisplay: string;
  fontBody: string;
  cardRadius: string;
  panelRadius: string;
  cardAccentHeight: string;
  cardShadow: string;
}

export const SITE_TEMPLATE_OPTIONS: ReadonlyArray<SiteTemplateDefinition> = [
  {
    id: 'editorial',
    name: '典雅期刊',
    badge: '預設經典',
    description: '溫潤象牙紙張搭配襯線標題與上方主題色條，適合專欄文章與教學典藏。',
    recommendedColor: '#1E3A8A',
    isDark: false,
    bg: '#FBF9F5',
    bgTranslucent: 'rgba(251, 249, 245, 0.94)',
    surface: '#FFFFFF',
    surfaceAlt: '#F7F4EE',
    surfaceHover: '#EFEAE0',
    heroBg: '#FFFFFF',
    border: '#E7E5E4',
    cardBorder: 'rgba(168, 162, 158, 0.72)',
    divider: '#F5F5F4',
    ink: '#1C1917',
    inkSecondary: '#44403C',
    inkMuted: '#78716C',
    fontDisplay: "'Fraunces', 'Noto Serif TC', Georgia, serif",
    fontBody: "'Plus Jakarta Sans', 'Noto Sans TC', system-ui, -apple-system, sans-serif",
    cardRadius: '12px',
    panelRadius: '16px',
    cardAccentHeight: '6px',
    cardShadow: '0 6px 18px -4px rgba(28, 25, 23, 0.12)',
  },
  {
    id: 'modern-nordic',
    name: '極簡北歐',
    badge: '俐落現代',
    description: '純淨冷白底色搭配幾何無襯線字體與大圓角留白，版面更輕盈現代。',
    recommendedColor: '#115E59',
    isDark: false,
    bg: '#F3F6FA',
    bgTranslucent: 'rgba(243, 246, 250, 0.94)',
    surface: '#FFFFFF',
    surfaceAlt: '#EAF0F6',
    surfaceHover: '#DFE8F2',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #F6F9FC 100%)',
    border: '#CBD5E1',
    cardBorder: '#CBD5E1',
    divider: '#E2E8F0',
    ink: '#0F172A',
    inkSecondary: '#334155',
    inkMuted: '#64748B',
    fontDisplay: "'Plus Jakarta Sans', 'Noto Sans TC', system-ui, -apple-system, sans-serif",
    fontBody: "'Plus Jakarta Sans', 'Noto Sans TC', system-ui, -apple-system, sans-serif",
    cardRadius: '18px',
    panelRadius: '22px',
    cardAccentHeight: '0px',
    cardShadow: '0 4px 16px -4px rgba(15, 23, 42, 0.08)',
  },
  {
    id: 'campus-warm',
    name: '陽光校園',
    badge: '親和班網',
    description: '柔和晨光米黃底色搭配大圓角卡片與親切字體，非常適合班級經營與親師互動。',
    recommendedColor: '#9A3412',
    isDark: false,
    bg: '#FFFDF6',
    bgTranslucent: 'rgba(255, 253, 246, 0.95)',
    surface: '#FFFFFF',
    surfaceAlt: '#FEF6E4',
    surfaceHover: '#FCECD0',
    heroBg: 'linear-gradient(135deg, #FFFFFF 0%, #FFF7E5 100%)',
    border: '#E9D8B4',
    cardBorder: '#DEC493',
    divider: '#F4EAD3',
    ink: '#292118',
    inkSecondary: '#544535',
    inkMuted: '#786752',
    fontDisplay: "'Plus Jakarta Sans', 'Noto Sans TC', system-ui, -apple-system, sans-serif",
    fontBody: "'Plus Jakarta Sans', 'Noto Sans TC', system-ui, -apple-system, sans-serif",
    cardRadius: '20px',
    panelRadius: '24px',
    cardAccentHeight: '5px',
    cardShadow: '0 8px 20px -6px rgba(146, 102, 34, 0.12)',
  },
  {
    id: 'classic-museum',
    name: '博物典藏',
    badge: '策展書卷',
    description: '亞麻紙質配合方正策展框線與全襯線閱讀字型，呈現穩重細膩的館藏質感。',
    recommendedColor: '#14532D',
    isDark: false,
    bg: '#F2EFE7',
    bgTranslucent: 'rgba(242, 239, 231, 0.95)',
    surface: '#FAF8F3',
    surfaceAlt: '#E9E3D5',
    surfaceHover: '#E0D8C5',
    heroBg: '#FAF8F3',
    border: '#C9C1AD',
    cardBorder: '#B7AE97',
    divider: '#DED7C6',
    ink: '#1B1914',
    inkSecondary: '#3E3A31',
    inkMuted: '#6B6558',
    fontDisplay: "'Fraunces', 'Noto Serif TC', Georgia, serif",
    fontBody: "'Noto Serif TC', 'Plus Jakarta Sans', Georgia, serif",
    cardRadius: '4px',
    panelRadius: '6px',
    cardAccentHeight: '3px',
    cardShadow: '0 4px 12px -4px rgba(27, 25, 20, 0.10)',
  },
  {
    id: 'dark-chalkboard',
    name: '夜間黑板',
    badge: '沉穩深色',
    description: '深邃石板夜間畫布搭配高對比柔白文字與亮色導覽重點，夜間閱讀護眼清晰。',
    recommendedColor: '#0284C7',
    isDark: true,
    bg: '#0F172A',
    bgTranslucent: 'rgba(15, 23, 42, 0.94)',
    surface: '#1E293B',
    surfaceAlt: '#162032',
    surfaceHover: '#273549',
    heroBg: 'linear-gradient(135deg, #1E293B 0%, #162235 100%)',
    border: '#334155',
    cardBorder: '#475569',
    divider: '#293548',
    ink: '#F8FAFC',
    inkSecondary: '#CBD5E1',
    inkMuted: '#94A3B8',
    fontDisplay: "'Fraunces', 'Noto Serif TC', Georgia, serif",
    fontBody: "'Plus Jakarta Sans', 'Noto Sans TC', system-ui, -apple-system, sans-serif",
    cardRadius: '14px',
    panelRadius: '18px',
    cardAccentHeight: '4px',
    cardShadow: '0 10px 26px -6px rgba(2, 6, 23, 0.55)',
  },
];

export const VALID_SITE_TEMPLATE_IDS: ReadonlyArray<SiteTemplateId> =
  SITE_TEMPLATE_OPTIONS.map((t) => t.id);

export function normalizeSiteTemplate(
  value: unknown,
  fallback: SiteTemplateId = DEFAULT_SITE_TEMPLATE,
): SiteTemplateId {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().toLowerCase() as SiteTemplateId;
  return VALID_SITE_TEMPLATE_IDS.includes(trimmed) ? trimmed : fallback;
}

export function getSiteTemplateDefinition(
  templateId?: SiteTemplateId | string,
): SiteTemplateDefinition {
  const id = normalizeSiteTemplate(templateId, DEFAULT_SITE_TEMPLATE);
  return (
    SITE_TEMPLATE_OPTIONS.find((t) => t.id === id) || SITE_TEMPLATE_OPTIONS[0]
  );
}

export const SITE_PRIMARY_COLOR_PRESETS: ReadonlyArray<{
  name: string;
  hex: string;
}> = [
  {name: '學院深藍', hex: '#1E3A8A'},
  {name: '森林墨綠', hex: '#14532D'},
  {name: '青瓷深青', hex: '#115E59'},
  {name: '赭石赤陶', hex: '#9A3412'},
  {name: '晴空湛藍', hex: '#0284C7'},
  {name: '炭墨石硯', hex: '#292524'},
];

export function normalizeHexColor(
  value: unknown,
  fallback: string = DEFAULT_SITE_PRIMARY_COLOR,
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const shortMatch = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function hexToRgb(hex: string): {r: number; g: number; b: number} {
  const clean = normalizeHexColor(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixRgb(
  base: {r: number; g: number; b: number},
  target: {r: number; g: number; b: number},
  weight: number,
): string {
  return rgbToHex(
    base.r * (1 - weight) + target.r * weight,
    base.g * (1 - weight) + target.g * weight,
    base.b * (1 - weight) + target.b * weight,
  );
}

export interface SiteThemeTokens {
  primary: string;
  primaryText: string;
  hover: string;
  deep: string;
  contrastText: string;
  soft: string;
  softStrong: string;
  softTintBg: string;
  border: string;
  ring: string;
}

export function deriveSiteThemeTokens(
  hexColor?: string,
  isDarkTemplate: boolean = false,
): SiteThemeTokens {
  const primary = normalizeHexColor(hexColor, DEFAULT_SITE_PRIMARY_COLOR);
  const rgb = hexToRgb(primary);
  const black = {r: 0, g: 0, b: 0};
  const white = {r: 255, g: 255, b: 255};

  // Relative luminance (WCAG) to guarantee button/tab text remains legible even for lighter swatches
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance =
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b);

  const isLightPrimary = luminance > 0.44;
  // On dark templates, lift dark saturated primary hues so links, headings, and borders stay >= 4.5:1 legible
  const primaryText = isDarkTemplate
    ? luminance < 0.32
      ? mixRgb(rgb, white, 0.56)
      : primary
    : primary;

  return {
    primary,
    primaryText,
    hover: isLightPrimary
      ? mixRgb(rgb, black, 0.16)
      : mixRgb(rgb, black, 0.28),
    deep: mixRgb(rgb, black, 0.48),
    contrastText: isLightPrimary ? '#1C1917' : '#FFFFFF',
    soft: isDarkTemplate
      ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.22)`
      : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.08)`,
    softStrong: isDarkTemplate
      ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.34)`
      : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.15)`,
    softTintBg: isDarkTemplate ? '#1E293B' : mixRgb(rgb, white, 0.92),
    border: isDarkTemplate
      ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.52)`
      : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`,
    ring: isDarkTemplate
      ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.38)`
      : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.22)`,
  };
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: 'PesMath 數學期刊',
  siteSubtitle: 'PesMath 數學教學社群 · 期刊與知識專欄',
  heroHeading: 'AI領航 徜徉酷數',
  heroDescription:
    '網站彙整pes在數學教育上的設計、開發與研究，結合數位學習工具、ＡＩ模組規劃而建立雲端教案資源；供西門社群教師及班級親師生使用為主。',
  sitePrimaryColor: DEFAULT_SITE_PRIMARY_COLOR,
  siteTemplate: DEFAULT_SITE_TEMPLATE,
  autoDynamicTitle: true,
  autoTitleFromSheet: true,
  lockedCategories: [],
  lockedNavOptions: ['meeting-checkin', 'domain-community'],
};

const rawConfig = siteConfig as Partial<{
  spreadsheetId: string;
  tabName: string;
  siteTitle: string;
  siteSubtitle: string;
  heroHeading: string;
  heroDescription: string;
  sitePrimaryColor: string;
  siteTemplate: string;
  autoDynamicTitle: boolean;
  autoTitleFromSheet: boolean;
  lockedCategories: string[];
  customCategories: string[];
  customTopicTags: string[];
  customInteractiveTags: string[];
  lockedNavOptions: string[];
  footerTitle?: string;
  footerTitleColor?: string;
  footerCopyright?: string;
  footerContactEmail?: string;
  footerExtraNote?: string;
}>;

/**
 * 全站預設 Google Sheet 資料庫與網站標題設定
 *
 * 存放在專案最外層的 /site-config.json
 * 開發時可由介面一鍵更新，部署時直接與程式碼推上 GitHub Pages！
 */
export const DEFAULT_PUBLIC_SHEET_ID: string =
  import.meta.env.VITE_DEFAULT_SHEET_ID || rawConfig.spreadsheetId || '';

export const DEFAULT_PUBLIC_SHEET_TAB: string | undefined =
  import.meta.env.VITE_DEFAULT_SHEET_TAB || rawConfig.tabName || 'Posts';

export const INITIAL_SITE_SETTINGS: SiteSettings = {
  siteTitle: rawConfig.siteTitle || DEFAULT_SITE_SETTINGS.siteTitle,
  siteSubtitle: rawConfig.siteSubtitle || DEFAULT_SITE_SETTINGS.siteSubtitle,
  heroHeading: rawConfig.heroHeading || DEFAULT_SITE_SETTINGS.heroHeading,
  heroDescription:
    rawConfig.heroDescription || DEFAULT_SITE_SETTINGS.heroDescription,
  sitePrimaryColor: normalizeHexColor(
    rawConfig.sitePrimaryColor,
    DEFAULT_SITE_PRIMARY_COLOR,
  ),
  siteTemplate: normalizeSiteTemplate(
    rawConfig.siteTemplate,
    DEFAULT_SITE_TEMPLATE,
  ),
  autoDynamicTitle:
    rawConfig.autoDynamicTitle ?? DEFAULT_SITE_SETTINGS.autoDynamicTitle,
  autoTitleFromSheet:
    rawConfig.autoTitleFromSheet ?? DEFAULT_SITE_SETTINGS.autoTitleFromSheet,
  lockedCategories: Array.isArray(rawConfig.lockedCategories)
    ? rawConfig.lockedCategories
    : DEFAULT_SITE_SETTINGS.lockedCategories,
  ...(Array.isArray(rawConfig.customCategories)
    ? {
        customCategories: Array.from(
          new Set(
            rawConfig.customCategories
              .map((c) => String(c).trim().slice(0, 40))
              .filter(Boolean),
          ),
        ).slice(0, 30),
      }
    : {}),
  ...(Array.isArray(rawConfig.customTopicTags)
    ? {
        customTopicTags: Array.from(
          new Set(
            rawConfig.customTopicTags
              .map((c) => String(c).trim().slice(0, 40))
              .filter(Boolean),
          ),
        ).slice(0, 30),
      }
    : {}),
  ...(Array.isArray(rawConfig.customInteractiveTags)
    ? {
        customInteractiveTags: Array.from(
          new Set(
            rawConfig.customInteractiveTags
              .map((c) => String(c).trim().slice(0, 40))
              .filter(Boolean),
          ),
        ).slice(0, 30),
      }
    : {}),
  lockedNavOptions: Array.isArray(rawConfig.lockedNavOptions)
    ? rawConfig.lockedNavOptions
    : DEFAULT_SITE_SETTINGS.lockedNavOptions,
  ...(rawConfig.footerTitle !== undefined
    ? {footerTitle: sanitizeRichInlineHtml(rawConfig.footerTitle, false)}
    : {}),
  ...(normalizeHexColor(rawConfig.footerTitleColor, '')
    ? {footerTitleColor: normalizeHexColor(rawConfig.footerTitleColor, '')}
    : {}),
  ...(rawConfig.footerCopyright !== undefined
    ? {footerCopyright: sanitizeRichInlineHtml(rawConfig.footerCopyright, false)}
    : {}),
  ...(rawConfig.footerContactEmail !== undefined ? {footerContactEmail: rawConfig.footerContactEmail} : {}),
  ...(rawConfig.footerExtraNote !== undefined
    ? {footerExtraNote: sanitizeRichInlineHtml(rawConfig.footerExtraNote, true)}
    : {}),
};

export const BUNDLED_SITE_CONFIG = {
  spreadsheetId: rawConfig.spreadsheetId || '',
  tabName: rawConfig.tabName || 'Posts',
  ...INITIAL_SITE_SETTINGS,
};

export interface SaveSiteConfigPayload {
  spreadsheetId?: string;
  tabName?: string;
  siteTitle?: string;
  siteSubtitle?: string;
  heroHeading?: string;
  heroDescription?: string;
  sitePrimaryColor?: string;
  siteTemplate?: SiteTemplateId;
  autoDynamicTitle?: boolean;
  autoTitleFromSheet?: boolean;
  lockedCategories?: string[];
  customCategories?: string[];
  customTopicTags?: string[];
  customInteractiveTags?: string[];
  lockedNavOptions?: string[];
  footerTitle?: string;
  footerTitleColor?: string;
  footerCopyright?: string;
  footerContactEmail?: string;
  footerExtraNote?: string;
}

/**
 * 儲存全站設定至專案根目錄的 site-config.json
 */
export async function saveSiteConfig(
  payload: SaveSiteConfigPayload,
  options?: {idToken?: string},
): Promise<{success: boolean; persistedToRepo?: boolean; message: string}> {
  const nextConfig = {
    spreadsheetId: (
      payload.spreadsheetId ?? BUNDLED_SITE_CONFIG.spreadsheetId
    ).trim(),
    tabName: (payload.tabName ?? BUNDLED_SITE_CONFIG.tabName).trim() || 'Posts',
    siteTitle:
      (payload.siteTitle ?? INITIAL_SITE_SETTINGS.siteTitle).trim() ||
      DEFAULT_SITE_SETTINGS.siteTitle,
    siteSubtitle:
      (payload.siteSubtitle ?? INITIAL_SITE_SETTINGS.siteSubtitle).trim() ||
      DEFAULT_SITE_SETTINGS.siteSubtitle,
    heroHeading:
      (payload.heroHeading ?? INITIAL_SITE_SETTINGS.heroHeading).trim() ||
      DEFAULT_SITE_SETTINGS.heroHeading,
    heroDescription:
      (
        payload.heroDescription ?? INITIAL_SITE_SETTINGS.heroDescription
      ).trim() || DEFAULT_SITE_SETTINGS.heroDescription,
    sitePrimaryColor: normalizeHexColor(
      payload.sitePrimaryColor,
      INITIAL_SITE_SETTINGS.sitePrimaryColor || DEFAULT_SITE_PRIMARY_COLOR,
    ),
    siteTemplate: normalizeSiteTemplate(
      payload.siteTemplate,
      INITIAL_SITE_SETTINGS.siteTemplate || DEFAULT_SITE_TEMPLATE,
    ),
    autoDynamicTitle:
      payload.autoDynamicTitle ?? INITIAL_SITE_SETTINGS.autoDynamicTitle,
    autoTitleFromSheet:
      payload.autoTitleFromSheet ?? INITIAL_SITE_SETTINGS.autoTitleFromSheet,
    lockedCategories:
      payload.lockedCategories ?? INITIAL_SITE_SETTINGS.lockedCategories ?? [],
    ...(payload.customCategories !== undefined
      ? {
          customCategories: Array.from(
            new Set(
              payload.customCategories
                .map((c) => String(c).trim().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 30),
        }
      : INITIAL_SITE_SETTINGS.customCategories !== undefined
        ? {customCategories: INITIAL_SITE_SETTINGS.customCategories}
        : {}),
    ...(payload.customTopicTags !== undefined
      ? {
          customTopicTags: Array.from(
            new Set(
              payload.customTopicTags
                .map((c) => String(c).trim().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 30),
        }
      : INITIAL_SITE_SETTINGS.customTopicTags !== undefined
        ? {customTopicTags: INITIAL_SITE_SETTINGS.customTopicTags}
        : {}),
    ...(payload.customInteractiveTags !== undefined
      ? {
          customInteractiveTags: Array.from(
            new Set(
              payload.customInteractiveTags
                .map((c) => String(c).trim().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 30),
        }
      : INITIAL_SITE_SETTINGS.customInteractiveTags !== undefined
        ? {customInteractiveTags: INITIAL_SITE_SETTINGS.customInteractiveTags}
        : {}),
    lockedNavOptions:
      payload.lockedNavOptions ?? INITIAL_SITE_SETTINGS.lockedNavOptions ?? [],
    ...(payload.footerTitle !== undefined
      ? {
          footerTitle: sanitizeRichInlineHtml(
            payload.footerTitle.trim(),
            false,
          ).slice(0, 4000),
        }
      : {}),
    ...(normalizeHexColor(payload.footerTitleColor, '')
      ? {footerTitleColor: normalizeHexColor(payload.footerTitleColor, '')}
      : {}),
    ...(payload.footerCopyright !== undefined
      ? {
          footerCopyright: sanitizeRichInlineHtml(
            payload.footerCopyright.trim(),
            false,
          ).slice(0, 4000),
        }
      : {}),
    ...(payload.footerContactEmail !== undefined
      ? {footerContactEmail: payload.footerContactEmail.trim().slice(0, 160)}
      : {}),
    ...(payload.footerExtraNote !== undefined
      ? {
          footerExtraNote: sanitizeRichInlineHtml(
            payload.footerExtraNote.trim(),
            true,
          ).slice(0, 6000),
        }
      : {}),
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options?.idToken) {
      headers.Authorization = `Bearer ${options.idToken}`;
    }

    const res = await fetch('/api/save-site-config', {
      method: 'POST',
      headers,
      body: JSON.stringify(nextConfig),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json().catch(() => null);
      if (data?.success) {
        return {
          success: true,
          persistedToRepo: true,
          message:
            '已直接寫入專案根目錄 site-config.json！在 AI Studio 點擊 Push to GitHub 即可一併部署上線。',
        };
      }
    }
    if ((res.status === 401 || res.status === 403) && contentType.includes('application/json')) {
      const errData = await res.json().catch(() => null);
      return {
        success: true,
        persistedToRepo: false,
        message:
          errData?.error ||
          '已套用於目前瀏覽器預覽；若要寫入專案根目錄 site-config.json，請先以管理員身分登入。',
      };
    }
    throw new Error(`Static hosting (${res.status})`);
  } catch (_err) {
    return {
      success: true,
      persistedToRepo: false,
      message:
        '已套用於目前瀏覽器預覽。因目前為靜態網站（無本機檔案寫入端點），不會覆寫 GitHub 上的 site-config.json；若要讓所有訪客即時生效，請點擊「同步寫入 Google Sheet（Settings 分頁）」，或另行下載 site-config.json 覆蓋倉庫檔案。',
    };
  }
}
