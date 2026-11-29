import test from "node:test";
import assert from "node:assert/strict";
import {
  BANNED_ACCOUNT_MESSAGE,
  filterInstructorCourses,
  isCourseApprovedAndPublished,
  isCourseOwnedByInstructor,
  isUserBannedRecord,
  matchesUserIdentity,
  pruneDeletedCourseFromLearningPaths,
} from "./accessControl";
import type { RoadmapTrack } from "../utils/interactiveCoding";

// Minimal in-memory localStorage polyfill for node:test backend API tests
function installMemoryStorage() {
  const store = new Map<string, string>();
  const storage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

test("Strict instructor ownership excludes platform and other instructors' courses", () => {
  const instructor = {
    id: "usr_inst_1",
    email: "teacher@example.com",
    role: "INSTRUCTOR",
    instructorProfileId: "inst_profile_1",
  };

  const courses = [
    {
      id: "c_platform",
      title: "Platform Course",
      instructorId: null,
      instructorEmail: null,
    },
    {
      id: "c_other",
      title: "Other Teacher Course",
      instructorId: "usr_inst_2",
      instructorEmail: "other@example.com",
    },
    {
      id: "c_mine_by_id",
      title: "My Course By ID",
      instructorId: "usr_inst_1",
      instructorEmail: null,
    },
    {
      id: "c_mine_by_profile",
      title: "My Course By Profile ID",
      instructorId: "inst_profile_1",
      instructorEmail: null,
    },
    {
      id: "c_mine_by_email",
      title: "My Course By Email",
      instructorId: null,
      instructorEmail: "  TEACHER@EXAMPLE.COM ",
    },
  ];

  assert.equal(isCourseOwnedByInstructor(courses[0], instructor), false);
  assert.equal(isCourseOwnedByInstructor(courses[1], instructor), false);
  assert.equal(isCourseOwnedByInstructor(courses[2], instructor), true);
  assert.equal(isCourseOwnedByInstructor(courses[3], instructor), true);
  assert.equal(isCourseOwnedByInstructor(courses[4], instructor), true);

  const filtered = filterInstructorCourses(courses, instructor);
  assert.deepEqual(
    filtered.map((c) => c.id),
    ["c_mine_by_id", "c_mine_by_profile", "c_mine_by_email"]
  );
});

test("Public course visibility requires both published and approved status", () => {
  assert.equal(
    isCourseApprovedAndPublished({
      isPublished: true,
      approvalStatus: "approved",
    }),
    true
  );
  assert.equal(
    isCourseApprovedAndPublished({
      isPublished: true,
      approvalStatus: "pending",
    }),
    false
  );
  assert.equal(
    isCourseApprovedAndPublished({
      isPublished: false,
      approvalStatus: "approved",
    }),
    false
  );
  assert.equal(
    isCourseApprovedAndPublished({
      isPublished: true,
      moderationStatus: "rejected",
    }),
    false
  );
});

test("Ban detector handles Supabase & local flags and always protects admins", () => {
  assert.equal(
    isUserBannedRecord({ role: "STUDENT", is_banned: true, is_active: true }),
    true
  );
  assert.equal(
    isUserBannedRecord({ role: "INSTRUCTOR", isBanned: true }),
    true
  );
  assert.equal(
    isUserBannedRecord({ role: "STUDENT", isActive: false }),
    true
  );
  assert.equal(
    isUserBannedRecord({ role: "STUDENT", is_banned: false, is_active: true }),
    false
  );
  // Admin protection
  assert.equal(
    isUserBannedRecord({
      role: "ADMIN",
      email: "admin@example.com",
      is_banned: true,
      is_active: false,
    }),
    false
  );
  assert.equal(
    isUserBannedRecord({
      role: "STUDENT",
      email: "mehrshadruhi87@gmail.com",
      is_banned: true,
    }),
    false
  );

  assert.equal(
    matchesUserIdentity(
      { id: "u1", email: "user@test.com" },
      { id: "u1", email: "other@test.com" }
    ),
    true
  );
  assert.equal(
    matchesUserIdentity(
      { id: "u2", email: "USER@TEST.COM" },
      { id: "u1", email: "user@test.com" }
    ),
    true
  );
  assert.equal(
    matchesUserIdentity(
      { id: "u2", email: "someone@test.com" },
      { id: "u1", email: "user@test.com" }
    ),
    false
  );
});

test("pruneDeletedCourseFromLearningPaths removes deleted slug references cleanly", () => {
  const tracks: RoadmapTrack[] = [
    {
      id: "track-1",
      title: "Fullstack",
      subtitle: "Web",
      duration: "12w",
      level: "مقدماتی",
      categorySlug: "frontend",
      milestones: [
        {
          id: "m1",
          title: "Step 1",
          weeks: "2w",
          summary: "Basics",
          prerequisites: [],
          skills: ["TS"],
          capstone: "App",
          recommendedCourses: [
            { slug: "nextjs-fullstack-architecture", title: "Next.js" },
            { slug: "keep-this-course", title: "Keep" },
          ],
        },
      ],
    },
  ];

  const { tracks: next, changed } = pruneDeletedCourseFromLearningPaths(
    tracks,
    { id: "crs_1", slug: "nextjs-fullstack-architecture" }
  );

  assert.equal(changed, true);
  assert.deepEqual(
    next[0].milestones[0].recommendedCourses.map((c) => c.slug),
    ["keep-this-course"]
  );
});

test("LocalBackend end-to-end: strict ownership, pending approval + queued edits, permanent delete, and ban/unban", async () => {
  const storage = installMemoryStorage();
  const { dispatchLocalApiRequest, syncSupabaseAuthSessionToLocalStore } =
    await import("./localBackend");
  const handleLocalApiRequest = <T,>(url: string, options: RequestInit = {}) =>
    dispatchLocalApiRequest<T>(url, options, storage);

  const adminUser = {
    id: "usr_admin_test",
    name: "مدیر اصلی",
    email: "mehrshadruhi87@gmail.com",
    role: "ADMIN" as const,
    phone: null,
    bio: null,
    isActive: true,
    isBanned: false,
    createdAt: new Date().toISOString(),
  };

  const instructorUser = {
    id: "usr_instructor_test",
    name: "مدرس تست",
    email: "instructor.scope@example.com",
    role: "INSTRUCTOR" as const,
    instructorStatus: "approved" as const,
    phone: null,
    bio: null,
    isActive: true,
    isBanned: false,
    createdAt: new Date().toISOString(),
  };

  const studentUser = {
    id: "usr_student_test",
    name: "دانشجوی تست",
    email: "student.ban@example.com",
    role: "STUDENT" as const,
    phone: null,
    bio: null,
    isActive: true,
    isBanned: false,
    createdAt: new Date().toISOString(),
  };

  // Seed users into local store
  syncSupabaseAuthSessionToLocalStore(studentUser, [], storage);
  syncSupabaseAuthSessionToLocalStore(instructorUser, [], storage);

  // 1. Instructor must see ZERO platform courses in scoped endpoint
  const initialScoped = await handleLocalApiRequest<{
    courses: Array<{ id: string; title: string }>;
  }>("/api/courses?includeUnpublished=true&scope=instructor");
  assert.equal(initialScoped.courses.length, 0);

  // 2. Instructor creates a new course -> MUST be saved as pending & hidden from public catalog
  const categoriesRes = await handleLocalApiRequest<{
    categories: Array<{ id: string }>;
  }>("/api/bootstrap");
  const firstCatId = categoriesRes.categories[0].id;

  const createdRes = await handleLocalApiRequest<{
    course: {
      id: string;
      slug: string;
      title: string;
      isPublished: boolean;
      approvalStatus: string;
    };
    pendingApproval: boolean;
  }>("/api/admin/courses", {
    method: "POST",
    body: JSON.stringify({
      title: "دوره اختصاصی تست مدرس",
      shortDesc: "معرفی کوتاه",
      description: "توضیحات کامل دوره تست مدرس",
      price: 1500000,
      level: "INTERMEDIATE",
      duration: "۱۰ ساعت",
      categoryId: firstCatId,
      isPublished: true, // Instructor attempts to publish directly — backend must force pending!
    }),
  });

  assert.equal(createdRes.pendingApproval, true);
  assert.equal(createdRes.course.isPublished, false);
  assert.equal(createdRes.course.approvalStatus, "pending");

  // Confirm hidden from public catalog
  const publicBeforeApprove = await handleLocalApiRequest<{
    courses: Array<{ id: string }>;
  }>("/api/courses");
  assert.equal(
    publicBeforeApprove.courses.some((c) => c.id === createdRes.course.id),
    false
  );

  // Confirm visible ONLY in instructor's own scoped list
  const scopedAfterCreate = await handleLocalApiRequest<{
    courses: Array<{ id: string }>;
  }>("/api/courses?includeUnpublished=true&scope=instructor");
  assert.deepEqual(
    scopedAfterCreate.courses.map((c) => c.id),
    [createdRes.course.id]
  );

  // Confirm instructor CANNOT edit a platform course (403)
  const platformCourseId = publicBeforeApprove.courses[0].id;
  await assert.rejects(
    () =>
      handleLocalApiRequest(`/api/admin/courses/${platformCourseId}`, {
        method: "PUT",
        body: JSON.stringify({ title: "Hijack Attempt" }),
      }),
    /ویرایش دوره سایر مدرسان یا دوره‌های پلتفرم مجاز نیست/
  );

  // 3. Admin approves instructor's pending course -> appears live in public catalog
  syncSupabaseAuthSessionToLocalStore(adminUser, [], storage);
  const modBefore = await handleLocalApiRequest<{
    submissions: Array<{ id: string; courseId?: string; status: string }>;
  }>("/api/admin/moderation");
  const createSub = modBefore.submissions.find(
    (s) => s.courseId === createdRes.course.id && s.status === "pending"
  );
  assert.ok(createSub, "Expected pending moderation submission for new course");

  await handleLocalApiRequest(`/api/admin/moderation/${createSub.id}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "approved" }),
  });

  const publicAfterApprove = await handleLocalApiRequest<{
    courses: Array<{ id: string; title: string }>;
  }>("/api/courses");
  assert.ok(
    publicAfterApprove.courses.some((c) => c.id === createdRes.course.id),
    "Approved course should appear in public catalog"
  );

  // 4. Instructor edits their ALREADY-PUBLISHED course -> live title stays published while edit queues as pending!
  syncSupabaseAuthSessionToLocalStore(instructorUser, [], storage);
  const editRes = await handleLocalApiRequest<{
    pendingApproval: boolean;
    queuedEditOnPublished: boolean;
  }>(`/api/admin/courses/${createdRes.course.id}`, {
    method: "PUT",
    body: JSON.stringify({
      title: "دوره اختصاصی تست مدرس (نسخه ویرایش‌شده)",
      shortDesc: "معرفی کوتاه جدید",
      description: "توضیحات کامل جدید",
      price: 1800000,
      level: "ADVANCED",
      duration: "۱۵ ساعت",
      categoryId: firstCatId,
    }),
  });
  assert.equal(editRes.pendingApproval, true);
  assert.equal(editRes.queuedEditOnPublished, true);

  // Live catalog still shows the original approved title while edit awaits approval
  const publicDuringPendingEdit = await handleLocalApiRequest<{
    courses: Array<{ id: string; title: string }>;
  }>("/api/courses");
  const liveCourseDuringEdit = publicDuringPendingEdit.courses.find(
    (c) => c.id === createdRes.course.id
  );
  assert.equal(liveCourseDuringEdit?.title, "دوره اختصاصی تست مدرس");

  // Admin approves the pending edit -> updated title publishes live!
  syncSupabaseAuthSessionToLocalStore(adminUser, [], storage);
  const modForEdit = await handleLocalApiRequest<{
    submissions: Array<{ id: string; courseId?: string; status: string }>;
  }>("/api/admin/moderation");
  const editSub = modForEdit.submissions.find(
    (s) => s.courseId === createdRes.course.id && s.status === "pending"
  );
  assert.ok(editSub, "Expected pending edit submission");

  await handleLocalApiRequest(`/api/admin/moderation/${editSub.id}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "approved" }),
  });

  const publicAfterEditApprove = await handleLocalApiRequest<{
    courses: Array<{ id: string; title: string }>;
  }>("/api/courses");
  const liveCourseAfterEdit = publicAfterEditApprove.courses.find(
    (c) => c.id === createdRes.course.id
  );
  assert.equal(
    liveCourseAfterEdit?.title,
    "دوره اختصاصی تست مدرس (نسخه ویرایش‌شده)"
  );

  // 5. Admin permanently deletes the course -> removed from catalog & search
  await handleLocalApiRequest(`/api/admin/courses/${createdRes.course.id}`, {
    method: "DELETE",
  });

  const publicAfterDelete = await handleLocalApiRequest<{
    courses: Array<{ id: string }>;
  }>("/api/courses");
  assert.equal(
    publicAfterDelete.courses.some((c) => c.id === createdRes.course.id),
    false
  );
  const searchAfterDelete = await handleLocalApiRequest<{
    courses: Array<{ id: string }>;
  }>(`/api/courses/search?q=${encodeURIComponent("ویرایش‌شده")}`);
  assert.equal(searchAfterDelete.courses.length, 0);

  // 6. Admin cannot ban an ADMIN account, CAN ban a STUDENT, and banned student is immediately locked out
  await assert.rejects(
    () =>
      handleLocalApiRequest(`/api/admin/users/${adminUser.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isBanned: true, isActive: false }),
      }),
    /مسدودسازی حساب مدیر سیستم مجاز نیست/
  );

  const banRes = await handleLocalApiRequest<{
    user: { id: string; isBanned: boolean; isActive: boolean };
  }>(`/api/admin/users/${studentUser.id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isBanned: true, isActive: false }),
  });
  assert.equal(banRes.user.isBanned, true);
  assert.equal(banRes.user.isActive, false);

  // Banned student is blocked from authenticated actions
  syncSupabaseAuthSessionToLocalStore(studentUser, [], storage);
  await assert.rejects(
    () => handleLocalApiRequest("/api/student/dashboard"),
    new RegExp(BANNED_ACCOUNT_MESSAGE)
  );

  // Admin unbans student -> access immediately restored
  syncSupabaseAuthSessionToLocalStore(adminUser, [], storage);
  const unbanRes = await handleLocalApiRequest<{
    user: { id: string; isBanned: boolean; isActive: boolean };
  }>(`/api/admin/users/${studentUser.id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isBanned: false, isActive: true }),
  });
  assert.equal(unbanRes.user.isBanned, false);
  assert.equal(unbanRes.user.isActive, true);

  syncSupabaseAuthSessionToLocalStore(studentUser, [], storage);
  const restoredDashboard = await handleLocalApiRequest<{
    user: { id: string };
  }>("/api/student/dashboard");
  assert.equal(restoredDashboard.user.id, studentUser.id);
});
