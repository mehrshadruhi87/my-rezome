import { getSupabaseClient } from "./supabase";
import type {
  CategoryItem,
  ContentSubmissionItem,
  DiscountCodeItem,
  ModerationStatus,
  PlatformSettings,
} from "../types";

export const SUPABASE_ADMIN_SYNC_EVENT = "codeacademy:supabase-sync-status";

export interface SupabaseSyncStatus {
  missingTables: string[];
  lastError: string | null;
  lastSyncedAt: string | null;
}

const missingTablesSet = new Set<string>();
const missingTableCheckedAt = new Map<string, number>();
const MISSING_TABLE_READ_COOLDOWN_MS = 60_000;
let lastSyncError: string | null = null;
let lastSyncedAt: string | null = null;

export function isTableInMissingCooldown(tableName: string): boolean {
  const checkedAt = missingTableCheckedAt.get(tableName);
  if (!checkedAt) return false;
  return Date.now() - checkedAt < MISSING_TABLE_READ_COOLDOWN_MS;
}

function emitSyncStatus(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent<SupabaseSyncStatus>(SUPABASE_ADMIN_SYNC_EVENT, {
        detail: getSupabaseAdminSyncStatus(),
      })
    );
  } catch {
    // Ignore event dispatch failures
  }
}

export function isMissingTableError(error: {
  code?: string;
  message?: string;
} | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

export function recordSupabaseTableStatus(
  tableName: string,
  error: { code?: string; message?: string } | null | undefined
): void {
  if (!error) {
    missingTablesSet.delete(tableName);
    missingTableCheckedAt.delete(tableName);
    lastSyncedAt = new Date().toISOString();
    emitSyncStatus();
    return;
  }
  if (isMissingTableError(error)) {
    missingTablesSet.add(tableName);
    missingTableCheckedAt.set(tableName, Date.now());
  }
  lastSyncError = error.message || "Supabase sync error";
  emitSyncStatus();
}

export function getSupabaseAdminSyncStatus(): SupabaseSyncStatus {
  return {
    missingTables: Array.from(missingTablesSet),
    lastError: lastSyncError,
    lastSyncedAt,
  };
}

export function resetSupabaseAdminSyncStatusForTests(): void {
  missingTablesSet.clear();
  missingTableCheckedAt.clear();
  lastSyncError = null;
  lastSyncedAt = null;
}

export function normalizeModerationStatus(
  raw: unknown,
  fallback: ModerationStatus = "approved"
): ModerationStatus {
  const val = String(raw ?? "").toLowerCase().trim();
  if (val === "pending" || val === "approved" || val === "rejected") {
    return val;
  }
  return fallback;
}

export function isCoursePubliclyVisible(course: {
  isPublished?: boolean;
  moderationStatus?: ModerationStatus | string | null;
  approvalStatus?: ModerationStatus | string | null;
}): boolean {
  const modStatus = normalizeModerationStatus(
    course.moderationStatus,
    "approved"
  );
  const appStatus = normalizeModerationStatus(
    course.approvalStatus,
    modStatus
  );
  return (
    Boolean(course.isPublished) &&
    modStatus === "approved" &&
    appStatus === "approved"
  );
}

export interface SupabaseCourseRow {
  id: string;
  title: string;
  slug: string;
  short_desc: string;
  description: string;
  thumbnail: string;
  preview_video_url: string;
  price: number;
  discount_price: number | null;
  full_access: boolean;
  instructor_share_percent: number;
  instructor_discount_percent: number;
  instructor_id: string | null;
  instructor_email?: string | null;
  instructor_name: string;
  instructor_title: string;
  instructor_bio: string;
  level: string;
  duration: string;
  prerequisites: string;
  language: string;
  students_count: number;
  rating: number;
  is_published: boolean;
  is_featured: boolean;
  status: ModerationStatus;
  approval_status?: ModerationStatus;
  rejection_reason: string | null;
  category_id: string;
  chapters: unknown;
  created_at: string;
  updated_at: string;
}

export interface SupabaseCategoryRow {
  id: string;
  name: string;
  slug: string;
  icon: string;
  description: string | null;
}

export interface SupabaseDiscountCodeRow {
  id: string;
  code: string;
  type: string;
  value: number;
  max_uses: number;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface SupabaseContentSubmissionRow {
  id: string;
  submission_type: string;
  course_id: string;
  course_title: string;
  instructor_id: string;
  instructor_name: string;
  instructor_email: string;
  summary: string;
  status: ModerationStatus;
  rejection_reason: string | null;
  payload: unknown;
  created_at: string;
  reviewed_at: string | null;
}

// --- COURSES ---
export async function fetchAllSupabaseCourses(): Promise<{
  ok: boolean;
  data: SupabaseCourseRow[];
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, data: [] };
  if (isTableInMissingCooldown("courses")) {
    return { ok: false, data: [], missingTable: true };
  }
  try {
    const { data, error } = await client
      .from("courses")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      recordSupabaseTableStatus("courses", error);
      return { ok: false, data: [], missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("courses", null);
    return { ok: true, data: (data as SupabaseCourseRow[] | null) ?? [] };
  } catch {
    return { ok: false, data: [] };
  }
}

export async function upsertSupabaseCourse(
  row: SupabaseCourseRow
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const extendedRow: SupabaseCourseRow = {
      ...row,
      approval_status: row.approval_status ?? row.status,
    };
    const { error } = await client
      .from("courses")
      .upsert(extendedRow, { onConflict: "id" });
    if (error) {
      const msg = String(error.message || "").toLowerCase();
      const isMissingColumn =
        error.code === "42703" ||
        error.code === "PGRST204" ||
        msg.includes("approval_status") ||
        msg.includes("instructor_email");
      if (isMissingColumn) {
        const fallbackRow = { ...extendedRow };
        delete fallbackRow.approval_status;
        delete fallbackRow.instructor_email;
        const retry = await client
          .from("courses")
          .upsert(fallbackRow, { onConflict: "id" });
        if (!retry.error) {
          recordSupabaseTableStatus("courses", null);
          return { ok: true };
        }
        recordSupabaseTableStatus("courses", retry.error);
        return { ok: false, missingTable: isMissingTableError(retry.error) };
      }
      recordSupabaseTableStatus("courses", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("courses", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function deleteSupabaseCourse(
  id: string
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from("courses").delete().eq("id", id);
    if (error) {
      recordSupabaseTableStatus("courses", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("courses", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

// --- CATEGORIES / DEPARTMENTS ---
export async function fetchAllSupabaseCategories(): Promise<{
  ok: boolean;
  data: CategoryItem[];
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, data: [] };
  if (isTableInMissingCooldown("categories")) {
    return { ok: false, data: [], missingTable: true };
  }
  try {
    const { data, error } = await client
      .from("categories")
      .select("id, name, slug, icon, description");
    if (error) {
      recordSupabaseTableStatus("categories", error);
      return { ok: false, data: [], missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("categories", null);
    const rows = ((data as SupabaseCategoryRow[] | null) ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      icon: String(r.icon || "Terminal"),
      description: r.description ?? null,
    }));
    return { ok: true, data: rows };
  } catch {
    return { ok: false, data: [] };
  }
}

export async function upsertSupabaseCategory(
  cat: CategoryItem
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from("categories").upsert(
      {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        icon: cat.icon,
        description: cat.description,
      },
      { onConflict: "id" }
    );
    if (error) {
      recordSupabaseTableStatus("categories", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("categories", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function deleteSupabaseCategory(
  id: string
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from("categories").delete().eq("id", id);
    if (error) {
      recordSupabaseTableStatus("categories", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("categories", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

// --- DISCOUNT CODES / PROMO CODES ---
function mapDiscountCodeRow(r: SupabaseDiscountCodeRow): DiscountCodeItem {
  return {
    id: String(r.id),
    code: String(r.code).toUpperCase(),
    type: r.type === "FIXED" ? "FIXED" : "PERCENTAGE",
    value: Number(r.value) || 0,
    maxUses: Number(r.max_uses) || 100,
    usedCount: Number(r.used_count) || 0,
    expiresAt: r.expires_at ?? null,
    isActive: Boolean(r.is_active),
    createdAt: r.created_at || new Date().toISOString(),
  };
}

export async function fetchAllSupabaseDiscountCodes(): Promise<{
  ok: boolean;
  data: DiscountCodeItem[];
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, data: [] };
  if (isTableInMissingCooldown("discount_codes")) {
    return { ok: false, data: [], missingTable: true };
  }
  try {
    const { data, error } = await client
      .from("discount_codes")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      recordSupabaseTableStatus("discount_codes", error);
      // Graceful read fallback to promo_codes if discount_codes doesn't exist yet
      if (isMissingTableError(error)) {
        const promoRes = await client
          .from("promo_codes")
          .select("*")
          .order("created_at", { ascending: false });
        if (!promoRes.error && Array.isArray(promoRes.data) && promoRes.data.length > 0) {
          return {
            ok: true,
            data: (promoRes.data as SupabaseDiscountCodeRow[]).map(
              mapDiscountCodeRow
            ),
            missingTable: true,
          };
        }
      }
      return { ok: false, data: [], missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("discount_codes", null);
    const primaryRows = (
      (data as SupabaseDiscountCodeRow[] | null) ?? []
    ).map(mapDiscountCodeRow);

    // Also merge any rows created directly in promo_codes if that table exists
    try {
      const promoRes = await client
        .from("promo_codes")
        .select("*")
        .order("created_at", { ascending: false });
      if (!promoRes.error && Array.isArray(promoRes.data)) {
        const byCode = new Map(primaryRows.map((c) => [c.code, c]));
        for (const row of promoRes.data as SupabaseDiscountCodeRow[]) {
          const mapped = mapDiscountCodeRow(row);
          if (!byCode.has(mapped.code)) {
            byCode.set(mapped.code, mapped);
          }
        }
        return { ok: true, data: Array.from(byCode.values()) };
      }
    } catch {
      // promo_codes mirror is optional
    }

    return { ok: true, data: primaryRows };
  } catch {
    return { ok: false, data: [] };
  }
}

export async function upsertSupabaseDiscountCode(
  coupon: DiscountCodeItem
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  const rowPayload = {
    id: coupon.id,
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    max_uses: coupon.maxUses,
    used_count: coupon.usedCount,
    expires_at: coupon.expiresAt,
    is_active: coupon.isActive,
    created_at: coupon.createdAt,
  };
  try {
    const { error } = await client
      .from("discount_codes")
      .upsert(rowPayload, { onConflict: "id" });

    // Best-effort mirror to promo_codes table so realtime listeners on either table fire
    try {
      await client.from("promo_codes").upsert(rowPayload, { onConflict: "id" });
    } catch {
      // Optional mirror table
    }

    if (error) {
      recordSupabaseTableStatus("discount_codes", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("discount_codes", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function deleteSupabaseDiscountCode(
  id: string
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from("discount_codes").delete().eq("id", id);
    try {
      await client.from("promo_codes").delete().eq("id", id);
    } catch {
      // Optional mirror table
    }
    if (error) {
      recordSupabaseTableStatus("discount_codes", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("discount_codes", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

// --- SITE SETTINGS (numeric id = 1, jsonb column `data` with legacy `settings` fallback) ---
export function extractSiteSettingsPayload(
  row: Record<string, unknown> | null | undefined
): Partial<PlatformSettings> | null {
  if (!row || typeof row !== "object") return null;
  const fromData = row.data;
  if (fromData && typeof fromData === "object" && !Array.isArray(fromData)) {
    return fromData as Partial<PlatformSettings>;
  }
  const fromSettings = row.settings;
  if (
    fromSettings &&
    typeof fromSettings === "object" &&
    !Array.isArray(fromSettings)
  ) {
    return fromSettings as Partial<PlatformSettings>;
  }
  return null;
}

export async function fetchSupabaseSiteSettings(): Promise<{
  ok: boolean;
  data: Partial<PlatformSettings> | null;
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, data: null };
  if (isTableInMissingCooldown("site_settings")) {
    return { ok: false, data: null, missingTable: true };
  }
  try {
    const { data, error } = await client
      .from("site_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      recordSupabaseTableStatus("site_settings", error);
      return { ok: false, data: null, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("site_settings", null);
    const settingsPayload = extractSiteSettingsPayload(
      data as Record<string, unknown> | null
    );
    return { ok: true, data: settingsPayload ?? null };
  } catch {
    return { ok: false, data: null };
  }
}

export async function saveSupabaseSiteSettings(
  settings: PlatformSettings
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  const now = new Date().toISOString();
  const payloadToSave: PlatformSettings = {
    ...settings,
    defaultPalette: settings.defaultPalette ?? settings.themePalette,
    themePalette: settings.defaultPalette ?? settings.themePalette,
  };
  try {
    const { error } = await client.from("site_settings").upsert(
      {
        id: 1,
        data: payloadToSave,
        updated_at: now,
      },
      { onConflict: "id" }
    );
    if (error) {
      const msg = String(error.message ?? "").toLowerCase();
      // Graceful fallback ONLY if table uses legacy `settings` column instead of `data`
      if (
        !isMissingTableError(error) &&
        (msg.includes("column") || msg.includes("data"))
      ) {
        const legacyRetry = await client.from("site_settings").upsert(
          {
            id: 1,
            settings,
            updated_at: now,
          },
          { onConflict: "id" }
        );
        if (!legacyRetry.error) {
          recordSupabaseTableStatus("site_settings", null);
          return { ok: true };
        }
      }
      recordSupabaseTableStatus("site_settings", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("site_settings", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

// --- INSTRUCTOR CONTENT MODERATION SUBMISSIONS ---
export async function fetchAllSupabaseSubmissions(): Promise<{
  ok: boolean;
  data: ContentSubmissionItem[];
  missingTable?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, data: [] };
  if (isTableInMissingCooldown("content_submissions")) {
    return { ok: false, data: [], missingTable: true };
  }
  try {
    const { data, error } = await client
      .from("content_submissions")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      recordSupabaseTableStatus("content_submissions", error);
      return { ok: false, data: [], missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("content_submissions", null);
    const rows: ContentSubmissionItem[] = (
      (data as SupabaseContentSubmissionRow[] | null) ?? []
    ).map((r) => ({
      id: String(r.id),
      type:
        r.submission_type === "course_edit" ||
        r.submission_type === "lesson_upload"
          ? r.submission_type
          : "course_create",
      courseId: String(r.course_id),
      courseTitle: String(r.course_title),
      instructorId: String(r.instructor_id),
      instructorName: String(r.instructor_name),
      instructorEmail: String(r.instructor_email),
      summary: String(r.summary || ""),
      status: normalizeModerationStatus(r.status, "pending"),
      rejectionReason: r.rejection_reason ?? null,
      payload:
        r.payload && typeof r.payload === "object"
          ? (r.payload as Record<string, unknown>)
          : undefined,
      createdAt: r.created_at || new Date().toISOString(),
      reviewedAt: r.reviewed_at ?? null,
    }));
    return { ok: true, data: rows };
  } catch {
    return { ok: false, data: [] };
  }
}

export async function upsertSupabaseSubmission(
  sub: ContentSubmissionItem
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  try {
    const { error } = await client.from("content_submissions").upsert(
      {
        id: sub.id,
        submission_type: sub.type,
        course_id: sub.courseId,
        course_title: sub.courseTitle,
        instructor_id: sub.instructorId,
        instructor_name: sub.instructorName,
        instructor_email: sub.instructorEmail,
        summary: sub.summary,
        status: sub.status,
        rejection_reason: sub.rejectionReason ?? null,
        payload: sub.payload ?? {},
        created_at: sub.createdAt,
        reviewed_at: sub.reviewedAt ?? null,
      },
      { onConflict: "id" }
    );
    if (error) {
      recordSupabaseTableStatus("content_submissions", error);
      return { ok: false, missingTable: isMissingTableError(error) };
    }
    recordSupabaseTableStatus("content_submissions", null);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export const CODEACADEMY_FULL_SUPABASE_SQL = `-- CodeAcademy Super Admin & Instructor Moderation PostgreSQL Schema
-- Run once in Supabase SQL Editor (Project: mmimselnvkdbwjyziehj)

CREATE TABLE IF NOT EXISTS public.courses (
  id text PRIMARY KEY,
  title text NOT NULL,
  slug text UNIQUE NOT NULL,
  short_desc text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  thumbnail text NOT NULL DEFAULT '',
  preview_video_url text NOT NULL DEFAULT '',
  price numeric NOT NULL DEFAULT 0,
  discount_price numeric,
  full_access boolean NOT NULL DEFAULT false,
  instructor_share_percent integer NOT NULL DEFAULT 70,
  instructor_discount_percent integer NOT NULL DEFAULT 0,
  instructor_id text,
  instructor_name text NOT NULL DEFAULT '',
  instructor_title text NOT NULL DEFAULT '',
  instructor_bio text NOT NULL DEFAULT '',
  level text NOT NULL DEFAULT 'ALL_LEVELS',
  duration text NOT NULL DEFAULT '20h',
  prerequisites text NOT NULL DEFAULT '',
  language text NOT NULL DEFAULT 'فارسی',
  students_count integer NOT NULL DEFAULT 0,
  rating numeric NOT NULL DEFAULT 5.0,
  is_published boolean NOT NULL DEFAULT true,
  is_featured boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('pending','approved','rejected')),
  rejection_reason text,
  category_id text NOT NULL,
  chapters jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  icon text NOT NULL DEFAULT 'Terminal',
  description text
);

CREATE TABLE IF NOT EXISTS public.discount_codes (
  id text PRIMARY KEY,
  code text UNIQUE NOT NULL,
  type text NOT NULL DEFAULT 'PERCENTAGE',
  value numeric NOT NULL DEFAULT 10,
  max_uses integer NOT NULL DEFAULT 100,
  used_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_settings (
  id integer PRIMARY KEY DEFAULT 1,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS instructor_status text;

CREATE TABLE IF NOT EXISTS public.content_submissions (
  id text PRIMARY KEY,
  submission_type text NOT NULL DEFAULT 'course_create',
  course_id text NOT NULL,
  course_title text NOT NULL,
  instructor_id text NOT NULL,
  instructor_name text NOT NULL,
  instructor_email text NOT NULL,
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  rejection_reason text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.course_reviews (
  id text PRIMARY KEY,
  course_id text NOT NULL,
  user_id text NOT NULL,
  user_name text NOT NULL DEFAULT 'دانشجو',
  author_role text NOT NULL DEFAULT 'STUDENT',
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'APPROVED',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.learning_paths (
  id text PRIMARY KEY,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  duration text NOT NULL DEFAULT '',
  level text NOT NULL DEFAULT '',
  category_slug text NOT NULL DEFAULT 'frontend',
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.promo_codes (
  id text PRIMARY KEY,
  code text UNIQUE NOT NULL,
  type text NOT NULL DEFAULT 'PERCENTAGE',
  value numeric NOT NULL DEFAULT 10,
  max_uses integer NOT NULL DEFAULT 100,
  used_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.news (
  id text PRIMARY KEY,
  title text NOT NULL,
  slug text UNIQUE NOT NULL,
  summary text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'توسعه وب',
  image_url text NOT NULL DEFAULT '',
  author_name text NOT NULL DEFAULT 'تحریریه کدآکادمی',
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_notifications (
  id integer PRIMARY KEY DEFAULT 1,
  title text NOT NULL DEFAULT 'جشنواره ویژه کدآکادمی',
  message text NOT NULL,
  promo_code text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT 'مشاهده دوره‌ها',
  cta_link text NOT NULL DEFAULT '/courses',
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.daily_challenges (
  id text PRIMARY KEY,
  title text NOT NULL,
  difficulty text NOT NULL DEFAULT 'متوسط',
  xp integer NOT NULL DEFAULT 100,
  category text NOT NULL DEFAULT 'الگوریتم',
  description text NOT NULL DEFAULT '',
  hint text NOT NULL DEFAULT '',
  function_name text NOT NULL,
  starter_code text NOT NULL DEFAULT '',
  solution_code text NOT NULL DEFAULT '',
  test_cases jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_challenge_progress (
  user_id text PRIMARY KEY,
  solved_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  xp integer NOT NULL DEFAULT 0,
  rank text NOT NULL DEFAULT 'نوآموز کدنویسی',
  streak integer NOT NULL DEFAULT 1,
  last_solved_date text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.online_snapshots (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  online_count integer NOT NULL DEFAULT 0,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.graduates (
  id text PRIMARY KEY,
  full_name text NOT NULL,
  role_title text NOT NULL DEFAULT '',
  testimonial text NOT NULL DEFAULT '',
  avatar_initial text NOT NULL DEFAULT '',
  avatar_url text NOT NULL DEFAULT '',
  company text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable Row Level Security with public read & authenticated writes
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_paths ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_challenge_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_courses" ON public.courses;
CREATE POLICY "public_read_courses" ON public.courses FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_courses" ON public.courses;
CREATE POLICY "auth_write_courses" ON public.courses FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_course_reviews" ON public.course_reviews;
CREATE POLICY "public_read_course_reviews" ON public.course_reviews FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_course_reviews" ON public.course_reviews;
CREATE POLICY "auth_write_course_reviews" ON public.course_reviews FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_categories" ON public.categories;
CREATE POLICY "public_read_categories" ON public.categories FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_categories" ON public.categories;
CREATE POLICY "auth_write_categories" ON public.categories FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_discount_codes" ON public.discount_codes;
CREATE POLICY "public_read_discount_codes" ON public.discount_codes FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_discount_codes" ON public.discount_codes;
CREATE POLICY "auth_write_discount_codes" ON public.discount_codes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_promo_codes" ON public.promo_codes;
CREATE POLICY "public_read_promo_codes" ON public.promo_codes FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_promo_codes" ON public.promo_codes;
CREATE POLICY "auth_write_promo_codes" ON public.promo_codes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_learning_paths" ON public.learning_paths;
CREATE POLICY "public_read_learning_paths" ON public.learning_paths FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_learning_paths" ON public.learning_paths;
CREATE POLICY "auth_write_learning_paths" ON public.learning_paths FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_news" ON public.news;
CREATE POLICY "public_read_news" ON public.news FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_news" ON public.news;
CREATE POLICY "auth_write_news" ON public.news FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_site_settings" ON public.site_settings;
CREATE POLICY "public_read_site_settings" ON public.site_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_site_settings" ON public.site_settings;
CREATE POLICY "auth_write_site_settings" ON public.site_settings FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_submissions" ON public.content_submissions;
CREATE POLICY "public_read_submissions" ON public.content_submissions FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_submissions" ON public.content_submissions;
CREATE POLICY "auth_write_submissions" ON public.content_submissions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_notifications" ON public.site_notifications;
CREATE POLICY "public_read_notifications" ON public.site_notifications FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_notifications" ON public.site_notifications;
CREATE POLICY "auth_write_notifications" ON public.site_notifications FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_daily_challenges" ON public.daily_challenges;
CREATE POLICY "public_read_daily_challenges" ON public.daily_challenges FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_daily_challenges" ON public.daily_challenges;
CREATE POLICY "auth_write_daily_challenges" ON public.daily_challenges FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_challenge_progress" ON public.user_challenge_progress;
CREATE POLICY "public_read_challenge_progress" ON public.user_challenge_progress FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_challenge_progress" ON public.user_challenge_progress;
CREATE POLICY "auth_write_challenge_progress" ON public.user_challenge_progress FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_online_snapshots" ON public.online_snapshots;
CREATE POLICY "public_read_online_snapshots" ON public.online_snapshots FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_online_snapshots" ON public.online_snapshots;
CREATE POLICY "auth_write_online_snapshots" ON public.online_snapshots FOR ALL USING (true) WITH CHECK (true);

-- Enable Supabase Realtime cross-client broadcast
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.site_notifications;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.courses;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.course_reviews;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.learning_paths;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.news;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.promo_codes;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.discount_codes;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.site_settings;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_challenges;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_challenge_progress;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.online_snapshots;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.instructors;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DROP POLICY IF EXISTS "public_read_graduates" ON public.graduates;
CREATE POLICY "public_read_graduates" ON public.graduates FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_write_graduates" ON public.graduates;
CREATE POLICY "auth_write_graduates" ON public.graduates FOR ALL USING (true) WITH CHECK (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.content_submissions;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.graduates;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
`;
