import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  applyModeration,
  applyUserText,
  patchSettings,
  simulateJoin,
  simulateSpam,
  verifyCaptcha,
} from "./engine";
import { createSeedState, emptyTelegram } from "./seed";
import type { BotState, EngineNotice, GroupSettings, Member, Operator, TelegramLink } from "./types";
import { uid } from "@/lib/utils";
import { readStoredToken, writeStoredToken } from "@/lib/telegram/token";

type ModAction = "warn" | "mute" | "kick" | "ban" | "unmute" | "unban" | "unwarn" | "promote" | "demote";

interface BotStore extends BotState {
  lastNotice: EngineNotice | null;
  setActingAs: (id: string) => void;
  send: (text: string) => EngineNotice | undefined;
  moderate: (action: ModAction, targetId: string, extra?: string) => EngineNotice | undefined;
  join: () => EngineNotice | undefined;
  spam: () => EngineNotice | undefined;
  verify: (memberId: string) => EngineNotice | undefined;
  updateSettings: (patch: Partial<GroupSettings>) => void;
  toggleLock: (key: keyof BotState["locks"]) => void;
  resetDemo: () => void;
  clearNotice: () => void;
  setNotice: (notice: EngineNotice | null) => void;
  patchTelegram: (patch: Partial<TelegramLink>) => void;
  loadTelegramToken: () => void;
  ingestLive: (patch: {
    members: Member[];
    messages: BotState["messages"];
    logs: BotState["logs"];
    chatId: number | null;
    chatTitle: string | null;
    offset: number;
    operators?: Operator[];
  }) => void;
  addOperator: (username: string, asOwner?: boolean) => EngineNotice | undefined;
  removeOperator: (username: string) => void;
}

export const useBotStore = create<BotStore>()(
  persist(
    (set, get) => ({
      ...createSeedState(),
      lastNotice: null,
      setActingAs: (id) => set({ actingAsId: id }),
      send: (text) => {
        const { notice, state } = applyUserText(get(), text);
        set({ ...state, lastNotice: notice ?? null });
        return notice;
      },
      moderate: (action, targetId, extra) => {
        const { notice, state } = applyModeration(get(), action, targetId, extra);
        set({ ...state, lastNotice: notice ?? null });
        return notice;
      },
      join: () => {
        const { notice, state } = simulateJoin(get());
        set({ ...state, lastNotice: notice ?? null });
        return notice;
      },
      spam: () => {
        const { notice, state } = simulateSpam(get());
        set({ ...state, lastNotice: notice ?? null });
        return notice;
      },
      verify: (memberId) => {
        const { notice, state } = verifyCaptcha(get(), memberId);
        set({ ...state, lastNotice: notice ?? null });
        return notice;
      },
      updateSettings: (patch) => set(patchSettings(get(), patch)),
      toggleLock: (key) =>
        set((s) => ({
          locks: { ...s.locks, [key]: !s.locks[key] },
        })),
      resetDemo: () => {
        const telegram = get().telegram;
        set({ ...createSeedState(), telegram, lastNotice: { tone: "info", text: "Demo reset." } });
      },
      clearNotice: () => set({ lastNotice: null }),
      setNotice: (notice) => set({ lastNotice: notice }),
      patchTelegram: (patch) =>
        set((s) => {
          const telegram = { ...s.telegram, ...patch };
          if (patch.token !== undefined) writeStoredToken(patch.token);
          return { telegram };
        }),
      loadTelegramToken: () => {
        const token = readStoredToken();
        set((s) => {
          const operators = s.operators.some((op) => op.username === "predicttherise")
            ? s.operators
            : [{ username: "predicttherise", role: "owner" as const }, ...s.operators];
          return {
            operators,
            telegram: token ? { ...s.telegram, token } : s.telegram,
          };
        });
      },
      ingestLive: (patch) =>
        set((s) => {
          const operators = patch.operators ?? s.operators;
          const liveNames = new Set(patch.members.map((m) => m.username.toLowerCase()));
          const keep = s.members.filter(
            (m) =>
              operators.some((op) => op.username === m.username.toLowerCase()) &&
              !liveNames.has(m.username.toLowerCase()),
          );
          const members = [
            ...keep,
            ...patch.members.map((m) => {
              const op = operators.find((o) => o.username === m.username.toLowerCase());
              return op ? { ...m, role: op.role } : m;
            }),
          ];
          return {
            members,
            messages: patch.messages,
            logs: patch.logs,
            operators,
            telegram: {
              ...s.telegram,
              chatId: patch.chatId ?? s.telegram.chatId,
              chatTitle: patch.chatTitle ?? s.telegram.chatTitle,
              offset: patch.offset,
            },
          };
        }),
      addOperator: (raw, asOwner) => {
        const username = raw.replace(/^@/, "").trim().toLowerCase();
        if (!username) return { tone: "warn", text: "Enter a Telegram username." };
        const noOwner = get().operators.every((op) => op.role !== "owner");
        const role: Operator["role"] = asOwner || noOwner ? "owner" : "authorised";
        const operators = [
          ...get().operators.filter((op) => op.username !== username),
          { username, role },
        ];
        const existing = get().members.find((m) => m.username.toLowerCase() === username);
        if (existing) {
          set((s) => ({
            operators,
            members: s.members.map((m) => (m.id === existing.id ? { ...m, role } : m)),
            lastNotice: {
              tone: "ok",
              text: `@${username} is now ${role}. They do not need to be a Telegram admin.`,
            },
          }));
          return get().lastNotice ?? undefined;
        }
        const member: Member = {
          id: uid("op"),
          username,
          displayName: username,
          role,
          status: "active",
          warns: 0,
          mutedUntil: null,
          joinedAt: Date.now(),
          lastActiveAt: Date.now(),
          avatar: "steel",
          pendingCaptcha: false,
        };
        set((s) => ({
          operators,
          members: [...s.members, member],
          lastNotice: {
            tone: "ok",
            text: `@${username} is now ${role}. Bastion will run admin tasks for them — they do not need to be a group admin.`,
          },
        }));
        return get().lastNotice ?? undefined;
      },
      removeOperator: (raw) => {
        const username = raw.replace(/^@/, "").trim().toLowerCase();
        set((s) => ({
          operators: s.operators.filter((op) => op.username !== username),
          members: s.members.map((m) =>
            m.username.toLowerCase() === username && m.role !== "bot" ? { ...m, role: "member" as const } : m,
          ),
          lastNotice: { tone: "info", text: `@${username} can no longer command Bastion.` },
        }));
      },
    }),
    {
      name: "bastion-demo-v2",
      skipHydration: true,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<BotState>;
        return {
          ...current,
          ...p,
          operators: Array.isArray(p.operators) ? p.operators : current.operators,
          telegram: {
            ...emptyTelegram(),
            ...p.telegram,
            token: current.telegram.token,
            connected: false,
            connecting: false,
            error: null,
          },
        };
      },
      partialize: (s) => ({
        members: s.members,
        messages: s.messages,
        logs: s.logs,
        settings: s.settings,
        actingAsId: s.actingAsId,
        locks: s.locks,
        nextJoinSerial: s.nextJoinSerial,
        operators: s.operators,
        telegram: {
          ...emptyTelegram(),
          offset: s.telegram.offset,
          chatId: s.telegram.chatId,
          chatTitle: s.telegram.chatTitle,
          botUsername: s.telegram.botUsername,
          botName: s.telegram.botName,
          botId: s.telegram.botId,
        },
      }),
    },
  ),
);
