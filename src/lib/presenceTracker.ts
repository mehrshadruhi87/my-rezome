import { getSupabaseClient } from "./supabase";
import type { PublicUser } from "../types";
import type { OnlineSnapshotPoint } from "./adminAnalytics";

export interface OnlinePresenceEntry {
  key: string;
  userId: string | null;
  name: string;
  email: string | null;
  role: "ADMIN" | "INSTRUCTOR" | "STUDENT" | "GUEST";
  page: string;
  joinedAt: string;
}

const PRESENCE_CHANNEL_NAME = "site-online-presence";
const LOCAL_SNAPSHOTS_KEY = "codeacademy_online_snapshots_v1";
const TAB_GUEST_KEY = "codeacademy_guest_presence_id";

type PresenceListener = (entries: OnlinePresenceEntry[]) => void;

let activeChannel: ReturnType<
  NonNullable<ReturnType<typeof getSupabaseClient>>["channel"]
> | null = null;
let currentEntries: OnlinePresenceEntry[] = [];
const listeners = new Set<PresenceListener>();

function getOrCreateGuestKey(): string {
  if (typeof window === "undefined") return "guest-ssr";
  try {
    const existing = window.sessionStorage.getItem(TAB_GUEST_KEY);
    if (existing) return existing;
    const created = `guest-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(TAB_GUEST_KEY, created);
    return created;
  } catch {
    return `guest-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function notifyListeners(): void {
  const snapshot = [...currentEntries];
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function formatTimeLabel(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(11, 16);
  }
}

function extractEntriesFromPresenceState(
  state: Record<string, unknown[]>
): OnlinePresenceEntry[] {
  const result: OnlinePresenceEntry[] = [];
  for (const [key, metas] of Object.entries(state || {})) {
    const latest = Array.isArray(metas) && metas.length > 0 ? metas[metas.length - 1] : null;
    if (!latest || typeof latest !== "object") continue;
    const obj = latest as Record<string, unknown>;
    const roleRaw = String(obj.role || "GUEST").toUpperCase();
    const role: OnlinePresenceEntry["role"] =
      roleRaw === "ADMIN" || roleRaw === "INSTRUCTOR" || roleRaw === "STUDENT"
        ? roleRaw
        : "GUEST";
    result.push({
      key,
      userId: obj.userId ? String(obj.userId) : null,
      name: String(obj.name || "بازدیدکننده مهمان"),
      email: obj.email ? String(obj.email) : null,
      role,
      page: String(obj.page || "/"),
      joinedAt: String(obj.joinedAt || new Date().toISOString()),
    });
  }
  return result;
}

export function startGlobalOnlinePresence(
  user: PublicUser | null,
  currentPage = "/"
): () => void {
  const client = getSupabaseClient();
  const key = user?.id ? `user:${user.id}` : getOrCreateGuestKey();
  const selfEntry: OnlinePresenceEntry = {
    key,
    userId: user?.id ?? null,
    name: user?.name || "بازدیدکننده مهمان",
    email: user?.email ?? null,
    role: user?.role ?? "GUEST",
    page: currentPage,
    joinedAt: new Date().toISOString(),
  };

  // Always reflect at least the current active session immediately
  currentEntries = [selfEntry];
  notifyListeners();

  if (!client) {
    return () => {};
  }

  try {
    if (activeChannel) {
      void client.removeChannel(activeChannel);
      activeChannel = null;
    }

    const channel = client.channel(PRESENCE_CHANNEL_NAME, {
      config: { presence: { key } },
    });

    const syncState = () => {
      const state = channel.presenceState() as Record<string, unknown[]>;
      const parsed = extractEntriesFromPresenceState(state);
      currentEntries = parsed.length > 0 ? parsed : [selfEntry];
      notifyListeners();
    };

    channel
      .on("presence", { event: "sync" }, syncState)
      .on("presence", { event: "join" }, syncState)
      .on("presence", { event: "leave" }, syncState)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          try {
            await channel.track({
              userId: selfEntry.userId,
              name: selfEntry.name,
              email: selfEntry.email,
              role: selfEntry.role,
              page: selfEntry.page,
              joinedAt: selfEntry.joinedAt,
            });
          } catch {
            // Non-blocking track failure
          }
        }
      });

    activeChannel = channel;

    return () => {
      try {
        void client.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
      if (activeChannel === channel) {
        activeChannel = null;
      }
    };
  } catch {
    return () => {};
  }
}

export function getCurrentOnlineEntries(): OnlinePresenceEntry[] {
  return [...currentEntries];
}

export function subscribeOnlinePresence(
  listener: PresenceListener
): () => void {
  listeners.add(listener);
  listener([...currentEntries]);
  return () => {
    listeners.delete(listener);
  };
}

function loadLocalOnlineSnapshots(): OnlineSnapshotPoint[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as OnlineSnapshotPoint[]).slice(-24);
  } catch {
    return [];
  }
}

function saveLocalOnlineSnapshots(points: OnlineSnapshotPoint[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LOCAL_SNAPSHOTS_KEY,
      JSON.stringify(points.slice(-24))
    );
  } catch {
    // Ignore storage error
  }
}

export async function fetchOnlineSnapshots(
  limit = 16
): Promise<OnlineSnapshotPoint[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from("online_snapshots")
        .select("id, online_count, recorded_at")
        .order("recorded_at", { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped: OnlineSnapshotPoint[] = (
          data as Array<{
            id: string | number;
            online_count: number;
            recorded_at: string;
          }>
        )
          .reverse()
          .map((row) => ({
            id: String(row.id),
            recordedAt: row.recorded_at || new Date().toISOString(),
            label: formatTimeLabel(row.recorded_at || new Date().toISOString()),
            onlineCount: Math.max(0, Number(row.online_count) || 0),
          }));
        saveLocalOnlineSnapshots(mapped);
        return mapped;
      }
    } catch {
      // Fallback to local snapshots ring buffer
    }
  }
  return loadLocalOnlineSnapshots().slice(-limit);
}

export async function recordOnlineSnapshot(
  onlineCount: number
): Promise<OnlineSnapshotPoint> {
  const nowIso = new Date().toISOString();
  const point: OnlineSnapshotPoint = {
    id: `snap_${Date.now()}`,
    recordedAt: nowIso,
    label: formatTimeLabel(nowIso),
    onlineCount: Math.max(0, Math.round(onlineCount)),
  };

  const existing = loadLocalOnlineSnapshots();
  const next = [...existing, point].slice(-24);
  saveLocalOnlineSnapshots(next);

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from("online_snapshots").insert({
        online_count: point.onlineCount,
        recorded_at: nowIso,
      });
    } catch {
      // Graceful fallback when online_snapshots table isn't provisioned yet
    }
  }

  return point;
}
