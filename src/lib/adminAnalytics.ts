import type { CourseSummary, OrderRecord } from "../types";

export type RevenueRangeDays = 7 | 14 | 30;

export interface DailyRevenuePoint {
  dateKey: string; // YYYY-MM-DD
  shortLabel: string; // Persian day/month label
  revenue: number;
  ordersCount: number;
}

export interface RevenueAnalyticsSummary {
  points: DailyRevenuePoint[];
  totalRevenue: number;
  totalCompletedOrders: number;
  maxDailyRevenue: number;
  averageDailyRevenue: number;
  targetLineRevenue: number;
}

export interface OnlineSnapshotPoint {
  id: string;
  recordedAt: string;
  label: string;
  onlineCount: number;
}

export interface OnlineTrendSummary {
  direction: "up" | "down" | "flat";
  delta: number;
  previousCount: number;
  currentCount: number;
  badgeText: string;
}

export interface CourseBreakdownItem {
  id: string;
  title: string;
  count: number;
  revenue: number;
  sharePercent: number;
}

export type OrderFilterStatus = "ALL" | "COMPLETED" | "PENDING" | "CANCELLED";

function toUtcDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatShortPersianDay(date: Date): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return toUtcDateKey(date).slice(5);
  }
}

/**
 * Aggregates REAL completed orders over the last `days` (7, 14, or 30) with zero dummy values.
 */
export function buildDailyRevenueSeries(
  orders: Array<
    Pick<OrderRecord, "status" | "finalAmount" | "createdAt"> & {
      totalAmount?: number;
    }
  >,
  days: RevenueRangeDays = 14,
  referenceNow: Date = new Date()
): RevenueAnalyticsSummary {
  const bucketMap = new Map<string, DailyRevenuePoint>();
  const orderedKeys: string[] = [];

  for (let i = days - 1; i >= 0; i -= 1) {
    const dt = new Date(referenceNow);
    dt.setHours(0, 0, 0, 0);
    dt.setDate(dt.getDate() - i);
    const key = toUtcDateKey(dt);
    orderedKeys.push(key);
    bucketMap.set(key, {
      dateKey: key,
      shortLabel: formatShortPersianDay(dt),
      revenue: 0,
      ordersCount: 0,
    });
  }

  let totalRevenue = 0;
  let totalCompletedOrders = 0;

  for (const order of orders) {
    if (String(order.status || "").toUpperCase() !== "COMPLETED") continue;
    const created = new Date(order.createdAt);
    if (Number.isNaN(created.getTime())) continue;
    const key = toUtcDateKey(created);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;

    const amount = Number(order.finalAmount ?? order.totalAmount ?? 0);
    const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
    bucket.revenue += safeAmount;
    bucket.ordersCount += 1;
    totalRevenue += safeAmount;
    totalCompletedOrders += 1;
  }

  const points = orderedKeys.map((k) => bucketMap.get(k)!);
  const maxDailyRevenue = points.reduce(
    (max, pt) => (pt.revenue > max ? pt.revenue : max),
    0
  );
  const averageDailyRevenue =
    days > 0 ? Math.round(totalRevenue / days) : 0;
  const targetLineRevenue =
    averageDailyRevenue > 0
      ? Math.round(averageDailyRevenue * 1.2)
      : 0;

  return {
    points,
    totalRevenue,
    totalCompletedOrders,
    maxDailyRevenue,
    averageDailyRevenue,
    targetLineRevenue,
  };
}

/**
 * Computes real-time increase/drop badge comparing the latest online count to the prior snapshot.
 */
export function computeOnlineTrendDelta(
  snapshots: Array<{ onlineCount: number }>,
  liveCount: number
): OnlineTrendSummary {
  const currentCount = Math.max(0, Math.round(liveCount));
  if (snapshots.length === 0) {
    return {
      direction: "flat",
      delta: 0,
      previousCount: currentCount,
      currentCount,
      badgeText: "پایدار نسبت به بازه قبل",
    };
  }

  const prevIdx = snapshots.length >= 2 ? snapshots.length - 2 : 0;
  const previousCount = Math.max(0, Math.round(snapshots[prevIdx].onlineCount));
  const delta = currentCount - previousCount;

  if (delta > 0) {
    return {
      direction: "up",
      delta,
      previousCount,
      currentCount,
      badgeText: "▲ افزایش نسبت به بازه قبل",
    };
  }
  if (delta < 0) {
    return {
      direction: "down",
      delta,
      previousCount,
      currentCount,
      badgeText: "▼ ریزش نسبت به بازه قبل",
    };
  }
  return {
    direction: "flat",
    delta: 0,
    previousCount,
    currentCount,
    badgeText: "پایدار نسبت به بازه قبل",
  };
}

/**
 * Filters real orders for the Overview recent orders inline tabs.
 */
export function filterAdminOrders(
  orders: OrderRecord[],
  filter: OrderFilterStatus
): OrderRecord[] {
  if (filter === "ALL") return orders;
  return orders.filter((ord) => {
    const status = String(ord.status || "").toUpperCase();
    if (filter === "COMPLETED") return status === "COMPLETED";
    if (filter === "PENDING") return status === "PENDING";
    return status === "CANCELLED" || status === "FAILED" || status === "REFUNDED";
  });
}

/**
 * Derives top course share bars strictly from real `courses` and `COMPLETED` `orders`.
 */
export function buildCourseEnrollmentBreakdown(
  courses: Array<Pick<CourseSummary, "id" | "title" | "studentsCount">>,
  orders: Array<{
    status: string;
    items?: Array<{ courseId?: string; courseTitle?: string; price?: number }>;
  }>,
  limit = 5
): CourseBreakdownItem[] {
  const orderCountByCourse = new Map<string, { count: number; revenue: number; title: string }>();

  for (const ord of orders) {
    if (String(ord.status || "").toUpperCase() !== "COMPLETED") continue;
    for (const item of ord.items || []) {
      const id = String(item.courseId || item.courseTitle || "");
      if (!id) continue;
      const prev = orderCountByCourse.get(id) || {
        count: 0,
        revenue: 0,
        title: item.courseTitle || "دوره",
      };
      prev.count += 1;
      prev.revenue += Math.max(0, Number(item.price || 0));
      orderCountByCourse.set(id, prev);
    }
  }

  const merged = new Map<string, { id: string; title: string; count: number; revenue: number }>();

  for (const c of courses) {
    const ordStats = orderCountByCourse.get(c.id);
    const enrolled = Math.max(0, Number(c.studentsCount || 0));
    const count = ordStats ? Math.max(ordStats.count, enrolled) : enrolled;
    merged.set(c.id, {
      id: c.id,
      title: c.title,
      count,
      revenue: ordStats?.revenue || 0,
    });
  }

  for (const [id, ordStats] of orderCountByCourse.entries()) {
    if (!merged.has(id)) {
      merged.set(id, {
        id,
        title: ordStats.title,
        count: ordStats.count,
        revenue: ordStats.revenue,
      });
    }
  }

  const sorted = Array.from(merged.values())
    .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
    .slice(0, limit);

  const totalCount = sorted.reduce((sum, item) => sum + item.count, 0);

  return sorted.map((item) => ({
    ...item,
    sharePercent:
      totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0,
  }));
}

/**
 * Generates UTF-8 CSV with BOM for Persian Excel compatibility.
 */
export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const escapeCell = (value: string | number | null | undefined) => {
    const str = String(value ?? "");
    const safe = str.replace(/"/g, '""');
    return `"${safe}"`;
  };
  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ];
  return `\uFEFF${lines.join("\n")}`;
}

export function getPersianInitials(name: string): string {
  const cleaned = String(name || "").trim();
  if (!cleaned) return "ک";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`;
  }
  return parts[0].slice(0, 2);
}
