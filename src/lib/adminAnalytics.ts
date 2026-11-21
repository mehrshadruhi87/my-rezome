import type { OrderRecord } from "../types";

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
 * Aggregates REAL completed orders over the last `days` (7 or 14) with zero dummy numbers.
 */
export function buildDailyRevenueSeries(
  orders: Array<
    Pick<OrderRecord, "status" | "finalAmount" | "createdAt"> & {
      totalAmount?: number;
    }
  >,
  days: 7 | 14 = 14,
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

  return {
    points,
    totalRevenue,
    totalCompletedOrders,
    maxDailyRevenue,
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

  // Compare against the previous point before the newest snapshot (or the latest if only 1 exists)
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
