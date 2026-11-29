import React from "react";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import { Moon, Sun } from "lucide-react";

export function FloatingQuickPrefs() {
  const { prefs, language, setLanguage, toggleMode } = useUserPreferences();
  const isDark = prefs.mode === "dark";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 sm:bottom-5 z-40">
      <div className="mx-auto flex w-full max-w-7xl justify-end px-4 sm:px-8 lg:px-10">
        <div
          dir="ltr"
          data-testid="floating-quick-prefs"
          role="region"
          aria-label={
            language === "en"
              ? "Quick display preferences"
              : "تنظیمات سریع نمایش"
          }
          className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/85 dark:bg-slate-900/80 px-3 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_8px_20px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-all"
        >
          {/* Text-only Language Toggle (FA | EN) */}
          <div
            role="group"
            aria-label={
              language === "en" ? "Language switcher" : "تغییر زبان"
            }
            className="flex items-center gap-1"
          >
            <button
              type="button"
              data-testid="quick-lang-fa"
              aria-pressed={language === "fa"}
              onClick={() => setLanguage("fa")}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold tracking-wide transition-all ${
                language === "fa"
                  ? "bg-[var(--accent-600)] text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white"
              }`}
            >
              FA
            </button>
            <span
              aria-hidden="true"
              className="text-[10px] text-slate-400 dark:text-slate-600 select-none"
            >
              |
            </span>
            <button
              type="button"
              data-testid="quick-lang-en"
              aria-pressed={language === "en"}
              onClick={() => setLanguage("en")}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold tracking-wide transition-all ${
                language === "en"
                  ? "bg-[var(--accent-600)] text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white"
              }`}
            >
              EN
            </button>
          </div>

          {/* Divider */}
          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-slate-300 dark:bg-white/15"
          />

          {/* Icon-Only Theme Toggle (Sun / Moon) */}
          <button
            type="button"
            data-testid="quick-theme-toggle"
            onClick={toggleMode}
            aria-label={
              isDark
                ? language === "en"
                  ? "Switch to Light Mode"
                  : "تغییر به حالت روشن"
                : language === "en"
                  ? "Switch to Dark Mode"
                  : "تغییر به حالت تاریک"
            }
            title={isDark ? "Light Mode" : "Dark Mode"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/10 hover:text-amber-600 dark:hover:text-amber-300 transition-colors"
          >
            {isDark ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
