import { createServerFn } from "@tanstack/react-start";

const METHODS = new Set([
  "getMe",
  "getUpdates",
  "deleteWebhook",
  "getWebhookInfo",
  "sendMessage",
  "sendPhoto",
  "deleteMessage",
  "banChatMember",
  "unbanChatMember",
  "restrictChatMember",
  "pinChatMessage",
  "unpinChatMessage",
  "getChat",
  "getChatMember",
  "promoteChatMember",
  "leaveChat",
  "createChatInviteLink",
  "revokeChatInviteLink",
  "answerCallbackQuery",
  "editMessageText",
  "editMessageReplyMarkup",
]);

const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{20,}$/;

export type TelegramCallInput = {
  token: string;
  method: string;
  params?: Record<string, unknown>;
};

export type TelegramCallResult = {
  ok: boolean;
  resultJson: string;
  description?: string;
};

function validate(data: unknown): TelegramCallInput {
  if (!data || typeof data !== "object") throw new Error("Invalid request");
  const rec = data as Record<string, unknown>;
  const token = typeof rec.token === "string" ? rec.token.trim() : "";
  const method = typeof rec.method === "string" ? rec.method.trim() : "";
  if (!TOKEN_RE.test(token)) throw new Error("That token does not look like a BotFather token.");
  if (!METHODS.has(method)) throw new Error("Unsupported Telegram method.");
  const params =
    rec.params && typeof rec.params === "object" && !Array.isArray(rec.params)
      ? (rec.params as Record<string, unknown>)
      : {};
  return { token, method, params };
}

export const telegramCall = createServerFn({ method: "POST" })
  .validator(validate)
  .handler(async ({ data }): Promise<TelegramCallResult> => {
    const { isPublishedApp } = await import("./persist.server.ts");
    if (isPublishedApp()) {
      return { ok: false, resultJson: "null", description: "This public page cannot call Telegram." };
    }
    const url = `https://api.telegram.org/bot${data.token}/${data.method}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data.params ?? {}),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      result?: unknown;
      description?: string;
    };
    return {
      ok: Boolean(json.ok),
      resultJson: JSON.stringify(json.result ?? null),
      description: json.ok ? undefined : json.description || "Telegram request failed.",
    };
  });

export function parseTelegramResult<T>(payload: TelegramCallResult): T | null {
  try {
    return JSON.parse(payload.resultJson) as T;
  } catch {
    return null;
  }
}
