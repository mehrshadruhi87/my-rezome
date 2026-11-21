import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  resetSupabaseClientForTests,
  setSupabaseClientForTests,
} from "./supabase";
import {
  approveOrUpdateInstructorInSupabase,
  resolveInstructorApprovalState,
} from "./supabaseStore";
import {
  extractSiteSettingsPayload,
  fetchSupabaseSiteSettings,
  resetSupabaseAdminSyncStatusForTests,
  saveSupabaseSiteSettings,
} from "./supabaseAdminSync";
import {
  deleteSupabaseLearningPath,
  fetchAllSupabaseLearningPaths,
  upsertSupabaseLearningPath,
} from "./learningPathsSync";
import { REALTIME_TABLES } from "./realtimeSync";
import {
  createMemoryStorage,
  dispatchLocalApiRequest,
  signLocalToken,
} from "./localBackend";
import { DEFAULT_PLATFORM_SETTINGS } from "../utils/themeSettings";

function createFullStackMockSupabase() {
  const store: Record<string, Record<string, unknown>[]> = {
    users: [],
    instructors: [],
    site_settings: [],
    learning_paths: [],
    discount_codes: [],
    promo_codes: [],
    courses: [],
    categories: [],
    orders: [],
    news: [],
    course_reviews: [],
    content_submissions: [],
  };

  function makeBuilder(tableName: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let upsertPayload: Record<string, unknown> | null = null;
    let insertPayload: Record<string, unknown> | null = null;
    let updatePayload: Record<string, unknown> | null = null;
    let isDelete = false;

    const execute = async (mode: "many" | "single" | "maybeSingle") => {
      if (!store[tableName]) store[tableName] = [];
      const rows = store[tableName];

      if (upsertPayload) {
        const idx = rows.findIndex((r) => r.id === upsertPayload!.id);
        if (idx !== -1) {
          rows[idx] = { ...rows[idx], ...upsertPayload };
        } else {
          rows.unshift({ ...upsertPayload });
        }
        return { data: upsertPayload, error: null };
      }

      if (insertPayload) {
        rows.unshift({ ...insertPayload });
        return { data: insertPayload, error: null };
      }

      if (updatePayload) {
        const matched = rows.filter((r) =>
          filters.every((f) => r[f.col] === f.val)
        );
        for (const r of matched) {
          Object.assign(r, updatePayload);
        }
        return {
          data: mode === "many" ? matched : matched[0] ?? null,
          error: null,
        };
      }

      if (isDelete) {
        store[tableName] = rows.filter(
          (r) => !filters.every((f) => r[f.col] === f.val)
        );
        return { data: null, error: null };
      }

      const matched = rows.filter((r) =>
        filters.every((f) => r[f.col] === f.val)
      );
      if (mode === "many") return { data: matched, error: null };
      if (mode === "maybeSingle") return { data: matched[0] ?? null, error: null };
      return matched[0]
        ? { data: matched[0], error: null }
        : { data: null, error: { code: "PGRST116", message: "Not found" } };
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return builder;
      },
      order() {
        return builder;
      },
      upsert(payload: Record<string, unknown>) {
        upsertPayload = payload;
        return builder;
      },
      insert(payload: Record<string, unknown>) {
        insertPayload = payload;
        return builder;
      },
      update(payload: Record<string, unknown>) {
        updatePayload = payload;
        return builder;
      },
      delete() {
        isDelete = true;
        return builder;
      },
      maybeSingle() {
        return execute("maybeSingle");
      },
      single() {
        return execute("single");
      },
      then(
        onFulfilled: (val: unknown) => unknown,
        onRejected?: (err: unknown) => unknown
      ) {
        return execute("many").then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  return {
    store,
    client: {
      from(tableName: string) {
        return makeBuilder(tableName);
      },
    } as unknown as SupabaseClient,
  };
}

test("resolveInstructorApprovalState overrides stale JWT pending metadata when Supabase approves instructor", () => {
  const fromInstructorTable = resolveInstructorApprovalState({
    email: "teacher@codeacademy.ir",
    authMetaRole: "STUDENT",
    authMetaStatus: "pending",
    userRow: {
      id: "usr-1",
      email: "teacher@codeacademy.ir",
      role: "STUDENT",
      instructor_status: "pending",
    },
    instructorRow: {
      id: "inst-1",
      user_id: "usr-1",
      email: "teacher@codeacademy.ir",
      status: "approved",
    },
  });
  assert.equal(fromInstructorTable.role, "INSTRUCTOR");
  assert.equal(fromInstructorTable.instructorStatus, "approved");

  const fromUsersTable = resolveInstructorApprovalState({
    email: "teacher2@codeacademy.ir",
    authMetaStatus: "pending",
    userRow: {
      id: "usr-2",
      email: "teacher2@codeacademy.ir",
      role: "INSTRUCTOR",
      instructor_status: "approved",
    },
    instructorRow: null,
  });
  assert.equal(fromUsersTable.role, "INSTRUCTOR");
  assert.equal(fromUsersTable.instructorStatus, "approved");

  const stillPending = resolveInstructorApprovalState({
    email: "pending@codeacademy.ir",
    authMetaStatus: "pending",
    userRow: {
      id: "usr-3",
      email: "pending@codeacademy.ir",
      role: "STUDENT",
      instructor_status: "pending",
    },
    instructorRow: {
      id: "inst-3",
      user_id: "usr-3",
      email: "pending@codeacademy.ir",
      status: "pending",
    },
  });
  assert.equal(stillPending.role, "INSTRUCTOR");
  assert.equal(stillPending.instructorStatus, "pending");
});

test("Admin approving instructor simultaneously updates BOTH instructors and users tables in Supabase", async () => {
  const mock = createFullStackMockSupabase();
  mock.store.users.push({
    id: "usr_inst_99",
    name: "دکتر آرش رضایی",
    email: "arash.teacher@example.com",
    password: "supabase_auth_managed",
    role: "STUDENT",
    instructor_status: "pending",
    enrolled_courses: [],
    created_at: new Date().toISOString(),
  });
  mock.store.instructors.push({
    id: "inst_app_99",
    user_id: "usr_inst_99",
    name: "دکتر آرش رضایی",
    email: "arash.teacher@example.com",
    phone: "09121234567",
    specialty: "AI Engineering",
    bio: "10 years ML",
    status: "pending",
    created_at: new Date().toISOString(),
  });

  setSupabaseClientForTests(mock.client);
  resetSupabaseAdminSyncStatusForTests();

  try {
    const storage = createMemoryStorage();
    const adminHeaders = {
      Authorization: `Bearer ${signLocalToken("usr_admin_1")}`,
    };

    // Approve via Admin API WITHOUT passing email/userId in local cache (reads directly from Supabase instructors row!)
    await dispatchLocalApiRequest(
      "/api/admin/instructors/inst_app_99/status",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ status: "approved" }),
      },
      storage
    );

    assert.equal(mock.store.instructors[0].status, "approved");
    assert.equal(mock.store.users[0].role, "INSTRUCTOR");
    assert.equal(mock.store.users[0].instructor_status, "approved");

    // Also test direct helper
    const res = await approveOrUpdateInstructorInSupabase({
      instructorId: "inst_app_99",
      userId: "usr_inst_99",
      email: "arash.teacher@example.com",
      status: "approved",
    });
    assert.equal(res.instructor?.status, "approved");
    assert.equal(res.user?.role, "INSTRUCTOR");
    assert.equal(res.user?.instructor_status, "approved");
  } finally {
    resetSupabaseClientForTests();
    resetSupabaseAdminSyncStatusForTests();
  }
});

test("site_settings persists and reads using numeric id = 1 and jsonb data column (with legacy fallback)", async () => {
  const mock = createFullStackMockSupabase();
  setSupabaseClientForTests(mock.client);
  resetSupabaseAdminSyncStatusForTests();

  try {
    const customSettings = {
      ...DEFAULT_PLATFORM_SETTINGS,
      siteTitle: "CodeAcademy Live Pro",
      heroTitle: "یادگیری زنده و پروژه‌محور",
    };

    const saveRes = await saveSupabaseSiteSettings(customSettings);
    assert.equal(saveRes.ok, true);
    assert.equal(mock.store.site_settings.length, 1);
    assert.equal(mock.store.site_settings[0].id, 1);
    assert.equal(
      (mock.store.site_settings[0].data as { siteTitle?: string })?.siteTitle,
      "CodeAcademy Live Pro"
    );

    const fetchRes = await fetchSupabaseSiteSettings();
    assert.equal(fetchRes.ok, true);
    assert.equal(fetchRes.data?.siteTitle, "CodeAcademy Live Pro");
    assert.equal(fetchRes.data?.heroTitle, "یادگیری زنده و پروژه‌محور");

    // Verify legacy `settings` column extraction also works seamlessly
    const legacyExtracted = extractSiteSettingsPayload({
      id: 1,
      settings: { siteTitle: "Legacy Site" },
    });
    assert.equal(legacyExtracted?.siteTitle, "Legacy Site");
  } finally {
    resetSupabaseClientForTests();
    resetSupabaseAdminSyncStatusForTests();
  }
});

test("learning_paths CRUD syncs cleanly with Supabase and validates live promo codes", async () => {
  const mock = createFullStackMockSupabase();
  setSupabaseClientForTests(mock.client);
  resetSupabaseAdminSyncStatusForTests();

  try {
    // 1. Learning path upsert, fetch, and delete
    await upsertSupabaseLearningPath({
      id: "path_ai_agents",
      title: "مهندسی عامل‌های هوش مصنوعی",
      subtitle: "ساخت ایجنت‌های تولیدی با TypeScript و Python",
      duration: "۳ ماه",
      level: "پیشرفته",
      categorySlug: "ai-ml",
      milestones: [
        {
          id: "ms_agent_1",
          title: "طراحی ابزارها و حافظه ایجنت",
          weeks: "۴ هفته",
          summary: "ساخت Tool Calling و RAG",
          skills: ["LangGraph", "RAG", "TypeScript"],
          prerequisites: ["آشنایی با API"],
          capstone: "دستیار کدنویسی هوشمند",
          recommendedCourses: [],
        },
      ],
    });

    assert.equal(mock.store.learning_paths.length, 1);
    const fetched = await fetchAllSupabaseLearningPaths();
    assert.equal(fetched.ok, true);
    assert.equal(fetched.source, "supabase");
    assert.equal(fetched.data[0].title, "مهندسی عامل‌های هوش مصنوعی");

    await deleteSupabaseLearningPath("path_ai_agents");
    assert.equal(mock.store.learning_paths.length, 0);

    // 2. Promo/Discount code created directly in Supabase validates live in /api/coupons/validate
    mock.store.discount_codes.push({
      id: "cpn_live_50",
      code: "LIVE50",
      type: "PERCENTAGE",
      value: 50,
      max_uses: 100,
      used_count: 0,
      expires_at: null,
      is_active: true,
      created_at: new Date().toISOString(),
    });

    const storage = createMemoryStorage();
    const valRes = await dispatchLocalApiRequest<{
      coupon: { code: string; value: number };
    }>(
      "/api/coupons/validate",
      {
        method: "POST",
        body: JSON.stringify({ code: "LIVE50" }),
      },
      storage
    );
    assert.equal(valRes.coupon.code, "LIVE50");
    assert.equal(valRes.coupon.value, 50);
  } finally {
    resetSupabaseClientForTests();
    resetSupabaseAdminSyncStatusForTests();
  }
});

test("REALTIME_TABLES subscribes to every required public and admin module table", () => {
  const required = [
    "users",
    "instructors",
    "courses",
    "news",
    "learning_paths",
    "discount_codes",
    "promo_codes",
    "course_reviews",
    "orders",
    "site_settings",
    "site_notifications",
  ];
  for (const tbl of required) {
    assert.equal(
      REALTIME_TABLES.includes(tbl as (typeof REALTIME_TABLES)[number]),
      true,
      `Missing table in REALTIME_TABLES: ${tbl}`
    );
  }
});
