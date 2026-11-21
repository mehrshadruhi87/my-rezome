export type RgbTuple = [number, number, number];

export interface ThemeCanvasPalette {
  isDark: boolean;
  primaryRgb: RgbTuple;
  secondaryRgb: RgbTuple;
  glowRgb: RgbTuple;
  primaryCss: string;
  secondaryCss: string;
  accentKey: string;
}

const DEFAULT_PRIMARY_RGB: RgbTuple = [59, 130, 246];
const DEFAULT_SECONDARY_RGB: RgbTuple = [56, 189, 248];

function clampChannel(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(255, Math.max(0, Math.round(value)));
}

/**
 * Parses common CSS color representations into an [r, g, b] tuple:
 * - Space-separated triplets: "59 130 246"
 * - Comma-separated triplets: "59, 130, 246"
 * - Hex colors: "#f97316" or "#f97"
 * - rgb()/rgba() functional notation: "rgb(249 115 22 / 0.45)" or "rgba(16, 185, 129, 0.5)"
 */
export function parseCssColorToRgb(
  raw: string | null | undefined,
  fallback: RgbTuple = DEFAULT_PRIMARY_RGB
): RgbTuple {
  if (!raw) return [...fallback];
  const value = raw.trim();
  if (!value) return [...fallback];

  // Hex (#RGB or #RRGGBB)
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (/^[0-9a-fA-F]{3}$/.test(hex)) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
    return [...fallback];
  }

  // Strip rgb(...) / rgba(...) wrapper and optional "/ alpha" suffix
  let inner = value;
  const fnMatch = /^rgba?\((.+)\)$/i.exec(value);
  if (fnMatch) {
    inner = fnMatch[1];
  }
  const beforeSlash = inner.split("/")[0].trim();
  const tokens = beforeSlash
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (tokens.length >= 3) {
    const r = Number(tokens[0]);
    const g = Number(tokens[1]);
    const b = Number(tokens[2]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [clampChannel(r), clampChannel(g), clampChannel(b)];
    }
  }

  return [...fallback];
}

export function formatRgba(rgb: RgbTuple, alpha: number): string {
  const safeAlpha = Math.min(1, Math.max(0, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(safeAlpha.toFixed(4))})`;
}

export function blendRgb(a: RgbTuple, b: RgbTuple, ratio: number): RgbTuple {
  const t = Math.min(1, Math.max(0, ratio));
  return [
    clampChannel(a[0] + (b[0] - a[0]) * t),
    clampChannel(a[1] + (b[1] - a[1]) * t),
    clampChannel(a[2] + (b[2] - a[2]) * t),
  ];
}

function readVarFast(root: HTMLElement, name: string): string {
  const inline = root.style.getPropertyValue(name).trim();
  if (inline) return inline;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    return window.getComputedStyle(root).getPropertyValue(name).trim();
  }
  return "";
}

/**
 * Reads the active document theme mode and accent palette directly from CSS custom properties.
 * Safe to invoke on every animation frame with minimal overhead.
 */
export function readDocumentThemePalette(
  rootOverride?: HTMLElement | null
): ThemeCanvasPalette {
  const root =
    rootOverride ??
    (typeof document !== "undefined" ? document.documentElement : null);

  if (!root) {
    return {
      isDark: true,
      primaryRgb: [...DEFAULT_PRIMARY_RGB],
      secondaryRgb: [...DEFAULT_SECONDARY_RGB],
      glowRgb: [...DEFAULT_PRIMARY_RGB],
      primaryCss: "rgb(59 130 246)",
      secondaryCss: "rgb(56 189 248)",
      accentKey: "dark:59 130 246:56 189 248",
    };
  }

  const isDark =
    root.classList.contains("dark") || root.dataset.themeMode === "dark";

  const primaryRaw =
    readVarFast(root, "--accent-rgb") ||
    readVarFast(root, "--accent-primary") ||
    readVarFast(root, "--accent-500");
  const secondaryRaw =
    readVarFast(root, "--accent-secondary-rgb") ||
    readVarFast(root, "--accent-secondary") ||
    readVarFast(root, "--accent-400");
  const glowRaw = readVarFast(root, "--accent-glow") || primaryRaw;

  const primaryRgb = parseCssColorToRgb(primaryRaw, DEFAULT_PRIMARY_RGB);
  const secondaryRgb = parseCssColorToRgb(secondaryRaw, DEFAULT_SECONDARY_RGB);
  const glowRgb = parseCssColorToRgb(glowRaw, primaryRgb);

  const primaryCss = `rgb(${primaryRgb[0]} ${primaryRgb[1]} ${primaryRgb[2]})`;
  const secondaryCss = `rgb(${secondaryRgb[0]} ${secondaryRgb[1]} ${secondaryRgb[2]})`;
  const accentKey = `${isDark ? "dark" : "light"}:${primaryRgb.join(" ")}:${secondaryRgb.join(" ")}`;

  return {
    isDark,
    primaryRgb,
    secondaryRgb,
    glowRgb,
    primaryCss,
    secondaryCss,
    accentKey,
  };
}
