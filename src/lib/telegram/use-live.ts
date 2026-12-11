import { useCallback, useEffect, useRef } from "react";
import { useBotStore } from "@/lib/bot/store";
import type { Member } from "@/lib/bot/types";
import { getLiveFeed, getLiveStatus, liveAct, liveSend, startLiveBot, stopLiveBot } from "@/lib/telegram/session";

function applyStatus(status: {
  connected: boolean;
  connecting: boolean;
  error: string | null;
  botUsername: string;
  botName: string;
  botId: number | null;
  chatId: number | null;
  chatTitle: string | null;
  alwaysOn?: boolean;
}) {
  useBotStore.getState().patchTelegram({
    connected: status.connected,
    connecting: status.connecting,
    error: status.error,
    botUsername: status.botUsername,
    botName: status.botName,
    botId: status.botId,
    chatId: status.chatId,
    chatTitle: status.chatTitle,
    alwaysOn: status.alwaysOn,
  });
}

export function useTelegramLive() {
  const telegram = useBotStore((s) => s.telegram);
  const hydrated = useRef(false);

  const connect = useCallback(async (token: string, expectedUser?: string) => {
    const patch = useBotStore.getState().patchTelegram;
    patch({ token: token.trim(), connecting: true, error: null });
    try {
      const status = await startLiveBot({ data: { token: token.trim(), username: expectedUser ?? "" } });
      applyStatus(status);
      if (status.connected) {
        useBotStore.getState().setNotice({
          tone: "ok",
          text: `Live as @${status.botUsername}. Add the bot as group admin, then put operator usernames on Authorised. They do not need to be Telegram admins.`,
        });
      }
    } catch (err) {
      patch({
        connecting: false,
        connected: false,
        error: err instanceof Error ? err.message : "Could not reach Telegram.",
      });
    }
  }, []);

  const disconnect = useCallback(() => {
    if (useBotStore.getState().telegram.alwaysOn) {
      useBotStore.getState().setNotice({
        tone: "warn",
        text: "This public page cannot pause the live bot. Manage Bastion in Telegram.",
      });
      return;
    }
    void stopLiveBot({ data: { forget: false } }).then(applyStatus);
  }, []);

  const forget = useCallback(() => {
    if (useBotStore.getState().telegram.alwaysOn) {
      useBotStore.getState().setNotice({
        tone: "warn",
        text: "This public page cannot forget the live token.",
      });
      return;
    }
    useBotStore.getState().patchTelegram({ token: "" });
    void stopLiveBot({ data: { forget: true } }).then(applyStatus);
  }, []);

  const sendLive = useCallback(async (text: string) => {
    if (useBotStore.getState().telegram.alwaysOn) {
      useBotStore.getState().setNotice({
        tone: "warn",
        text: "This public page cannot send as the bot. Use Telegram.",
      });
      return;
    }
    const res = await liveSend({ data: { text } });
    if (!res.ok) {
      useBotStore.getState().setNotice({
        tone: "warn",
        text: res.description || "Could not send.",
      });
    }
  }, []);

  const liveModerate = useCallback(
    async (action: "warn" | "mute" | "kick" | "ban" | "unmute" | "unban", target: Member) => {
      const state = useBotStore.getState();
      state.moderate(action === "kick" ? "kick" : action, target.id, "from console");
      if (target.telegramId) {
        if (useBotStore.getState().telegram.alwaysOn) {
          state.setNotice({
            tone: "warn",
            text: "This public page cannot moderate. Use Telegram commands.",
          });
          return;
        }
        const res = await liveAct({ data: { action, userId: target.telegramId } });
        if (!res.ok) {
          state.setNotice({ tone: "warn", text: res.description || "Telegram action failed." });
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    void (async () => {
      try {
        const status = await getLiveStatus();
        applyStatus(status);
        if (!status.connected) {
          if (status.alwaysOn) return;
          const local = useBotStore.getState().telegram.token;
          if (local) await connect(local);
        }
      } catch {
        /* dashboard is optional; Telegram webhook stays live */
      }
    })();
  }, [connect]);

  useEffect(() => {
    if (!telegram.connected) return;
    let cancelled = false;
    async function pull() {
      if (cancelled) return;
      try {
        const feed = await getLiveFeed();
        if (cancelled) return;
        applyStatus(feed);
        if (feed.messages.length || feed.members.some((m) => m.role !== "bot") || feed.operators.length) {
          const humans = feed.members.filter((m) => m.role !== "bot");
          const current = useBotStore.getState();
          useBotStore.getState().ingestLive({
            members: humans.length ? feed.members : current.members,
            messages: feed.messages.length ? feed.messages : current.messages,
            logs: feed.logs.length ? feed.logs : current.logs,
            chatId: feed.chatId,
            chatTitle: feed.chatTitle,
            offset: current.telegram.offset,
            operators: feed.operators,
          });
        }
      } catch {
        /* next tick */
      }
      if (!cancelled) window.setTimeout(pull, 1600);
    }
    void pull();
    return () => {
      cancelled = true;
    };
  }, [telegram.connected]);

  return { connect, disconnect, forget, sendLive, liveModerate };
}

export type TelegramLive = ReturnType<typeof useTelegramLive>;
