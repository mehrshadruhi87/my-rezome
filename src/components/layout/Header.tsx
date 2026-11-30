import React, { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "../../router";
import { useAuth } from "../../context/AuthContext";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import { useStore } from "../../store/useStore";
import { apiRequest } from "../../lib/api";
import { getDictionary } from "../../lib/i18n";
import {
  localizeCategory,
  localizeCourseSummary,
} from "../../lib/contentLocalization";
import {
  DEFAULT_COURSE_THUMBNAIL,
  resolveCourseThumbnail,
} from "../../data/courseAssets";
import { formatDigits, formatToman } from "../../utils/formatters";
import type { CourseSummary } from "../../types";
import { SettingsDrawer } from "./SettingsDrawer";
import {
  ChevronDown,
  Code2,
  Layout,
  LogOut,
  Menu,
  Search,
  ShieldAlert,
  ShoppingBag,
  User,
  X,
} from "lucide-react";

export function Header() {
  const { user, categories, settings, logout } = useAuth();
  const { language, isRtl } = useUserPreferences();
  const t = getDictionary(language);
  const { cart } = useStore();
  const { push } = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searchResults, setSearchResults] = useState<CourseSummary[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
        if (!searchQuery.trim()) {
          setSearchExpanded(false);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [searchQuery]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await apiRequest<{ courses: CourseSummary[] }>(
          `/api/courses/search?q=${encodeURIComponent(q)}`
        );
        setSearchResults(res.courses);
        setShowDropdown(true);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleLogout = async () => {
    await logout();
    push("/");
  };

  const isExpanded = searchExpanded || searchQuery.trim().length > 0;
  const brandPrimary =
    language === "en" ? t.brandPrimary : settings.brandPrimaryText;
  const brandAccent =
    language === "en" ? t.brandAccent : settings.brandAccentText;

  return (
    <>
      <header
        data-testid="site-header"
        data-scrolled={isScrolled ? "true" : "false"}
        className={`fixed top-0 inset-x-0 z-50 w-full transition-all duration-300 ${
          isScrolled
            ? "border-b border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-slate-950/80 backdrop-blur-xl shadow-lg"
            : "border-b border-transparent bg-transparent shadow-none"
        }`}
      >
        <div className="w-full max-w-none px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 whitespace-nowrap">
          {/* Right-Side Group (RTL Start): Hamburger Trigger + Brand Logo + Desktop Navigation Links */}
          <div className="flex items-center gap-5 lg:gap-7 min-w-0 whitespace-nowrap shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 whitespace-nowrap shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen((prev) => !prev)}
                aria-label={
                  drawerOpen ? t.nav.closeMenuAria : t.nav.openMenuAria
                }
                aria-expanded={drawerOpen}
                data-testid="hamburger-settings-trigger"
                className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-300/80 dark:border-white/10 bg-white/70 dark:bg-slate-900/75 backdrop-blur-md text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)]/60 hover:text-[var(--accent-600)] dark:hover:text-[var(--accent-400)] transition-colors whitespace-nowrap shrink-0"
              >
                {drawerOpen ? (
                  <X className="h-5 w-5" />
                ) : (
                  <Menu className="h-5 w-5" />
                )}
              </button>

              <Link
                href="/"
                className="flex items-center gap-1.5 sm:gap-2.5 whitespace-nowrap shrink-0"
              >
                <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-500)] to-[var(--accent-700)] text-white shadow-md shadow-[var(--accent-500)]/30 shrink-0">
                  <Code2 className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <span className="text-sm sm:text-lg font-black tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                  {brandPrimary}
                  <span className="text-[var(--accent-600)] dark:text-[var(--accent-400)]">
                    {brandAccent}
                  </span>
                </span>
              </Link>
            </div>

            <nav
              aria-label={language === "en" ? "Main Navigation" : "منوی اصلی"}
              className="hidden xl:flex items-center gap-5 text-[13px] 2xl:text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              <div
                className="relative shrink-0"
                onMouseEnter={() => setMegaMenuOpen(true)}
                onMouseLeave={() => setMegaMenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setMegaMenuOpen((prev) => !prev)}
                  aria-expanded={megaMenuOpen}
                  className="flex items-center gap-1 py-2 whitespace-nowrap shrink-0 hover:text-slate-950 dark:hover:text-white transition-colors"
                >
                  <span>{t.nav.courses}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-500 dark:text-slate-400 transition-transform ${
                      megaMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {megaMenuOpen && (
                  <div
                    className={`absolute ${
                      isRtl ? "right-0" : "left-0"
                    } top-full w-[580px] pt-1.5 z-50`}
                  >
                    <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 p-5 shadow-2xl">
                      <div className="mb-3 flex items-center justify-between border-b border-slate-300/80 dark:border-slate-800 pb-2.5">
                        <span className="text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)]">
                          {t.nav.departments}
                        </span>
                        <Link
                          href="/courses"
                          onClick={() => setMegaMenuOpen(false)}
                          className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white"
                        >
                          {t.nav.viewAllCoursesArrow}
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        {categories.map((rawCat) => {
                          const cat = localizeCategory(rawCat, language);
                          return (
                            <Link
                              key={cat.id}
                              href={`/courses?category=${cat.slug}`}
                              onClick={() => setMegaMenuOpen(false)}
                              className="flex items-start gap-3 rounded-xl p-2.5 hover:bg-slate-200/80 dark:hover:bg-slate-800/80 transition-colors"
                            >
                              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-500)]/15 text-[var(--accent-600)] dark:text-[var(--accent-400)]">
                                <Layout className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-slate-100 text-xs truncate">
                                  {cat.name}
                                </div>
                                <p className="line-clamp-1 text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                  {cat.description ||
                                    (language === "en"
                                      ? "Project-based engineering curriculum"
                                      : "آموزش پروژه‌محور تخصصی")}
                                </p>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <Link
                href="/roadmaps"
                className="whitespace-nowrap shrink-0 hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-8 transition-colors"
              >
                {t.nav.learningPaths}
              </Link>
              <Link
                href="/code-lab"
                className="whitespace-nowrap shrink-0 hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-8 transition-colors"
              >
                {t.nav.codeLab}
              </Link>
              <Link
                href="/challenges"
                className="whitespace-nowrap shrink-0 hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-8 transition-colors"
              >
                {t.nav.challenges}
              </Link>
              <Link
                href="/news"
                className="whitespace-nowrap shrink-0 hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-8 transition-colors"
              >
                {t.nav.news}
              </Link>
              {(user?.role === "ADMIN" || user?.role === "INSTRUCTOR") && (
                <Link
                  href={user.role === "ADMIN" ? "/admin" : "/instructor"}
                  data-testid={
                    user.role === "ADMIN"
                      ? "header-admin-link"
                      : "header-instructor-link"
                  }
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 text-emerald-700 dark:text-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-300 font-bold transition-colors"
                >
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    {user.role === "ADMIN" ? t.nav.admin : t.nav.instructorPanel}
                  </span>
                </Link>
              )}
            </nav>
          </div>

          {/* Centered Middle Desktop Search Container */}
          <div className="hidden xl:flex flex-1 justify-center px-4">
            {/* Expandable Live Autocomplete Search Bar (Desktop xl+ only) */}
            <div
              ref={searchRef}
              data-testid="header-search-wrapper"
              className={`relative hidden xl:flex items-center shrink-0 min-w-0 transition-[width] duration-300 ease-out ${
                isExpanded ? "w-60 2xl:w-72" : "w-52 2xl:w-64"
              }`}
            >
              <div className="relative w-full">
                <input
                  type="search"
                  aria-label={t.nav.searchPlaceholder}
                  data-testid="header-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => {
                    setSearchExpanded(true);
                    if (searchQuery.trim().length >= 2) {
                      setShowDropdown(true);
                    }
                  }}
                  onBlur={() => {
                    if (!searchQuery.trim()) {
                      setSearchExpanded(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && searchQuery.trim()) {
                      setShowDropdown(false);
                      push(`/courses?q=${encodeURIComponent(searchQuery.trim())}`);
                    }
                  }}
                  placeholder={t.nav.searchPlaceholder}
                  className={`w-full rounded-xl border py-2 ${
                    isRtl ? "pr-9 pl-3" : "pl-9 pr-3"
                  } text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 focus:outline-none transition-all duration-300 ${
                    isExpanded
                      ? "border-[var(--accent-500)] bg-[#F8FAFC] dark:bg-slate-900 shadow-lg shadow-[var(--accent-500)]/15"
                      : "border-slate-300 dark:border-slate-800 bg-slate-200/75 dark:bg-slate-900/90"
                  }`}
                />
                <Search
                  className={`pointer-events-none absolute ${
                    isRtl ? "right-3" : "left-3"
                  } top-2.5 h-4 w-4 text-slate-500 dark:text-slate-400`}
                />
              </div>

              {showDropdown && (
                <div className="absolute right-0 left-0 top-full mt-2 overflow-hidden rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-900 shadow-2xl z-50">
                  {isSearching ? (
                    <div className="p-4 text-center text-xs text-slate-600 dark:text-slate-400">
                      {t.nav.searching}
                    </div>
                  ) : searchResults.length > 0 ? (
                    <div className="divide-y divide-slate-300/70 dark:divide-slate-800/70">
                      {searchResults.map((rawItem) => {
                        const item = localizeCourseSummary(rawItem, language);
                        return (
                          <Link
                            key={item.id}
                            href={`/courses/${item.slug}`}
                            onClick={() => setShowDropdown(false)}
                            className="flex items-center gap-3 p-3 hover:bg-slate-200/80 dark:hover:bg-slate-800/70 transition-colors"
                          >
                            <img
                              src={resolveCourseThumbnail(item.thumbnail)}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.src = DEFAULT_COURSE_THUMBNAIL;
                              }}
                              className="h-11 w-16 rounded-lg object-cover shrink-0 bg-slate-950"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                {item.instructorName} · {item.category.name}
                              </div>
                            </div>
                            <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                              {formatToman(
                                item.discountPrice ?? item.price,
                                language
                              )}
                            </div>
                          </Link>
                        );
                      })}
                      <Link
                        href={`/courses?q=${encodeURIComponent(searchQuery.trim())}`}
                        onClick={() => setShowDropdown(false)}
                        className="block bg-slate-200/80 dark:bg-slate-950/70 py-2.5 text-center text-xs font-semibold text-[var(--accent-600)] dark:text-[var(--accent-400)] hover:underline"
                      >
                        {t.nav.viewAllResultsFor} «{searchQuery.trim()}»
                      </Link>
                    </div>
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-600 dark:text-slate-400">
                      {t.nav.noSearchResults}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Left-Side Group (RTL End): Cart + Profile/Login + Logout */}
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <Link
              href="/cart"
              data-testid="header-cart-link"
              aria-label={t.nav.cart}
              className="btn-3d-secondary relative flex h-9 sm:h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-slate-300/80 dark:border-white/10 bg-white/75 dark:bg-slate-900/75 backdrop-blur-md px-2.5 sm:px-3.5 text-slate-800 dark:text-slate-200 hover:border-[var(--accent-500)]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-4 w-4 text-[var(--accent-600)] dark:text-[var(--accent-400)] shrink-0" />
              <span className="hidden xl:inline text-xs font-semibold whitespace-nowrap">
                {t.nav.cart}
              </span>
              {cart.length > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-slate-950 tabular-nums">
                  {formatDigits(cart.length, language)}
                </span>
              )}
            </Link>

            {user ? (
              <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                <Link
                  href="/dashboard"
                  aria-label={t.nav.dashboardAria}
                  className="btn-3d flex h-9 sm:h-10 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
                >
                  <User className="h-4 w-4 shrink-0" />
                  <span className="max-w-[90px] truncate">
                    {user.name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label={t.nav.logoutAria}
                  className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-300/80 dark:border-white/10 bg-white/75 dark:bg-slate-900/75 backdrop-blur-md text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/auth/login"
                className="btn-3d flex h-9 sm:h-10 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
              >
                <User className="h-4 w-4 shrink-0" />
                <span className="max-w-[90px] truncate xl:hidden">
                  {t.nav.login}
                </span>
                <span className="hidden xl:inline whitespace-nowrap">
                  {t.nav.loginRegister}
                </span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <SettingsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
      />
    </>
  );
}
