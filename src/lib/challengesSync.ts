import { getSupabaseClient } from "./supabase";
import { dispatchRealtimeUpdate } from "./realtimeSync";
import {
  DAILY_CHALLENGES,
  DEFAULT_CHALLENGE_PROGRESS,
  getRankInfo,
  type ChallengeProgressState,
  type DailyChallengeItem,
} from "../utils/interactiveCoding";

const PER_ACCOUNT_STORAGE_PREFIX = "codeacademy_challenge_progress_v2:";
const LOCAL_CUSTOM_CHALLENGES_KEY = "codeacademy_live_daily_challenges_v1";

export interface UserChallengeProgressRow {
  user_id: string;
  solved_ids: string[];
  xp: number;
  rank: string;
  streak: number;
  last_solved_date: string | null;
  updated_at?: string;
}

export interface SupabaseDailyChallengeRow {
  id: string;
  title: string;
  difficulty: string;
  xp: number;
  category: string;
  description: string;
  hint: string;
  function_name: string;
  starter_code: string;
  solution_code: string;
  test_cases: unknown;
  is_active?: boolean;
  created_at?: string;
}

export function getAccountChallengeStorageKey(userId?: string | null): string {
  const clean = (userId || "").trim();
  return `${PER_ACCOUNT_STORAGE_PREFIX}${clean || "guest"}`;
}

export function normalizeChallengeProgress(
  raw?: Partial<ChallengeProgressState> | null
): ChallengeProgressState {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_CHALLENGE_PROGRESS };
  }
  const solvedIds = Array.isArray(raw.solvedIds)
    ? Array.from(
        new Set(
          raw.solvedIds.filter(
            (id): id is string => typeof id === "string" && id.trim().length > 0
          )
        )
      )
    : [];
  const xp =
    typeof raw.xp === "number" && Number.isFinite(raw.xp) && raw.xp >= 0
      ? Math.round(raw.xp)
      : 0;
  const streak =
    typeof raw.streak === "number" && Number.isFinite(raw.streak) && raw.streak >= 1
      ? Math.round(raw.streak)
      : 1;
  const lastSolvedDate =
    typeof raw.lastSolvedDate === "string" && raw.lastSolvedDate.trim()
      ? raw.lastSolvedDate.trim()
      : null;

  return { solvedIds, xp, streak, lastSolvedDate };
}

export function loadAccountChallengeProgressLocal(
  userId?: string | null,
  storage?: Pick<Storage, "getItem">
): ChallengeProgressState {
  try {
    const target =
      storage ??
      (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return { ...DEFAULT_CHALLENGE_PROGRESS };
    const raw = target.getItem(getAccountChallengeStorageKey(userId));
    if (!raw) return { ...DEFAULT_CHALLENGE_PROGRESS };
    return normalizeChallengeProgress(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CHALLENGE_PROGRESS };
  }
}

export function saveAccountChallengeProgressLocal(
  userId: string | null | undefined,
  state: ChallengeProgressState,
  storage?: Pick<Storage, "setItem">
): void {
  try {
    const target =
      storage ??
      (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return;
    target.setItem(
      getAccountChallengeStorageKey(userId),
      JSON.stringify(normalizeChallengeProgress(state))
    );
  } catch {
    // Ignore storage quota/iframe restrictions
  }
}

export async function fetchUserChallengeProgress(
  userId?: string | null
): Promise<ChallengeProgressState> {
  const local = loadAccountChallengeProgressLocal(userId);
  const cleanId = (userId || "").trim();
  if (!cleanId) return local;

  const client = getSupabaseClient();
  if (!client) return local;

  try {
    const { data, error } = await client
      .from("user_challenge_progress")
      .select("user_id, solved_ids, xp, rank, streak, last_solved_date")
      .eq("user_id", cleanId)
      .maybeSingle();

    if (!error && data) {
      const row = data as Partial<UserChallengeProgressRow>;
      const remote = normalizeChallengeProgress({
        solvedIds: Array.isArray(row.solved_ids) ? row.solved_ids : [],
        xp: typeof row.xp === "number" ? row.xp : 0,
        streak: typeof row.streak === "number" ? row.streak : 1,
        lastSolvedDate: row.last_solved_date ?? null,
      });
      // Prefer whichever has more solved items / XP (handles first sync smoothly)
      const merged: ChallengeProgressState =
        remote.solvedIds.length > 0 || remote.xp > 0 ? remote : local;
      saveAccountChallengeProgressLocal(cleanId, merged);
      return merged;
    }
  } catch {
    // Fallback to account-scoped local storage when table is not yet provisioned
  }

  return local;
}

export async function persistUserChallengeProgress(
  userId: string | null | undefined,
  state: ChallengeProgressState
): Promise<{ syncedToSupabase: boolean }> {
  const normalized = normalizeChallengeProgress(state);
  saveAccountChallengeProgressLocal(userId, normalized);

  const cleanId = (userId || "").trim();
  if (!cleanId) return { syncedToSupabase: false };

  const client = getSupabaseClient();
  if (!client) return { syncedToSupabase: false };

  const rankTitle = getRankInfo(normalized.xp).title;
  const nowIso = new Date().toISOString();

  let synced = false;
  try {
    const { error } = await client.from("user_challenge_progress").upsert(
      {
        user_id: cleanId,
        solved_ids: normalized.solvedIds,
        xp: normalized.xp,
        rank: rankTitle,
        streak: normalized.streak,
        last_solved_date: normalized.lastSolvedDate,
        updated_at: nowIso,
      },
      { onConflict: "user_id" }
    );
    if (!error) {
      synced = true;
      dispatchRealtimeUpdate("user_challenge_progress", "UPDATE");
    }
  } catch {
    // Graceful fallback if table hasn't been created yet
  }

  // Also attempt syncing summary XP/rank/streak onto public.users if those columns exist
  try {
    await client
      .from("users")
      .update({
        xp: normalized.xp,
        rank: rankTitle,
        streak: normalized.streak,
      })
      .eq("id", cleanId);
  } catch {
    // Optional columns on public.users
  }

  return { syncedToSupabase: synced };
}

function mapRowToDailyChallenge(
  row: SupabaseDailyChallengeRow
): DailyChallengeItem | null {
  if (!row || !row.id || !row.title || !row.function_name) return null;
  const difficulty: DailyChallengeItem["difficulty"] =
    row.difficulty === "مبتدی" ||
    row.difficulty === "متوسط" ||
    row.difficulty === "پیشرفته"
      ? row.difficulty
      : "متوسط";

  let parsedCases: DailyChallengeItem["testCases"] = [];
  if (Array.isArray(row.test_cases)) {
    parsedCases = row.test_cases as DailyChallengeItem["testCases"];
  } else if (typeof row.test_cases === "string") {
    try {
      const p = JSON.parse(row.test_cases);
      if (Array.isArray(p)) parsedCases = p;
    } catch {
      parsedCases = [];
    }
  }

  if (parsedCases.length === 0) return null;

  return {
    id: String(row.id),
    title: String(row.title),
    difficulty,
    xp: Math.max(10, Number(row.xp) || 100),
    category: String(row.category || "الگوریتم"),
    description: String(row.description || ""),
    hint: String(row.hint || ""),
    functionName: String(row.function_name),
    starterCode: String(row.starter_code || ""),
    solutionCode: String(row.solution_code || ""),
    testCases: parsedCases,
  };
}

export function loadLocalCustomChallenges(): DailyChallengeItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CUSTOM_CHALLENGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DailyChallengeItem[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomChallenges(items: DailyChallengeItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LOCAL_CUSTOM_CHALLENGES_KEY,
      JSON.stringify(items)
    );
  } catch {
    // Ignore storage restriction
  }
}

export function mergeChallengeLists(
  remoteOrCustom: DailyChallengeItem[],
  baseSeed: DailyChallengeItem[] = DAILY_CHALLENGES
): DailyChallengeItem[] {
  if (remoteOrCustom.length === 0) return [...baseSeed];
  const byId = new Map<string, DailyChallengeItem>();
  for (const item of remoteOrCustom) {
    byId.set(item.id, item);
  }
  for (const seed of baseSeed) {
    if (!byId.has(seed.id)) {
      byId.set(seed.id, seed);
    }
  }
  return Array.from(byId.values());
}

export async function fetchLiveDailyChallenges(): Promise<
  DailyChallengeItem[]
> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from("daily_challenges")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped = (data as SupabaseDailyChallengeRow[])
          .filter((r) => r.is_active !== false)
          .map(mapRowToDailyChallenge)
          .filter((item): item is DailyChallengeItem => item !== null);
        if (mapped.length > 0) {
          saveLocalCustomChallenges(mapped);
          return mergeChallengeLists(mapped, DAILY_CHALLENGES);
        }
      }
    } catch {
      // Fallback gracefully when table is missing
    }
  }

  const localCustom = loadLocalCustomChallenges();
  return mergeChallengeLists(localCustom, DAILY_CHALLENGES);
}

export async function upsertLiveDailyChallenge(
  challenge: DailyChallengeItem
): Promise<{ ok: boolean; syncedToSupabase: boolean }> {
  const current = loadLocalCustomChallenges().filter(
    (c) => c.id !== challenge.id
  );
  saveLocalCustomChallenges([challenge, ...current]);

  const client = getSupabaseClient();
  let synced = false;
  if (client) {
    try {
      const { error } = await client.from("daily_challenges").upsert(
        {
          id: challenge.id,
          title: challenge.title,
          difficulty: challenge.difficulty,
          xp: challenge.xp,
          category: challenge.category,
          description: challenge.description,
          hint: challenge.hint,
          function_name: challenge.functionName,
          starter_code: challenge.starterCode,
          solution_code: challenge.solutionCode,
          test_cases: challenge.testCases,
          is_active: true,
        },
        { onConflict: "id" }
      );
      if (!error) synced = true;
    } catch {
      // Fallback saved locally
    }
  }

  dispatchRealtimeUpdate("daily_challenges", "UPDATE");
  return { ok: true, syncedToSupabase: synced };
}

export async function deleteLiveDailyChallenge(
  id: string
): Promise<{ ok: boolean; syncedToSupabase: boolean }> {
  const current = loadLocalCustomChallenges().filter((c) => c.id !== id);
  saveLocalCustomChallenges(current);

  const client = getSupabaseClient();
  let synced = false;
  if (client) {
    try {
      const { error } = await client
        .from("daily_challenges")
        .delete()
        .eq("id", id);
      if (!error) synced = true;
    } catch {
      // Fallback applied locally
    }
  }

  dispatchRealtimeUpdate("daily_challenges", "DELETE");
  return { ok: true, syncedToSupabase: synced };
}
