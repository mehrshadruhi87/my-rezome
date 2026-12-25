import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCourseEnrollmentBreakdown,
  buildCsvContent,
  buildDailyRevenueSeries,
  computeOnlineTrendDelta,
  filterAdminOrders,
  getPersianInitials,
} from "./adminAnalytics";
import type { OrderRecord } from "../types";

test("buildDailyRevenueSeries aggregates only COMPLETED orders across 7, 14, and 30 days", () => {
  const now = new Date("2026-11-21T12:00:00Z");
  const orders = [
    {
      status: "COMPLETED" as const,
      finalAmount: 2500000,
      createdAt: "2026-11-21T08:00:00Z",
    },
    {
      status: "COMPLETED" as const,
      finalAmount: 1500000,
      createdAt: "2026-11-21T10:30:00Z",
    },
    {
      status: "PENDING" as const,
      finalAmount: 9999999,
      createdAt: "2026-11-21T09:00:00Z",
    },
    {
      status: "COMPLETED" as const,
      finalAmount: 1200000,
      createdAt: "2026-11-19T14:00:00Z",
    },
    {
      status: "COMPLETED" as const,
      finalAmount: 1800000,
      createdAt: "2026-10-28T14:00:00Z",
    },
  ];

  const summary7 = buildDailyRevenueSeries(orders, 7, now);
  assert.equal(summary7.points.length, 7);
  assert.equal(summary7.totalRevenue, 5200000);
  assert.equal(summary7.totalCompletedOrders, 3);
  assert.equal(summary7.maxDailyRevenue, 4000000);
  assert.ok(summary7.targetLineRevenue > summary7.averageDailyRevenue);

  const summary30 = buildDailyRevenueSeries(orders, 30, now);
  assert.equal(summary30.points.length, 30);
  assert.equal(summary30.totalRevenue, 7000000);
  assert.equal(summary30.totalCompletedOrders, 4);

  const empty = buildDailyRevenueSeries([], 14, now);
  assert.equal(empty.totalRevenue, 0);
  assert.equal(empty.totalCompletedOrders, 0);
  assert.equal(empty.targetLineRevenue, 0);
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

test("filterAdminOrders groups COMPLETED, PENDING, and CANCELLED/FAILED/REFUNDED cleanly", () => {
  const base: OrderRecord[] = [
    { id: "1", orderNumber: "ORD-1", userId: "u1", userName: "علی", userEmail: "a@b.c", totalAmount: 100, discountAmount: 0, finalAmount: 100, status: "COMPLETED", paymentRef: null, couponCode: null, createdAt: "", items: [] },
    { id: "2", orderNumber: "ORD-2", userId: "u2", userName: "سارا", userEmail: "s@b.c", totalAmount: 200, discountAmount: 0, finalAmount: 200, status: "PENDING", paymentRef: null, couponCode: null, createdAt: "", items: [] },
    { id: "3", orderNumber: "ORD-3", userId: "u3", userName: "رضا", userEmail: "r@b.c", totalAmount: 300, discountAmount: 0, finalAmount: 300, status: "FAILED", paymentRef: null, couponCode: null, createdAt: "", items: [] },
    { id: "4", orderNumber: "ORD-4", userId: "u4", userName: "مینا", userEmail: "m@b.c", totalAmount: 400, discountAmount: 0, finalAmount: 400, status: "CANCELLED", paymentRef: null, couponCode: null, createdAt: "", items: [] },
  ];
  assert.equal(filterAdminOrders(base, "ALL").length, 4);
  assert.equal(filterAdminOrders(base, "COMPLETED").length, 1);
  assert.equal(filterAdminOrders(base, "PENDING").length, 1);
  assert.equal(filterAdminOrders(base, "CANCELLED").length, 2);
});

test("buildCourseEnrollmentBreakdown computes real shares sorted descending", () => {
  const courses = [
    { id: "c1", title: "Next.js 15", studentsCount: 6 },
    { id: "c2", title: "AI Engineering", studentsCount: 4 },
  ];
  const orders = [
    {
      status: "COMPLETED" as const,
      items: [{ courseId: "c1", courseTitle: "Next.js 15", price: 1000000 }],
    },
    {
      status: "PENDING" as const,
      items: [{ courseId: "c2", courseTitle: "AI Engineering", price: 2000000 }],
    },
  ];
  const breakdown = buildCourseEnrollmentBreakdown(courses, orders, 5);
  assert.equal(breakdown.length, 2);
  assert.equal(breakdown[0].id, "c1");
  assert.equal(breakdown[0].sharePercent, 60);
  assert.equal(breakdown[1].sharePercent, 40);
});

test("buildCsvContent and getPersianInitials handle Persian strings cleanly", () => {
  const csv = buildCsvContent(["نام", "مبلغ"], [['مهرشاد "تست"', 1500000]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"مهرشاد ""تست"""'));
  assert.equal(getPersianInitials("مهرشاد روحی"), "مر");
  assert.equal(getPersianInitials("کدآکادمی"), "کد");
});
