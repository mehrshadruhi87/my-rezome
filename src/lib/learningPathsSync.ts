import { getSupabaseClient } from "./supabase";
import {
  INTERACTIVE_ROADMAPS,
  type RoadmapMilestone,
  type RoadmapTrack,
} from "../utils/interactiveCoding";
import { dispatchRealtimeUpdate } from "./realtimeSync";
import {
  isMissingTableError,
  recordSupabaseTableStatus,
} from "./supabaseAdminSync";
import { pruneDeletedCourseFromLearningPaths } from "./accessControl";

export interface SupabaseLearningPathRow {
  id: string;
  title: string;
  subtitle?: string | null;
  duration?: string | null;
  level?: string | null;
  category_slug?: string | null;
  milestones?: unknown;
  updated_at?: string | null;
}

const LOCAL_LEARNING_PATHS_KEY = "codeacademy_learning_paths_v1";

function normalizeMilestones(raw: unknown): RoadmapMilestone[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  return list
    .map((entry, idx): RoadmapMilestone | null => {
      if (!entry || typeof entry !== "object") return null;
      const obj = entry as Record<string, unknown>;
      const title = String(obj.title ?? "").trim();
      if (!title) return null;
      const skills = Array.isArray(obj.skills)
        ? obj.skills.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const prerequisites = Array.isArray(obj.prerequisites)
        ? obj.prerequisites.map((p) => String(p).trim()).filter(Boolean)
        : [];
      const recommendedCourses = Array.isArray(obj.recommendedCourses)
        ? obj.recommendedCourses
            .map((rc) => {
              if (!rc || typeof rc !== "object") return null;
              const rObj = rc as Record<string, unknown>;
              const slug = String(rObj.slug ?? "").trim();
              const rTitle = String(rObj.title ?? "").trim();
              return slug && rTitle ? { slug, title: rTitle } : null;
            })
            .filter((x): x is { slug: string; title: string } => Boolean(x))
        : [];

      return {
        id: String(obj.id || `ms_${idx + 1}`),
        title,
        weeks: String(obj.weeks || "۴ هفته"),
        summary: String(obj.summary || ""),
        skills,
        prerequisites:
          prerequisites.length > 0 ? prerequisites : ["آشنایی پایه با برنامه‌نویسی"],
        capstone: String(obj.capstone || "پروژه عملی استاندارد صنعتی"),
        recommendedCourses,
      };
    })
    .filter((item): item is RoadmapMilestone => Boolean(item));
}

export function normalizeLearningPathRow(
  row: SupabaseLearningPathRow & { steps?: unknown; categorySlug?: string | null }
): RoadmapTrack | null {
  if (!row || !row.id || !row.title) return null;
  const milestones = normalizeMilestones(row.milestones ?? row.steps);
  const defaultMatch = INTERACTIVE_ROADMAPS.find((r) => r.id === row.id);
  const resolvedMilestones =
    milestones.length > 0
      ? milestones
      : defaultMatch?.milestones ?? [
          {
            id: `${row.id}_step_1`,
            title: "شروع مسیر و مبانی",
            weeks: "۴ هفته",
            summary: row.subtitle || "آشنایی با مفاهیم کلیدی و ابزارهای تخصصی این مسیر.",
            skills: ["Fundamentals"],
            prerequisites: ["آشنایی پایه با کامپیوتر"],
            capstone: "پروژه عملی پایانی",
            recommendedCourses: [],
          },
        ];

  return {
    id: String(row.id),
    title: String(row.title).trim(),
    subtitle: String(row.subtitle ?? defaultMatch?.subtitle ?? "").trim(),
    duration: String(row.duration ?? defaultMatch?.duration ?? "۴ ماه").trim(),
    level: String(row.level ?? defaultMatch?.level ?? "مقدماتی تا پیشرفته").trim(),
    categorySlug: String(
      row.category_slug ?? row.categorySlug ?? defaultMatch?.categorySlug ?? "frontend"
    ).trim(),
    milestones: resolvedMilestones,
  };
}

export function readLocalLearningPaths(): RoadmapTrack[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_LEARNING_PATHS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const normalized = parsed
      .map((item) =>
        normalizeLearningPathRow(
          item as SupabaseLearningPathRow & {
            steps?: unknown;
            categorySlug?: string | null;
          }
        )
      )
      .filter((t): t is RoadmapTrack => Boolean(t));
    return normalized.length > 0 ? normalized : null;
  } catch {
    return null;
  }
}

export function writeLocalLearningPaths(tracks: RoadmapTrack[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LOCAL_LEARNING_PATHS_KEY,
      JSON.stringify(tracks)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function getDefaultLearningPaths(): RoadmapTrack[] {
  return INTERACTIVE_ROADMAPS.map((track) => ({
    ...track,
    milestones: track.milestones.map((m) => ({
      ...m,
      skills: [...m.skills],
      prerequisites: [...m.prerequisites],
      recommendedCourses: m.recommendedCourses.map((rc) => ({ ...rc })),
    })),
  }));
}

export async function fetchAllSupabaseLearningPaths(): Promise<{
  ok: boolean;
  data: RoadmapTrack[];
  source: "supabase" | "local" | "default";
}> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from("learning_paths")
        .select("*")
        .order("updated_at", { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        recordSupabaseTableStatus("learning_paths", null);
        const normalized = (data as SupabaseLearningPathRow[])
          .map(normalizeLearningPathRow)
          .filter((t): t is RoadmapTrack => Boolean(t));
        if (normalized.length > 0) {
          writeLocalLearningPaths(normalized);
          return { ok: true, data: normalized, source: "supabase" };
        }
      } else if (error) {
        recordSupabaseTableStatus("learning_paths", error);
      }
    } catch {
      // Fallback cleanly below
    }
  }

  const cached = readLocalLearningPaths();
  if (cached && cached.length > 0) {
    return { ok: true, data: cached, source: "local" };
  }

  return { ok: true, data: getDefaultLearningPaths(), source: "default" };
}

export async function upsertSupabaseLearningPath(
  track: RoadmapTrack
): Promise<{ ok: boolean; missingTable?: boolean; track: RoadmapTrack }> {
  const cleanTrack: RoadmapTrack = {
    ...track,
    id: track.id.trim() || `path_${Date.now()}`,
    title: track.title.trim(),
    subtitle: track.subtitle.trim(),
    duration: track.duration.trim() || "۴ ماه",
    level: track.level.trim() || "مقدماتی تا پیشرفته",
    categorySlug: track.categorySlug.trim() || "frontend",
    milestones: track.milestones.length > 0 ? track.milestones : [],
  };

  // Update local cache immediately so offline/instant views stay consistent
  const current = readLocalLearningPaths() ?? getDefaultLearningPaths();
  const idx = current.findIndex((t) => t.id === cleanTrack.id);
  const nextList = [...current];
  if (idx !== -1) {
    nextList[idx] = cleanTrack;
  } else {
    nextList.unshift(cleanTrack);
  }
  writeLocalLearningPaths(nextList);

  const client = getSupabaseClient();
  let missingTable = false;
  if (client) {
    try {
      const { error } = await client.from("learning_paths").upsert(
        {
          id: cleanTrack.id,
          title: cleanTrack.title,
          subtitle: cleanTrack.subtitle,
          duration: cleanTrack.duration,
          level: cleanTrack.level,
          category_slug: cleanTrack.categorySlug,
          milestones: cleanTrack.milestones,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      if (error) {
        recordSupabaseTableStatus("learning_paths", error);
        missingTable = isMissingTableError(error);
      } else {
        recordSupabaseTableStatus("learning_paths", null);
      }
    } catch {
      // Keep local cache + still dispatch realtime
    }
  }

  dispatchRealtimeUpdate("learning_paths", idx !== -1 ? "UPDATE" : "INSERT", {
    newRecord: cleanTrack as unknown as Record<string, unknown>,
  });

  return { ok: true, missingTable, track: cleanTrack };
}

export async function deleteSupabaseLearningPath(
  id: string
): Promise<{ ok: boolean; missingTable?: boolean }> {
  const current = readLocalLearningPaths() ?? getDefaultLearningPaths();
  const nextList = current.filter((t) => t.id !== id);
  writeLocalLearningPaths(nextList);

  const client = getSupabaseClient();
  let missingTable = false;
  if (client) {
    try {
      const { error } = await client
        .from("learning_paths")
        .delete()
        .eq("id", id);
      if (error) {
        recordSupabaseTableStatus("learning_paths", error);
        missingTable = isMissingTableError(error);
      } else {
        recordSupabaseTableStatus("learning_paths", null);
      }
    } catch {
      // Keep local removal
    }
  }

  dispatchRealtimeUpdate("learning_paths", "DELETE", {
    oldRecord: { id },
  });

  return { ok: true, missingTable };
}

export async function pruneDeletedCourseFromLocalLearningPaths(deleted: {
  id?: string | null;
  slug?: string | null;
}): Promise<boolean> {
  const current = readLocalLearningPaths() ?? getDefaultLearningPaths();
  const { tracks: nextTracks, changed } = pruneDeletedCourseFromLearningPaths(
    current,
    deleted
  );
  if (!changed) return false;

  writeLocalLearningPaths(nextTracks);

  // Best-effort sync updated tracks to Supabase learning_paths table
  const client = getSupabaseClient();
  if (client) {
    for (let i = 0; i < nextTracks.length; i += 1) {
      if (nextTracks[i] === current[i]) continue;
      const track = nextTracks[i];
      try {
        await client
          .from("learning_paths")
          .update({
            milestones: track.milestones,
            updated_at: new Date().toISOString(),
          })
          .eq("id", track.id);
      } catch {
        // Non-blocking best-effort cleanup
      }
    }
  }

  dispatchRealtimeUpdate("learning_paths", "UPDATE");
  return true;
}
