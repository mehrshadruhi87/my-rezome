import React, { useEffect, useState } from "react";
import { Link } from "../../router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Database,
  Eye,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  formatAdminNumber,
  getAdminDictionary,
} from "../../lib/adminI18n";
import {
  CODEACADEMY_FULL_SUPABASE_SQL,
  type SupabaseSyncStatus,
} from "../../lib/supabaseAdminSync";

export type AdminTab =
  | "overview"
  | "courses"
  | "media"
  | "categories"
  | "roadmaps"
  | "graduates"
  | "instructors"
  | "challenges"
  | "news"
  | "notification"
  | "orders"
  | "reviews"
  | "coupons"
  | "users"
  | "settings";

export interface AdminNavItem {
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  group: "main" | "content" | "sales" | "system";
}

interface AdminSidebarProps {
  items: AdminNavItem[];
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  isAdmin: boolean;
  pendingModerationCount: number;
  pendingReviewsCount: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  supabaseStatus: SupabaseSyncStatus;
  onOpenSqlModal: () => void;
}

const GROUP_ORDER: AdminNavItem["group"][] = [
  "main",
  "content",
  "sales",
  "system",
];

export function AdminSidebar({
  items,
  activeTab,
  onSelectTab,
  isAdmin,
  pendingModerationCount,
  pendingReviewsCount,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  supabaseStatus,
  onOpenSqlModal,
}: AdminSidebarProps) {
  const { language, isRtl } = useUserPreferences();
  const t = getAdminDictionary(language);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        onCloseMobile();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleCopySql = () => {
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 2200);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(CODEACADEMY_FULL_SUPABASE_SQL)
        .then(() => toast.success(t.sidebar.sqlCopiedToast))
        .catch(() => onOpenSqlModal());
    } else {
      onOpenSqlModal();
    }
  };

  const hasMissingTables = supabaseStatus.missingTables.length > 0;
  const BackArrow = isRtl ? ArrowRight : ArrowLeft;

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const isRail = !isMobileDrawer && collapsed;

    const CollapseIcon = isRtl
      ? isRail
        ? ChevronLeft
        : ChevronRight
      : isRail
      ? ChevronRight
      : ChevronLeft;

    return (
      <div className="flex h-full flex-col">
        {/* Brand Header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b px-3 ${
            isRail ? "justify-center" : "justify-between gap-2 px-4"
          }`}
          style={{ borderColor: "var(--adm-border)" }}
        >
          {!isRail && (
            <Link
              href="/"
              className="flex items-center gap-2.5 min-w-0 group"
              title={t.backToSite}
            >
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--accent-on-primary)",
                }}
              >
                <Code2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div
                  className="text-sm font-black leading-tight truncate"
                  style={{ color: "var(--adm-text-primary)" }}
                >
                  {t.brandName}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-bold leading-none adm-badge-accent">
                    {isAdmin ? t.superAdminBadge : t.instructorBadge}
                  </span>
                </div>
              </div>
            </Link>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t.sidebar.closeMobileAria}
              className="adm-btn-secondary flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={
                isRail ? t.sidebar.expandAria : t.sidebar.collapseAria
              }
              title={isRail ? t.sidebar.expandAria : t.sidebar.collapseAria}
              className="adm-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg shrink-0"
            >
              <CollapseIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Categorized Navigation */}
        <nav
          aria-label={t.sidebar.navAria}
          className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
        >
          {GROUP_ORDER.map((groupKey) => {
            const groupItems = items.filter((item) => item.group === groupKey);
            if (groupItems.length === 0) return null;

            return (
              <div key={groupKey} className="space-y-1">
                {!isRail && (
                  <div
                    className="px-2.5 pb-1.5 text-[11px] font-bold tracking-tight"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    {t.groups[groupKey]}
                  </div>
                )}

                {groupItems.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  const badgeCount =
                    tab.id === "reviews"
                      ? pendingReviewsCount
                      : tab.id === "instructors"
                      ? pendingModerationCount
                      : 0;

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`admin-tab-${tab.id}`}
                      onClick={() => {
                        onSelectTab(tab.id);
                        if (isMobileDrawer) onCloseMobile();
                      }}
                      title={isRail ? tab.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex w-full min-h-[42px] items-center rounded-xl text-xs font-semibold transition-colors ${
                        isRail
                          ? "justify-center px-0"
                          : "justify-between gap-2 px-3"
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: "var(--accent-primary)",
                              color: "var(--accent-on-primary)",
                            }
                          : {
                              color: "var(--adm-text-secondary)",
                            }
                      }
                      onMouseEnter={(e) => {
                        if (!active) {
                          e.currentTarget.style.backgroundColor =
                            "var(--adm-bg-hover)";
                          e.currentTarget.style.color =
                            "var(--adm-text-primary)";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!active) {
                          e.currentTarget.style.backgroundColor = "transparent";
                          e.currentTarget.style.color =
                            "var(--adm-text-secondary)";
                        }
                      }}
                    >
                      <span
                        className={`flex items-center min-w-0 ${
                          isRail ? "justify-center" : "gap-2.5"
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        {!isRail && (
                          <span className="truncate">{tab.label}</span>
                        )}
                      </span>

                      {badgeCount > 0 && !isRail && (
                        <span
                          data-testid={
                            tab.id === "reviews"
                              ? "reviews-pending-badge"
                              : "moderation-pending-badge"
                          }
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold adm-tabular shrink-0"
                          style={
                            active
                              ? {
                                  backgroundColor: "rgba(255,255,255,0.22)",
                                  color: "var(--accent-on-primary)",
                                }
                              : {
                                  backgroundColor: "var(--adm-danger-soft)",
                                  color: "var(--adm-danger-text)",
                                }
                          }
                        >
                          {formatAdminNumber(badgeCount, language)}
                        </span>
                      )}

                      {badgeCount > 0 && isRail && (
                        <span
                          className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full"
                          style={{ backgroundColor: "var(--adm-danger)" }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Bottom Utility Card + Back to Site */}
        <div
          className="shrink-0 border-t p-3 space-y-2.5"
          style={{ borderColor: "var(--adm-border)" }}
        >
          {isAdmin && !isRail && (
            <div
              data-testid="admin-supabase-sync-banner"
              className="rounded-xl border p-3 space-y-2.5"
              style={{
                backgroundColor: "var(--adm-bg-subtle)",
                borderColor: "var(--adm-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: hasMissingTables
                        ? "var(--adm-warning)"
                        : "var(--adm-success)",
                    }}
                    aria-hidden="true"
                  />
                  <span
                    className="text-[11px] font-bold truncate"
                    style={{ color: "var(--adm-text-primary)" }}
                  >
                    {t.sidebar.supabaseActive}
                  </span>
                </div>
                <Database
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--adm-success-text)" }}
                />
              </div>

              {hasMissingTables && (
                <p
                  className="text-[10px] leading-relaxed"
                  style={{ color: "var(--adm-warning-text)" }}
                >
                  {t.sidebar.missingTablesNote}{" "}
                  <span dir="ltr" className="font-mono font-semibold">
                    {supabaseStatus.missingTables.join(", ")}
                  </span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="copy-new-sql-btn"
                  onClick={handleCopySql}
                  className="adm-btn-secondary inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-bold"
                >
                  {copiedSql ? (
                    <>
                      <Check
                        className="h-3 w-3 shrink-0"
                        style={{ color: "var(--adm-success-text)" }}
                      />
                      <span>{t.sidebar.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 shrink-0" />
                      <span className="truncate">{t.sidebar.copySql}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="open-sql-modal-btn"
                  onClick={onOpenSqlModal}
                  className="adm-btn-secondary inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-bold"
                >
                  <Eye className="h-3 w-3 shrink-0" />
                  <span className="truncate">{t.sidebar.viewSql}</span>
                </button>
              </div>
            </div>
          )}

          {isAdmin && isRail && (
            <button
              type="button"
              onClick={onOpenSqlModal}
              title={`${t.sidebar.supabaseActive} · ${t.sidebar.viewSql}`}
              aria-label={t.sidebar.viewSql}
              className="relative adm-btn-secondary flex h-10 w-full items-center justify-center rounded-xl"
            >
              <Database className="h-4 w-4" />
              <span
                className="absolute top-1.5 end-1.5 h-2 w-2 rounded-full"
                style={{ backgroundColor: "var(--adm-success)" }}
              />
            </button>
          )}

          <Link
            href="/"
            title={t.backToSite}
            className={`adm-btn-secondary flex min-h-[40px] w-full items-center rounded-xl text-xs font-semibold ${
              isRail ? "justify-center px-0" : "justify-center gap-2 px-3"
            }`}
          >
            <BackArrow className="h-4 w-4 shrink-0" />
            {!isRail && <span>{t.backToSite}</span>}
          </Link>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed Start Sidebar (Right in RTL, Left in LTR) */}
      <aside
        aria-label={t.sidebar.asideAria}
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:start-0 lg:z-30 border-e transition-[width] duration-200 ease-out ${
          collapsed ? "lg:w-[76px]" : "lg:w-[260px]"
        }`}
        style={{
          backgroundColor: "var(--adm-bg-surface)",
          borderColor: "var(--adm-border)",
        }}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Slide-Over Drawer (Start edge in both RTL & LTR) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0"
            style={{ backgroundColor: "var(--adm-overlay)" }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label={t.sidebar.mobileAsideAria}
            className="absolute inset-y-0 start-0 flex w-[280px] max-w-[85vw] flex-col border-e"
            style={{
              backgroundColor: "var(--adm-bg-surface)",
              borderColor: "var(--adm-border)",
              boxShadow: "var(--adm-shadow-modal)",
            }}
          >
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
