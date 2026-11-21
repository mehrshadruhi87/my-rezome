import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyRevenueSeries,
  computeOnlineTrendDelta,
} from "./adminAnalytics";

test("buildDailyRevenueSeries aggregates only COMPLETED orders with zero dummy values", () => {
  const now = new Date("2026-11-21T12:00:00Z");
  const summary = buildDailyRevenueSeries(
    [
      {
        status: "COMPLETED",
        finalAmount: 2500000,
        createdAt: "2026-11-21T08:00:00Z",
      },
      {
        status: "COMPLETED",
        finalAmount: 1500000,
        createdAt: "2026-11-21T10:30:00Z",
      },
      {
        status: "PENDING",
        finalAmount: 9999999,
        createdAt: "2026-11-21T09:00:00Z",
      },
      {
        status: "COMPLETED",
        finalAmount: 1200000,
        createdAt: "2026-11-19T14:00:00Z",
      },
    ],
    7,
    now
  );

  assert.equal(summary.points.length, 7);
  assert.equal(summary.totalRevenue, 5200000);
  assert.equal(summary.totalCompletedOrders, 3);
  assert.equal(summary.maxDailyRevenue, 4000000);

  const today = summary.points[summary.points.length - 1];
  assert.equal(today.revenue, 4000000);
  assert.equal(today.ordersCount, 2);

  // Empty orders produces strictly 0 across all days
  const empty = buildDailyRevenueSeries([], 14, now);
  assert.equal(empty.totalRevenue, 0);
  assert.equal(empty.totalCompletedOrders, 0);
  assert.equal(empty.points.length, 14);
});

test("computeOnlineTrendDelta detects increase, drop, and flat trends accurately", () => {
  const up = computeOnlineTrendDelta(
    [{ onlineCount: 2 }, { onlineCount: 5 }],
    5
  );
  assert.equal(up.direction, "up");
  assert.equal(up.delta, 3);
  assert.equal(up.badgeText, "▲ افزایش نسبت به بازه قبل");

  const down = computeOnlineTrendDelta(
    [{ onlineCount: 6 }, { onlineCount: 3 }],
    3
  );
  assert.equal(down.direction, "down");
  assert.equal(down.delta, -3);
  assert.equal(down.badgeText, "▼ ریزش نسبت به بازه قبل");

  const flat = computeOnlineTrendDelta(
    [{ onlineCount: 4 }, { onlineCount: 4 }],
    4
  );
  assert.equal(flat.direction, "flat");
  assert.equal(flat.delta, 0);
});
