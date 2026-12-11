import { createServerFn } from "@tanstack/react-start";

type Status = {
  connected: boolean;
  connecting: boolean;
  error: string | null;
  botUsername: string;
  botName: string;
  botId: number | null;
  chatId: number | null;
  chatTitle: string | null;
  alwaysOn?: boolean;
};

const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{20,}$/;

async function rejectPublicControl() {
  const { isPublishedApp } = await import("./persist.server.ts");
  if (isPublishedApp()) {
    throw new Error("This public page cannot control the live bot. Manage Bastion in Telegram.");
  }
}

export const startLiveBot = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!data || typeof data !== "object") throw new Error("Invalid request");
    const rec = data as Record<string, unknown>;
    const token = typeof rec.token === "string" ? rec.token.trim() : "";
    const username = typeof rec.username === "string" ? rec.username : "";
    if (!TOKEN_RE.test(token)) throw new Error("That token does not look like a BotFather token.");
    return { token, username };
  })
  .handler(async ({ data }): Promise<Status> => {
    const { isPublishedApp, loadConfig } = await import("./persist.server.ts");
    const { startRuntime, ensureRuntimeFromDisk } = await import("./runtime.server.ts");
    if (isPublishedApp()) {
      const cfg = await loadConfig();
      if (cfg?.token && data.token !== cfg.token) {
        throw new Error("This public page cannot replace the live bot.");
      }
      return ensureRuntimeFromDisk();
    }
    return startRuntime(data.token, data.username);
  });

export const stopLiveBot = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const rec = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    return { forget: Boolean(rec.forget) };
  })
  .handler(async ({ data }): Promise<Status> => {
    await rejectPublicControl();
    const { stopRuntime } = await import("./runtime.server.ts");
    return stopRuntime(data.forget);
  });

export const getLiveStatus = createServerFn({ method: "POST" }).handler(async (): Promise<Status> => {
  const { ensureRuntimeFromDisk } = await import("./runtime.server.ts");
  return ensureRuntimeFromDisk();
});

export const getLiveFeed = createServerFn({ method: "POST" }).handler(async () => {
  const { getRuntimeFeed } = await import("./runtime.server.ts");
  return getRuntimeFeed();
});

export const liveSend = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!data || typeof data !== "object") throw new Error("Invalid request");
    const rec = data as Record<string, unknown>;
    const text = typeof rec.text === "string" ? rec.text.trim() : "";
    if (!text) throw new Error("Message is empty.");
    return { text };
  })
  .handler(async ({ data }) => {
    await rejectPublicControl();
    const { getRuntimeStatus, runtimeCall } = await import("./runtime.server.ts");
    const status = getRuntimeStatus();
    if (!status.connected || !status.chatId) {
      return { ok: false, description: "No live group yet. Add the bot as admin and send a message in Telegram first." };
    }
    return runtimeCall("sendMessage", { chat_id: status.chatId, text: data.text });
  });

export const liveAct = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!data || typeof data !== "object") throw new Error("Invalid request");
    const rec = data as Record<string, unknown>;
    const action = String(rec.action ?? "");
    const userId = Number(rec.userId);
    const allowed = new Set(["warn", "mute", "kick", "ban", "unmute", "unban"]);
    if (!allowed.has(action) || !Number.isFinite(userId)) throw new Error("Invalid action.");
    return { action, userId };
  })
  .handler(async ({ data }) => {
    await rejectPublicControl();
    const { getRuntimeStatus, runtimeCall } = await import("./runtime.server.ts");
    const { liveActionCalls } = await import("./process.ts");
    const status = getRuntimeStatus();
    if (!status.connected || !status.chatId) {
      return { ok: false, description: "No live group yet." };
    }
    const calls = liveActionCalls(status.chatId, data.action as "mute" | "kick" | "ban" | "unmute" | "unban" | "warn", {
      telegramId: data.userId,
    } as { telegramId: number });
    for (const call of calls) {
      const res = await runtimeCall(call.method, call.params);
      if (!res.ok) return res;
    }
    return { ok: true as const };
  });

export const syncLiveAuthorised = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!data || typeof data !== "object") throw new Error("Invalid request");
    const rec = data as Record<string, unknown>;
    const usernames = Array.isArray(rec.usernames)
      ? rec.usernames.filter((u): u is string => typeof u === "string")
      : [];
    const owners = Array.isArray(rec.owners)
      ? rec.owners.filter((u): u is string => typeof u === "string")
      : [];
    return { usernames, owners };
  })
  .handler(async () => {
    return { ok: false as const, error: "Only the owner can change operators, via /addadmin in Telegram." };
  });

export const addLiveOperator = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!data || typeof data !== "object") throw new Error("Invalid request");
    const rec = data as Record<string, unknown>;
    const username = typeof rec.username === "string" ? rec.username : "";
    const role = rec.role === "owner" ? "owner" : "authorised";
    if (!username.trim()) throw new Error("Username required.");
    return { username, role: role as "owner" | "authorised" };
  })
  .handler(async () => {
    return { ok: false as const, error: "Only the owner can add operators, via /addadmin in Telegram." };
  });

export const removeLiveOperator = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!data || typeof data !== "object") throw new Error("Invalid request");
    const rec = data as Record<string, unknown>;
    const username = typeof rec.username === "string" ? rec.username : "";
    if (!username.trim()) throw new Error("Username required.");
    return { username };
  })
  .handler(async () => {
    return { ok: false as const, error: "Only the owner can remove operators, via /removeadmin in Telegram." };
  });
