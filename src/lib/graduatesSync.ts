import type { GraduateItem } from "../types";
import { supabase } from "./supabase";
import { dispatchRealtimeUpdate } from "./realtimeSync";
import {
  isMissingTableError,
  isTableInMissingCooldown,
  recordSupabaseTableStatus,
} from "./supabaseAdminSync";

export const GRADUATES_STORAGE_KEY = "codeacademy_graduates_v1";

interface SupabaseGraduateRow {
  id: string;
  full_name: string;
  role_title: string;
  testimonial: string;
  avatar_initial?: string | null;
  avatar_url?: string | null;
  company?: string | null;
  is_published?: boolean | null;
  sort_order?: number | null;
  created_at?: string | null;
}

export function normalizeGraduateRow(
  row: Partial<SupabaseGraduateRow> & { id?: string }
): GraduateItem {
  const fullName = String(row.full_name ?? "").trim() || "فارغ‌التحصیل کدآکادمی";
  const initialRaw = String(row.avatar_initial ?? "").trim();
  const avatarInitial =
    initialRaw.length > 0 ? initialRaw.slice(0, 2) : fullName.slice(0, 1);

  return {
    id: String(row.id || `grad-${Date.now()}`),
    fullName,
    roleTitle: String(row.role_title ?? "").trim() || "مهندس نرم‌افزار",
    testimonial: String(row.testimonial ?? "").trim(),
    avatarInitial,
    avatarUrl: String(row.avatar_url ?? "").trim(),
    company: String(row.company ?? "").trim(),
    isPublished: row.is_published !== false,
    sortOrder: Number.isFinite(Number(row.sort_order))
      ? Number(row.sort_order)
      : 0,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function sortGraduates(items: GraduateItem[]): GraduateItem[] {
  return [...items].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function getPublishedGraduates(items: GraduateItem[]): GraduateItem[] {
  return sortGraduates(items.filter((g) => g.isPublished));
}

export function loadLocalGraduates(
  storage?: Pick<Storage, "getItem">
): GraduateItem[] {
  try {
    const target =
      storage ??
      (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return [];
    const raw = target.getItem(GRADUATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sortGraduates(
      parsed.map((item) => {
        const obj = item as Partial<GraduateItem>;
        const fullName = String(obj.fullName ?? "").trim() || "فارغ‌التحصیل";
        return {
          id: String(obj.id || `grad-${Date.now()}`),
          fullName,
          roleTitle: String(obj.roleTitle ?? "").trim() || "مهندس نرم‌افزار",
          testimonial: String(obj.testimonial ?? "").trim(),
          avatarInitial:
            String(obj.avatarInitial ?? "").trim().slice(0, 2) ||
            fullName.slice(0, 1),
          avatarUrl: String(obj.avatarUrl ?? "").trim(),
          company: String(obj.company ?? "").trim(),
          isPublished: obj.isPublished !== false,
          sortOrder: Number.isFinite(Number(obj.sortOrder))
            ? Number(obj.sortOrder)
            : 0,
          createdAt: obj.createdAt || new Date().toISOString(),
        };
      })
    );
  } catch {
    return [];
  }
}

export function saveLocalGraduates(
  items: GraduateItem[],
  storage?: Pick<Storage, "setItem">
): void {
  try {
    const target =
      storage ??
      (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return;
    target.setItem(GRADUATES_STORAGE_KEY, JSON.stringify(sortGraduates(items)));
  } catch {
    // Ignore storage failures
  }
}

export async function fetchAllGraduates(): Promise<{
  ok: boolean;
  data: GraduateItem[];
  source: "supabase" | "local";
}> {
  const local = loadLocalGraduates();
  if (isTableInMissingCooldown("graduates")) {
    return { ok: false, data: local, source: "local" };
  }
  try {
    const { data, error } = await supabase
      .from("graduates")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      recordSupabaseTableStatus("graduates", error);
      return { ok: false, data: local, source: "local" };
    }

    recordSupabaseTableStatus("graduates", null);
    const normalized = sortGraduates(
      ((data as SupabaseGraduateRow[] | null) ?? []).map(normalizeGraduateRow)
    );
    saveLocalGraduates(normalized);
    return { ok: true, data: normalized, source: "supabase" };
  } catch {
    return { ok: false, data: local, source: "local" };
  }
}

export async function upsertGraduate(
  graduate: GraduateItem
): Promise<{ ok: boolean; data: GraduateItem; syncedToSupabase: boolean }> {
  const clean: GraduateItem = {
    ...graduate,
    id: graduate.id || `grad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fullName: graduate.fullName.trim(),
    roleTitle: graduate.roleTitle.trim(),
    testimonial: graduate.testimonial.trim(),
    avatarInitial:
      graduate.avatarInitial.trim().slice(0, 2) ||
      graduate.fullName.trim().slice(0, 1) ||
      "ک",
    avatarUrl: (graduate.avatarUrl ?? "").trim(),
    company: (graduate.company ?? "").trim(),
    isPublished: graduate.isPublished !== false,
    sortOrder: Number.isFinite(Number(graduate.sortOrder))
      ? Number(graduate.sortOrder)
      : 0,
    createdAt: graduate.createdAt || new Date().toISOString(),
  };

  // Update local cache immediately for instant UI responsiveness
  const existing = loadLocalGraduates();
  const idx = existing.findIndex((g) => g.id === clean.id);
  const nextLocal =
    idx >= 0
      ? existing.map((g, i) => (i === idx ? clean : g))
      : [...existing, clean];
  saveLocalGraduates(nextLocal);

  let syncedToSupabase = false;
  try {
    const { error } = await supabase.from("graduates").upsert(
      {
        id: clean.id,
        full_name: clean.fullName,
        role_title: clean.roleTitle,
        testimonial: clean.testimonial,
        avatar_initial: clean.avatarInitial,
        avatar_url: clean.avatarUrl || "",
        company: clean.company || "",
        is_published: clean.isPublished,
        sort_order: clean.sortOrder,
        created_at: clean.createdAt,
      },
      { onConflict: "id" }
    );
    if (error) {
      recordSupabaseTableStatus("graduates", error);
      if (!isMissingTableError(error)) {
        // Still keep local copy and broadcast so UI updates cleanly
      }
    } else {
      recordSupabaseTableStatus("graduates", null);
      syncedToSupabase = true;
    }
  } catch {
    // Local fallback already saved
  }

  dispatchRealtimeUpdate("graduates", idx >= 0 ? "UPDATE" : "INSERT", {
    newRecord: clean as unknown as Record<string, unknown>,
  });

  return { ok: true, data: clean, syncedToSupabase };
}

export async function deleteGraduate(
  id: string
): Promise<{ ok: boolean; syncedToSupabase: boolean }> {
  const existing = loadLocalGraduates();
  const nextLocal = existing.filter((g) => g.id !== id);
  saveLocalGraduates(nextLocal);

  let syncedToSupabase = false;
  try {
    const { error } = await supabase.from("graduates").delete().eq("id", id);
    if (error) {
      recordSupabaseTableStatus("graduates", error);
    } else {
      recordSupabaseTableStatus("graduates", null);
      syncedToSupabase = true;
    }
  } catch {
    // Local fallback already removed
  }

  dispatchRealtimeUpdate("graduates", "DELETE", {
    oldRecord: { id },
  });

  return { ok: true, syncedToSupabase };
}
