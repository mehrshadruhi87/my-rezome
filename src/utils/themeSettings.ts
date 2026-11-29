import type {
  PlatformSettings,
  RadiusPresetId,
  SiteFontId,
  ThemePaletteId,
} from "../types";
import { hasUserCustomThemeOverride } from "./userPreferences";

export interface ThemePaletteDefinition {
  id: ThemePaletteId;
  name: string;
  description: string;
  swatches: [string, string, string, string, string];
  cssVars: {
    "--site-bg": string;
    "--bg-base": string;
    "--bg-surface": string;
    "--color-slate-950": string;
    "--color-slate-900": string;
    "--color-slate-800": string;
    "--color-slate-700": string;
    "--color-indigo-300": string;
    "--color-indigo-400": string;
    "--color-indigo-500": string;
    "--color-indigo-600": string;
    "--color-indigo-700": string;
    "--accent-300": string;
    "--accent-400": string;
    "--accent-500": string;
    "--accent-600": string;
    "--accent-700": string;
    "--accent-primary": string;
    "--accent-secondary": string;
    "--accent-glow": string;
    "--accent-rgb": string;
    "--accent-secondary-rgb": string;
  };
}

export const THEME_PALETTES: ThemePaletteDefinition[] = [
  {
    id: "indigo_slate",
    name: "آبی کهکشانی (پیش‌فرض)",
    description: "سرمه‌ای کهکشانی عمیق با رنگ اصلی آبی و فیروزه‌ای مدرن",
    swatches: ["#070b14", "#0f172a", "#2563eb", "#3b82f6", "#38bdf8"],
    cssVars: {
      "--site-bg": "#070b14",
      "--bg-base": "#070b14",
      "--bg-surface": "#0b1120",
      "--color-slate-950": "#030712",
      "--color-slate-900": "#0b1120",
      "--color-slate-800": "#1e293b",
      "--color-slate-700": "#334155",
      "--color-indigo-300": "#93c5fd",
      "--color-indigo-400": "#60a5fa",
      "--color-indigo-500": "#3b82f6",
      "--color-indigo-600": "#2563eb",
      "--color-indigo-700": "#1d4ed8",
      "--accent-300": "#93c5fd",
      "--accent-400": "#60a5fa",
      "--accent-500": "#3b82f6",
      "--accent-600": "#2563eb",
      "--accent-700": "#1d4ed8",
      "--accent-primary": "#3b82f6",
      "--accent-secondary": "#38bdf8",
      "--accent-glow": "rgb(59 130 246 / 0.45)",
      "--accent-rgb": "59 130 246",
      "--accent-secondary-rgb": "56 189 248",
    },
  },
  {
    id: "emerald_obsidian",
    name: "زمردی ابسیدین",
    description: "مشکی مایل به سبز با تاکید زمردی پرانرژی",
    swatches: ["#071311", "#0b1c19", "#059669", "#34d399", "#14b8a6"],
    cssVars: {
      "--site-bg": "#06110f",
      "--bg-base": "#06110f",
      "--bg-surface": "#0b1c19",
      "--color-slate-950": "#040c0a",
      "--color-slate-900": "#0b1c19",
      "--color-slate-800": "#132d28",
      "--color-slate-700": "#1e423b",
      "--color-indigo-300": "#6ee7b7",
      "--color-indigo-400": "#34d399",
      "--color-indigo-500": "#10b981",
      "--color-indigo-600": "#059669",
      "--color-indigo-700": "#047857",
      "--accent-300": "#6ee7b7",
      "--accent-400": "#34d399",
      "--accent-500": "#10b981",
      "--accent-600": "#059669",
      "--accent-700": "#047857",
      "--accent-primary": "#10b981",
      "--accent-secondary": "#2dd4bf",
      "--accent-glow": "rgb(16 185 129 / 0.45)",
      "--accent-rgb": "16 185 129",
      "--accent-secondary-rgb": "45 212 191",
    },
  },
  {
    id: "cyan_ocean",
    name: "اقیانوسی فیروزه‌ای",
    description: "آبی تیره عمیق با دکمه‌های فیروزه‌ای شفاف",
    swatches: ["#08121a", "#0d1b26", "#0891b2", "#22d3ee", "#38bdf8"],
    cssVars: {
      "--site-bg": "#071119",
      "--bg-base": "#071119",
      "--bg-surface": "#0d1b26",
      "--color-slate-950": "#040a0f",
      "--color-slate-900": "#0d1b26",
      "--color-slate-800": "#162b3d",
      "--color-slate-700": "#213d54",
      "--color-indigo-300": "#67e8f9",
      "--color-indigo-400": "#22d3ee",
      "--color-indigo-500": "#06b6d4",
      "--color-indigo-600": "#0891b2",
      "--color-indigo-700": "#0e7490",
      "--accent-300": "#67e8f9",
      "--accent-400": "#22d3ee",
      "--accent-500": "#06b6d4",
      "--accent-600": "#0891b2",
      "--accent-700": "#0e7490",
      "--accent-primary": "#06b6d4",
      "--accent-secondary": "#38bdf8",
      "--accent-glow": "rgb(6 182 212 / 0.45)",
      "--accent-rgb": "6 182 212",
      "--accent-secondary-rgb": "56 189 248",
    },
  },
  {
    id: "amber_carbon",
    name: "کربنی کهربایی",
    description: "کربنی گرم استودیویی با کنتراست طلایی و نارنجی",
    swatches: ["#12100e", "#1b1714", "#ea580c", "#fb923c", "#fbbf24"],
    cssVars: {
      "--site-bg": "#110e0c",
      "--bg-base": "#110e0c",
      "--bg-surface": "#1b1714",
      "--color-slate-950": "#090807",
      "--color-slate-900": "#1b1714",
      "--color-slate-800": "#2b241e",
      "--color-slate-700": "#3d332a",
      "--color-indigo-300": "#fdba74",
      "--color-indigo-400": "#fb923c",
      "--color-indigo-500": "#f97316",
      "--color-indigo-600": "#ea580c",
      "--color-indigo-700": "#c2410c",
      "--accent-300": "#fdba74",
      "--accent-400": "#fb923c",
      "--accent-500": "#f97316",
      "--accent-600": "#ea580c",
      "--accent-700": "#c2410c",
      "--accent-primary": "#f97316",
      "--accent-secondary": "#fbbf24",
      "--accent-glow": "rgb(249 115 22 / 0.45)",
      "--accent-rgb": "249 115 22",
      "--accent-secondary-rgb": "251 191 36",
    },
  },
  {
    id: "rose_midnight",
    name: "یاقوتی نیمه‌شب",
    description: "بستر تاریک آلبالویی با تاکید سرخ و یاقوتی مدرن",
    swatches: ["#140b12", "#1e111b", "#e11d48", "#fb7185", "#f43f5e"],
    cssVars: {
      "--site-bg": "#130a11",
      "--bg-base": "#130a11",
      "--bg-surface": "#1e111b",
      "--color-slate-950": "#0a0509",
      "--color-slate-900": "#1e111b",
      "--color-slate-800": "#2f1a2a",
      "--color-slate-700": "#44263d",
      "--color-indigo-300": "#fda4af",
      "--color-indigo-400": "#fb7185",
      "--color-indigo-500": "#f43f5e",
      "--color-indigo-600": "#e11d48",
      "--color-indigo-700": "#be123c",
      "--accent-300": "#fda4af",
      "--accent-400": "#fb7185",
      "--accent-500": "#f43f5e",
      "--accent-600": "#e11d48",
      "--accent-700": "#be123c",
      "--accent-primary": "#f43f5e",
      "--accent-secondary": "#fb7185",
      "--accent-glow": "rgb(244 63 94 / 0.45)",
      "--accent-rgb": "244 63 94",
      "--accent-secondary-rgb": "251 113 133",
    },
  },
];

export interface SiteFontDefinition {
  id: SiteFontId;
  name: string;
  description: string;
  cssFamily: string;
}

export const SITE_FONTS: SiteFontDefinition[] = [
  {
    id: "vazirmatn",
    name: "وزیرمتن (Vazirmatn)",
    description: "خوانا، مدرن و استاندارد برای رابط کاربری فارسی",
    cssFamily: '"Vazirmatn", system-ui, -apple-system, sans-serif',
  },
  {
    id: "rubik",
    name: "روبیک (Rubik)",
    description: "هندسی با گوشه‌های نرم و ظاهر استارتاپی",
    cssFamily: '"Rubik", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: "readex_pro",
    name: "ریدکس پرو (Readex Pro)",
    description: "تایپوگرافی دقیق فنی مناسب پلتفرم‌های مهندسی",
    cssFamily: '"Readex Pro", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: "noto_sans_arabic",
    name: "نوتو سنس (Noto Sans Arabic)",
    description: "متوازن و رسمی مناسب متون آموزشی و سازمانی",
    cssFamily: '"Noto Sans Arabic", "Vazirmatn", system-ui, sans-serif',
  },
  {
    id: "noto_naskh_arabic",
    name: "نوتو نسخ (Noto Naskh)",
    description: "سبک کتابی و کلاسیک با خوانایی بالا در مقالات",
    cssFamily: '"Noto Naskh Arabic", "Vazirmatn", Georgia, serif',
  },
];

export const RADIUS_PRESETS: Record<
  RadiusPresetId,
  { label: string; lg: string; xl: string; "2xl": string }
> = {
  sharp: {
    label: "تیز و صنعتی",
    lg: "0.25rem",
    xl: "0.375rem",
    "2xl": "0.5rem",
  },
  default: {
    label: "متعادل (پیش‌فرض)",
    lg: "0.5rem",
    xl: "0.75rem",
    "2xl": "1rem",
  },
  rounded: {
    label: "نرم و گرد",
    lg: "0.75rem",
    xl: "1.125rem",
    "2xl": "1.5rem",
  },
};

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  themePalette: "indigo_slate",
  defaultPalette: "indigo_slate",
  fontFamily: "vazirmatn",
  baseFontSize: 16,
  headingScale: 1,
  lineHeight: 1.65,
  borderRadius: "default",

  brandPrimaryText: "کد",
  brandAccentText: "آکادمی",
  siteTitle: "کدآکادمی | پلتفرم جامع آموزش برنامه‌نویسی و بوت‌کمپ‌های تخصصی",
  footerTagline:
    "کدآکادمی، مرجع تخصصی بوت‌کمپ‌ها و دوره‌های مهندسی نرم‌افزار، هوش مصنوعی، امنیت شبکه و کلود با منتورشیپ مستقیم متخصصین ارشد صنعت.",
  copyrightText:
    "© ۱۴۰۵ تمامی حقوق مادی و معنوی برای پلتفرم آموزشی کدآکادمی محفوظ است.",

  heroKicker:
    "آکادمی تخصصی آموزش برنامه‌نویسی و هوش مصنوعی · ۱۰۰٪ پروژه‌محور",
  heroTitle:
    "آموزش تخصصی برنامه‌نویسی و AI؛ از صفر تا ورود به بازار کار",
  heroSubtitle:
    "در کدآکادمی، برنامه‌نویسی مدرن و مهندسی هوش مصنوعی را با پروژه‌های واقعی، آزمایشگاه کد زنده و منتورشیپ مستقیم متخصصین صنعت از پایه تا استخدام یاد بگیرید.",
  heroSearchPlaceholder:
    "جستجوی دوره، زبان برنامه‌نویسی یا مدرس (مثلاً: React، پایتون، AI)...",
  heroCtaCodeLab: "تجربه آزمایشگاه کد زنده",
  heroCtaChallenges: "چالش روزانه و امتیاز",
  heroCtaAllCourses: "مشاهده تمام دوره‌ها",
  heroTrust1Title: "ضمانت بازگشت وجه",
  heroTrust1Desc: "تا ۷ روز در صورت عدم رضایت کامل",
  heroTrust2Title: "پشتیبانی اختصاصی منتور",
  heroTrust2Desc: "کدریویو و رفع اشکال واقعی در پنل",
  heroTrust3Title: "آپدیت مادام‌العمر رایگان",
  heroTrust3Desc: "دسترسی دائمی به تمام فصل‌های جدید",
  featuredCoursesLimit: 9,

  coursesSectionTitle: "محبوب‌ترین بوت‌کمپ‌ها و دوره‌های تخصصی",
  coursesSectionSubtitle:
    "دوره‌های به‌روز و پروژه‌محور با منتورشیپ مستقیم برای ورود سریع به بازار کار",
  departmentsSectionTitle: "دپارتمان‌های تخصصی برنامه‌نویسی",
  departmentsSectionSubtitle:
    "مسیر یادگیری خود را از میان دپارتمان‌های مهندسی نرم‌افزار، هوش مصنوعی و امنیت انتخاب کنید",
  roadmapsSectionTitle: "نقشه‌های راه تعاملی ورود به بازار کار",
  roadmapsSectionSubtitle:
    "گام‌به‌گام تیک بزنید، درصد پیشرفت واقعی را ببینید و مستقیم وارد دوره هر مرحله شوید",
  challengesSectionTitle: "چالش روزانه کدنویسی و کسب امتیاز XP",
  challengesSectionSubtitle:
    "مهارت الگوریتمی خود را با تست‌های خودکار بسنجید و رتبه خود را در لیدربورد ارتقا دهید",
  newsSectionTitle: "تازه‌ترین اخبار دنیای برنامه‌نویسی و AI",
  newsSectionSubtitle:
    "تحلیل‌های تخصصی و آخرین تحولات هوش مصنوعی، فریم‌ورک‌های مدرن و مهندسی نرم‌افزار",
  graduatesSectionTitle: "فارغ‌التحصیلان کدآکادمی",
  graduatesSectionSubtitle:
    "داستان موفقیت و تجربه واقعی دانشجویانی که مسیر شغلی خود را با کدآکادمی ساختند",

  showAnnouncementBar: false,
  announcementText:
    "جشنواره بهاری کدآکادمی: ۳۰٪ تخفیف روی تمام بوت‌کمپ‌ها با کد BAHAR30",
  announcementLink: "/courses",

  showHeroTrustCards: true,
  showFeaturedCoursesSection: true,
  showCategoriesSection: true,
  showRoadmapsSection: true,
  showChallengesSection: true,
  showNewsSection: true,
  showTestimonialsSection: true,
  showTrustBadges: true,

  allowRegistration: true,
  allowCoupons: true,
  allowReviews: true,

  showDeveloperInfo: true,
  developerName: "مهرشاد روحی",
  developerEmail: "mehrshadruhi87@gmail.com",
  developerPhone: "09102554874",
  developerInstagram: "mehrshad_87r",
  developerTelegram: "@otlaw_mehrshad",
};

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeString(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export function mergePlatformSettings(
  partial?: Partial<PlatformSettings> | null
): PlatformSettings {
  const src = partial ?? {};
  const rawPalette = src.defaultPalette ?? src.themePalette;
  const validPalette = THEME_PALETTES.some((p) => p.id === rawPalette)
    ? (rawPalette as ThemePaletteId)
    : THEME_PALETTES.some((p) => p.id === src.themePalette)
    ? (src.themePalette as ThemePaletteId)
    : DEFAULT_PLATFORM_SETTINGS.themePalette;
  const validFont = SITE_FONTS.some((f) => f.id === src.fontFamily)
    ? (src.fontFamily as SiteFontId)
    : DEFAULT_PLATFORM_SETTINGS.fontFamily;
  const validRadius =
    src.borderRadius && src.borderRadius in RADIUS_PRESETS
      ? (src.borderRadius as RadiusPresetId)
      : DEFAULT_PLATFORM_SETTINGS.borderRadius;

  return {
    themePalette: validPalette,
    defaultPalette: validPalette,
    fontFamily: validFont,
    baseFontSize: clampNumber(
      src.baseFontSize,
      DEFAULT_PLATFORM_SETTINGS.baseFontSize,
      14,
      18
    ),
    headingScale: clampNumber(
      src.headingScale,
      DEFAULT_PLATFORM_SETTINGS.headingScale,
      0.9,
      1.2
    ),
    lineHeight: clampNumber(
      src.lineHeight,
      DEFAULT_PLATFORM_SETTINGS.lineHeight,
      1.45,
      1.95
    ),
    borderRadius: validRadius,

    brandPrimaryText: normalizeString(
      src.brandPrimaryText,
      DEFAULT_PLATFORM_SETTINGS.brandPrimaryText
    ),
    brandAccentText: normalizeString(
      src.brandAccentText,
      DEFAULT_PLATFORM_SETTINGS.brandAccentText
    ),
    siteTitle: normalizeString(
      src.siteTitle,
      DEFAULT_PLATFORM_SETTINGS.siteTitle
    ),
    footerTagline: normalizeString(
      src.footerTagline,
      DEFAULT_PLATFORM_SETTINGS.footerTagline
    ),
    copyrightText: normalizeString(
      src.copyrightText,
      DEFAULT_PLATFORM_SETTINGS.copyrightText
    ),

    heroKicker: normalizeString(
      src.heroKicker,
      DEFAULT_PLATFORM_SETTINGS.heroKicker
    ),
    heroTitle: normalizeString(
      src.heroTitle,
      DEFAULT_PLATFORM_SETTINGS.heroTitle
    ),
    heroSubtitle: normalizeString(
      src.heroSubtitle,
      DEFAULT_PLATFORM_SETTINGS.heroSubtitle
    ),
    heroSearchPlaceholder: normalizeString(
      src.heroSearchPlaceholder,
      DEFAULT_PLATFORM_SETTINGS.heroSearchPlaceholder
    ),
    heroCtaCodeLab: normalizeString(
      src.heroCtaCodeLab,
      DEFAULT_PLATFORM_SETTINGS.heroCtaCodeLab
    ),
    heroCtaChallenges: normalizeString(
      src.heroCtaChallenges,
      DEFAULT_PLATFORM_SETTINGS.heroCtaChallenges
    ),
    heroCtaAllCourses: normalizeString(
      src.heroCtaAllCourses,
      DEFAULT_PLATFORM_SETTINGS.heroCtaAllCourses
    ),
    heroTrust1Title: normalizeString(
      src.heroTrust1Title,
      DEFAULT_PLATFORM_SETTINGS.heroTrust1Title
    ),
    heroTrust1Desc: normalizeString(
      src.heroTrust1Desc,
      DEFAULT_PLATFORM_SETTINGS.heroTrust1Desc
    ),
    heroTrust2Title: normalizeString(
      src.heroTrust2Title,
      DEFAULT_PLATFORM_SETTINGS.heroTrust2Title
    ),
    heroTrust2Desc: normalizeString(
      src.heroTrust2Desc,
      DEFAULT_PLATFORM_SETTINGS.heroTrust2Desc
    ),
    heroTrust3Title: normalizeString(
      src.heroTrust3Title,
      DEFAULT_PLATFORM_SETTINGS.heroTrust3Title
    ),
    heroTrust3Desc: normalizeString(
      src.heroTrust3Desc,
      DEFAULT_PLATFORM_SETTINGS.heroTrust3Desc
    ),
    featuredCoursesLimit: clampNumber(
      src.featuredCoursesLimit,
      DEFAULT_PLATFORM_SETTINGS.featuredCoursesLimit,
      3,
      12
    ),

    coursesSectionTitle: normalizeString(
      src.coursesSectionTitle,
      DEFAULT_PLATFORM_SETTINGS.coursesSectionTitle
    ),
    coursesSectionSubtitle: normalizeString(
      src.coursesSectionSubtitle,
      DEFAULT_PLATFORM_SETTINGS.coursesSectionSubtitle
    ),
    departmentsSectionTitle: normalizeString(
      src.departmentsSectionTitle,
      DEFAULT_PLATFORM_SETTINGS.departmentsSectionTitle
    ),
    departmentsSectionSubtitle: normalizeString(
      src.departmentsSectionSubtitle,
      DEFAULT_PLATFORM_SETTINGS.departmentsSectionSubtitle
    ),
    roadmapsSectionTitle: normalizeString(
      src.roadmapsSectionTitle,
      DEFAULT_PLATFORM_SETTINGS.roadmapsSectionTitle
    ),
    roadmapsSectionSubtitle: normalizeString(
      src.roadmapsSectionSubtitle,
      DEFAULT_PLATFORM_SETTINGS.roadmapsSectionSubtitle
    ),
    challengesSectionTitle: normalizeString(
      src.challengesSectionTitle,
      DEFAULT_PLATFORM_SETTINGS.challengesSectionTitle
    ),
    challengesSectionSubtitle: normalizeString(
      src.challengesSectionSubtitle,
      DEFAULT_PLATFORM_SETTINGS.challengesSectionSubtitle
    ),
    newsSectionTitle: normalizeString(
      src.newsSectionTitle,
      DEFAULT_PLATFORM_SETTINGS.newsSectionTitle
    ),
    newsSectionSubtitle: normalizeString(
      src.newsSectionSubtitle,
      DEFAULT_PLATFORM_SETTINGS.newsSectionSubtitle
    ),
    graduatesSectionTitle: normalizeString(
      src.graduatesSectionTitle,
      DEFAULT_PLATFORM_SETTINGS.graduatesSectionTitle
    ),
    graduatesSectionSubtitle: normalizeString(
      src.graduatesSectionSubtitle,
      DEFAULT_PLATFORM_SETTINGS.graduatesSectionSubtitle
    ),

    showAnnouncementBar:
      typeof src.showAnnouncementBar === "boolean"
        ? src.showAnnouncementBar
        : DEFAULT_PLATFORM_SETTINGS.showAnnouncementBar,
    announcementText:
      typeof src.announcementText === "string"
        ? src.announcementText.trim()
        : DEFAULT_PLATFORM_SETTINGS.announcementText,
    announcementLink:
      typeof src.announcementLink === "string"
        ? src.announcementLink.trim() || "/courses"
        : DEFAULT_PLATFORM_SETTINGS.announcementLink,

    showHeroTrustCards:
      typeof src.showHeroTrustCards === "boolean"
        ? src.showHeroTrustCards
        : DEFAULT_PLATFORM_SETTINGS.showHeroTrustCards,
    showFeaturedCoursesSection:
      typeof src.showFeaturedCoursesSection === "boolean"
        ? src.showFeaturedCoursesSection
        : DEFAULT_PLATFORM_SETTINGS.showFeaturedCoursesSection,
    showCategoriesSection:
      typeof src.showCategoriesSection === "boolean"
        ? src.showCategoriesSection
        : DEFAULT_PLATFORM_SETTINGS.showCategoriesSection,
    showRoadmapsSection:
      typeof src.showRoadmapsSection === "boolean"
        ? src.showRoadmapsSection
        : DEFAULT_PLATFORM_SETTINGS.showRoadmapsSection,
    showChallengesSection:
      typeof src.showChallengesSection === "boolean"
        ? src.showChallengesSection
        : DEFAULT_PLATFORM_SETTINGS.showChallengesSection,
    showNewsSection:
      typeof src.showNewsSection === "boolean"
        ? src.showNewsSection
        : DEFAULT_PLATFORM_SETTINGS.showNewsSection,
    showTestimonialsSection:
      typeof src.showTestimonialsSection === "boolean"
        ? src.showTestimonialsSection
        : DEFAULT_PLATFORM_SETTINGS.showTestimonialsSection,
    showTrustBadges:
      typeof src.showTrustBadges === "boolean"
        ? src.showTrustBadges
        : DEFAULT_PLATFORM_SETTINGS.showTrustBadges,

    allowRegistration:
      typeof src.allowRegistration === "boolean"
        ? src.allowRegistration
        : DEFAULT_PLATFORM_SETTINGS.allowRegistration,
    allowCoupons:
      typeof src.allowCoupons === "boolean"
        ? src.allowCoupons
        : DEFAULT_PLATFORM_SETTINGS.allowCoupons,
    allowReviews:
      typeof src.allowReviews === "boolean"
        ? src.allowReviews
        : DEFAULT_PLATFORM_SETTINGS.allowReviews,

    showDeveloperInfo:
      typeof src.showDeveloperInfo === "boolean"
        ? src.showDeveloperInfo
        : DEFAULT_PLATFORM_SETTINGS.showDeveloperInfo,
    developerName: normalizeString(
      src.developerName,
      DEFAULT_PLATFORM_SETTINGS.developerName
    ),
    developerEmail: normalizeString(
      src.developerEmail,
      DEFAULT_PLATFORM_SETTINGS.developerEmail
    ),
    developerPhone: normalizeString(
      src.developerPhone,
      DEFAULT_PLATFORM_SETTINGS.developerPhone
    ),
    developerInstagram: normalizeString(
      src.developerInstagram,
      DEFAULT_PLATFORM_SETTINGS.developerInstagram
    ),
    developerTelegram: normalizeString(
      src.developerTelegram,
      DEFAULT_PLATFORM_SETTINGS.developerTelegram
    ),
  };
}

export function getThemePalette(id: ThemePaletteId): ThemePaletteDefinition {
  return (
    THEME_PALETTES.find((p) => p.id === id) ?? THEME_PALETTES[0]
  );
}

export function getSiteFont(id: SiteFontId): SiteFontDefinition {
  return SITE_FONTS.find((f) => f.id === id) ?? SITE_FONTS[0];
}

export function applyPlatformSettingsToDocument(
  settings: PlatformSettings,
  options?: {
    forcePreview?: boolean;
    storage?: Pick<Storage, "getItem">;
  }
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const paletteId = settings.defaultPalette ?? settings.themePalette;
  const palette = getThemePalette(paletteId);
  const font = getSiteFont(settings.fontFamily);
  const radius = RADIUS_PRESETS[settings.borderRadius] ?? RADIUS_PRESETS.default;

  const userOverrodeAccent =
    !options?.forcePreview && hasUserCustomThemeOverride(options?.storage);

  if (!userOverrodeAccent) {
    const isDarkMode = root.classList.contains("dark");
    for (const [key, value] of Object.entries(palette.cssVars)) {
      if (
        !isDarkMode &&
        (key === "--site-bg" ||
          key === "--bg-base" ||
          key === "--bg-surface" ||
          key.startsWith("--color-slate-"))
      ) {
        continue;
      }
      root.style.setProperty(key, value);
    }
    if (!isDarkMode) {
      root.style.setProperty("--site-bg", "#f1f5f9");
      root.style.setProperty("--bg-base", "#f1f5f9");
      root.style.setProperty("--bg-surface", "#e9eff6");
    }
    root.dataset.adminPalette = palette.id;
    root.dataset.themeSource = options?.forcePreview ? "admin-preview" : "admin";
  }

  root.style.setProperty("--font-sans", font.cssFamily);
  root.style.fontSize = `${settings.baseFontSize}px`;
  root.style.setProperty("--site-line-height", String(settings.lineHeight));

  const scale = settings.headingScale;
  root.style.setProperty("--text-xl", `${(1.25 * scale).toFixed(3)}rem`);
  root.style.setProperty("--text-2xl", `${(1.5 * scale).toFixed(3)}rem`);
  root.style.setProperty("--text-3xl", `${(1.875 * scale).toFixed(3)}rem`);
  root.style.setProperty("--text-5xl", `${(3 * scale).toFixed(3)}rem`);
  root.style.setProperty("--text-6xl", `${(3.75 * scale).toFixed(3)}rem`);

  root.style.setProperty("--radius-lg", radius.lg);
  root.style.setProperty("--radius-xl", radius.xl);
  root.style.setProperty("--radius-2xl", radius["2xl"]);

  if (settings.siteTitle) {
    document.title = settings.siteTitle;
  }
}
