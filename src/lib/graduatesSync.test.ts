import test from "node:test";
import assert from "node:assert/strict";
import {
  getPublishedGraduates,
  loadLocalGraduates,
  normalizeGraduateRow,
  saveLocalGraduates,
  sortGraduates,
} from "./graduatesSync";
import { REALTIME_TABLES } from "./realtimeSync";
import {
  dispatchLocalApiRequest,
  readCachedPlatformSettings,
  readLocalDb,
  setActiveAppSessionUser,
  writeLocalDb,
} from "./localBackend";
import type { GraduateItem, PublicUser } from "../types";

test("graduates table is registered in REALTIME_TABLES", () => {
  assert.ok(REALTIME_TABLES.includes("graduates"));
});

test("normalizeGraduateRow, sortGraduates, and getPublishedGraduates filter & order correctly", () => {
  const g1 = normalizeGraduateRow({
    id: "g-1",
    full_name: "مهرشاد روحی",
    role_title: "مهندس فول‌استک",
    testimonial: "تجربه عالی بود.",
    is_published: true,
    sort_order: 2,
    created_at: "2026-01-01T00:00:00Z",
  });
  const g2 = normalizeGraduateRow({
    id: "g-2",
    full_name: "سارا محمدی",
    role_title: "مهندس هوش مصنوعی",
    testimonial: "بعد از بوت‌کمپ استخدام شدم.",
    is_published: true,
    sort_order: 1,
    created_at: "2026-01-02T00:00:00Z",
  });
  const g3 = normalizeGraduateRow({
    id: "g-3",
    full_name: "پیش‌نویس",
    role_title: "تست",
    testimonial: "مخفی",
    is_published: false,
    sort_order: 0,
    created_at: "2026-01-03T00:00:00Z",
  });

  assert.equal(g1.avatarInitial, "م");
  const sorted = sortGraduates([g1, g2, g3]);
  assert.deepEqual(
    sorted.map((g) => g.id),
    ["g-3", "g-2", "g-1"]
  );

  const published = getPublishedGraduates([g1, g2, g3]);
  assert.deepEqual(
    published.map((g) => g.id),
    ["g-2", "g-1"]
  );
});

test("saveLocalGraduates and loadLocalGraduates round-trip cleanly", () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const sample: GraduateItem[] = [
    {
      id: "grad-a",
      fullName: "علی رضایی",
      roleTitle: "توسعه‌دهنده بک‌اند",
      testimonial: "دوره‌های پروژه‌محور عالی بودند.",
      avatarInitial: "ع",
      company: "بوت‌کمپ بک‌اند",
      isPublished: true,
      sortOrder: 1,
      createdAt: "2026-02-01T10:00:00Z",
    },
  ];

  saveLocalGraduates(sample, mockStorage);
  const loaded = loadLocalGraduates(mockStorage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].fullName, "علی رضایی");
});

test("active App AuthContext session allows Admin API mutations even without localStorage token", async () => {
  const store = new Map<string, string>();
  const memoryStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  const adminUser: PublicUser = {
    id: "admin-app-session-1",
    name: "مدیر تست",
    email: "custom-admin@codeacademy.ir",
    role: "ADMIN",
    phone: null,
    bio: null,
    createdAt: "2026-01-01T00:00:00Z",
  };

  setActiveAppSessionUser(adminUser);
  try {
    const res = await dispatchLocalApiRequest<{
      settings: { defaultPalette: string; themePalette: string };
    }>(
      "/api/admin/settings",
      {
        method: "PUT",
        body: JSON.stringify({ defaultPalette: "emerald_obsidian" }),
      },
      memoryStorage
    );
    assert.equal(res.settings.defaultPalette, "emerald_obsidian");
    assert.equal(res.settings.themePalette, "emerald_obsidian");
  } finally {
    setActiveAppSessionUser(null);
  }

  // After clearing active session, unauthenticated call must reject with 401
  await assert.rejects(
    () =>
      dispatchLocalApiRequest(
        "/api/admin/settings",
        {
          method: "PUT",
          body: JSON.stringify({ defaultPalette: "cyan_ocean" }),
        },
        memoryStorage
      ),
    /وارد حساب کاربری/
  );
});

test("stale concurrent writeLocalDb snapshots cannot clobber newly saved admin platform settings", async () => {
  const store = new Map<string, string>();
  const memoryStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  // Simulate an in-flight GET request that read DB before admin changed settings
  const staleSnapshot = readLocalDb(memoryStorage);
  assert.equal(staleSnapshot.settings.defaultPalette, "indigo_slate");

  const adminUser: PublicUser = {
    id: "admin-race-1",
    name: "مدیر تست",
    email: "admin-race@codeacademy.ir",
    role: "ADMIN",
    phone: null,
    bio: null,
    createdAt: "2026-01-01T00:00:00Z",
  };
  setActiveAppSessionUser(adminUser);
  try {
    await dispatchLocalApiRequest(
      "/api/admin/settings",
      {
        method: "PUT",
        body: JSON.stringify({
          defaultPalette: "rose_midnight",
          themePalette: "rose_midnight",
        }),
      },
      memoryStorage
    );
  } finally {
    setActiveAppSessionUser(null);
  }

  // Now the earlier stale GET finishes and writes its old DB snapshot
  writeLocalDb(staleSnapshot, memoryStorage);

  // Saved platform settings must remain rose_midnight across both readCachedPlatformSettings and readLocalDb
  assert.equal(
    readCachedPlatformSettings(memoryStorage).defaultPalette,
    "rose_midnight"
  );
  assert.equal(readLocalDb(memoryStorage).settings.defaultPalette, "rose_midnight");
  assert.equal(readLocalDb(memoryStorage).settings.themePalette, "rose_midnight");
});
