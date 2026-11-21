import { supabase } from "./supabase";

export const CODEACADEMY_REALTIME_EVENT = "codeacademy:realtime-update";

export const REALTIME_TABLES = [
  "site_notifications",
  "courses",
  "course_reviews",
  "learning_paths",
  "news",
  "promo_codes",
  "discount_codes",
  "site_settings",
  "categories",
  "daily_challenges",
  "user_challenge_progress",
  "online_snapshots",
  "orders",
  "users",
  "instructors",
  "content_submissions",
  "graduates",
] as const;

export type RealtimeTableName = (typeof REALTIME_TABLES)[number];

export interface RealtimeUpdateDetail {
  table: RealtimeTableName;
  eventType: string;
  timestamp: number;
  newRecord?: Record<string, unknown> | null;
  oldRecord?: Record<string, unknown> | null;
  source?: "supabase" | "local" | "broadcast";
}

export type RealtimeSyncEventDetail = RealtimeUpdateDetail;

const BROADCAST_CHANNEL_NAME = "codeacademy:realtime-bus-v1";
let sharedBroadcastChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  try {
    if (!sharedBroadcastChannel) {
      sharedBroadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    }
    return sharedBroadcastChannel;
  } catch {
    return null;
  }
}

export function dispatchRealtimeUpdate(
  table: RealtimeTableName,
  eventType = "UPDATE",
  options?: {
    newRecord?: Record<string, unknown> | null;
    oldRecord?: Record<string, unknown> | null;
    source?: "supabase" | "local" | "broadcast";
    relayToTabs?: boolean;
  }
): void {
  if (typeof window === "undefined") return;
  const detail: RealtimeUpdateDetail = {
    table,
    eventType,
    timestamp: Date.now(),
    newRecord: options?.newRecord ?? null,
    oldRecord: options?.oldRecord ?? null,
    source: options?.source ?? "local",
  };
  try {
    window.dispatchEvent(
      new CustomEvent<RealtimeUpdateDetail>(CODEACADEMY_REALTIME_EVENT, {
        detail,
      })
    );
  } catch {
    // Ignore event dispatch failures
  }

  // Relay local mutations instantaneously to other open tabs on the same origin
  if (options?.relayToTabs !== false && detail.source !== "broadcast") {
    try {
      const bc = getBroadcastChannel();
      bc?.postMessage({ ...detail, source: "broadcast" });
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export function subscribeToPlatformRealtime(): () => void {
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let tabChannel: BroadcastChannel | null = null;

  try {
    const base = supabase.channel("codeacademy:global-realtime");
    for (const table of REALTIME_TABLES) {
      base.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => {
          const typed = payload as {
            eventType?: string;
            new?: Record<string, unknown> | null;
            old?: Record<string, unknown> | null;
          };
          dispatchRealtimeUpdate(
            table,
            String(typed?.eventType || "UPDATE"),
            {
              newRecord: typed?.new ?? null,
              oldRecord: typed?.old ?? null,
              source: "supabase",
              relayToTabs: false,
            }
          );
        }
      );
    }
    channel = base.subscribe();
  } catch {
    // Gracefully ignore when realtime isn't enabled on the project yet
  }

  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try {
      tabChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      tabChannel.onmessage = (event: MessageEvent<RealtimeUpdateDetail>) => {
        const msg = event.data;
        if (!msg || !msg.table) return;
        dispatchRealtimeUpdate(msg.table, msg.eventType || "UPDATE", {
          newRecord: msg.newRecord ?? null,
          oldRecord: msg.oldRecord ?? null,
          source: "broadcast",
          relayToTabs: false,
        });
      };
    } catch {
      // Ignore BroadcastChannel subscription failures
    }
  }

  return () => {
    if (channel) {
      try {
        void supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    }
    if (tabChannel) {
      try {
        tabChannel.close();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
