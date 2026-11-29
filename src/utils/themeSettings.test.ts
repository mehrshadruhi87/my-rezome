import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PLATFORM_SETTINGS,
  SITE_FONTS,
  THEME_PALETTES,
  getSiteFont,
  getThemePalette,
  mergePlatformSettings,
} from "./themeSettings";

test("provides 5 distinct theme palettes with Galactic Blue (آبی کهکشانی) first and 5 Persian font families", () => {
  assert.equal(THEME_PALETTES.length, 5);
  assert.equal(SITE_FONTS.length, 5);
  assert.ok(THEME_PALETTES[0].name.includes("آبی کهکشانی"));
  assert.equal(THEME_PALETTES[0].cssVars["--accent-500"], "#3b82f6");

  const ids = new Set(THEME_PALETTES.map((p) => p.id));
  assert.equal(ids.size, 5);
  for (const palette of THEME_PALETTES) {
    assert.equal(palette.swatches.length, 5);
    assert.ok(palette.cssVars["--color-indigo-600"].startsWith("#"));
    assert.ok(palette.cssVars["--site-bg"].startsWith("#"));
    assert.ok(palette.cssVars["--bg-base"].startsWith("#"));
    assert.ok(palette.cssVars["--bg-surface"].startsWith("#"));
  }
});

test("mergePlatformSettings clamps bounds and falls back on invalid values", () => {
  const merged = mergePlatformSettings({
    themePalette: "emerald_obsidian",
    fontFamily: "rubik",
    baseFontSize: 28,
    headingScale: 0.2,
    lineHeight: 5,
    featuredCoursesLimit: 1,
    brandPrimaryText: "   ",
    allowCoupons: false,
  });

  assert.equal(merged.themePalette, "emerald_obsidian");
  assert.equal(merged.fontFamily, "rubik");
  assert.equal(merged.baseFontSize, 18);
  assert.equal(merged.headingScale, 0.9);
  assert.equal(merged.lineHeight, 1.95);
  assert.equal(merged.featuredCoursesLimit, 3);
  assert.equal(
    merged.brandPrimaryText,
    DEFAULT_PLATFORM_SETTINGS.brandPrimaryText
  );
  assert.equal(merged.allowCoupons, false);

  const fallback = mergePlatformSettings({
    // @ts-expect-error testing invalid runtime values
    themePalette: "non_existent",
    // @ts-expect-error testing invalid runtime values
    fontFamily: "unknown_font",
  });
  assert.equal(fallback.themePalette, DEFAULT_PLATFORM_SETTINGS.themePalette);
  assert.equal(fallback.fontFamily, DEFAULT_PLATFORM_SETTINGS.fontFamily);
});

test("getThemePalette and getSiteFont resolve matching definitions", () => {
  assert.equal(getThemePalette("cyan_ocean").id, "cyan_ocean");
  assert.equal(getSiteFont("readex_pro").id, "readex_pro");
});

test("all 5 admin palettes include full accent CSS tokens and defaultPalette syncs in mergePlatformSettings", () => {
  for (const palette of THEME_PALETTES) {
    assert.ok(palette.cssVars["--accent-primary"].startsWith("#"));
    assert.ok(palette.cssVars["--accent-500"].startsWith("#"));
    assert.ok(palette.cssVars["--accent-rgb"].split(" ").length === 3);
    assert.ok(palette.cssVars["--accent-secondary-rgb"].split(" ").length === 3);
  }

  const merged = mergePlatformSettings({
    defaultPalette: "rose_midnight",
    heroCtaCodeLab: "آزمایشگاه ویژه",
    heroSearchPlaceholder: "جستجوی هوشمند...",
    heroTrust1Title: "تضمین کیفیت",
    coursesSectionTitle: "دوره‌های منتخب ۱۴۰۵",
    graduatesSectionTitle: "ستاره‌های کدآکادمی",
    showHeroTrustCards: false,
    showNewsSection: false,
  });

  assert.equal(merged.defaultPalette, "rose_midnight");
  assert.equal(merged.themePalette, "rose_midnight");
  assert.equal(merged.heroCtaCodeLab, "آزمایشگاه ویژه");
  assert.equal(merged.heroSearchPlaceholder, "جستجوی هوشمند...");
  assert.equal(merged.heroTrust1Title, "تضمین کیفیت");
  assert.equal(merged.coursesSectionTitle, "دوره‌های منتخب ۱۴۰۵");
  assert.equal(merged.graduatesSectionTitle, "ستاره‌های کدآکادمی");
  assert.equal(merged.showHeroTrustCards, false);
  assert.equal(merged.showNewsSection, false);
  assert.equal(merged.showFeaturedCoursesSection, true);
});
