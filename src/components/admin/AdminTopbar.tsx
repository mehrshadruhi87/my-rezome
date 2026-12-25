import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Menu,
  Moon,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  formatAdminCurrency,
  formatAdminNumber,
  getAdminDictionary,
} from "../../lib/adminI18n";
import { getPersianInitials } from "../../lib/adminAnalytics";
import type { CourseSummary, OrderRecord, PublicUser } from "../../types";
import type { AdminNavItem, AdminTab } from "./AdminSidebar";

interface AdminTopbarProps {
  activeTitle: string;
  onOpenMobileDrawer: () => void;
  globalMenuOpen: boolean;
  onToggleGlobalMenu: () => void;
  onlineCount: number;
  isAdmin: boolean;
  adminName: string;
  onAddCourse: () => void;
  canExportCsv: boolean;
  onExportCsv: () => void;
  navItems: AdminNavItem[];
  courses: CourseSummary[];
  orders: OrderRecord[];
  users: PublicUser[];
  onNavigateTab: (tab: AdminTab) => void;
}

export function AdminTopbar({
  activeTitle,
  onOpenMobileDrawer,
  globalMenuOpen,
  onToggleGlobalMenu,
  onlineCount,
  isAdmin,
  adminName,
  onAddCourse,
  canExportCsv,
  onExportCsv,
  navItems,
  courses,
  orders,
  users,
  onNavigateTab,
}: AdminTopbarProps) {
  const { prefs, language, isRtl, toggleMode } = useUserPreferences();
  const t = getAdminDictionary(language);
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        searchInputRef.current?.focus();
      } else if (ev.key === "Escape" && searchFocused) {
        setSearchFocused(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchFocused]);

  useEffect(() => {
    const onClickOutside = (ev: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(ev.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { modules: [], courses: [], orders: [], users: [] };

    return {
      modules: navItems
        .filter((item) => item.label.toLowerCase().includes(q))
        .slice(0, 4),
      courses: courses
        .filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.instructorName.toLowerCase().includes(q)
        )
        .slice(0, 4),
      orders: isAdmin
        ? orders
            .filter(
              (o) =>
                o.orderNumber.toLowerCase().includes(q) ||
                (o.userName || "").toLowerCase().includes(q) ||
                (o.userEmail || "").toLowerCase().includes(q)
            )
            .slice(0, 3)
        : [],
      users: isAdmin
        ? users
            .filter(
              (u) =>
                u.name.toLowerCase().includes(q) ||
                (u.email || "").toLowerCase().includes(q) ||
                (u.username || "").toLowerCase().includes(q)
            )
            .slice(0, 3)
        : [],
    };
  }, [query, navItems, courses, orders, users, isAdmin]);

  const hasResults =
    searchResults.modules.length > 0 ||
    searchResults.courses.length > 0 ||
    searchResults.orders.length > 0 ||
    searchResults.users.length > 0;

  const showDropdown = searchFocused && query.trim().length > 0;

  const handleJump = (tab: AdminTab) => {
    onNavigateTab(tab);
    setQuery("");
    setSearchFocused(false);
  };

  const SidebarToggleIcon = isRtl ? PanelRightOpen : PanelLeftOpen;

  return (
    <header
      className="sticky top-0 z-20 flex h-16 w-full items-center justify-between gap-2 sm:gap-3 border-b px-3 sm:px-6 backdrop-blur-md"
      style={{
        backgroundColor: "var(--adm-bg-header)",
        borderColor: "var(--adm-border)",
      }}
    >
      {/* Leading Edge (Right in RTL, Left in LTR): Mobile Sidebar Trigger + Breadcrumb + Dynamic Title */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileDrawer}
          aria-label={t.topbar.openSidebarAria}
          className="adm-btn-secondary flex h-11 w-11 items-center justify-center rounded-xl lg:hidden shrink-0"
        >
          <SidebarToggleIcon className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <div
            className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium"
            style={{ color: "var(--adm-text-muted)" }}
          >
            <span>
              {isAdmin ? t.consoleBreadcrumb : t.instructorBreadcrumb}
            </span>
            <span>/</span>
            <span style={{ color: "var(--adm-text-secondary)" }}>
              {activeTitle}
            </span>
          </div>
          <h1
            className="text-sm sm:text-base font-black leading-tight truncate max-w-[140px] sm:max-w-none"
            style={{ color: "var(--adm-text-primary)" }}
          >
            {activeTitle}
          </h1>
        </div>
      </div>

      {/* Center: Compact Command Search Bar */}
      <div
        ref={searchContainerRef}
        className="relative hidden md:block flex-1 max-w-md mx-2"
      >
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute start-3 h-4 w-4"
            style={{ color: "var(--adm-text-muted)" }}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.topbar.searchPlaceholder}
            aria-label={t.topbar.searchAria}
            className="adm-input h-10 w-full rounded-xl ps-9 pe-16 text-xs text-start"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t.topbar.clearSearchAria}
              className="absolute end-2.5 flex h-6 w-6 items-center justify-center rounded-md"
              style={{ color: "var(--adm-text-muted)" }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="pointer-events-none absolute end-2.5 flex items-center">
              <kbd
                dir="ltr"
                className="rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                style={{
                  backgroundColor: "var(--adm-bg-surface)",
                  borderColor: "var(--adm-border-strong)",
                  color: "var(--adm-text-muted)",
                }}
              >
                Ctrl+K
              </kbd>
            </span>
          )}
        </div>

        {showDropdown && (
          <div
            className="absolute start-0 end-0 top-12 z-40 overflow-hidden rounded-xl border p-2 space-y-2 max-h-80 overflow-y-auto"
            style={{
              backgroundColor: "var(--adm-bg-surface)",
              borderColor: "var(--adm-border-strong)",
              boxShadow: "var(--adm-shadow-popover)",
            }}
          >
            {!hasResults ? (
              <div
                className="py-6 text-center text-xs"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.topbar.noResultsPrefix} «{query}» {t.topbar.noResultsSuffix}
              </div>
            ) : (
              <>
                {searchResults.modules.length > 0 && (
                  <div className="space-y-0.5">
                    <div
                      className="px-2 py-1 text-[10px] font-bold"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {t.topbar.groupModules}
                    </div>
                    {searchResults.modules.map((mod) => (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => handleJump(mod.id)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold"
                        style={{ color: "var(--adm-text-primary)" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor =
                            "var(--adm-bg-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <span>{mod.label}</span>
                        <span
                          className="text-[10px]"
                          style={{ color: "var(--accent-text)" }}
                        >
                          {t.topbar.openAction}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.courses.length > 0 && (
                  <div className="space-y-0.5">
                    <div
                      className="px-2 py-1 text-[10px] font-bold"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {t.topbar.groupCourses}
                    </div>
                    {searchResults.courses.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleJump("courses")}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs"
                        style={{ color: "var(--adm-text-primary)" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor =
                            "var(--adm-bg-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <span className="truncate font-semibold">{c.title}</span>
                        <span
                          className="shrink-0 text-[11px] adm-tabular"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {formatAdminCurrency(
                            c.discountPrice ?? c.price,
                            language
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.orders.length > 0 && (
                  <div className="space-y-0.5">
                    <div
                      className="px-2 py-1 text-[10px] font-bold"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {t.topbar.groupOrders}
                    </div>
                    {searchResults.orders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => handleJump("orders")}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs"
                        style={{ color: "var(--adm-text-primary)" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor =
                            "var(--adm-bg-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <span className="truncate font-semibold">
                          {o.userName || o.userEmail}
                        </span>
                        <span
                          dir="ltr"
                          className="shrink-0 font-mono text-[10px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {o.orderNumber}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.users.length > 0 && (
                  <div className="space-y-0.5">
                    <div
                      className="px-2 py-1 text-[10px] font-bold"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {t.topbar.groupUsers}
                    </div>
                    {searchResults.users.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleJump("users")}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs"
                        style={{ color: "var(--adm-text-primary)" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor =
                            "var(--adm-bg-hover)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <span className="truncate font-semibold">{u.name}</span>
                        <span
                          dir="ltr"
                          className="shrink-0 text-[10px] truncate max-w-[140px]"
                          style={{ color: "var(--adm-text-muted)" }}
                        >
                          {u.email || u.username}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Trailing Edge (Left in RTL, Right in LTR): Presence, Theme, CSV, CTA, Profile + Global Hamburger Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isAdmin && (
          <div
            data-testid="topbar-presence-pill"
            className="hidden sm:inline-flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-bold adm-badge-success adm-tabular whitespace-nowrap"
            title={t.topbar.onlineTitle}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: "var(--adm-success)" }}
              aria-hidden="true"
            />
            <span>
              {formatAdminNumber(onlineCount, language)} {t.topbar.onlineSuffix}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={toggleMode}
          data-testid="admin-theme-toggle"
          aria-label={
            prefs.mode === "dark"
              ? t.topbar.switchToLightAria
              : t.topbar.switchToDarkAria
          }
          title={
            prefs.mode === "dark"
              ? t.topbar.switchToLightAria
              : t.topbar.switchToDarkAria
          }
          className="adm-btn-secondary flex h-11 w-11 items-center justify-center rounded-xl shrink-0"
        >
          {prefs.mode === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        {canExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            data-testid="admin-export-csv-btn"
            className="adm-btn-secondary hidden xl:inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>{t.topbar.exportCsv}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onAddCourse}
          data-testid="admin-add-course-btn"
          className="adm-btn-primary inline-flex h-11 items-center gap-1.5 rounded-xl px-3 sm:px-4 text-xs font-bold whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">{t.topbar.addCourse}</span>
          <span className="sm:hidden">{t.topbar.addCourseShort}</span>
        </button>

        {/* User Profile Chip + Global Site Hamburger Menu Trigger */}
        <div
          className="hidden sm:flex items-center gap-2 rounded-xl border px-2.5 h-11"
          style={{
            backgroundColor: "var(--adm-bg-subtle)",
            borderColor: "var(--adm-border)",
          }}
        >
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-black shrink-0"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-on-primary)",
              boxShadow: "0 0 0 2px var(--accent-border)",
            }}
          >
            {getPersianInitials(adminName)}
          </div>
          <span
            className="hidden xl:inline text-xs font-bold whitespace-nowrap max-w-[120px] truncate"
            style={{ color: "var(--adm-text-primary)" }}
          >
            {adminName}
          </span>
        </div>

        {/* Global Hamburger Menu Trigger (opens real SettingsDrawer for Theme, Accent, Language & Site Nav) */}
        <button
          type="button"
          onClick={onToggleGlobalMenu}
          data-testid="admin-global-hamburger-btn"
          aria-label={t.topbar.globalMenuAria}
          aria-expanded={globalMenuOpen}
          title={t.topbar.globalMenuTitle}
          className="flex h-11 w-11 items-center justify-center rounded-xl border transition-colors shrink-0 hover:bg-[var(--surface-hover)]"
          style={{
            backgroundColor: globalMenuOpen
              ? "var(--accent-soft-bg)"
              : "var(--adm-bg-surface)",
            borderColor: globalMenuOpen
              ? "var(--accent-border)"
              : "var(--adm-border-strong)",
            color: globalMenuOpen
              ? "var(--accent-text)"
              : "var(--adm-text-primary)",
          }}
        >
          {globalMenuOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </button>
      </div>
    </header>
  );
}
