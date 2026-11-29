import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "../../router";
import { apiRequest } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import { getDictionary } from "../../lib/i18n";
import { localizeNewsArticle } from "../../lib/contentLocalization";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../../lib/realtimeSync";
import { formatDigits, formatPersianDate } from "../../utils/formatters";
import type { NewsArticle } from "../../types";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Newspaper,
  User,
  X,
} from "lucide-react";

interface NewsSectionProps {
  compact?: boolean;
}

export function NewsSection({ compact = false }: NewsSectionProps) {
  const { settings } = useAuth();
  const { language, isRtl } = useUserPreferences();
  const t = getDictionary(language);
  const DirArrow = isRtl ? ArrowLeft : ArrowRight;

  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("__ALL__");
  const [activeArticleId, setActiveArticleId] = useState<string | null>(null);
  const newsTrackRef = useRef<HTMLDivElement>(null);

  const scrollNewsCarousel = useCallback((direction: "left" | "right") => {
    const track = newsTrackRef.current;
    if (!track) return;
    const firstCard = track.firstElementChild as HTMLElement | null;
    const gap = 24;
    const step = firstCard
      ? firstCard.getBoundingClientRect().width + gap
      : Math.max(280, Math.round(track.clientWidth * 0.85));
    const delta = direction === "left" ? -step : step;
    track.scrollBy({ left: delta, behavior: "smooth" });
  }, []);

  const loadNews = useCallback(async () => {
    try {
      const res = await apiRequest<{ news: NewsArticle[] }>("/api/news");
      setArticles(res.news || []);
    } catch {
      // Preserve existing articles on transient failure
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  useEffect(() => {
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail || detail.table === "news") {
        void loadNews();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [loadNews]);

  const localizedArticles = articles.map((a) =>
    localizeNewsArticle(a, language)
  );

  const categories = [
    "__ALL__",
    ...Array.from(
      new Set(localizedArticles.map((a) => a.category).filter(Boolean))
    ),
  ];

  const filtered =
    selectedCategory === "__ALL__"
      ? localizedArticles
      : localizedArticles.filter((a) => a.category === selectedCategory);

  const visibleArticles = filtered;
  const activeArticle =
    localizedArticles.find((a) => a.id === activeArticleId) ?? null;

  return (
    <section
      id="tech-news"
      className="scroll-mt-24 w-full max-w-[1840px] mx-auto px-5 sm:px-8 lg:px-12"
    >
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)]">
            <Newspaper className="h-4 w-4" />
            <span>{t.news.kicker}</span>
          </span>
          <h2 className="mt-1.5 text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
            {language === "en" ? t.news.title : settings.newsSectionTitle}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {language === "en" ? t.news.subtitle : settings.newsSectionSubtitle}
          </p>
        </div>

        {!compact && (
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  selectedCategory === cat
                    ? "bg-[var(--accent-600)] text-white"
                    : "border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:bg-[#DFE7F2] dark:hover:bg-slate-800"
                }`}
              >
                {cat === "__ALL__" ? t.news.allCategory : cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading && articles.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-60 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E2E8F0] dark:bg-slate-900/50 animate-pulse"
            />
          ))}
        </div>
      ) : visibleArticles.length === 0 ? (
        <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/60 p-10 text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {t.news.empty}
          </p>
        </div>
      ) : (
        <div
          data-testid="news-glass-panel"
          className="relative rounded-3xl border border-slate-300/80 dark:border-white/10 bg-slate-200/55 dark:bg-slate-900/35 px-4 sm:px-6 py-5 sm:py-7 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.28)]"
        >
          {/* Middle-Left Arrow Button (<) */}
          <button
            type="button"
            data-testid="news-carousel-prev-left"
            aria-label={
              language === "en"
                ? "Scroll tech news left"
                : "اسکرول اخبار به چپ"
            }
            onClick={() => scrollNewsCarousel("left")}
            className="absolute -left-3 sm:-left-4 top-1/2 -translate-y-1/2 z-20 flex w-10 h-10 items-center justify-center rounded-full backdrop-blur-xl bg-slate-900/80 border border-white/20 text-white shadow-lg hover:bg-[var(--accent-600)] hover:border-[var(--accent-400)] active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          {/* Middle-Right Arrow Button (>) */}
          <button
            type="button"
            data-testid="news-carousel-next-right"
            aria-label={
              language === "en"
                ? "Scroll tech news right"
                : "اسکرول اخبار به راست"
            }
            onClick={() => scrollNewsCarousel("right")}
            className="absolute -right-3 sm:-right-4 top-1/2 -translate-y-1/2 z-20 flex w-10 h-10 items-center justify-center rounded-full backdrop-blur-xl bg-slate-900/80 border border-white/20 text-white shadow-lg hover:bg-[var(--accent-600)] hover:border-[var(--accent-400)] active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div
            data-testid={compact ? "news-scroll-viewport" : "news-archive-grid"}
            className="w-full"
          >
            <div
              ref={newsTrackRef}
              data-testid="news-carousel-track"
              className="flex flex-nowrap overflow-x-auto snap-x snap-mandatory gap-6 pb-4 scroll-smooth no-scrollbar pt-2"
            >
              {visibleArticles.map((article) => (
                <article
                  key={article.id}
                  className="cyber-glow-card w-[82vw] md:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)] shrink-0 snap-start flex flex-col justify-between rounded-2xl border border-slate-300/90 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-6 transition-all hover:-translate-y-1"
                >
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2 text-[11px]">
                      <span className="rounded-lg border border-[var(--accent-500)]/30 bg-[var(--accent-500)]/12 px-2.5 py-1 font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]">
                        {article.category}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 tabular-nums">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatPersianDate(article.createdAt, language)}
                      </span>
                    </div>

                    <h3 className="text-base font-black leading-snug text-slate-900 dark:text-white line-clamp-2">
                      {article.title}
                    </h3>

                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
                      {article.summary}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-300/80 dark:border-slate-800 pt-4">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      <User className="h-3.5 w-3.5 text-[var(--accent-600)] dark:text-[var(--accent-400)]" />
                      {article.authorName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveArticleId(article.id)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)] hover:underline underline-offset-4"
                    >
                      <span>{t.news.readMore}</span>
                      <DirArrow className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {compact && (
        <div className="mt-8 md:mt-10 flex justify-center">
          <Link
            href="/news"
            data-testid="news-archive-cta"
            className="btn-3d inline-flex items-center gap-2.5 rounded-2xl border-t border-white/25 px-7 py-3.5 text-xs sm:text-sm font-black text-white"
          >
            <span>{t.news.archiveBtn}</span>
            <DirArrow className="h-4 w-4" />
          </Link>
        </div>
      )}

      {!compact && articles.length > 0 && (
        <div className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {t.news.showingPrefix}{" "}
          {formatDigits(visibleArticles.length, language)}{" "}
          {t.news.showingMiddle} {formatDigits(articles.length, language)}{" "}
          {t.news.showingSuffix}
        </div>
      )}

      {/* Full Article Modal */}
      {activeArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeArticle.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setActiveArticleId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 p-6 sm:p-8 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-300 dark:border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="rounded-md bg-[var(--accent-500)]/15 px-2.5 py-0.5 font-bold text-[var(--accent-700)] dark:text-[var(--accent-300)]">
                    {activeArticle.category}
                  </span>
                  <span>·</span>
                  <span>
                    {formatPersianDate(activeArticle.createdAt, language)}
                  </span>
                  <span>·</span>
                  <span>
                    {t.news.authorLabel} {activeArticle.authorName}
                  </span>
                </div>
                <h3 className="mt-2 text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug">
                  {activeArticle.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label={language === "en" ? "Close article" : "بستن خبر"}
                onClick={() => setActiveArticleId(null)}
                className="rounded-xl p-2 text-slate-500 hover:bg-[#E2E8F0] dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="rounded-xl border border-slate-300/80 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-950/60 p-4 text-xs sm:text-sm font-semibold leading-relaxed text-slate-800 dark:text-slate-200">
              {activeArticle.summary}
            </p>

            <div className="text-sm leading-loose text-slate-700 dark:text-slate-300 whitespace-pre-line">
              {activeArticle.content}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
