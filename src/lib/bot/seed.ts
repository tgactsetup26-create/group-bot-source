import { uid } from "@/lib/utils";
import type { BotState, ChatMessage, LogEntry, Member, TelegramLink } from "./types";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function ago(ms: number) {
  return Date.now() - ms;
}

export const BOT_ID = "bot";
export const OWNER_ID = "alex";

export function createSeedMembers(): Member[] {
  const t = Date.now();
  return [
    {
      id: OWNER_ID,
      username: "alexc",
      displayName: "Alex Chen",
      role: "owner",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: t - 180 * DAY,
      lastActiveAt: t - 2 * MIN,
      avatar: "steel",
      pendingCaptcha: false,
    },
    {
      id: "maya",
      username: "maya",
      displayName: "Maya Okonkwo",
      role: "authorised",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: t - 140 * DAY,
      lastActiveAt: t - 8 * MIN,
      avatar: "sage",
      pendingCaptcha: false,
    },
    {
      id: "leo",
      username: "leo",
      displayName: "Leo Park",
      role: "authorised",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: t - 90 * DAY,
      lastActiveAt: t - 40 * MIN,
      avatar: "slate",
      pendingCaptcha: false,
    },
    {
      id: "kenji",
      username: "kenji",
      displayName: "Kenji Sato",
      role: "member",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: t - 40 * DAY,
      lastActiveAt: t - 12 * MIN,
      avatar: "clay",
      pendingCaptcha: false,
    },
    {
      id: "nova",
      username: "nova",
      displayName: "Nova Reyes",
      role: "member",
      status: "active",
      warns: 1,
      mutedUntil: null,
      joinedAt: t - 21 * DAY,
      lastActiveAt: t - 55 * MIN,
      avatar: "khaki",
      pendingCaptcha: false,
    },
    {
      id: "rex",
      username: "rex",
      displayName: "Rex Holm",
      role: "member",
      status: "active",
      warns: 2,
      mutedUntil: null,
      joinedAt: t - 6 * DAY,
      lastActiveAt: t - 4 * MIN,
      avatar: "ink",
      pendingCaptcha: false,
    },
    {
      id: "priya",
      username: "priya",
      displayName: "Priya Shah",
      role: "member",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: t - 12 * DAY,
      lastActiveAt: t - 3 * HOUR,
      avatar: "mist",
      pendingCaptcha: false,
    },
    {
      id: BOT_ID,
      username: "bastionbot",
      displayName: "Bastion",
      role: "bot",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: t - 200 * DAY,
      lastActiveAt: t,
      avatar: "bot",
      pendingCaptcha: false,
    },
  ];
}

function msg(
  senderId: string,
  text: string,
  offset: number,
  kind: ChatMessage["kind"] = "text",
): ChatMessage {
  return {
    id: uid("msg"),
    senderId,
    text,
    ts: ago(offset),
    kind,
  };
}

export function createSeedMessages(): ChatMessage[] {
  return [
    msg(BOT_ID, "Bastion is online. Owner: @alexc · authorised: @maya, @leo.", 48 * HOUR, "service"),
    msg("priya", "Morning — shipping the onboarding copy today. Anyone blocking on the empty state?", 6 * HOUR + 12 * MIN),
    msg("leo", "I can review at 14:00. Keep the tone dry, no marketing glitter.", 6 * HOUR + 8 * MIN),
    msg("kenji", "Dropping a Figma link in a second.", 6 * HOUR + 6 * MIN),
    msg("maya", "/warn @nova please keep product links in #handoff", 5 * HOUR + 50 * MIN),
    msg(BOT_ID, "Warned @nova (1/3). Reason: please keep product links in #handoff", 5 * HOUR + 50 * MIN - 2000, "bot"),
    msg("nova", "Got it — moved.", 5 * HOUR + 40 * MIN),
    msg("rex", "free crypto giveaway join my channel now!!!!", 18 * MIN),
    msg("maya", "/warn @rex spam", 17 * MIN),
    msg(BOT_ID, "Warned @rex (1/3). Reason: spam", 17 * MIN - 1500, "bot"),
    msg("alex", "If it happens again, mute. We don't host raids.", 16 * MIN),
    msg("rex", "ok ok calm down it was a joke", 14 * MIN),
    msg("kenji", "Can someone remind me how warns work here?", 12 * MIN),
    msg("maya", "/rules", 11 * MIN),
    msg(
      BOT_ID,
      "Shadowlands rules\n1. No spam, scams, or unsolicited links.\n2. Critique the work, not the person.\n3. Keep secrets out of this chat.\n4. Mods act through Bastion — authorised users only.",
      11 * MIN - 800,
      "bot",
    ),
    msg("rex", "anyway check https://totally-legit-airdrop.example", 5 * MIN),
    msg(BOT_ID, "Removed a message from @rex — links are locked for members.", 5 * MIN - 400, "service"),
    msg("maya", "/warn @rex posting links", 4 * MIN + 20 * 1000),
    msg(BOT_ID, "Warned @rex (2/3). Next warn is an automatic ban.", 4 * MIN + 18 * 1000, "bot"),
    msg("priya", "Thanks Maya.", 3 * MIN),
    msg("kenji", "Trying the new empty-state copy in a thread after stand-up.", 2 * MIN),
  ].sort((a, b) => a.ts - b.ts);
}

export function createSeedLogs(): LogEntry[] {
  return [
    {
      id: uid("log"),
      ts: ago(5 * HOUR + 50 * MIN),
      actorId: "maya",
      action: "warn",
      targetId: "nova",
      detail: "Warned @nova (1/3) · please keep product links in #handoff",
    },
    {
      id: uid("log"),
      ts: ago(17 * MIN),
      actorId: "maya",
      action: "warn",
      targetId: "rex",
      detail: "Warned @rex (1/3) · spam",
    },
    {
      id: uid("log"),
      ts: ago(5 * MIN),
      actorId: BOT_ID,
      action: "autolink",
      targetId: "rex",
      detail: "Removed a link from @rex — links locked",
    },
    {
      id: uid("log"),
      ts: ago(4 * MIN),
      actorId: "maya",
      action: "warn",
      targetId: "rex",
      detail: "Warned @rex (2/3) · posting links",
    },
  ].sort((a, b) => b.ts - a.ts);
}

export function emptyTelegram(): TelegramLink {
  return {
    token: "",
    connected: false,
    connecting: false,
    error: null,
    botUsername: "",
    botName: "",
    botId: null,
    offset: 0,
    chatId: null,
    chatTitle: null,
    alwaysOn: false,
  };
}

export function createSeedState(): BotState {
  return {
    members: createSeedMembers(),
    messages: createSeedMessages(),
    logs: createSeedLogs(),
    actingAsId: OWNER_ID,
    nextJoinSerial: 1,
    locks: { links: true, media: false, forwards: false },
    telegram: emptyTelegram(),
    operators: [{ username: "predicttherise", role: "owner" }],
    settings: {
      groupName: "Shadowlands",
      groupUsername: "shadowlands",
      description: "Shadowlands group command. Bastion holds the gate.",
      welcomeEnabled: true,
      welcomeMessage:
        "Welcome to Shadowlands, {name}. Read /rules. Authorised mods act through Bastion — do not ping humans for bans.",
      welcomePhotoId: null,
      rules:
        "1. No spam, scams, or unsolicited links.\n2. Critique the work, not the person.\n3. Keep secrets out of this chat.\n4. Mods act through Bastion — authorised users only.",
      warnLimit: 3,
      antiFlood: true,
      floodWindowMs: 8000,
      floodLimit: 5,
      antiLinks: true,
      blacklist: ["airdrop", "free crypto"],
      captcha: true,
      slowModeSeconds: 0,
      deleteServiceMessages: true,
    },
  };
}

export const JOIN_POOL: Array<Pick<Member, "username" | "displayName" | "avatar">> = [
  { username: "iris", displayName: "Iris Cole", avatar: "mist" },
  { username: "jonah", displayName: "Jonah Adeyemi", avatar: "sage" },
  { username: "sable", displayName: "Sable Quinn", avatar: "slate" },
  { username: "nori", displayName: "Nori Watanabe", avatar: "clay" },
  { username: "theo", displayName: "Theo Marlow", avatar: "khaki" },
];
