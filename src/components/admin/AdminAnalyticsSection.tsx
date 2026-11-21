import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildDailyRevenueSeries,
  computeOnlineTrendDelta,
  type OnlineSnapshotPoint,
} from "../../lib/adminAnalytics";
import {
  fetchOnlineSnapshots,
  getCurrentOnlineEntries,
  recordOnlineSnapshot,
  subscribeOnlinePresence,
  type OnlinePresenceEntry,
} from "../../lib/presenceTracker";
import {
  fetchAllSupabaseOrders,
  mapSupabaseOrderToOrderRecord,
} from "../../lib/supabaseStore";
import {
  CODEACADEMY_REALTIME_EVENT,
  type RealtimeSyncEventDetail,
} from "../../lib/realtimeSync";
import { formatToman, toPersianDigits } from "../../utils/formatters";
import type { OrderRecord } from "../../types";
import {
  Activity,
  BarChart3,
  Radio,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";

interface AdminAnalyticsSectionProps {
  orders: OrderRecord[];
}

export function AdminAnalyticsSection({ orders }: AdminAnalyticsSectionProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14>(7);
  const [chartMode, setChartMode] = useState<"area" | "bar">("area");
  const [liveOrders, setLiveOrders] = useState<OrderRecord[]>(orders);
  const [hoveredSalesIdx, setHoveredSalesIdx] = useState<number | null>(null);

  const [onlineEntries, setOnlineEntries] = useState<OnlinePresenceEntry[]>(() =>
    getCurrentOnlineEntries()
  );
  const [snapshots, setSnapshots] = useState<OnlineSnapshotPoint[]>([]);
  const [hoveredOnlineIdx, setHoveredOnlineIdx] = useState<number | null>(null);

  const syncLiveOrdersFromSupabase = useCallback(async () => {
    try {
      const res = await fetchAllSupabaseOrders();
      if (res.ok && res.data.length > 0) {
        const mapped = res.data.map((row) =>
          mapSupabaseOrderToOrderRecord(row, [])
        );
        setLiveOrders(mapped);
      }
    } catch {
      // Keep prop orders fallback
    }
  }, []);

  // Sync live COMPLETED orders directly from Supabase orders table with prop fallback + realtime updates
  useEffect(() => {
    setLiveOrders(orders);
    void syncLiveOrdersFromSupabase();
  }, [orders, syncLiveOrdersFromSupabase]);

  useEffect(() => {
    const onRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeSyncEventDetail>).detail;
      if (!detail || detail.table === "orders") {
        void syncLiveOrdersFromSupabase();
      }
    };
    window.addEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    return () => {
      window.removeEventListener(CODEACADEMY_REALTIME_EVENT, onRealtime);
    };
  }, [syncLiveOrdersFromSupabase]);

  // Subscribe to real-time Supabase Presence and load/log online snapshots
  useEffect(() => {
    let mounted = true;
    const unsub = subscribeOnlinePresence((entries) => {
      if (mounted) setOnlineEntries(entries);
    });

    const loadAndRecord = async () => {
      const existing = await fetchOnlineSnapshots(16);
      const currentCount = Math.max(1, getCurrentOnlineEntries().length);
      if (!mounted) return;
      if (existing.length === 0) {
        const firstPoint = await recordOnlineSnapshot(currentCount);
        if (mounted) setSnapshots([firstPoint]);
      } else {
        setSnapshots(existing);
        const last = existing[existing.length - 1];
        const ageMs = Date.now() - new Date(last.recordedAt).getTime();
        if (ageMs > 60_000 || last.onlineCount !== currentCount) {
          const point = await recordOnlineSnapshot(currentCount);
          if (mounted) setSnapshots((prev) => [...prev, point].slice(-16));
        }
      }
    };

    void loadAndRecord();
    const timer = window.setInterval(async () => {
      const count = Math.max(1, getCurrentOnlineEntries().length);
      const point = await recordOnlineSnapshot(count);
      if (mounted) {
        setSnapshots((prev) => [...prev, point].slice(-16));
      }
    }, 60_000);

    return () => {
      mounted = false;
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  const salesSummary = useMemo(
    () => buildDailyRevenueSeries(liveOrders, rangeDays),
    [liveOrders, rangeDays]
  );
  const salesSeries = salesSummary.points;
  const totalRangeRevenue = salesSummary.totalRevenue;
  const totalRangeOrders = salesSummary.totalCompletedOrders;

  const liveOnlineCount = Math.max(1, onlineEntries.length);
  const onlineTrend = useMemo(
    () => computeOnlineTrendDelta(snapshots, liveOnlineCount),
    [snapshots, liveOnlineCount]
  );

  const onlineChartPoints = useMemo(() => {
    if (snapshots.length >= 2) return snapshots;
    const now = new Date();
    const labelNow = new Intl.DateTimeFormat("fa-IR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(now);
    if (snapshots.length === 1) {
      return [
        snapshots[0],
        {
          id: "live-now",
          recordedAt: now.toISOString(),
          label: labelNow,
          onlineCount: liveOnlineCount,
        },
      ];
    }
    return [
      {
        id: "live-start",
        recordedAt: now.toISOString(),
        label: labelNow,
        onlineCount: liveOnlineCount,
      },
      {
        id: "live-now",
        recordedAt: now.toISOString(),
        label: "اکنون",
        onlineCount: liveOnlineCount,
      },
    ];
  }, [snapshots, liveOnlineCount]);

  // SVG Geometry for Sales Chart
  const svgW = 560;
  const svgH = 210;
  const padX = 24;
  const padTop = 18;
  const padBottom = 30;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padTop - padBottom;

  const maxRevenue = Math.max(1, salesSummary.maxDailyRevenue);
  const salesCoords = salesSeries.map((pt, idx) => {
    const x =
      salesSeries.length > 1
        ? padX + (idx / (salesSeries.length - 1)) * plotW
        : padX + plotW / 2;
    const y = padTop + plotH - (pt.revenue / maxRevenue) * plotH;
    return { ...pt, x, y };
  });

  const salesLinePath = salesCoords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
  const salesAreaPath =
    salesCoords.length > 0
      ? `${salesLinePath} L ${salesCoords[salesCoords.length - 1].x.toFixed(
          1
        )} ${(padTop + plotH).toFixed(1)} L ${salesCoords[0].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} Z`
      : "";

  // SVG Geometry for Online Trend Chart
  const maxOnline = Math.max(
    3,
    ...onlineChartPoints.map((p) => p.onlineCount)
  );
  const onlineCoords = onlineChartPoints.map((pt, idx) => {
    const x =
      onlineChartPoints.length > 1
        ? padX + (idx / (onlineChartPoints.length - 1)) * plotW
        : padX + plotW / 2;
    const y = padTop + plotH - (pt.onlineCount / maxOnline) * plotH;
    return { ...pt, x, y };
  });
  const onlineLinePath = onlineCoords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
  const onlineAreaPath =
    onlineCoords.length > 0
      ? `${onlineLinePath} L ${onlineCoords[onlineCoords.length - 1].x.toFixed(
          1
        )} ${(padTop + plotH).toFixed(1)} L ${onlineCoords[0].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} Z`
      : "";

  const activeSalesHover =
    hoveredSalesIdx !== null ? salesCoords[hoveredSalesIdx] ?? null : null;
  const activeOnlineHover =
    hoveredOnlineIdx !== null ? onlineCoords[hoveredOnlineIdx] ?? null : null;

  return (
    <div
      data-testid="admin-analytics-section"
      className="grid grid-cols-1 gap-6 xl:grid-cols-2"
    >
      {/* 1. REAL SALES REVENUE CHART */}
      <div
        data-testid="admin-sales-revenue-chart"
        className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-600)] dark:text-[var(--accent-400)]">
              <BarChart3 className="h-4 w-4" />
              <span>نمودار فروش واقعی (سفارش‌های تاییدشده)</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-3 tabular-nums">
              <span className="text-xl font-black text-slate-900 dark:text-white">
                {formatToman(totalRangeRevenue)}
              </span>
              <span className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                {toPersianDigits(totalRangeOrders)} سفارش موفق
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950/70 p-0.5 text-[11px] font-bold">
              {([7, 14] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setRangeDays(d)}
                  className={`rounded-lg px-2.5 py-1 transition-colors ${
                    rangeDays === d
                      ? "bg-[var(--accent-600)] text-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {toPersianDigits(d)} روز
                </button>
              ))}
            </div>
            <div className="flex rounded-xl border border-slate-300 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950/70 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setChartMode("area")}
                className={`rounded-lg px-2 py-1 transition-colors ${
                  chartMode === "area"
                    ? "bg-[var(--accent-600)] text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                خطی
              </button>
              <button
                type="button"
                onClick={() => setChartMode("bar")}
                className={`rounded-lg px-2 py-1 transition-colors ${
                  chartMode === "bar"
                    ? "bg-[var(--accent-600)] text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                میله‌ای
              </button>
            </div>
          </div>
        </div>

        {/* Interactive SVG Chart */}
        <div className="relative rounded-xl border border-slate-300/80 dark:border-slate-800 bg-[#F1F5F9]/80 dark:bg-slate-950/60 p-3">
          {activeSalesHover && (
            <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-xl border border-[var(--accent-500)]/40 bg-slate-950/92 px-3 py-2 text-[11px] text-white shadow-lg tabular-nums">
              <div className="font-bold text-[var(--accent-300)]">
                {activeSalesHover.shortLabel}
              </div>
              <div className="mt-0.5 font-black">
                {formatToman(activeSalesHover.revenue)}
              </div>
              <div className="text-[10px] text-slate-300">
                {toPersianDigits(activeSalesHover.ordersCount)} سفارش تاییدشده
              </div>
            </div>
          )}

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-52 w-full overflow-visible"
            role="img"
            aria-label="نمودار فروش واقعی روزانه"
          >
            <defs>
              <linearGradient id="salesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--accent-primary)"
                  stopOpacity="0.42"
                />
                <stop
                  offset="100%"
                  stopColor="var(--accent-primary)"
                  stopOpacity="0.02"
                />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padTop + plotH * (1 - ratio);
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={svgW - padX}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-300/60 dark:text-slate-800"
                  strokeDasharray="3 4"
                />
              );
            })}

            {chartMode === "area" ? (
              <>
                <path d={salesAreaPath} fill="url(#salesAreaGrad)" />
                <path
                  d={salesLinePath}
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {salesCoords.map((pt, idx) => (
                  <g
                    key={pt.dateKey}
                    onMouseEnter={() => setHoveredSalesIdx(idx)}
                    onMouseLeave={() => setHoveredSalesIdx(null)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={hoveredSalesIdx === idx ? 6 : 3.5}
                      fill="var(--accent-primary)"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <rect
                      x={pt.x - 16}
                      y={padTop}
                      width={32}
                      height={plotH}
                      fill="transparent"
                    />
                  </g>
                ))}
              </>
            ) : (
              salesCoords.map((pt, idx) => {
                const barW = Math.max(12, plotW / salesCoords.length - 8);
                const barH = Math.max(2, padTop + plotH - pt.y);
                return (
                  <g
                    key={pt.dateKey}
                    onMouseEnter={() => setHoveredSalesIdx(idx)}
                    onMouseLeave={() => setHoveredSalesIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={pt.x - barW / 2}
                      y={pt.y}
                      width={barW}
                      height={barH}
                      rx={5}
                      fill="var(--accent-primary)"
                      fillOpacity={hoveredSalesIdx === idx ? 1 : 0.78}
                    />
                  </g>
                );
              })
            )}

            {/* X-axis Labels */}
            {salesCoords.map((pt, idx) => {
              const showLabel =
                rangeDays === 7 || idx % 2 === 0 || idx === salesCoords.length - 1;
              if (!showLabel) return null;
              return (
                <text
                  key={pt.dateKey}
                  x={pt.x}
                  y={svgH - 8}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                >
                  {pt.shortLabel}
                </text>
              );
            })}
          </svg>

          {totalRangeOrders === 0 && (
            <p className="mt-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              در این بازه زمانی سفارش تاییدشده‌ای ثبت نشده است (داده‌ها کاملاً واقعی از جدول سفارش‌ها هستند).
            </p>
          )}
        </div>
      </div>

      {/* 2. REAL-TIME ONLINE USERS TRACKER & TREND CHART */}
      <div
        data-testid="admin-online-users-chart"
        className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#E9EFF6] dark:bg-slate-900/75 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <Radio className="h-4 w-4 animate-pulse" />
              <span>کاربران آنلاین واقعی و نمودار روند افزایش/ریزش</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 tabular-nums">
              <span
                data-testid="live-online-count"
                className="text-xl font-black text-slate-900 dark:text-white"
              >
                {toPersianDigits(liveOnlineCount)} نفر آنلاین
              </span>
              <span
                data-testid="online-trend-badge"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  onlineTrend.direction === "up"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                    : onlineTrend.direction === "down"
                      ? "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                      : "bg-slate-300/60 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                {onlineTrend.direction === "up" ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : onlineTrend.direction === "down" ? (
                  <TrendingDown className="h-3.5 w-3.5" />
                ) : (
                  <Activity className="h-3.5 w-3.5" />
                )}
                <span>{onlineTrend.badgeText}</span>
                {onlineTrend.delta !== 0 && (
                  <span>
                    ({onlineTrend.delta > 0 ? "+" : ""}
                    {toPersianDigits(onlineTrend.delta)})
                  </span>
                )}
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            <Users className="h-3.5 w-3.5" />
            <span>Presence زنده</span>
          </span>
        </div>

        {/* Interactive Time-Series Trend SVG */}
        <div className="relative rounded-xl border border-slate-300/80 dark:border-slate-800 bg-[#F1F5F9]/80 dark:bg-slate-950/60 p-3">
          {activeOnlineHover && (
            <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-xl border border-emerald-500/40 bg-slate-950/92 px-3 py-2 text-[11px] text-white shadow-lg tabular-nums">
              <div className="font-bold text-emerald-300">
                ساعت {activeOnlineHover.label}
              </div>
              <div className="mt-0.5 font-black">
                {toPersianDigits(activeOnlineHover.onlineCount)} کاربر آنلاین
              </div>
            </div>
          )}

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-52 w-full overflow-visible"
            role="img"
            aria-label="نمودار روند کاربران آنلاین"
          >
            <defs>
              <linearGradient id="onlineTrendGrad" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={
                    onlineTrend.direction === "down" ? "#f43f5e" : "#10b981"
                  }
                  stopOpacity="0.38"
                />
                <stop
                  offset="100%"
                  stopColor={
                    onlineTrend.direction === "down" ? "#f43f5e" : "#10b981"
                  }
                  stopOpacity="0.02"
                />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padTop + plotH * (1 - ratio);
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={svgW - padX}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-300/60 dark:text-slate-800"
                  strokeDasharray="3 4"
                />
              );
            })}

            <path d={onlineAreaPath} fill="url(#onlineTrendGrad)" />
            <path
              d={onlineLinePath}
              fill="none"
              stroke={onlineTrend.direction === "down" ? "#f43f5e" : "#10b981"}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {onlineCoords.map((pt, idx) => (
              <g
                key={`${pt.id}-${idx}`}
                onMouseEnter={() => setHoveredOnlineIdx(idx)}
                onMouseLeave={() => setHoveredOnlineIdx(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hoveredOnlineIdx === idx ? 6 : 3.5}
                  fill={onlineTrend.direction === "down" ? "#f43f5e" : "#10b981"}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <rect
                  x={pt.x - 16}
                  y={padTop}
                  width={32}
                  height={plotH}
                  fill="transparent"
                />
              </g>
            ))}

            {onlineCoords.map((pt, idx) => {
              const step = Math.max(1, Math.ceil(onlineCoords.length / 6));
              if (idx % step !== 0 && idx !== onlineCoords.length - 1) return null;
              return (
                <text
                  key={`${pt.id}-lbl-${idx}`}
                  x={pt.x}
                  y={svgH - 8}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                >
                  {pt.label}
                </text>
              );
            })}
          </svg>
        </div>

        {/* Currently Active Visitors Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {onlineEntries.slice(0, 6).map((entry) => (
            <span
              key={entry.key}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/80 dark:border-slate-800 bg-[#F1F5F9] dark:bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>{entry.name}</span>
              <span className="text-[10px] text-slate-500 font-mono" dir="ltr">
                {entry.page}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
