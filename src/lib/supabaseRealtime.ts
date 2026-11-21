import { getSupabaseClient } from "./supabase";
import {
  CODEACADEMY_REALTIME_EVENT,
  REALTIME_TABLES,
  dispatchRealtimeUpdate,
  type RealtimeTableName,
} from "./realtimeSync";

export { CODEACADEMY_REALTIME_EVENT };

export interface RealtimeUpdateDetail {
  table: string;
  source: "supabase" | "local";
  timestamp: number;
  newRecord?: Record<string, unknown> | null;
  oldRecord?: Record<string, unknown> | null;
}

export function broadcastLocalRealtimeUpdate(
  table: string,
  source: "supabase" | "local" = "local",
  payload?: {
    eventType?: string;
    newRecord?: Record<string, unknown> | null;
    oldRecord?: Record<string, unknown> | null;
  }
): void {
  dispatchRealtimeUpdate(
    table as RealtimeTableName,
    payload?.eventType || "UPDATE",
    {
      newRecord: payload?.newRecord ?? null,
      oldRecord: payload?.oldRecord ?? null,
      source,
      relayToTabs: source === "local",
    }
  );
}

export function subscribeCodeAcademyRealtime(
  onTableChange: (
    table: string,
    payload?: {
      eventType?: string;
      newRecord?: Record<string, unknown> | null;
      oldRecord?: Record<string, unknown> | null;
    }
  ) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    return () => {};
  }

  let channel = client.channel("codeacademy_auth_realtime");

  for (const table of REALTIME_TABLES) {
    channel = channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table,
      },
      (rawPayload) => {
        const typed = rawPayload as {
          eventType?: string;
          new?: Record<string, unknown> | null;
          old?: Record<string, unknown> | null;
        };
        const info = {
          eventType: String(typed?.eventType || "UPDATE"),
          newRecord: typed?.new ?? null,
          oldRecord: typed?.old ?? null,
        };
        broadcastLocalRealtimeUpdate(table, "supabase", info);
        onTableChange(table, info);
      }
    );
  }

  channel.subscribe();

  return () => {
    try {
      void client.removeChannel(channel);
    } catch {
      // Ignore unsubscribe errors
    }
  };
}
