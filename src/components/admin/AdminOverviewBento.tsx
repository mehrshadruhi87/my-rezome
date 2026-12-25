import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  LineChart,
  Receipt,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  formatAdminCurrency,
  formatAdminDate,
  formatAdminNumber,
  getAdminDictionary,
} from "../../lib/adminI18n";
import {
  buildCourseEnrollmentBreakdown,
  buildDailyRevenueSeries,
  computeOnlineTrendDelta,
  filterAdminOrders,
  getPersianInitials,
  type OnlineSnapshotPoint,
  type OrderFilterStatus,
  type RevenueRangeDays,
} from "../../lib/adminAnalytics";
import type { OnlinePresenceEntry } from "../../lib/presenceTracker";
import type { CourseSummary, OrderRecord, PublicUser } from "../../types";

interface AdminStats {
  totalUsers: number;
  totalStudents: number;
  totalInstructors: number;
  publishedCourses: number;
  totalCourses: number;
  totalOrdersCount: number;
  completedOrdersCount: number;
  totalRevenue: number;
  monthlyRevenue: number;
  totalEnrollments: number;
  pendingReviewsCount: number;
}

interface AdminOverviewBentoProps {
  stats: AdminStats;
  allOrders: OrderRecord[];
  recentOrders: OrderRecord[];
  recentRegistrations: PublicUser[];
  courses: CourseSummary[];
  onlineEntries: OnlinePresenceEntry[];
  onlineSnapshots: OnlineSnapshotPoint[];
  onViewAllOrders: () => void;
  onViewCourses: () => void;
  onViewUsers: () => void;
}

export function AdminOverviewBento({
  stats,
  allOrders,
  recentOrders,
  recentRegistrations,
  courses,
  onlineEntries,
  onlineSnapshots,
  onViewAllOrders,
  onViewCourses,
  onViewUsers,
}: AdminOverviewBentoProps) {
  const { language, isRtl } = useUserPreferences();
  const t = getAdminDictionary(language);
  const ViewAllArrow = isRtl ? ArrowUpLeft : ArrowUpRight;

  const [rangeDays, setRangeDays] = useState<RevenueRangeDays>(14);
  const [chartType, setChartType] = useState<"bar" | "line">("bar");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [orderFilter, setOrderFilter] = useState<OrderFilterStatus>("ALL");

  const rangeOptions: Array<{ value: RevenueRangeDays; label: string }> = [
    { value: 7, label: t.overview.range7 },
    { value: 14, label: t.overview.range14 },
    { value: 30, label: t.overview.range30 },
  ];

  const orderFilters: Array<{ value: OrderFilterStatus; label: string }> = [
    { value: "ALL", label: t.overview.filterAll },
    { value: "COMPLETED", label: t.overview.filterCompleted },
    { value: "PENDING", label: t.overview.filterPending },
    { value: "CANCELLED", label: t.overview.filterCancelled },
  ];

  const getOrderStatusMeta = (status: string) => {
    const s = String(status || "").toUpperCase();
    if (s === "COMPLETED") {
      return {
        label: t.overview.statusCompleted,
        badgeClass: "adm-badge-success",
      };
    }
    if (s === "PENDING") {
      return {
        label: t.overview.statusPending,
        badgeClass: "adm-badge-warning",
      };
    }
    if (s === "REFUNDED") {
      return {
        label: t.overview.statusRefunded,
        badgeClass: "adm-badge-neutral",
      };
    }
    return {
      label: t.overview.statusCancelled,
      badgeClass: "adm-badge-danger",
    };
  };

  const revenueOrdersSource = allOrders.length > 0 ? allOrders : recentOrders;

  const revenueSeries = useMemo(
    () => buildDailyRevenueSeries(revenueOrdersSource, rangeDays),
    [revenueOrdersSource, rangeDays]
  );

  const onlineTrend = useMemo(
    () => computeOnlineTrendDelta(onlineSnapshots, onlineEntries.length),
    [onlineSnapshots, onlineEntries.length]
  );

  const trendText =
    onlineTrend.direction === "up"
      ? t.overview.presenceTrendUp
      : onlineTrend.direction === "down"
      ? t.overview.presenceTrendDown
      : t.overview.presenceTrendFlat;

  const filteredOrders = useMemo(() => {
    const source = allOrders.length > 0 ? allOrders : recentOrders;
    return filterAdminOrders(source, orderFilter).slice(0, 7);
  }, [allOrders, recentOrders, orderFilter]);

  const topCourses = useMemo(
    () => buildCourseEnrollmentBreakdown(courses, revenueOrdersSource, 5),
    [courses, revenueOrdersSource]
  );

  // Format axis label by locale
  const formatAxisLabel = (dateKey: string, fallback: string) => {
    try {
      const dt = new Date(`${dateKey}T00:00:00`);
      if (Number.isNaN(dt.getTime())) return fallback;
      return new Intl.DateTimeFormat(language === "en" ? "en-US" : "fa-IR", {
        month: "short",
        day: "numeric",
      }).format(dt);
    } catch {
      return fallback;
    }
  };

  // Chart geometry
  const svgWidth = 680;
  const svgHeight = 220;
  const padTop = 24;
  const padBottom = 30;
  const padX = 16;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padTop - padBottom;

  const maxY = Math.max(
    revenueSeries.maxDailyRevenue,
    revenueSeries.targetLineRevenue,
    1
  );

  const hasChartOrders = revenueSeries.totalCompletedOrders > 0;

  const chartPoints = revenueSeries.points.map((pt, idx) => {
    const step =
      revenueSeries.points.length > 1
        ? plotW / (revenueSeries.points.length - 1)
        : plotW;
    const x =
      revenueSeries.points.length > 1 ? padX + idx * step : padX + plotW / 2;
    const y = padTop + plotH - (pt.revenue / maxY) * plotH;
    return {
      ...pt,
      displayLabel: formatAxisLabel(pt.dateKey, pt.shortLabel),
      x,
      y,
      idx,
    };
  });

  const targetY =
    revenueSeries.targetLineRevenue > 0
      ? padTop + plotH - (revenueSeries.targetLineRevenue / maxY) * plotH
      : null;

  const linePath = chartPoints
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    chartPoints.length > 0
      ? `${linePath} L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} L ${chartPoints[0].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} Z`
      : "";

  // Online presence sparkline geometry
  const sparkPoints = useMemo(() => {
    const base =
      onlineSnapshots.length >= 2
        ? onlineSnapshots.slice(-12)
        : [
            {
              id: "prev",
              recordedAt: new Date().toISOString(),
              label: "",
              onlineCount: onlineEntries.length,
            },
            {
              id: "now",
              recordedAt: new Date().toISOString(),
              label: "",
              onlineCount: onlineEntries.length,
            },
          ];
    const maxCount = Math.max(...base.map((b) => b.onlineCount), 2);
    const w = 260;
    const h = 58;
    const py = 8;
    const ph = h - py * 2;
    return {
      w,
      h,
      pts: base.map((item, idx) => ({
        x: (idx / Math.max(1, base.length - 1)) * w,
        y: py + ph - (item.onlineCount / maxCount) * ph,
      })),
    };
  }, [onlineSnapshots, onlineEntries.length]);

  const sparkLinePath = sparkPoints.pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const sparkAreaPath =
    sparkPoints.pts.length > 0
      ? `${sparkLinePath} L ${sparkPoints.w} ${sparkPoints.h} L 0 ${sparkPoints.h} Z`
      : "";

  const hoveredPoint = hoveredIdx !== null ? chartPoints[hoveredIdx] : null;
  const labelStride = rangeDays === 30 ? 5 : rangeDays === 14 ? 2 : 1;

  return (
    <div className="space-y-5">
      {/* ROW 1: Focal Revenue Hero (7 cols) + 2×2 KPI Grid (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <section
          aria-label={t.overview.revenueCardTitle}
          className="xl:col-span-7 adm-card-hero p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div
                className="flex flex-wrap items-center gap-2 text-xs font-semibold"
                style={{ color: "var(--adm-hero-muted)" }}
              >
                <span>
                  {t.overview.revenueCardTitle} (
                  {t.overview.lastDaysPrefix}
                  {formatAdminNumber(rangeDays, language)}{" "}
                  {t.overview.lastDaysSuffix})
                </span>
                {revenueSeries.totalCompletedOrders > 0 && (
                  <span
                    className="rounded-md px-2 py-0.5 text-[10px] font-bold adm-tabular"
                    style={{
                      backgroundColor: "var(--accent-soft-bg)",
                      color: "var(--adm-hero-bar-active)",
                    }}
                  >
                    {formatAdminNumber(
                      revenueSeries.totalCompletedOrders,
                      language
                    )}{" "}
                    {t.overview.ordersSuccessSuffix}
                  </span>
                )}
              </div>
              <div className="text-2xl sm:text-3xl font-black tracking-tight adm-tabular">
                {formatAdminCurrency(revenueSeries.totalRevenue, language)}
              </div>
              <div
                className="flex flex-wrap items-center gap-3 text-[11px] adm-tabular"
                style={{ color: "var(--adm-hero-muted)" }}
              >
                <span>
                  {t.overview.dailyAvg}{" "}
                  {formatAdminCurrency(
                    revenueSeries.averageDailyRevenue,
                    language
                  )}
                </span>
                {revenueSeries.targetLineRevenue > 0 && (
                  <span>
                    {t.overview.targetLine}{" "}
                    {formatAdminCurrency(
                      revenueSeries.targetLineRevenue,
                      language
                    )}
                  </span>
                )}
              </div>
            </div>

            {/* Segmented Controls bound to active dynamic accent */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                className="inline-flex rounded-xl p-1 border"
                style={{
                  backgroundColor: "var(--adm-hero-control)",
                  borderColor: "var(--adm-hero-border)",
                }}
              >
                {rangeOptions.map((opt) => {
                  const active = rangeDays === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setRangeDays(opt.value);
                        setHoveredIdx(null);
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap"
                      style={
                        active
                          ? {
                              backgroundColor: "var(--accent-primary)",
                              color: "var(--accent-on-primary)",
                            }
                          : { color: "var(--adm-hero-muted)" }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div
                className="inline-flex rounded-xl p-1 border"
                style={{
                  backgroundColor: "var(--adm-hero-control)",
                  borderColor: "var(--adm-hero-border)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setChartType("bar")}
                  aria-label={t.overview.barChartAria}
                  title={t.overview.barChartAria}
                  className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors"
                  style={
                    chartType === "bar"
                      ? {
                          backgroundColor: "var(--accent-primary)",
                          color: "var(--accent-on-primary)",
                        }
                      : { color: "var(--adm-hero-muted)" }
                  }
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setChartType("line")}
                  aria-label={t.overview.lineChartAria}
                  title={t.overview.lineChartAria}
                  className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors"
                  style={
                    chartType === "line"
                      ? {
                          backgroundColor: "var(--accent-primary)",
                          color: "var(--accent-on-primary)",
                        }
                      : { color: "var(--adm-hero-muted)" }
                  }
                >
                  <LineChart className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Chart Container */}
          <div className="relative min-h-[220px] flex items-center justify-center">
            {!hasChartOrders ? (
              <div
                className="w-full rounded-xl border border-dashed py-14 px-6 text-center space-y-1.5"
                style={{
                  borderColor: "var(--adm-hero-border)",
                  backgroundColor: "var(--adm-hero-control)",
                }}
              >
                <div className="text-sm font-bold">
                  {t.overview.emptyChartTitle(
                    formatAdminNumber(rangeDays, language)
                  )}
                </div>
                <p
                  className="text-xs"
                  style={{ color: "var(--adm-hero-muted)" }}
                >
                  {t.overview.emptyChartDesc}
                </p>
              </div>
            ) : (
              <div className="relative w-full">
                {hoveredPoint && (
                  <div
                    className="pointer-events-none absolute top-0 z-10 rounded-xl border px-3 py-2 text-[11px] space-y-0.5 adm-tabular"
                    style={{
                      backgroundColor: "var(--adm-hero-tooltip-bg)",
                      borderColor: "var(--adm-hero-border)",
                      color: "var(--adm-hero-text)",
                      boxShadow: "var(--adm-shadow-popover)",
                      insetInlineStart: `${Math.min(
                        72,
                        Math.max(4, (hoveredPoint.x / svgWidth) * 100 - 10)
                      )}%`,
                    }}
                  >
                    <div
                      className="font-bold"
                      style={{ color: "var(--adm-hero-accent)" }}
                    >
                      {hoveredPoint.displayLabel}
                    </div>
                    <div className="font-black">
                      {formatAdminCurrency(hoveredPoint.revenue, language)}
                    </div>
                    <div style={{ color: "var(--adm-hero-muted)" }}>
                      {formatAdminNumber(hoveredPoint.ordersCount, language)}{" "}
                      {t.overview.confirmedOrdersWord}
                    </div>
                  </div>
                )}

                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="w-full h-[220px] overflow-visible"
                  role="img"
                  aria-label={t.overview.revenueCardTitle}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  <defs>
                    <linearGradient
                      id="admHeroAreaGrad"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--adm-hero-accent)"
                        stopOpacity="0.28"
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--adm-hero-accent)"
                        stopOpacity="0.01"
                      />
                    </linearGradient>
                  </defs>

                  {[0, 0.33, 0.66, 1].map((frac) => {
                    const gy = padTop + plotH * frac;
                    return (
                      <line
                        key={frac}
                        x1={padX}
                        y1={gy}
                        x2={svgWidth - padX}
                        y2={gy}
                        stroke="var(--adm-hero-grid)"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {targetY !== null && targetY >= padTop && (
                    <line
                      x1={padX}
                      y1={targetY}
                      x2={svgWidth - padX}
                      y2={targetY}
                      stroke="var(--adm-hero-bar-active)"
                      strokeWidth="1.5"
                      strokeDasharray="5 5"
                      strokeOpacity="0.7"
                    />
                  )}

                  {chartType === "bar" ? (
                    chartPoints.map((pt) => {
                      const barW = Math.max(
                        6,
                        Math.min(28, (plotW / chartPoints.length) * 0.62)
                      );
                      const barH = Math.max(
                        pt.revenue > 0 ? 4 : 2,
                        padTop + plotH - pt.y
                      );
                      const isHovered = hoveredIdx === pt.idx;
                      return (
                        <g
                          key={pt.dateKey}
                          onMouseEnter={() => setHoveredIdx(pt.idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={pt.x - barW / 2 - 4}
                            y={padTop}
                            width={barW + 8}
                            height={plotH}
                            fill="transparent"
                          />
                          <rect
                            x={pt.x - barW / 2}
                            y={padTop + plotH - barH}
                            width={barW}
                            height={barH}
                            rx={Math.min(6, barW / 2)}
                            fill={
                              isHovered
                                ? "var(--adm-hero-bar-active)"
                                : pt.revenue > 0
                                ? "var(--adm-hero-bar)"
                                : "var(--adm-hero-grid)"
                            }
                            opacity={
                              hoveredIdx === null || isHovered ? 1 : 0.45
                            }
                          />
                        </g>
                      );
                    })
                  ) : (
                    <>
                      <path d={areaPath} fill="url(#admHeroAreaGrad)" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="var(--adm-hero-accent)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {chartPoints.map((pt) => {
                        const isHovered = hoveredIdx === pt.idx;
                        return (
                          <g
                            key={pt.dateKey}
                            onMouseEnter={() => setHoveredIdx(pt.idx)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r="14"
                              fill="transparent"
                            />
                            {(isHovered || pt.revenue > 0) && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isHovered ? 5.5 : 3.5}
                                fill={
                                  isHovered
                                    ? "var(--adm-hero-bar-active)"
                                    : "var(--adm-hero-accent)"
                                }
                                stroke="var(--adm-hero-surface)"
                                strokeWidth="2"
                              />
                            )}
                          </g>
                        );
                      })}
                    </>
                  )}

                  {chartPoints.map((pt) => {
                    if (
                      pt.idx % labelStride !== 0 &&
                      pt.idx !== chartPoints.length - 1
                    ) {
                      return null;
                    }
                    return (
                      <text
                        key={`lbl-${pt.dateKey}`}
                        x={pt.x}
                        y={svgHeight - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fill="var(--adm-hero-muted)"
                      >
                        {pt.displayLabel}
                      </text>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        </section>

        {/* 2×2 High-Contrast KPI Grid (5 cols) */}
        <section
          aria-label={t.overview.kpiRevenueLabel}
          className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4 adm-tabular"
        >
          <div className="adm-card p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{
                  backgroundColor: "var(--adm-success-soft)",
                  color: "var(--adm-success-text)",
                }}
              >
                <Wallet className="h-5 w-5" />
              </div>
              <span className="rounded-md px-2 py-0.5 text-[10px] font-bold adm-badge-success whitespace-nowrap">
                {t.overview.kpiRevenueBadge}
              </span>
            </div>
            <div className="space-y-1">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.overview.kpiRevenueLabel}
              </div>
              <div
                className="text-base 2xl:text-lg font-black leading-snug whitespace-nowrap"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {formatAdminCurrency(stats.totalRevenue, language)}
              </div>
              <div
                className="text-[11px]"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {t.overview.kpiRevenueSub(
                  formatAdminCurrency(stats.monthlyRevenue, language)
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onViewAllOrders}
            className="adm-card p-4 sm:p-5 text-start flex flex-col justify-between gap-3 transition-colors"
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "var(--adm-border-strong)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--adm-border)";
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{
                  backgroundColor: "var(--accent-soft-bg)",
                  color: "var(--accent-text)",
                }}
              >
                <Receipt className="h-5 w-5" />
              </div>
              <span className="rounded-md px-2 py-0.5 text-[10px] font-bold adm-badge-accent whitespace-nowrap">
                {t.overview.kpiOrdersBadge(
                  formatAdminNumber(stats.completedOrdersCount, language)
                )}
              </span>
            </div>
            <div className="space-y-1">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.overview.kpiOrdersLabel}
              </div>
              <div
                className="text-base 2xl:text-lg font-black leading-snug whitespace-nowrap"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.overview.kpiOrdersValue(
                  formatAdminNumber(stats.totalOrdersCount, language)
                )}
              </div>
              <div
                className="text-[11px]"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {t.overview.kpiOrdersSub}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onViewUsers}
            className="adm-card p-4 sm:p-5 text-start flex flex-col justify-between gap-3 transition-colors"
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "var(--adm-border-strong)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--adm-border)";
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{
                  backgroundColor: "var(--accent-soft-bg)",
                  color: "var(--accent-text)",
                }}
              >
                <Users className="h-5 w-5" />
              </div>
              <span className="rounded-md px-2 py-0.5 text-[10px] font-bold adm-badge-neutral whitespace-nowrap">
                {t.overview.kpiUsersBadge(
                  formatAdminNumber(stats.totalInstructors, language)
                )}
              </span>
            </div>
            <div className="space-y-1">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.overview.kpiUsersLabel}
              </div>
              <div
                className="text-base 2xl:text-lg font-black leading-snug whitespace-nowrap"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.overview.kpiUsersValue(
                  formatAdminNumber(stats.totalUsers, language)
                )}
              </div>
              <div
                className="text-[11px]"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {t.overview.kpiUsersSub(
                  formatAdminNumber(stats.totalStudents, language)
                )}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onViewCourses}
            className="adm-card p-4 sm:p-5 text-start flex flex-col justify-between gap-3 transition-colors"
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "var(--adm-border-strong)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--adm-border)";
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{
                  backgroundColor: "var(--adm-warning-soft)",
                  color: "var(--adm-warning-text)",
                }}
              >
                <BookOpen className="h-5 w-5" />
              </div>
              <span className="rounded-md px-2 py-0.5 text-[10px] font-bold adm-badge-neutral whitespace-nowrap">
                {t.overview.kpiCoursesBadge(
                  formatAdminNumber(stats.totalEnrollments, language)
                )}
              </span>
            </div>
            <div className="space-y-1">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.overview.kpiCoursesLabel}
              </div>
              <div
                className="text-base 2xl:text-lg font-black leading-snug whitespace-nowrap"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.overview.kpiCoursesValue(
                  formatAdminNumber(stats.publishedCourses, language),
                  formatAdminNumber(stats.totalCourses, language)
                )}
              </div>
              <div
                className="text-[11px]"
                style={{ color: "var(--adm-text-secondary)" }}
              >
                {t.overview.kpiCoursesSub}
              </div>
            </div>
          </button>
        </section>
      </div>

      {/* ROW 2: Recent Orders Table (8 cols) + Intelligence Column (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section
          aria-label={t.overview.recentOrdersTitle}
          className="xl:col-span-8 adm-card overflow-hidden"
        >
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b px-5 py-4"
            style={{ borderColor: "var(--adm-border)" }}
          >
            <div className="space-y-0.5">
              <h2
                className="text-sm font-black"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.overview.recentOrdersTitle}
              </h2>
              <p
                className="text-[11px]"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.overview.recentOrdersSub}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-xl p-1 border"
                style={{
                  backgroundColor: "var(--adm-bg-subtle)",
                  borderColor: "var(--adm-border)",
                }}
              >
                {orderFilters.map((f) => {
                  const active = orderFilter === f.value;
                  return (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => setOrderFilter(f.value)}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap"
                      style={
                        active
                          ? {
                              backgroundColor: "var(--accent-primary)",
                              color: "var(--accent-on-primary)",
                            }
                          : { color: "var(--adm-text-muted)" }
                      }
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onViewAllOrders}
                className="inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap"
                style={{ color: "var(--accent-text)" }}
              >
                <span>{t.overview.viewAll}</span>
                <ViewAllArrow className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div
              className="py-12 px-5 text-center text-xs"
              style={{ color: "var(--adm-text-muted)" }}
            >
              {t.overview.emptyOrders}
            </div>
          ) : (
            <>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-start text-xs adm-tabular">
                  <thead className="adm-table-head">
                    <tr>
                      <th className="px-5 py-3 text-start font-bold">
                        {t.overview.colBuyer}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {t.overview.colCourse}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {t.overview.colDate}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {t.overview.colAmount}
                      </th>
                      <th className="px-5 py-3 text-start font-bold">
                        {t.overview.colStatus}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((ord) => {
                      const meta = getOrderStatusMeta(ord.status);
                      const firstCourse =
                        ord.items?.[0]?.courseTitle || ord.orderNumber;
                      const extraItemsCount =
                        ord.items && ord.items.length > 1
                          ? ord.items.length - 1
                          : 0;
                      const buyerName =
                        ord.userName || ord.userEmail || t.overview.guestUser;

                      return (
                        <tr key={ord.id} className="adm-table-row">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold"
                                style={{
                                  backgroundColor: "var(--accent-soft-bg)",
                                  color: "var(--accent-text)",
                                }}
                              >
                                {getPersianInitials(buyerName)}
                              </div>
                              <div className="min-w-0">
                                <div
                                  dir="auto"
                                  className="font-bold truncate max-w-[160px]"
                                  style={{ color: "var(--adm-text-primary)" }}
                                >
                                  {buyerName}
                                </div>
                                <div
                                  dir="ltr"
                                  className="font-mono text-[10px] truncate max-w-[160px] text-start"
                                  style={{ color: "var(--adm-text-muted)" }}
                                >
                                  {ord.orderNumber}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td
                            className="px-4 py-3.5 max-w-[210px]"
                            style={{ color: "var(--adm-text-secondary)" }}
                          >
                            <div dir="auto" className="truncate font-medium">
                              {firstCourse}
                              {extraItemsCount > 0 && (
                                <span
                                  className="ms-1 text-[10px]"
                                  style={{ color: "var(--adm-text-muted)" }}
                                >
                                  (+
                                  {formatAdminNumber(extraItemsCount, language)}
                                  )
                                </span>
                              )}
                            </div>
                          </td>
                          <td
                            className="px-4 py-3.5 whitespace-nowrap"
                            style={{ color: "var(--adm-text-muted)" }}
                          >
                            {formatAdminDate(ord.createdAt, language)}
                          </td>
                          <td
                            className="px-4 py-3.5 font-bold whitespace-nowrap"
                            style={{ color: "var(--adm-text-primary)" }}
                          >
                            {formatAdminCurrency(ord.finalAmount, language)}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md px-2.5 py-1 text-[10px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div
                className="sm:hidden divide-y"
                style={{ borderColor: "var(--adm-border)" }}
              >
                {filteredOrders.map((ord) => {
                  const meta = getOrderStatusMeta(ord.status);
                  const buyerName =
                    ord.userName || ord.userEmail || t.overview.guestUser;
                  return (
                    <div key={ord.id} className="p-4 space-y-2 adm-tabular">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold"
                            style={{
                              backgroundColor: "var(--accent-soft-bg)",
                              color: "var(--accent-text)",
                            }}
                          >
                            {getPersianInitials(buyerName)}
                          </div>
                          <span
                            className="text-xs font-bold truncate"
                            style={{ color: "var(--adm-text-primary)" }}
                          >
                            {buyerName}
                          </span>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div
                        dir="auto"
                        className="text-[11px] truncate"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        {ord.items?.[0]?.courseTitle || ord.orderNumber}
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span style={{ color: "var(--adm-text-muted)" }}>
                          {formatAdminDate(ord.createdAt, language)}
                        </span>
                        <span
                          className="font-bold"
                          style={{ color: "var(--adm-text-primary)" }}
                        >
                          {formatAdminCurrency(ord.finalAmount, language)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Intelligence Column (4 cols) */}
        <div className="xl:col-span-4 space-y-5">
          {/* Live Presence Card (semantic emerald reserved strictly for live status) */}
          <section
            aria-label={t.overview.presenceTitle}
            className="adm-card p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: "var(--adm-success)" }}
                    aria-hidden="true"
                  />
                  <h2
                    className="text-xs font-bold"
                    style={{ color: "var(--adm-text-secondary)" }}
                  >
                    {t.overview.presenceTitle}
                  </h2>
                </div>
                <div className="flex items-baseline gap-2 adm-tabular">
                  <span
                    className="text-2xl font-black"
                    style={{ color: "var(--adm-text-primary)" }}
                  >
                    {formatAdminNumber(onlineEntries.length, language)}
                  </span>
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--adm-text-muted)" }}
                  >
                    {t.overview.presenceOnlineNow}
                  </span>
                </div>
              </div>

              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl shrink-0"
                style={{
                  backgroundColor: "var(--adm-success-soft)",
                  color: "var(--adm-success-text)",
                }}
              >
                <Activity className="h-4 w-4" />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold adm-tabular ${
                  onlineTrend.direction === "up"
                    ? "adm-badge-success"
                    : onlineTrend.direction === "down"
                    ? "adm-badge-danger"
                    : "adm-badge-neutral"
                }`}
              >
                {onlineTrend.direction === "up" ? (
                  <TrendingUp className="h-3 w-3" />
                ) : onlineTrend.direction === "down" ? (
                  <TrendingDown className="h-3 w-3" />
                ) : null}
                <span>{trendText}</span>
              </span>
            </div>

            <svg
              viewBox={`0 0 ${sparkPoints.w} ${sparkPoints.h}`}
              className="w-full h-[58px] overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  id="admPresenceGrad"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="var(--adm-success)"
                    stopOpacity="0.24"
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--adm-success)"
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>
              <path d={sparkAreaPath} fill="url(#admPresenceGrad)" />
              <path
                d={sparkLinePath}
                fill="none"
                stroke="var(--adm-success)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            {onlineEntries.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {onlineEntries.slice(0, 6).map((entry) => (
                  <span
                    key={entry.key}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold"
                    style={{
                      backgroundColor: "var(--adm-bg-subtle)",
                      borderColor: "var(--adm-border)",
                      color: "var(--adm-text-secondary)",
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: "var(--adm-success)" }}
                    />
                    <span dir="auto" className="truncate max-w-[110px]">
                      {entry.name || t.overview.guestUser}
                    </span>
                  </span>
                ))}
                {onlineEntries.length > 6 && (
                  <span className="inline-flex items-center rounded-lg px-2 py-1 text-[10px] font-bold adm-tabular adm-badge-neutral">
                    +{formatAdminNumber(onlineEntries.length - 6, language)}
                  </span>
                )}
              </div>
            )}
          </section>

          {/* Top Courses Breakdown (dynamic active accent!) */}
          <section
            aria-label={t.overview.topCoursesTitle}
            className="adm-card p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-xs font-bold"
                style={{ color: "var(--adm-text-primary)" }}
              >
                {t.overview.topCoursesTitle}
              </h2>
              <button
                type="button"
                onClick={onViewCourses}
                className="text-[11px] font-bold"
                style={{ color: "var(--accent-text)" }}
              >
                {t.overview.manageCourses}
              </button>
            </div>

            {topCourses.length === 0 ? (
              <div
                className="py-6 text-center text-xs"
                style={{ color: "var(--adm-text-muted)" }}
              >
                {t.overview.noCourses}
              </div>
            ) : (
              <div className="space-y-3.5 adm-tabular">
                {topCourses.map((item) => (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        dir="auto"
                        className="font-semibold truncate"
                        style={{ color: "var(--adm-text-primary)" }}
                      >
                        {item.title}
                      </span>
                      <span
                        className="shrink-0 font-bold whitespace-nowrap"
                        style={{ color: "var(--adm-text-secondary)" }}
                      >
                        {formatAdminNumber(item.count, language)}{" "}
                        {t.overview.studentUnit} (
                        {formatAdminNumber(item.sharePercent, language)}
                        {language === "en" ? "%" : "٪"})
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: "var(--adm-bg-subtle)" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, item.sharePercent)}%`,
                          backgroundColor: "var(--accent-primary)",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {recentRegistrations.length > 0 && (
        <section
          aria-label={t.overview.recentRegTitle}
          className="adm-card overflow-hidden"
        >
          <div
            className="flex items-center justify-between border-b px-5 py-3.5"
            style={{ borderColor: "var(--adm-border)" }}
          >
            <h2
              className="text-sm font-black"
              style={{ color: "var(--adm-text-primary)" }}
            >
              {t.overview.recentRegTitle}
            </h2>
            <button
              type="button"
              onClick={onViewUsers}
              className="text-xs font-bold"
              style={{ color: "var(--accent-text)" }}
            >
              {t.overview.viewUsers}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs adm-tabular">
              <thead className="adm-table-head">
                <tr>
                  <th className="px-5 py-3 text-start font-bold">
                    {t.overview.colName}
                  </th>
                  <th className="px-4 py-3 text-start font-bold">
                    {t.overview.colEmail}
                  </th>
                  <th className="px-4 py-3 text-start font-bold">
                    {t.overview.colRole}
                  </th>
                  <th className="px-5 py-3 text-start font-bold">
                    {t.overview.colJoined}
                  </th>
                </tr>
              </thead>
              <tbody>
                {recentRegistrations.map((u) => (
                  <tr key={u.id} className="adm-table-row">
                    <td
                      className="px-5 py-3 font-bold"
                      style={{ color: "var(--adm-text-primary)" }}
                    >
                      {u.name}
                    </td>
                    <td
                      dir="ltr"
                      className="px-4 py-3 text-start font-mono"
                      style={{ color: "var(--adm-text-secondary)" }}
                    >
                      {u.email || u.phone || u.username}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold adm-badge-accent">
                        {u.role === "ADMIN"
                          ? t.overview.roleAdmin
                          : u.role === "INSTRUCTOR"
                          ? t.overview.roleInstructor
                          : t.overview.roleStudent}
                      </span>
                    </td>
                    <td
                      className="px-5 py-3 whitespace-nowrap"
                      style={{ color: "var(--adm-text-muted)" }}
                    >
                      {formatAdminDate(u.createdAt, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
