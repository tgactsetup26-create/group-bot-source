import {
  canActOn,
  canRun,
  durationFromArgs,
  findMember,
  helpText,
  isOwnerOnlyCommand,
  isPrivileged,
} from "@/lib/bot/engine";
import { BOT_ID } from "@/lib/bot/seed";
import type {
  BotState,
  ChatMessage,
  EngineNotice,
  LogEntry,
  Member,
  Role,
} from "@/lib/bot/types";
import { uid } from "@/lib/utils";

const URL_RE = /https?:\/\/[^\s]+|t\.me\/[^\s]+/i;
const AVATARS = ["steel", "sage", "slate", "clay", "khaki", "ink", "mist"] as const;

export type InviteHint = {
  id: string;
  chatId: number;
  title: string;
  link: string;
  approval: boolean;
  ttlLabel: string;
  expireAt?: number | null;
  revoked?: boolean;
};

export type GroupWelcome = {
  text: string;
  photoId: string | null;
  enabled?: boolean;
};

export type GroupProfile = {
  chatId: number;
  userId: number;
  username: string;
  displayName: string;
  role: string;
  status: string;
  warns: number;
  mutedUntil: number | null;
  joinedAt: number;
  lastActiveAt: number;
  bannedAt: number | null;
  warnedAt: number | null;
  media: "free" | "jailed" | null;
  mediaAt: number | null;
  telegramAdmin: boolean | null;
  telegramAdminAt: number | null;
  authorisedAt: number | null;
};

export type WelcomeSetup = {
  step: "group" | "text" | "photo";
  chatId?: number;
  text?: string;
};

export type LiveHints = {
  owners?: string[];
  authorised?: string[];
  operatorIds?: Record<string, number>;
  groups?: { id: number; title: string }[];
  invites?: InviteHint[];
  botUsername?: string;
  welcomeSetup?: Record<string, WelcomeSetup>;
  rulesPending?: Record<string, number>;
  groupRules?: Record<string, string>;
  welcomes?: Record<string, GroupWelcome>;
  linkLocks?: number[];
  recentLinks?: { chatId: number; key: string; at: number }[];
  blockedLinks?: string[];
  jailOn?: number[];
  lockdowns?: number[];
  joinBurst?: { chatId: number; at: number[]; userIds?: number[] }[];
  groupAdmins?: { chatId: number; username: string; telegramId?: number }[];
  zombieOn?: number[];
  zombieScan?: { chatId: number; at: number }[];
  screenOn?: number[];
  screenStarted?: { chatId: number; at: number }[];
  screenScan?: { chatId: number; at: number }[];
  screenRetry?: { chatId: number; at: number }[];
  screenCaught?: number[];
  screenExcept?: string[];
  prebans?: { chatId: number; userId: number; at?: number }[];
  profiles?: GroupProfile[];
};

export type TelegramUser = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};

export type TelegramChat = {
  id: number;
  type: string;
  title?: string;
  is_forum?: boolean;
};

export type TelegramMessage = {
  message_id: number;
  date: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
  caption?: string;
  reply_to_message?: TelegramMessage;
  new_chat_members?: TelegramUser[];
  left_chat_member?: TelegramUser;
  new_chat_title?: string;
  migrate_to_chat_id?: number;
  photo?: { file_id: string; width?: number; height?: number }[];
  document?: { file_id: string; mime_type?: string };
  entities?: { type?: string; offset?: number; length?: number; url?: string }[];
  caption_entities?: { type?: string; offset?: number; length?: number; url?: string }[];
  message_thread_id?: number;
  is_topic_message?: boolean;
  via_bot?: TelegramUser;
  external_reply?: {
    message_id?: number;
    origin?: {
      type?: string;
      sender_user?: TelegramUser;
      sender_user_name?: string;
    };
  };
};

export type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: {
    id: string;
    from: TelegramUser;
    data?: string;
    message?: TelegramMessage;
  };
  my_chat_member?: {
    chat: TelegramChat;
    from: TelegramUser;
    old_chat_member?: { user: TelegramUser; status: string };
    new_chat_member: { user: TelegramUser; status: string };
  };
  chat_member?: {
    chat: TelegramChat;
    from: TelegramUser;
    old_chat_member?: { user: TelegramUser; status: string };
    new_chat_member: { user: TelegramUser; status: string };
  };
  chat_join_request?: {
    chat: TelegramChat;
    from: TelegramUser;
  };
};

export type TelegramApiCall = {
  method: string;
  params: Record<string, unknown>;
  ignoreError?: boolean;
  ephemeral?: boolean;
  ephemeralMs?: number;
  followUpDm?: number;
  inviteNote?: string;
  dedupeKey?: string;
  saveWelcome?: boolean;
  welcomeReset?: boolean;
  fallbackText?: string;
  prebanOk?: boolean;
  listPicker?: "invite" | "revoke" | "links" | "promote" | "demote" | "leave" | "welcomeoff" | "welcomeon" | "grpadmin" | "delgrpadmin" | "lock" | "restore";
  pickerUserId?: number;
  pickerUser?: string;
  pickerChats?: number[];
  setGroupAdmin?: { op: "add" | "del"; chatId: number; username: string; telegramId?: number };
  setTag?: { chatId: number; userId: number; title: string; label: string };
  liveMember?: { chatId: number; userId: number }[];
  leaveGroup?: { chatId: number; title: string; dm: number };
  resolveUsername?: { name: string; command: "gbl" | "ungbl" | "info" | "ban" | "kick" | "unban"; chatId: number; chatTitle?: string; threadId?: number };
  lookupGroupAdmin?: { op: "add" | "del"; chatId: number; userId: number; title: string };
  setOperator?: { username: string; role: "authorised" | "member"; telegramId?: number };
  joinDecision?: {
    chatId: number;
    userId: number;
    accept: boolean;
    dm: number;
    messageId?: number;
    label: string;
    note?: string;
  };
  guardDecline?: {
    chatId: number;
    userId: number;
    title: string;
    label: string;
    why: string;
    ownerId?: number;
  };
  recordRefusal?: { chatId: number; userId: number; title: string; reason: string };
  kickAfter?: boolean;
  threadId?: number;
  confirmText?: string;
  confirmUser?: string;
  rankAction?: "demote";
  sweepDeleted?: { chatId: number; title: string; replyChat: number };
  sweepScreen?: { chatId: number; title: string; startedAt: number; catchup?: boolean };
  screenCapture?: { chatId: number; title: string };
  screenWatch?: { chatId: number; userId: number };
  deletePriorScreen?: number;
  unscreen?: boolean;
  wipeChat?: { chatId: number; fromId: number; title: string; ownerDm: number | null };
  globalBan?: { userId: number; replyChat: number; threadId?: number };
  globalUnban?: { userId: number; replyChat: number; threadId?: number };
  lockdown?: { op: "lock" | "restore"; chatId: number; title: string; threadId?: number; notify?: number };
  raidLock?: { chatId: number; title: string; joins: number; userIds: number[]; links: { chatId: number; link: string }[]; simulate?: boolean };
  inviteSave?: {
    chatId: number;
    title: string;
    approval: boolean;
    ttlLabel: string;
    createdBy: string;
    expireAt: number | null;
  };
};

export type LiveBatch = {
  members: Member[];
  messages: ChatMessage[];
  logs: LogEntry[];
  calls: TelegramApiCall[];
  notices: EngineNotice[];
  chatId: number | null;
  chatTitle: string | null;
  groups: { id: number; title: string }[];
  invites: InviteHint[];
  settings: BotState["settings"];
  welcomeSetup: Record<string, WelcomeSetup>;
  rulesPending: Record<string, number>;
  groupRules: Record<string, string>;
  welcomes: Record<string, GroupWelcome>;
  linkLocks: number[];
  linkPosts: { chatId: number; key: string; at: number }[];
  blockedLinks: string[];
  jailOn: number[];
  zombieOn: number[];
  zombieScan: { chatId: number; at: number }[];
  screenOn: number[];
  screenStarted: { chatId: number; at: number }[];
  screenScan: { chatId: number; at: number }[];
  screenRetry: { chatId: number; at: number }[];
  screenCaught: number[];
  screenExcept: string[];
  joinBurst: { chatId: number; at: number[]; userIds: number[] }[];
  prebans: { chatId: number; userId: number; at?: number }[];
  prebanOps: { op: "add" | "del"; chatId: number; userId: number; at?: number }[];
  profiles: GroupProfile[];
};

function displayName(u: TelegramUser) {
  return [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || `user ${u.id}`;
}

function foldGroupTitle(title: string) {
  const small: Record<number, string> = {
    0x1d00: "a", 0x0299: "b", 0x1d04: "c", 0x1d05: "d", 0x1d07: "e", 0xa730: "f", 0x0262: "g",
    0x029c: "h", 0x026a: "i", 0x1d0a: "j", 0x1d0b: "k", 0x029f: "l", 0x1d0d: "m", 0x0274: "n",
    0x1d0f: "o", 0x1d18: "p", 0x01eb: "q", 0x0280: "r", 0xa731: "s", 0x1d1b: "t", 0x1d1c: "u",
    0x1d20: "v", 0x1d21: "w", 0x028f: "y", 0x1d22: "z",
  };
  let out = "";
  for (const ch of title) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 48 && cp <= 57) out += ch;
    else if (cp >= 65 && cp <= 90) out += String.fromCharCode(cp + 32);
    else if (cp >= 97 && cp <= 122) out += ch;
    else if (cp >= 0xff21 && cp <= 0xff3a) out += String.fromCharCode(cp - 0xff21 + 97);
    else if (cp >= 0xff41 && cp <= 0xff5a) out += String.fromCharCode(cp - 0xff41 + 97);
    else if (small[cp]) out += small[cp];
    else if (cp >= 0x1d400 && cp <= 0x1d6a3) {
      const ranges: [number, number, number][] = [
        [0x1d400, 26, 65], [0x1d41a, 26, 97],
        [0x1d434, 26, 65], [0x1d44e, 7, 97], [0x1d456, 18, 105],
        [0x1d468, 26, 65], [0x1d482, 26, 97],
        [0x1d4d0, 26, 65], [0x1d4ea, 26, 97],
        [0x1d56c, 26, 65], [0x1d586, 26, 97],
        [0x1d5a0, 26, 65], [0x1d5ba, 26, 97],
        [0x1d5d4, 26, 65], [0x1d5ee, 26, 97],
        [0x1d608, 26, 65], [0x1d622, 26, 97],
        [0x1d63c, 26, 65], [0x1d656, 26, 97],
        [0x1d670, 26, 65], [0x1d68a, 26, 97],
      ];
      for (const [start, len, base] of ranges) {
        if (cp >= start && cp < start + len) {
          out += String.fromCharCode(base + (cp - start)).toLowerCase();
          break;
        }
      }
    }
  }
  return out;
}

const LINKSHARE_ID = -1003707592342;

export function isLinkshare(chatId?: number, title?: string) {
  if (chatId === LINKSHARE_ID) return true;
  const folded = foldGroupTitle(title || "");
  return folded.includes("linkshare") || (folded.includes("share") && folded.includes("shadowland"));
}

export function joinLooksNormal(user: TelegramUser, ignoreUsername = false) {
  const username = (user.username || "").replace(/^@/, "").trim();
  if (!username && !ignoreUsername) return { ok: false, why: "No username" };
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  const letters = name.match(/\p{L}/gu) ?? [];
  if (letters.length < 3) return { ok: false, why: "Name is too short" };
  const symbols = name.match(/[^\p{L}\p{N}\s.'’-]/gu) ?? [];
  if (symbols.length > letters.length) return { ok: false, why: "Name is not a normal name" };
  if (/https?:|t\.me|telegram\.me|www\./i.test(name)) return { ok: false, why: "Name looks like a link" };
  const folded = letters.map((ch) => ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
  if (new Set(folded).size < 2) return { ok: false, why: "Name is a repeated letter" };
  const latin = folded.filter((ch) => ch >= "a" && ch <= "z");
  if (latin.length === folded.length && latin.length >= 3 && !/[aeiouy]/.test(latin.join(""))) {
    return { ok: false, why: "Name is not a normal name" };
  }
  return { ok: true, why: "" };
}

function linkKey(raw: string) {
  let value = raw.trim().replace(/[)\].,;!?]+$/g, "");
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = `https://${value.replace(/^\/+/, "")}`;
  try {
    const url = new URL(value);
    let host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "telegram.me" || host === "telegram.dog") host = "t.me";
    const invite = /^\/(?:\+|joinchat\/)/i.test(url.pathname);
    const path = (invite ? url.pathname : url.pathname.toLowerCase()).replace(/\/+$/, "");
    if (!path || path === "/") return "";
    return `${host}${path}`.slice(0, 500);
  } catch {
    return "";
  }
}

function blockedRule(blocked: Set<string>, chatId: number, key: string) {
  const prefix = `${chatId}\n`;
  const channel = (value: string) => value.replace(/^t\.me\/(?:s\/)?/i, "");
  for (const entry of blocked) {
    if (!entry.startsWith(prefix)) continue;
    const rule = entry.slice(prefix.length);
    if (!rule || rule.startsWith("__")) continue;
    if (key === rule || key.startsWith(`${rule}/`)) return rule;
    if (rule.startsWith("t.me/") && key.startsWith("t.me/")) {
      const left = channel(rule);
      const right = channel(key);
      if (right === left || right.startsWith(`${left}/`)) return rule;
    }
  }
  return "";
}

function linksInMessage(msg: TelegramMessage) {
  const text = msg.text || msg.caption || "";
  const found = new Set<string>();
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+|(?:t\.me|telegram\.me|telegram\.dog)\/[^\s<>]+/gi)) {
    const key = linkKey(match[0]);
    if (key) found.add(key);
  }
  for (const entity of [...(msg.entities ?? []), ...(msg.caption_entities ?? [])]) {
    if (entity.type === "text_link" && entity.url) {
      const key = linkKey(entity.url);
      if (key) found.add(key);
    } else if (entity.type === "url" && text) {
      const raw = text.slice(entity.offset ?? 0, (entity.offset ?? 0) + (entity.length ?? 0));
      const key = linkKey(raw);
      if (key) found.add(key);
    }
  }
  return [...found];
}

function htmlMention(actor: Member) {
  const name = (actor.displayName || actor.username || "member")
    .replace(/&/g, "&" + "amp;")
    .replace(/</g, "&" + "lt;")
    .replace(/>/g, "&" + "gt;");
  if (actor.telegramId) return `<a href="tg://user?id=${actor.telegramId}">${name}</a>`;
  return name;
}

function tgId(userId: number) {
  return `tg_${userId}`;
}

function avatarFor(id: number) {
  return AVATARS[Math.abs(id) % AVATARS.length]!;
}

function resolveRole(
  existing: Role | undefined,
  username: string,
  userId: number,
  hints?: LiveHints,
): Role {
  const uname = username.toLowerCase();
  if (hints?.owners?.some((n) => n.toLowerCase() === uname)) return "owner";
  const ids = hints?.operatorIds ?? {};
  for (const [name, id] of Object.entries(ids)) {
    if (id === userId && hints?.owners?.some((n) => n.replace(/^@/, "").trim().toLowerCase() === name)) return "owner";
  }
  if (hints?.authorised?.some((n) => n.toLowerCase() === uname)) return "authorised";
  for (const [name, id] of Object.entries(ids)) {
    if (id === userId && hints?.authorised?.some((n) => n.replace(/^@/, "").trim().toLowerCase() === name)) return "authorised";
  }
  if (existing === "bot") return "bot";
  return "member";
}

function upsertUser(
  members: Member[],
  user: TelegramUser,
  hints?: LiveHints,
): Member[] {
  if (user.is_bot) return members;
  const id = tgId(user.id);
  const existing = members.find((m) => m.id === id || m.telegramId === user.id);
  const username = (user.username || existing?.username || `user${user.id}`).toLowerCase();
  const role = resolveRole(existing?.role, username, user.id, hints);
  if (existing) {
    return members.map((m) =>
      m.id === existing.id
        ? {
            ...m,
            telegramId: user.id,
            username,
            displayName: displayName(user),
            role,
            lastActiveAt: Date.now(),
          }
        : m,
    );
  }
  const named = members.find(
    (m) => m.username.toLowerCase() === username && m.role !== "bot" && !m.telegramId,
  );
  if (named) {
    return members.map((m) =>
      m.id === named.id
        ? {
            ...m,
            telegramId: user.id,
            displayName: displayName(user),
            role: resolveRole(named.role, username, user.id, hints),
            lastActiveAt: Date.now(),
          }
        : m,
    );
  }
  const member: Member = {
    id,
    telegramId: user.id,
    username,
    displayName: displayName(user),
    role,
    status: "active",
    warns: 0,
    mutedUntil: null,
    joinedAt: Date.now(),
    lastActiveAt: Date.now(),
    avatar: avatarFor(user.id),
    pendingCaptcha: false,
  };
  return [...members, member];
}

function actorOf(members: Member[], user: TelegramUser | undefined): Member | undefined {
  if (!user) return undefined;
  return members.find(
    (m) =>
      m.telegramId === user.id ||
      m.id === tgId(user.id) ||
      (user.username && m.username.toLowerCase() === user.username.toLowerCase()),
  );
}

function numericUserId(token: string | undefined): number | undefined {
  if (!token || !/^\d{5,15}$/.test(token)) return undefined;
  const id = Number(token);
  return Number.isSafeInteger(id) ? id : undefined;
}

function memberByTelegramId(members: Member[], id: number) {
  return members.find((m) => m.role !== "bot" && (m.telegramId === id || m.id === tgId(id)));
}

function stubForId(id: number): Member {
  return {
    id: tgId(id),
    telegramId: id,
    username: String(id),
    displayName: `user ${id}`,
    role: "member",
    status: "active",
    warns: 0,
    mutedUntil: null,
    joinedAt: Date.now(),
    lastActiveAt: Date.now(),
    avatar: avatarFor(id),
    pendingCaptcha: false,
  };
}

function isForumService(msg?: TelegramMessage) {
  if (!msg) return false;
  return (
    "forum_topic_created" in msg ||
    "forum_topic_edited" in msg ||
    "forum_topic_reopened" in msg ||
    "forum_topic_closed" in msg
  );
}

function commandReply(msg: TelegramMessage): { user?: TelegramUser; message?: TelegramMessage; messageId?: number } {
  const replied = msg.reply_to_message;
  if (replied && !isForumService(replied)) {
    const from = replied.from && !replied.from.is_bot ? replied.from : undefined;
    return { user: from, message: replied, messageId: replied.message_id };
  }
  const quoted = msg.external_reply?.origin?.sender_user;
  const user = quoted && !quoted.is_bot ? quoted : undefined;
  const messageId = msg.external_reply?.message_id;
  if (user || messageId) return { user, messageId };
  return {};
}

function commandReplyUser(msg: TelegramMessage) {
  return commandReply(msg).user;
}

function resolveTarget(
  members: Member[],
  token: string | undefined,
  reply?: TelegramUser,
): Member | undefined {
  const named = token?.replace(/^@/, "").trim();
  if (named) return findMember(members, token);
  if (reply && !reply.is_bot) {
    return (
      actorOf(members, reply) ??
      findMember(members, reply.username) ?? {
        ...stubForId(reply.id),
        username: (reply.username || `user${reply.id}`).toLowerCase(),
        displayName: displayName(reply),
      }
    );
  }
  return undefined;
}

function groupPostLink(chatId: number, messageId: number) {
  const id = String(chatId);
  if (id.startsWith("-100")) return `https://t.me/c/${id.slice(4)}/${messageId}`;
  return "";
}

function mediaPermissions(allowed: boolean) {
  return {
    can_send_messages: true,
    can_send_audios: allowed,
    can_send_documents: allowed,
    can_send_photos: allowed,
    can_send_videos: allowed,
    can_send_video_notes: allowed,
    can_send_voice_notes: allowed,
    can_send_polls: allowed,
    can_send_other_messages: allowed,
    can_add_web_page_previews: allowed,
    can_invite_users: true,
  };
}

function mutePermissions(on: boolean) {
  return {
    can_send_messages: !on,
    can_send_audios: !on,
    can_send_documents: !on,
    can_send_photos: !on,
    can_send_videos: !on,
    can_send_video_notes: !on,
    can_send_voice_notes: !on,
    can_send_polls: !on,
    can_send_other_messages: !on,
    can_add_web_page_previews: !on,
  };
}

function rankTarget(msg: TelegramMessage, actor: Member, target: Member | undefined, args: string[]) {
  const hit = commandReply(msg);
  const from = hit.user;
  // A bare /promote in a topic is not a reply to a person. Telegram attaches the
  // topic header, which has no member id. A real reply still has that member.
  if (!args[0] && from && from.id !== msg.from?.id) {
    const matched =
      target && (target.telegramId === from.id || target.id === tgId(from.id)) ? target : undefined;
    const person =
      matched ??
      ({
        ...stubForId(from.id),
        username: (from.username || `user${from.id}`).toLowerCase(),
        displayName: displayName(from),
      } as Member);
    const label = from.username ? `@${from.username}` : person.displayName;
    return { person, userId: from.id as number | undefined, label, replyMissing: false };
  }
  const person = args[0] ? (target ?? actor) : actor;
  const userId = person.id === actor.id ? msg.from?.id : person.telegramId;
  const label =
    person.id === actor.id ? `@${msg.from?.username || person.username}` : `@${person.username}`;
  return { person, userId, label, replyMissing: false };
}

function telegramAdminRights(on: boolean, username?: string) {
  const noTags = (username || "").replace(/^@/, "").trim().toLowerCase() === "thisissilly1";
  return {
    is_anonymous: false,
    can_manage_chat: on,
    can_delete_messages: on,
    can_manage_video_chats: on,
    can_restrict_members: on,
    can_promote_members: on,
    can_change_info: on,
    can_invite_users: on,
    can_pin_messages: on,
    can_manage_topics: on,
    can_manage_tags: on && !noTags,
  };
}

function photoFileId(msg?: TelegramMessage) {
  if (!msg) return undefined;
  const sizes = msg.photo;
  if (sizes?.length) return sizes[sizes.length - 1]?.file_id;
  if (msg.document?.mime_type?.startsWith("image/") && msg.document.file_id) return msg.document.file_id;
  return undefined;
}

function welcomeCall(chatId: number, text: string, photoId?: string | null): TelegramApiCall[] {
  if (photoId && text.length > 1000) {
    return [
      {
        method: "sendPhoto",
        params: { chat_id: chatId, photo: photoId },
        saveWelcome: true,
        welcomeReset: true,
        fallbackText: text,
        ignoreError: true,
      },
      {
        method: "sendMessage",
        params: { chat_id: chatId, text },
        saveWelcome: true,
        fallbackText: text,
      },
    ];
  }
  if (photoId) {
    return [
      {
        method: "sendPhoto",
        params: { chat_id: chatId, photo: photoId, caption: text.slice(0, 1024) },
        saveWelcome: true,
        welcomeReset: true,
        fallbackText: text,
      },
    ];
  }
  return [
    {
      method: "sendMessage",
      params: { chat_id: chatId, text },
      saveWelcome: true,
      welcomeReset: true,
      fallbackText: text,
    },
  ];
}

function previewWelcome(chatId: number, text: string, photoId?: string | null): TelegramApiCall {
  const sample = text.replaceAll("{name}", "Alex");
  if (photoId) {
    return {
      method: "sendPhoto",
      params: { chat_id: chatId, photo: photoId, caption: sample.slice(0, 1024) },
    };
  }
  return {
    method: "sendMessage",
    params: { chat_id: chatId, text: sample },
  };
}

const WELCOME_TEXT_PROMPT = [
  "Send the welcome message I should post when someone joins this group.",
  "",
  "Use {name} where their name should go.",
  "",
  "Example:",
  "Welcome to Shadowlands, {name}. Read /rules.",
  "",
  "Send /cancel to stop.",
].join("\n");

function welcomeFor(
  chatId: number,
  welcomes: Record<string, GroupWelcome>,
  settings: BotState["settings"],
): GroupWelcome {
  const stored = welcomes[String(chatId)];
  if (stored) return { ...stored, enabled: stored.enabled !== false };
  return {
    text: settings.welcomeMessage,
    photoId: settings.welcomePhotoId,
    enabled: true,
  };
}

function photoPrompt(dm: number, hasCurrent: boolean): TelegramApiCall {
  return {
    method: "sendMessage",
    params: {
      chat_id: dm,
      text: hasCurrent
        ? "Got it. Now send the image to show with that welcome, or pick an option below."
        : "Got it. Now send the image to show with that welcome, or skip if you don’t want one.",
      reply_markup: markup(
        hasCurrent
          ? [
              [
                { text: "Skip — no image", data: "w:skip" },
                { text: "Keep current image", data: "w:keep" },
              ],
            ]
          : [[{ text: "Skip — no image", data: "w:skip" }]],
      ),
    },
  };
}

function blockedBot(user?: TelegramUser) {
  const name = user?.username?.replace(/^@/, "").trim().toLowerCase();
  return name === "psstrobot" || name === "xobot";
}

function replyMsg(chatId: number, text: string, replyTo?: number, keep = false): TelegramApiCall {
  const inTopic = topicThread !== undefined && chatId === topicChat;
  return {
    method: "sendMessage",
    params: {
      chat_id: chatId,
      text,
      ...(replyTo ? { reply_to_message_id: replyTo } : {}),
      ...(inTopic ? { message_thread_id: topicThread } : {}),
    },
    threadId: inTopic ? topicThread : undefined,
    ephemeral: chatId < 0 && !keep,
  };
}

function deleteMsg(chatId: number, messageId: number, ignoreError = false): TelegramApiCall {
  return { method: "deleteMessage", params: { chat_id: chatId, message_id: messageId }, ignoreError };
}

let topicThread: number | undefined;
let topicChat: number | undefined;

function markup(rows: { text: string; data: string }[][]) {
  return {
    inline_keyboard: rows.map((row) => row.map((b) => ({ text: b.text, callback_data: b.data }))),
  };
}

function joinKeyboard(chatId: number) {
  return markup([
    [
      { text: "Direct join", data: `i:j:${chatId}:0` },
      { text: "Admin approval", data: `i:j:${chatId}:1` },
    ],
  ]);
}

function ttlKeyboard(chatId: number, join: string) {
  return markup([
    [
      { text: "15 minutes", data: `i:x:${chatId}:${join}:900` },
      { text: "30 minutes", data: `i:x:${chatId}:${join}:1800` },
    ],
    [
      { text: "1 hour", data: `i:x:${chatId}:${join}:3600` },
      { text: "6 hours", data: `i:x:${chatId}:${join}:21600` },
    ],
    [
      { text: "24 hours", data: `i:x:${chatId}:${join}:86400` },
      { text: "Permanent", data: `i:x:${chatId}:${join}:0` },
    ],
  ]);
}

function usesKeyboard(chatId: number, ttl: number) {
  return markup([
    [
      { text: "1 person", data: `i:n:${chatId}:${ttl}:1` },
      { text: "5 people", data: `i:n:${chatId}:${ttl}:5` },
    ],
    [
      { text: "10 people", data: `i:n:${chatId}:${ttl}:10` },
      { text: "25 people", data: `i:n:${chatId}:${ttl}:25` },
    ],
    [{ text: "No limit", data: `i:n:${chatId}:${ttl}:0` }],
  ]);
}

function ttlLabel(seconds: number) {
  if (seconds <= 0) return "permanent";
  if (seconds < 3600) return `${Math.round(seconds / 60)} minutes`;
  if (seconds === 3600) return "1 hour";
  if (seconds < 86400) return `${Math.round(seconds / 3600)} hours`;
  if (seconds === 86400) return "24 hours";
  return `${Math.round(seconds / 86400)} days`;
}

const OWNER_NAME = "predicttherise";
const IN_CHAT = new Set(["member", "administrator", "restricted"]);

function adderIsOwner(from: TelegramUser | undefined, hints?: LiveHints) {
  if (!from) return false;
  const owners = new Set(
    (hints?.owners ?? []).map((u) => u.replace(/^@/, "").trim().toLowerCase()).filter(Boolean),
  );
  owners.add(OWNER_NAME);
  const name = from.username?.replace(/^@/, "").trim().toLowerCase();
  if (name && owners.has(name)) return true;
  const ids = hints?.operatorIds ?? {};
  for (const owner of owners) {
    if (ids[owner] && ids[owner] === from.id) return true;
  }
  return false;
}

function ownerChatId(hints?: LiveHints) {
  const ids = hints?.operatorIds ?? {};
  if (ids[OWNER_NAME]) return ids[OWNER_NAME];
  for (const owner of hints?.owners ?? []) {
    const key = owner.replace(/^@/, "").trim().toLowerCase();
    if (ids[key]) return ids[key];
  }
  return null;
}

function refuseForeignGroup(
  chatId: number,
  title: string | undefined,
  from: TelegramUser,
  hints?: LiveHints,
): TelegramApiCall[] {
  const handle = from.username ? `@${from.username}` : "no username";
  const group = title?.trim() || "Unknown group";
  const calls: TelegramApiCall[] = [
    {
      method: "sendMessage",
      params: {
        chat_id: chatId,
        text: `${handle} added me here. Only @PredictTheRise can add Bastion to groups — leaving.`,
      },
      ignoreError: true,
      dedupeKey: `leave-group:${chatId}`,
    },
    { method: "leaveChat", params: { chat_id: chatId }, ignoreError: true, dedupeKey: `leave:${chatId}` },
  ];
  const ownerId = ownerChatId(hints);
  if (ownerId) {
    calls.push({
      method: "sendMessage",
      params: {
        chat_id: ownerId,
        text: [
          "Someone tried to add Bastion to a group. I left.",
          `Group: ${group}`,
          `Chat id: ${chatId}`,
          `Who: ${handle}`,
          `User id: ${from.id}`,
        ].join("\n"),
      },
      ignoreError: true,
      dedupeKey: `leave-dm:${chatId}`,
    });
  }
  return calls;
}

function groupAdminMap(rows: { chatId: number; username: string; telegramId?: number }[]) {
  const map = new Map<number, Map<string, number>>();
  for (const row of rows) {
    const name = row.username.replace(/^@/, "").trim().toLowerCase();
    if (!name || !Number.isFinite(row.chatId)) continue;
    const bucket = map.get(row.chatId) ?? new Map<string, number>();
    bucket.set(name, row.telegramId || bucket.get(name) || 0);
    map.set(row.chatId, bucket);
  }
  return map;
}

function isGroupAdmin(
  map: Map<number, Map<string, number>>,
  chatId: number,
  member: { username?: string; telegramId?: number },
) {
  const bucket = map.get(chatId);
  if (!bucket) return false;
  const name = (member.username || "").replace(/^@/, "").trim().toLowerCase();
  if (name && bucket.has(name)) return true;
  if (!member.telegramId) return false;
  for (const id of bucket.values()) if (id === member.telegramId) return true;
  return false;
}

function adminChatIds(
  map: Map<number, Map<string, number>>,
  member: { username?: string; telegramId?: number },
) {
  const ids: number[] = [];
  for (const chatId of map.keys()) {
    if (isGroupAdmin(map, chatId, member)) ids.push(chatId);
  }
  return ids;
}

export function processUpdates(state: BotState, updates: TelegramUpdate[], hints?: LiveHints): LiveBatch {
  let members = state.members;
  let messages = state.messages;
  let logs = state.logs;
  let settings = { ...state.settings };
  const calls: TelegramApiCall[] = [];
  const notices: EngineNotice[] = [];
  let chatId = state.telegram.chatId;
  let chatTitle = state.telegram.chatTitle;
  const knownGroups = new Map<number, string>();
  for (const group of hints?.groups ?? []) {
    if (Number.isFinite(group.id)) knownGroups.set(group.id, group.title || `Group ${group.id}`);
  }
  let knownInvites: InviteHint[] = [...(hints?.invites ?? [])];
  const welcomeSetup: Record<string, WelcomeSetup> = { ...(hints?.welcomeSetup ?? {}) };
  const rulesPending: Record<string, number> = { ...(hints?.rulesPending ?? {}) };
  const groupRules: Record<string, string> = { ...(hints?.groupRules ?? {}) };
  const welcomes: Record<string, GroupWelcome> = { ...(hints?.welcomes ?? {}) };
  const welcomed = new Set<string>();
  const linkLocks = new Set<number>((hints?.linkLocks ?? []).filter((id) => Number.isFinite(id)));
  const blockedLinks = new Set<string>((hints?.blockedLinks ?? []).filter((entry) => typeof entry === "string" && entry.includes("\n")));
  const recentLinks = new Map<string, number>();
  const freshLinks: { chatId: number; key: string; at: number }[] = [];
  const linkWindow = 24 * 60 * 60 * 1000;
  for (const row of hints?.recentLinks ?? []) {
    if (!Number.isFinite(row.chatId) || !row.key || !Number.isFinite(row.at)) continue;
    if (Date.now() - row.at >= linkWindow) continue;
    recentLinks.set(`${row.chatId}\n${row.key}`, row.at);
  }
  const jailOn = new Set<number>((hints?.jailOn ?? []).filter((id) => Number.isFinite(id)));
  const lockdowns = new Set<number>((hints?.lockdowns ?? []).filter((id) => Number.isFinite(id)));
  const groupAdmins = groupAdminMap(hints?.groupAdmins ?? []);
  const zombieOn = new Set<number>((hints?.zombieOn ?? []).filter((id) => Number.isFinite(id)));
  const zombieScan = new Map<number, number>();
  for (const row of hints?.zombieScan ?? []) {
    if (Number.isFinite(row.chatId)) zombieScan.set(row.chatId, row.at || 0);
  }
  const screenOn = new Set<number>((hints?.screenOn ?? []).filter((id) => Number.isFinite(id)));
  const screenStarted = new Map<number, number>();
  const screenScan = new Map<number, number>();
  for (const row of hints?.screenStarted ?? []) {
    if (Number.isFinite(row.chatId)) screenStarted.set(row.chatId, row.at || 0);
  }
  for (const row of hints?.screenScan ?? []) {
    if (Number.isFinite(row.chatId)) screenScan.set(row.chatId, row.at || 0);
  }
  const screenCaught = new Set<number>((hints?.screenCaught ?? []).filter((id) => Number.isFinite(id)));
  const screenRetry = new Map<number, number>();
  for (const row of hints?.screenRetry ?? []) {
    if (Number.isFinite(row.chatId)) screenRetry.set(row.chatId, row.at || 0);
  }
  const screenExcept = new Set<string>((hints?.screenExcept ?? []).filter((key) => key.includes(":")));
  const queueZombie = (chatId: number, title: string, replyChat: number, quiet = false) => {
    calls.push({
      method: "getChatMember",
      params: {},
      ignoreError: true,
      dedupeKey: quiet ? `zombies:${chatId}` : undefined,
      sweepDeleted: { chatId, title, replyChat },
    });
    zombieScan.set(chatId, Date.now());
  };
  const prebanAt = new Map<string, number>();
  const prebanOps: { op: "add" | "del"; chatId: number; userId: number; at?: number }[] = [];
  const setPreban = (chatId: number, userId: number) => {
    const key = `${chatId}:${userId}`;
    const existing = prebanAt.get(key);
    if (prebanAt.has(key)) return { added: false, at: existing || 0 };
    const at = Date.now();
    prebanAt.set(key, at);
    prebanOps.push({ op: "add", chatId, userId, at });
    return { added: true, at };
  };
  const clearPreban = (chatId: number, userId: number) => {
    prebanAt.delete(`${chatId}:${userId}`);
    prebanOps.push({ op: "del", chatId, userId });
  };
  for (const row of hints?.prebans ?? []) {
    if (Number.isFinite(row.chatId) && Number.isFinite(row.userId)) {
      prebanAt.set(`${row.chatId}:${row.userId}`, row.at || 0);
    }
  }
  const profiles = new Map<string, GroupProfile>();
  for (const row of hints?.profiles ?? []) {
    if (Number.isFinite(row.chatId) && Number.isFinite(row.userId)) profiles.set(`${row.chatId}:${row.userId}`, row);
  }

  const stamp = (ts: number | null | undefined) => {
    if (!ts) return "not recorded";
    return (
      new Date(ts).toLocaleString("en-GB", {
        timeZone: "UTC",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }) + " UTC"
    );
  };

  const markProfile = (chatId: number, userId: number, patch: Partial<GroupProfile>) => {
    const key = `${chatId}:${userId}`;
    const prev = profiles.get(key);
    profiles.set(key, {
      chatId,
      userId,
      username: patch.username || prev?.username || String(userId),
      displayName: patch.displayName || prev?.displayName || `user ${userId}`,
      role: patch.role || prev?.role || "member",
      status: patch.status || prev?.status || "active",
      warns: patch.warns ?? prev?.warns ?? 0,
      mutedUntil: patch.mutedUntil === undefined ? (prev?.mutedUntil ?? null) : patch.mutedUntil,
      joinedAt: prev?.joinedAt || patch.joinedAt || Date.now(),
      lastActiveAt: patch.lastActiveAt || Date.now(),
      bannedAt: patch.bannedAt === undefined ? (prev?.bannedAt ?? null) : patch.bannedAt,
      warnedAt: patch.warnedAt === undefined ? (prev?.warnedAt ?? null) : patch.warnedAt,
      media: patch.media === undefined ? (prev?.media ?? null) : patch.media,
      mediaAt: patch.mediaAt === undefined ? (prev?.mediaAt ?? null) : patch.mediaAt,
      telegramAdmin: patch.telegramAdmin === undefined ? (prev?.telegramAdmin ?? null) : patch.telegramAdmin,
      telegramAdminAt: patch.telegramAdminAt === undefined ? (prev?.telegramAdminAt ?? null) : patch.telegramAdminAt,
      authorisedAt: patch.authorisedAt === undefined ? (prev?.authorisedAt ?? null) : patch.authorisedAt,
    });
  };

  const noteSeen = (chatId: number, member: Member) => {
    if (!member.telegramId) return;
    const prev = profiles.get(`${chatId}:${member.telegramId}`);
    markProfile(chatId, member.telegramId, {
      username: member.username,
      displayName: member.displayName,
      role: member.role,
      status: member.status !== "active" ? member.status : prev?.status || member.status,
      warns: Math.max(prev?.warns ?? 0, member.warns),
      mutedUntil: member.mutedUntil ?? prev?.mutedUntil ?? null,
      joinedAt: prev?.joinedAt || member.joinedAt,
      lastActiveAt: Date.now(),
      authorisedAt:
        prev?.authorisedAt || (member.role === "owner" || member.role === "authorised" ? Date.now() : undefined),
    });
  };

  const seenUserId = (token: string | undefined, reply?: TelegramUser) => {
    const numeric = numericUserId(token);
    if (numeric) return numeric;
    const wanted = token?.replace(/^@/, "").trim().toLowerCase();
    if (wanted) {
      const member = findMember(members, wanted);
      if (member?.telegramId) return member.telegramId;
      const row = [...profiles.values()].find((profile) => {
        const uname = profile.username.replace(/^@/, "").toLowerCase();
        const display = profile.displayName.trim().toLowerCase();
        return uname === wanted || display === wanted;
      });
      return row?.userId;
    }
    if (reply && !reply.is_bot) return reply.id;
    return undefined;
  };

  const jailed = new Set<string>();

  const append = (msg: ChatMessage) => {
    messages = [...messages, msg].slice(-400);
  };

  const failedJoinReason = (chat: TelegramChat, user: TelegramUser) => {
    if (!user || user.is_bot) return "";
    members = upsertUser(members, user, hints);
    const person = actorOf(members, user);
    if (person && (isPrivileged(person.role) || isGroupAdmin(groupAdmins, chat.id, person))) return "";
    const check = joinLooksNormal(user, isLinkshare(chat.id, chat.title || knownGroups.get(chat.id)));
    return check.ok ? "" : check.why;
  };

  const removeFailedJoiner = (chat: TelegramChat, user: TelegramUser, why: string, approver?: TelegramUser) => {
    calls.push({
      method: "banChatMember",
      params: { chat_id: chat.id, user_id: user.id, revoke_messages: false },
      ignoreError: true,
      kickAfter: true,
      recordRefusal: { chatId: chat.id, userId: user.id, title: chat.title || "", reason: why },
    });
    calls.push({
      method: "declineChatJoinRequest",
      params: { chat_id: chat.id, user_id: user.id },
      ignoreError: true,
    });
    markProfile(chat.id, user.id, {
      username: user.username,
      displayName: displayName(user),
      status: "left",
      bannedAt: null,
    });
    const ownerId = ownerChatId(hints);
    const handle = user.username ? `@${user.username}` : "no username";
    const by = approver
      ? ` Approved by ${displayName(approver)} (${approver.username ? `@${approver.username}` : "no username"}, id ${approver.id}).`
      : "";
    if (ownerId) {
      calls.push({
        method: "sendMessage",
        params: {
          chat_id: ownerId,
          text: `Kicked ${displayName(user)} (${handle}) from ${chat.title || "the group"}. ${why}.${by} They had got in, so I removed them. They can request again. Id: ${user.id}`,
        },
        ignoreError: true,
        dedupeKey: `reject:${chat.id}:${user.id}`,
      });
    }
    pushLog(BOT_ID, "join-request", `Removed ${handle} (${user.id}) from ${chat.title || chat.id} — ${why}`);
  };

  const postJoinWelcome = (chat: TelegramChat, joiners: TelegramUser[], serviceMessageId?: number) => {
    const humans = joiners.filter((u) => {
      if (u.is_bot) return false;
      const key = `${chat.id}:${u.id}`;
      if (welcomed.has(key)) return false;
      welcomed.add(key);
      return true;
    });
    if (typeof serviceMessageId === "number") {
      calls.push(deleteMsg(chat.id, serviceMessageId, true));
    }
    for (const joiner of humans) {
      members = upsertUser(members, joiner, hints);
      const seen = actorOf(members, joiner);
      if (seen) noteSeen(chat.id, seen);
      if (screenOn.has(chat.id) && joiner.id) {
        calls.push({
          method: "getChatMember",
          params: {},
          ignoreError: true,
          screenWatch: { chatId: chat.id, userId: joiner.id },
        });
      }
      append({
        id: uid("msg"),
        senderId: BOT_ID,
        text: `${displayName(joiner)} joined the group.`,
        ts: Date.now(),
        kind: "service",
      });
    }
    if (!settings.welcomeEnabled || humans.length === 0) return;
    const spec = welcomeFor(chat.id, welcomes, settings);
    if (spec.enabled === false) return;
    const names = humans.map((j) => displayName(j)).join(", ");
    const text = spec.text.replaceAll("{name}", names);
    calls.push(...welcomeCall(chat.id, text, spec.photoId));
    append({
      id: uid("msg"),
      senderId: BOT_ID,
      text,
      ts: Date.now(),
      kind: "bot",
    });
  };

  const joinBurst = new Map<number, { at: number; userId: number }[]>(
    (hints?.joinBurst ?? []).map((row) => [
      row.chatId,
      (row.at || []).map((at, i) => ({ at, userId: row.userIds?.[i] || 0 })),
    ]),
  );
  const RAID_WINDOW = 10_000;
  const RAID_COUNT = 10;
  const raided = new Set<number>();
  const noteJoinBurst = (chat: TelegramChat, userIds: number[]) => {
    const ids = userIds.filter((id) => Number.isFinite(id) && id > 0);
    if (!ids.length || lockdowns.has(chat.id) || raided.has(chat.id)) return;
    const now = Date.now();
    const recent = (joinBurst.get(chat.id) || []).filter((row) => now - row.at < RAID_WINDOW);
    for (const userId of ids) recent.push({ at: now, userId });
    joinBurst.set(chat.id, recent);
    if (recent.length < RAID_COUNT) return;
    raided.add(chat.id);
    lockdowns.add(chat.id);
    const title = chat.title || knownGroups.get(chat.id) || "this group";
    const nowSec = Math.floor(Date.now() / 1000);
    const links = knownInvites
      .filter((inv) => inv.chatId === chat.id && !inv.revoked && inv.link && (!inv.expireAt || inv.expireAt > nowSec))
      .map((inv) => ({ chatId: inv.chatId, link: inv.link }));
    knownInvites = knownInvites.map((inv) => (inv.chatId === chat.id && !inv.revoked ? { ...inv, revoked: true } : inv));
    calls.push({
      method: "getChat",
      params: {},
      ignoreError: true,
      raidLock: {
        chatId: chat.id,
        title,
        joins: recent.length,
        userIds: [...new Set(recent.map((row) => row.userId))],
        links,
      },
    });
    pushLog(BOT_ID, "raid", `Locked ${title} after ${recent.length} joins in 10 seconds`);
  };

  const blockStored = (chat: TelegramChat, userId: number) => {
    if (!prebanAt.has(`${chat.id}:${userId}`) && !prebanAt.has(`0:${userId}`)) return false;
    calls.push({
      method: "banChatMember",
      params: { chat_id: chat.id, user_id: userId },
      ignoreError: true,
      prebanOk: true,
    });
    calls.push({
      method: "declineChatJoinRequest",
      params: { chat_id: chat.id, user_id: userId },
      ignoreError: true,
    });
    return true;
  };

  const jailJoiner = (chat: TelegramChat, user: TelegramUser, status?: string) => {
    if (!jailOn.has(chat.id) || user.is_bot) return;
    if (status === "administrator" || status === "creator") return;
    const key = `${chat.id}:${user.id}`;
    if (jailed.has(key)) return;
    jailed.add(key);
    members = upsertUser(members, user, hints);
    const person = actorOf(members, user);
    if (person && (isPrivileged(person.role) || isGroupAdmin(groupAdmins, chat.id, person))) return;
    calls.push({
      method: "restrictChatMember",
      params: {
        chat_id: chat.id,
        user_id: user.id,
        use_independent_chat_permissions: true,
        permissions: mediaPermissions(false),
      },
      ignoreError: true,
    });
    markProfile(chat.id, user.id, {
      username: user.username || person?.username,
      displayName: person?.displayName || displayName(user),
      role: person?.role,
      media: "jailed",
      mediaAt: Date.now(),
    });
  };

  const pushLog = (actorId: string, action: string, detail: string, targetId?: string) => {
    logs = [{ id: uid("log"), ts: Date.now(), actorId, action, targetId, detail }, ...logs].slice(0, 250);
  };

  const finishWelcome = (
    dm: number,
    groupId: number,
    body: string,
    photoId: string | null,
    actorId: string,
    username: string,
  ) => {
    welcomes[String(groupId)] = { text: body, photoId, enabled: welcomes[String(groupId)]?.enabled !== false };
    delete welcomeSetup[String(dm)];
    const title = knownGroups.get(groupId) || "that group";
    calls.push(previewWelcome(dm, body, photoId));
    calls.push({
      method: "sendMessage",
      params: {
        chat_id: dm,
        text: `Welcome for ${title} is set. I’ll post this when someone joins that group, and remove the previous welcome there.`,
      },
    });
    pushLog(actorId, "setwelcome", `@${username} updated the welcome for ${title}`);
  };

  const askWelcomeText = (dm: number, groupId: number, ignoreError = false) => {
    const title = knownGroups.get(groupId) || "that group";
    welcomeSetup[String(dm)] = { step: "text", chatId: groupId };
    calls.push({
      method: "sendMessage",
      params: { chat_id: dm, text: `Setting the welcome for ${title}.\n\n${WELCOME_TEXT_PROMPT}` },
      ignoreError,
    });
  };

  const startWelcomeSetup = (dm: number, ignoreError = false, boundChatId?: number) => {
    if (boundChatId) {
      askWelcomeText(dm, boundChatId, ignoreError);
      return;
    }
    const groups = [...knownGroups.entries()].map(([id, title]) => ({ id, title }));
    if (groups.length === 0) {
      calls.push({
        method: "sendMessage",
        params: {
          chat_id: dm,
          text: "I have not seen a group yet. Add me as admin and send a message there, then /setwelcome.",
        },
        ignoreError,
      });
      return;
    }
    if (groups.length === 1) {
      askWelcomeText(dm, groups[0]!.id, ignoreError);
      return;
    }
    welcomeSetup[String(dm)] = { step: "group" };
    calls.push({
      method: "sendMessage",
      params: {
        chat_id: dm,
        text: "Which group should this welcome be for?",
        reply_markup: markup(groups.map((g) => [{ text: g.title.slice(0, 64), data: `w:g:${g.id}` }])),
      },
      ignoreError,
    });
  };

  const handleWelcomeCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    const setup = welcomeSetup[String(cq.from.id)] ?? welcomeSetup[String(dm)];
    const parts = (cq.data || "").split(":");
    if (!actor || actor.role !== "owner" || parts[0] !== "w") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That step expired. Send /setwelcome.", show_alert: true },
        ignoreError: true,
      });
      return true;
    }
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    if (parts[1] === "g") {
      const gid = Number(parts[2]);
      if (!Number.isFinite(gid)) return true;
      askWelcomeText(dm, gid);
      return true;
    }
    if (!setup || setup.step !== "photo" || !setup.chatId) {
      calls.push({
        method: "sendMessage",
        params: { chat_id: dm, text: "Send /setwelcome to start again." },
      });
      return true;
    }
    const kind = parts[1];
    const current = welcomeFor(setup.chatId, welcomes, settings);
    const body = setup.text || current.text;
    if (kind === "keep") {
      finishWelcome(dm, setup.chatId, body, current.photoId, actor.id, actor.username);
      return true;
    }
    if (kind === "skip") {
      finishWelcome(dm, setup.chatId, body, null, actor.id, actor.username);
      return true;
    }
    return true;
  };

  function createInvite(
    dm: number,
    msgId: number | undefined,
    gid: number,
    title: string,
    approval: boolean,
    seconds: number,
    uses: number,
    actor: Member,
  ) {
    const params: Record<string, unknown> = {
      chat_id: gid,
      name: `Bastion · @${actor.username}`,
      creates_join_request: approval,
    };
    if (seconds > 0) params.expire_date = Math.floor(Date.now() / 1000) + seconds;
    if (!approval && uses > 0) params.member_limit = uses;
    const useLabel = uses === 1 ? "1 person, then the link dies" : uses > 1 ? `${uses} people` : "no limit";
    const note = [
      `Invite to ${title}`,
      approval ? "Join: admin approval" : "Join: direct",
      `Valid: ${ttlLabel(seconds)}`,
      approval ? "" : `Uses: ${useLabel}`,
    ]
      .filter(Boolean)
      .join("\n");
    const storedTtl = approval || uses <= 0 ? ttlLabel(seconds) : `${ttlLabel(seconds)} · ${uses === 1 ? "1 use" : `${uses} uses`}`;
    calls.push({
      method: "editMessageText",
      params: { chat_id: dm, message_id: msgId, text: "Creating invite…" },
      ignoreError: true,
    });
    calls.push({
      method: "createChatInviteLink",
      params,
      followUpDm: dm,
      inviteNote: note,
      inviteSave: {
        chatId: gid,
        title,
        approval,
        ttlLabel: storedTtl,
        createdBy: actor.username,
        expireAt: seconds > 0 ? Math.floor(Date.now() / 1000) + seconds : null,
      },
    });
    pushLog(
      actor.id,
      "invite",
      `Created invite for ${title} (${ttlLabel(seconds)}${approval ? ", approval" : uses > 0 ? `, ${uses} use${uses === 1 ? "" : "s"}` : ""})`,
    );
  }

  const handleInviteCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    if (!actor || !isPrivileged(actor.role)) {
      calls.push({
        method: "answerCallbackQuery",
        params: {
          callback_query_id: cq.id,
          text: "Only authorised operators can create invites.",
          show_alert: true,
        },
        ignoreError: true,
      });
      return;
    }
    const parts = (cq.data || "").split(":");
    if (parts[0] !== "i" || parts.length < 3) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That button expired. Send /invite again." },
        ignoreError: true,
      });
      return;
    }
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    const dm = cq.message?.chat.id ?? cq.from.id;
    const msgId = cq.message?.message_id;
    const kind = parts[1];
    const clearButtons = () => {
      if (!msgId) return;
      calls.push({
        method: "editMessageReplyMarkup",
        params: { chat_id: dm, message_id: msgId, reply_markup: { inline_keyboard: [] } },
        ignoreError: true,
      });
    };
    if (kind === "g") {
      const gid = Number(parts[2]);
      const title = knownGroups.get(gid) || "that group";
      clearButtons();
      calls.push({
        method: "sendMessage",
        params: {
          chat_id: dm,
          text: `Invite to ${title}\nHow should people join?`,
          reply_markup: joinKeyboard(gid),
        },
      });
      return;
    }
    if (kind === "j" && parts.length >= 4) {
      const gid = Number(parts[2]);
      const join = parts[3] === "1" ? "1" : "0";
      const title = knownGroups.get(gid) || "that group";
      clearButtons();
      calls.push({
        method: "sendMessage",
        params: {
          chat_id: dm,
          text:
            join === "1"
              ? `Invite to ${title} — admin approval.\nHow long should the link last?`
              : `Invite to ${title} — direct join.\nHow long should the link last?`,
          reply_markup: ttlKeyboard(gid, join),
        },
      });
      return;
    }
    if (kind === "x" && parts.length >= 5) {
      const gid = Number(parts[2]);
      const approval = parts[3] === "1";
      const ttl = Number(parts[4]);
      const seconds = Number.isFinite(ttl) ? ttl : 0;
      const title = knownGroups.get(gid) || "the group";
      if (!approval) {
        clearButtons();
        calls.push({
          method: "sendMessage",
          params: {
            chat_id: dm,
            text: `Invite to ${title} — direct join, ${ttlLabel(seconds)}.\nHow many people can use this link? 1 person dies after they join.`,
            reply_markup: usesKeyboard(gid, seconds),
          },
        });
        return;
      }
      createInvite(dm, msgId, gid, title, true, seconds, 0, actor);
      return;
    }
    if (kind === "n" && parts.length >= 5) {
      const gid = Number(parts[2]);
      const ttl = Number(parts[3]);
      const limit = Number(parts[4]);
      const seconds = Number.isFinite(ttl) ? ttl : 0;
      const uses = Number.isFinite(limit) && limit > 0 ? Math.min(99999, Math.floor(limit)) : 0;
      const title = knownGroups.get(gid) || "the group";
      createInvite(dm, msgId, gid, title, false, seconds, uses, actor);
      return;
    }
    if (kind === "l") {
      const gid = Number(parts[2]);
      listInvitesFor(dm, gid, msgId);
      return;
    }
    if (kind === "s") {
      const gid = Number(parts[2]);
      showActiveLinks(dm, gid, msgId);
      return;
    }
    if (kind === "v" && parts[2]) {
      const inv = knownInvites.find((i) => i.id === parts[2] && !i.revoked);
      if (!inv) {
        calls.push({
          method: "sendMessage",
          params: { chat_id: dm, text: "That invite is already gone." },
        });
        return;
      }
      clearButtons();
      calls.push({
        method: "revokeChatInviteLink",
        params: { chat_id: inv.chatId, invite_link: inv.link },
        followUpDm: dm,
        inviteNote: `Revoked invite for ${inv.title || "the group"}.`,
      });
      knownInvites = knownInvites.map((i) => (i.id === inv.id ? { ...i, revoked: true } : i));
      pushLog(actor.id, "revoke", `Revoked invite for ${inv.title}`);
    }
  };

  const listInvitesFor = (dm: number, gid: number, msgId?: number) => {
    const now = Math.floor(Date.now() / 1000);
    const title = knownGroups.get(gid) || "that group";
    const live = knownInvites.filter(
      (i) => i.chatId === gid && !i.revoked && (!i.expireAt || i.expireAt > now),
    );
    if (msgId) {
      calls.push({
        method: "editMessageReplyMarkup",
        params: { chat_id: dm, message_id: msgId, reply_markup: { inline_keyboard: [] } },
        ignoreError: true,
      });
    }
    if (live.length === 0) {
      calls.push({
        method: "sendMessage",
        params: {
          chat_id: dm,
          text: `No active Bastion invites for ${title}.\nPaste one with /revoke https://t.me/+…`,
        },
      });
      return;
    }
    calls.push({
      method: "sendMessage",
      params: {
        chat_id: dm,
        text: `Revoke which invite for ${title}?`,
        reply_markup: markup(
          live.slice(0, 12).map((i) => [
            {
              text: `${i.ttlLabel || "link"} · ${i.approval ? "approval" : "direct"}`.slice(0, 64),
              data: `i:v:${i.id}`,
            },
          ]),
        ),
      },
    });
  };

  const showActiveLinks = (dm: number, gid: number, msgId?: number) => {
    const now = Math.floor(Date.now() / 1000);
    const title = knownGroups.get(gid) || "that group";
    const live = knownInvites.filter(
      (i) => i.chatId === gid && !i.revoked && (!i.expireAt || i.expireAt > now),
    );
    if (msgId) {
      calls.push({
        method: "editMessageReplyMarkup",
        params: { chat_id: dm, message_id: msgId, reply_markup: { inline_keyboard: [] } },
        ignoreError: true,
      });
    }
    if (live.length === 0) {
      calls.push({
        method: "sendMessage",
        params: { chat_id: dm, text: `No active Bastion invites for ${title}.` },
      });
      return;
    }
    const lines = live.map((i, n) => {
      const when = i.expireAt ? `expires ${new Date(i.expireAt * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : i.ttlLabel || "permanent";
      return `${n + 1}. ${i.link}\n${i.approval ? "approval" : "direct"} · ${when}`;
    });
    calls.push({
      method: "sendMessage",
      params: { chat_id: dm, text: `Active Bastion invites for ${title}\n\n${lines.join("\n\n")}` },
    });
  };

  const handleWipeCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    if (!actor || actor.role !== "owner") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only the owner can wipe a group.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const parts = (cq.data || "").split(":");
    const gid = Number(parts[2]);
    const promptId = cq.message?.message_id;
    const chatId = cq.message?.chat.id;
    if ((parts[1] !== "y" && parts[1] !== "n") || !Number.isFinite(gid) || !promptId || chatId !== gid) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That prompt expired. Send /wipeall again.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const title = knownGroups.get(gid) || cq.message?.chat.title || "this group";
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    if (parts[1] === "n") {
      calls.push({
        method: "editMessageText",
        params: {
          chat_id: gid,
          message_id: promptId,
          text: `Cancelled. Nothing in ${title} was deleted.`,
          reply_markup: { inline_keyboard: [] },
        },
        ignoreError: true,
      });
      return;
    }
    calls.push({
      method: "editMessageText",
      params: {
        chat_id: gid,
        message_id: promptId,
        text: `Wiping ${title}. This includes every topic. I will confirm in private when it is done.`,
        reply_markup: { inline_keyboard: [] },
      },
      ignoreError: true,
    });
    calls.push({
      method: "getMe",
      params: {},
      ignoreError: true,
      wipeChat: { chatId: gid, fromId: promptId + 30, title, ownerDm: ownerChatId(hints) },
    });
    pushLog(actor.id, "wipeall", `Started wiping ${title}`);
  };

  const handleGroupAdminCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    if (!actor || actor.role !== "owner") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only the owner can set group admins.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const parts = (cq.data || "").split(":");
    const gid = Number(parts[1]);
    const username = parts.slice(2).join(":").replace(/^@/, "").trim().toLowerCase();
    if ((parts[0] !== "ga" && parts[0] !== "gd") || !Number.isFinite(gid) || !username) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That list expired. Send the command again.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const title = knownGroups.get(gid) || "that group";
    const person = members.find((m) => m.username.toLowerCase() === username);
    const add = parts[0] === "ga";
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    calls.push({
      method: "getMe",
      params: {},
      ignoreError: true,
      setGroupAdmin: { op: add ? "add" : "del", chatId: gid, username, telegramId: person?.telegramId },
    });
    calls.push({
      method: "sendMessage",
      params: {
        chat_id: dm,
        text: add
          ? `@${username} can use admin commands in ${title} only. Not in other groups.`
          : `@${username} is no longer a group admin in ${title}.`,
      },
    });
    pushLog(actor.id, add ? "addgrpadmin" : "delgrpadmin", `@${username} ${add ? "group admin" : "removed"} in ${title}`);
  };

  const handleRankCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    const parts = (cq.data || "").split(":");
    const promote = parts[0] === "p";
    const gid = Number(parts[1]);
    const userId = Number(parts[2]);
    if (!actor || !isPrivileged(actor.role) || !Number.isFinite(gid) || !Number.isFinite(userId)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only authorised users can do that.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const self = cq.from.id === userId || actor.telegramId === userId;
    if (!self && actor.role !== "owner") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only the owner can change someone else.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const title = knownGroups.get(gid) || "that group";
    const targetId = self ? cq.from.id : userId;
    const targetName = self
      ? cq.from.username || actor.username
      : members.find((m) => m.telegramId === userId)?.username || "";
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    calls.push({
      method: "promoteChatMember",
      params: { chat_id: gid, user_id: targetId, ...telegramAdminRights(promote, targetName) },
      followUpDm: dm,
      confirmText: promote
        ? `Telegram admin granted in ${title} only. The other groups are unchanged. Send /demote when finished.`
        : `Telegram admin removed in ${title} only. The Admin badge is gone. You stay on Bastion’s allowlist.`,
      confirmUser: cq.from.username || "",
      rankAction: promote ? undefined : "demote",
    });
    pushLog(actor.id, promote ? "tg-promote" : "tg-demote", `${promote ? "Granted" : "Removed"} Telegram admin in ${title}`);
  };

  const handleLeaveCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    if (!actor || actor.role !== "owner") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only the owner can make me leave a group.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const parts = (cq.data || "").split(":");
    const gid = Number(parts[2]);
    if (parts[0] !== "x" || parts[1] !== "g" || !Number.isFinite(gid)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That list expired. Send /leave again.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const title = knownGroups.get(gid) || "that group";
    knownGroups.delete(gid);
    linkLocks.delete(gid);
    for (const entry of [...blockedLinks]) {
      if (entry.startsWith(`${gid}\n`)) blockedLinks.delete(entry);
    }
    jailOn.delete(gid);
    zombieOn.delete(gid);
    screenOn.delete(gid);
    screenStarted.delete(gid);
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    if (cq.message?.message_id) {
      calls.push({
        method: "editMessageReplyMarkup",
        params: { chat_id: dm, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } },
        ignoreError: true,
      });
    }
    calls.push({
      method: "leaveChat",
      params: { chat_id: gid },
      leaveGroup: { chatId: gid, title, dm },
      ignoreError: true,
    });
    pushLog(actor.id, "leave", `Owner removed Bastion from ${title}`);
  };

  const handleWelcomeToggle = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    if (!actor || actor.role !== "owner") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only the owner can change the welcome.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const parts = (cq.data || "").split(":");
    const gid = Number(parts[2]);
    const enabled = parts[1] === "on";
    if (parts[0] !== "v" || (parts[1] !== "on" && parts[1] !== "off") || !Number.isFinite(gid)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That list expired. Send the command again.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const current = welcomeFor(gid, welcomes, settings);
    const title = knownGroups.get(gid) || "that group";
    welcomes[String(gid)] = { text: current.text, photoId: current.photoId, enabled };
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    if (cq.message?.message_id) {
      calls.push({
        method: "editMessageReplyMarkup",
        params: { chat_id: dm, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } },
        ignoreError: true,
      });
    }
    calls.push(
      replyMsg(
        dm,
        enabled
          ? `Welcome is on again in ${title}. Same text and image as before.`
          : `Welcome is paused in ${title}. The text and image are unchanged. Send /welcomeon to turn it back on.`,
      ),
    );
    pushLog(actor.id, enabled ? "welcomeon" : "welcomeoff", `${enabled ? "welcomeon" : "welcomeoff"} in ${title}`);
  };

  const handleJoinCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    const parts = (cq.data || "").split(":");
    const gid = Number(parts[2]);
    const userId = Number(parts[3]);
    const accept = parts[1] === "a";
    if (!actor || (!isPrivileged(actor.role) && !isGroupAdmin(groupAdmins, gid, actor))) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only authorised operators can do that.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    if (parts[0] !== "j" || (parts[1] !== "a" && parts[1] !== "d") || !Number.isFinite(gid) || !Number.isFinite(userId)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That request expired.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id, text: accept ? "Accepting…" : "Denying…" },
      ignoreError: true,
    });
    const title = knownGroups.get(gid) || "the group";
    calls.push({
      method: accept ? "approveChatJoinRequest" : "declineChatJoinRequest",
      params: {},
      ignoreError: true,
      joinDecision: {
        chatId: gid,
        userId,
        accept,
        dm,
        messageId: cq.message?.message_id,
        label: `user ${userId} for ${title}`,
        note: cq.message?.text,
      },
    });
    pushLog(actor.id, accept ? "join-accept" : "join-deny", `@${actor.username} ${accept ? "accepted" : "denied"} ${userId} in ${title}`);
  };

  const handleLockCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    const parts = (cq.data || "").split(":");
    const gid = Number(parts[2]);
    const locking = parts[1] === "on";
    if (!actor || parts[0] !== "k" || (parts[1] !== "on" && parts[1] !== "off") || !Number.isFinite(gid)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "That list expired. Send the command again.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    if (!locking && actor.role !== "owner") {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only the owner can restore a lockdown.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    if (locking && !isPrivileged(actor.role) && !isGroupAdmin(groupAdmins, gid, actor)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "You can only lock a group you admin.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    const title = knownGroups.get(gid) || "that group";
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    if (cq.message?.message_id) {
      calls.push({
        method: "editMessageReplyMarkup",
        params: { chat_id: dm, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } },
        ignoreError: true,
      });
    }
    if (locking) lockdowns.add(gid);
    else lockdowns.delete(gid);
    calls.push({
      method: "getChat",
      params: {},
      ignoreError: true,
      lockdown: { op: locking ? "lock" : "restore", chatId: gid, title, notify: dm },
    });
  };

  const handleRulesCallback = (cq: NonNullable<TelegramUpdate["callback_query"]>) => {
    members = upsertUser(members, cq.from, hints);
    const actor = actorOf(members, cq.from);
    const dm = cq.message?.chat.id ?? cq.from.id;
    const gid = Number((cq.data || "").split(":")[2]);
    if (!actor || !isPrivileged(actor.role) || !Number.isFinite(gid)) {
      calls.push({
        method: "answerCallbackQuery",
        params: { callback_query_id: cq.id, text: "Only authorised users can set rules.", show_alert: true },
        ignoreError: true,
      });
      return;
    }
    rulesPending[String(cq.from.id)] = gid;
    const title = knownGroups.get(gid) || "that group";
    calls.push({
      method: "answerCallbackQuery",
      params: { callback_query_id: cq.id },
      ignoreError: true,
    });
    calls.push({
      method: "sendMessage",
      params: { chat_id: dm, text: `Send the new rules for ${title}. /cancel stops it.` },
    });
  };

  for (const update of updates) {
    if (update.callback_query) {
      const data = update.callback_query.data || "";
      if (data.startsWith("w:")) handleWelcomeCallback(update.callback_query);
      else if (data.startsWith("v:")) handleWelcomeToggle(update.callback_query);
      else if (data.startsWith("j:")) handleJoinCallback(update.callback_query);
      else if (data.startsWith("k:")) handleLockCallback(update.callback_query);
      else if (data.startsWith("x:")) handleLeaveCallback(update.callback_query);
      else if (data.startsWith("q:")) handleWipeCallback(update.callback_query);
      else if (data.startsWith("ga:") || data.startsWith("gd:")) handleGroupAdminCallback(update.callback_query);
      else if (data.startsWith("r:")) handleRulesCallback(update.callback_query);
      else if (data.startsWith("p:") || data.startsWith("d:")) handleRankCallback(update.callback_query);
      else handleInviteCallback(update.callback_query);
      continue;
    }
    if (update.my_chat_member) {
      const ev = update.my_chat_member;
      const chat = ev.chat;
      if (chat.type === "group" || chat.type === "supergroup" || chat.type === "channel") {
        const status = ev.new_chat_member.status;
        if (status === "left" || status === "kicked") {
          knownGroups.delete(chat.id);
        } else if (IN_CHAT.has(status) || status === "creator") {
          if (adderIsOwner(ev.from, hints)) {
            knownGroups.set(chat.id, chat.title || knownGroups.get(chat.id) || `Group ${chat.id}`);
          } else if (!knownGroups.has(chat.id)) {
            calls.push(...refuseForeignGroup(chat.id, chat.title, ev.from, hints));
            pushLog(BOT_ID, "leave", `Left ${chat.title || chat.id} — added by @${ev.from.username || ev.from.id}`);
          } else if (chat.title) {
            knownGroups.set(chat.id, chat.title);
          }
        }
      }
      continue;
    }
    if (update.chat_member) {
      const ev = update.chat_member;
      const chat = ev.chat;
      if (chat.type !== "group" && chat.type !== "supergroup") continue;
      if (!knownGroups.has(chat.id)) {
        if (adderIsOwner(ev.from, hints)) {
          knownGroups.set(chat.id, chat.title || `Group ${chat.id}`);
        } else {
          calls.push(...refuseForeignGroup(chat.id, chat.title, ev.from, hints));
          pushLog(BOT_ID, "leave", `Left ${chat.title || chat.id} — unauthorised group`);
          continue;
        }
      }
      knownGroups.set(chat.id, chat.title || knownGroups.get(chat.id) || `Group ${chat.id}`);
      chatId = chat.id;
      chatTitle = chat.title ?? chatTitle;
      const wasIn = ["member", "administrator", "creator", "restricted"].includes(ev.old_chat_member?.status || "");
      const nowIn = ["member", "administrator", "creator", "restricted"].includes(ev.new_chat_member.status);
      const user = ev.new_chat_member.user;
      const liveStatus = ev.new_chat_member.status;
      if (user && !user.is_bot) {
        if (liveStatus === "left" || liveStatus === "kicked") {
          markProfile(chat.id, user.id, {
            username: user.username,
            displayName: displayName(user),
            status: liveStatus === "kicked" ? "banned" : "left",
            bannedAt: liveStatus === "kicked" ? Date.now() : undefined,
            telegramAdmin: false,
          });
        } else if (liveStatus === "administrator" || liveStatus === "creator") {
          markProfile(chat.id, user.id, {
            username: user.username,
            displayName: displayName(user),
            status: "active",
            telegramAdmin: true,
            telegramAdminAt: Date.now(),
          });
        } else if (nowIn) {
          markProfile(chat.id, user.id, {
            username: user.username,
            displayName: displayName(user),
            status: "active",
            telegramAdmin: false,
          });
        }
      }
      if (user && blockStored(chat, user.id)) continue;
      if (!wasIn && nowIn && user && !user.is_bot) {
        if (liveStatus === "administrator" || liveStatus === "creator") {
          postJoinWelcome(chat, [user]);
          continue;
        }
        const why = failedJoinReason(chat, user);
        if (why) {
          removeFailedJoiner(chat, user, why, ev.from);
          continue;
        }
        postJoinWelcome(chat, [user]);
        jailJoiner(chat, user, ev.new_chat_member.status);
        noteJoinBurst(chat, [user.id]);
      }
      continue;
    }
    if (update.chat_join_request) {
      const req = update.chat_join_request;
      const chat = req.chat;
      const person = req.from;
      if ((chat.type === "group" || chat.type === "supergroup") && person && !person.is_bot) {
        if (blockStored(chat, person.id)) continue;
        const name = displayName(person);
        const handle = person.username ? `@${person.username}` : "no username";
        if (lockdowns.has(chat.id)) {
          const check = joinLooksNormal(person, isLinkshare(chat.id, chat.title || knownGroups.get(chat.id)));
          const note = check.ok
            ? "The usual name check passed. Lockdown is on, so this waits for you."
            : `Usual check would deny: ${check.why}. Lockdown is on, so this still waits for you.`;
          const text = [`Join request in ${chat.title || "the group"}`, `${name} (${handle})`, `Id: ${person.id}`, note].join("\n");
          const keyboard = markup([
            [
              { text: "Accept", data: `j:a:${chat.id}:${person.id}` },
              { text: "Deny", data: `j:d:${chat.id}:${person.id}` },
            ],
          ]);
          const dmIds = new Set<number>();
          for (const [opName, id] of Object.entries(hints?.operatorIds ?? {})) {
            if (!id) continue;
            const key = opName.toLowerCase();
            if (
              hints?.owners?.some((u) => u.toLowerCase() === key) ||
              hints?.authorised?.some((u) => u.toLowerCase() === key)
            ) {
              dmIds.add(id);
            }
          }
          for (const m of members) {
            if (m.telegramId && isPrivileged(m.role)) dmIds.add(m.telegramId);
          }
          for (const id of groupAdmins.get(chat.id)?.values() ?? []) {
            if (id) dmIds.add(id);
          }
          for (const id of dmIds) {
            calls.push({
              method: "sendMessage",
              params: { chat_id: id, text, reply_markup: keyboard },
              ignoreError: true,
              dedupeKey: `join:${chat.id}:${person.id}:${id}`,
            });
          }
          pushLog(BOT_ID, "join-request", `Queued ${handle} (${person.id}) for ${chat.title || chat.id} — lockdown`);
          continue;
        }
        const check = joinLooksNormal(person, isLinkshare(chat.id, chat.title || knownGroups.get(chat.id)));
        if (!check.ok) {
          calls.push({
            method: "declineChatJoinRequest",
            params: { chat_id: chat.id, user_id: person.id },
            guardDecline: {
              chatId: chat.id,
              userId: person.id,
              title: chat.title || "the group",
              label: `${name} (${handle})`,
              why: check.why,
              ownerId: ownerChatId(hints) ?? undefined,
            },
            recordRefusal: {
              chatId: chat.id,
              userId: person.id,
              title: chat.title || "",
              reason: check.why,
            },
          });
        } else {
          calls.push({
            method: "approveChatJoinRequest",
            params: { chat_id: chat.id, user_id: person.id },
            ignoreError: true,
          });
        }
        pushLog(
          BOT_ID,
          "join-request",
          `${check.ok ? "Auto-approved" : "Auto-denied"} ${handle} (${person.id}) for ${chat.title || chat.id}${check.ok ? "" : ` — ${check.why}`}`,
        );
      }
      continue;
    }
    const msg = update.message;
    topicThread = undefined;
    topicChat = undefined;
    if (!msg) continue;
    topicThread = msg.message_thread_id;
    topicChat = msg.chat.id;
    const isGroup = msg.chat.type === "group" || msg.chat.type === "supergroup";
    const isPrivate = msg.chat.type === "private";
    if (!isGroup && !isPrivate) continue;

    if (isGroup) {
      const adder = msg.from;
      if (adderIsOwner(adder, hints)) {
        knownGroups.set(msg.chat.id, msg.chat.title || knownGroups.get(msg.chat.id) || `Group ${msg.chat.id}`);
      } else if (!knownGroups.has(msg.chat.id)) {
        if (adder) {
          calls.push(...refuseForeignGroup(msg.chat.id, msg.chat.title, adder, hints));
          pushLog(BOT_ID, "leave", `Left ${msg.chat.title || msg.chat.id} — unauthorised group`);
        }
        continue;
      } else {
        knownGroups.set(msg.chat.id, msg.chat.title || knownGroups.get(msg.chat.id) || `Group ${msg.chat.id}`);
      }
      chatId = msg.chat.id;
      chatTitle = msg.chat.title ?? chatTitle;
      const via = msg.via_bot;
      if (blockedBot(via) || blockedBot(msg.from)) {
        const bot = blockedBot(via) ? via : msg.from;
        calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
        if (bot?.id) {
          calls.push({
            method: "banChatMember",
            params: { chat_id: msg.chat.id, user_id: bot.id },
            ignoreError: true,
          });
        }
        continue;
      }
    }

    if (isGroup && msg.migrate_to_chat_id) {
      knownGroups.delete(msg.chat.id);
      continue;
    }

    if (isGroup && msg.new_chat_title && knownGroups.has(msg.chat.id)) {
      knownGroups.set(msg.chat.id, msg.new_chat_title);
      continue;
    }

    if (msg.new_chat_members?.length) {
      if (!isGroup) continue;
      const adder = msg.from;
      const botName = (hints?.botUsername || "shadowlandsbastionbot").replace(/^@/, "").toLowerCase();
      const botJoined = msg.new_chat_members.some(
        (u) => u.is_bot && (u.username || "").toLowerCase() === botName,
      );
      if (botJoined && adder && !adderIsOwner(adder, hints)) {
        knownGroups.delete(msg.chat.id);
        calls.push(...refuseForeignGroup(msg.chat.id, msg.chat.title, adder, hints));
        pushLog(BOT_ID, "leave", `Left ${msg.chat.title || msg.chat.id} — added by @${adder.username || adder.id}`);
        continue;
      }
      postJoinWelcome(
        msg.chat,
        msg.new_chat_members.filter((u) => {
          if (blockStored(msg.chat, u.id)) return false;
          const why = failedJoinReason(msg.chat, u);
          if (why) {
            removeFailedJoiner(msg.chat, u, why);
            return false;
          }
          return true;
        }),
        msg.message_id,
      );
      for (const joiner of msg.new_chat_members) {
        if (joiner.is_bot) continue;
        if (failedJoinReason(msg.chat, joiner)) continue;
        members = upsertUser(members, joiner, hints);
        const person = actorOf(members, joiner);
        if (person?.telegramId) {
          markProfile(msg.chat.id, person.telegramId, {
            username: person.username,
            displayName: person.displayName,
            role: person.role,
            status: "active",
          });
        }
        if (!prebanAt.has(`${msg.chat.id}:${joiner.id}`)) jailJoiner(msg.chat, joiner);
      }
      noteJoinBurst(
        msg.chat,
        msg.new_chat_members.filter((u) => !u.is_bot).map((u) => u.id),
      );
      continue;
    }

    if (msg.left_chat_member && isGroup) {
      const gone = msg.left_chat_member;
      if (!gone.is_bot) {
        markProfile(msg.chat.id, gone.id, {
          username: gone.username,
          displayName: displayName(gone),
          status: "left",
        });
      }
      calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
      continue;
    }

    const from = msg.from;
    if (!from || from.is_bot) continue;
    members = upsertUser(members, from, hints);
    const foundActor = actorOf(members, from);
    if (!foundActor) continue;
    let actor = foundActor;
    const bastionRole = actor.role;
    if (isGroup && actor.telegramId) noteSeen(msg.chat.id, actor);
    if (
      isGroup &&
      actor.role !== "owner" &&
      actor.role !== "authorised" &&
      isGroupAdmin(groupAdmins, msg.chat.id, actor)
    ) {
      actor = { ...actor, role: "authorised" };
    }

    const text = (msg.text || msg.caption || "").trim();
    const ts = (msg.date || Date.now() / 1000) * 1000;
    const setupKey = String(from.id);
    const pendingRulesChat = rulesPending[setupKey];
    if (pendingRulesChat && isPrivileged(actor.role) && !text.startsWith("/")) {
      const samePlace = msg.chat.id === pendingRulesChat || isPrivate;
      if (samePlace) {
        if (!text) {
          calls.push(replyMsg(msg.chat.id, "Send the rules as text, or /cancel."));
          continue;
        }
        groupRules[String(pendingRulesChat)] = text;
        delete rulesPending[setupKey];
        const title = knownGroups.get(pendingRulesChat) || msg.chat.title || "that group";
        calls.push(replyMsg(msg.chat.id, `Rules updated for ${title}.`));
        pushLog(actor.id, "setrules", `@${actor.username} updated the rules for ${title}`);
        continue;
      }
    }
    const setup = welcomeSetup[setupKey];

    if (isPrivate && actor.role === "owner" && setup && !text.startsWith("/")) {
      if (setup.step === "group") {
        calls.push(replyMsg(msg.chat.id, "Pick a group with the buttons, or send /setwelcome again."));
        continue;
      }
      if (setup.step === "text") {
        if (!text) {
          calls.push(replyMsg(msg.chat.id, "Send the welcome as text. Use {name} for the joiner."));
          continue;
        }
        if (!setup.chatId) {
          startWelcomeSetup(msg.chat.id);
          continue;
        }
        welcomeSetup[setupKey] = { step: "photo", chatId: setup.chatId, text };
        calls.push(photoPrompt(msg.chat.id, Boolean(welcomeFor(setup.chatId, welcomes, settings).photoId)));
        continue;
      }
      if (setup.step === "photo") {
        const photo = photoFileId(msg) || photoFileId(msg.reply_to_message);
        if (!photo) {
          calls.push(replyMsg(msg.chat.id, "Send an image, or tap Skip."));
          continue;
        }
        if (!setup.chatId) {
          startWelcomeSetup(msg.chat.id);
          continue;
        }
        finishWelcome(msg.chat.id, setup.chatId, setup.text || welcomeFor(setup.chatId, welcomes, settings).text, photo, actor.id, actor.username);
        continue;
      }
    }

    if (isPrivate && !text.startsWith("/")) continue;

    if (isGroup && text) {
      append({
        id: `tg_${msg.chat.id}_${msg.message_id}`,
        senderId: actor.id,
        text,
        ts,
        kind: "text",
      });
    }

    if (actor.status === "banned" || actor.status === "kicked") continue;

    if (isGroup && !isPrivileged(actor.role) && linkLocks.has(msg.chat.id) && URL_RE.test(text)) {
      calls.push({
        method: "deleteMessage",
        params: { chat_id: msg.chat.id, message_id: msg.message_id },
      });
      calls.push(replyMsg(msg.chat.id, `Removed a link from @${actor.username} — links are locked for members.`));
      pushLog(BOT_ID, "autolink", `Removed a link from @${actor.username}`, actor.id);
      notices.push({ tone: "warn", text: `Removed a link from @${actor.username}.` });
      continue;
    }

    if (isGroup && !text.startsWith("/")) {
      const keys = linksInMessage(msg);
      const blocked = keys.map((key) => blockedRule(blockedLinks, msg.chat.id, key)).find(Boolean);
      if (blocked) {
        calls.push(deleteMsg(msg.chat.id, msg.message_id));
        const inTopic = topicThread !== undefined && msg.chat.id === topicChat;
        calls.push({
          method: "sendMessage",
          params: {
            chat_id: msg.chat.id,
            text: `${htmlMention(actor)}, that link is blocked in this group, so I removed it.`,
            parse_mode: "HTML",
            ...(inTopic ? { message_thread_id: topicThread } : {}),
          },
          threadId: inTopic ? topicThread : undefined,
        });
        pushLog(BOT_ID, "blockedlink", `Removed a blocked link from @${actor.username}`, actor.id);
        continue;
      }
      if (isLinkshare(msg.chat.id, msg.chat.title) && keys.length && actor.role !== "owner") {
        const dup = keys.find((key) => {
          const at = recentLinks.get(`${msg.chat.id}\n${key}`);
          return at != null && ts - at < linkWindow;
        });
        if (dup) {
          calls.push(deleteMsg(msg.chat.id, msg.message_id));
          const inTopic = topicThread !== undefined && msg.chat.id === topicChat;
          calls.push({
            method: "sendMessage",
            params: {
              chat_id: msg.chat.id,
              text: `${htmlMention(actor)}, that link was already posted in the last 24 hours, so I removed it.`,
              parse_mode: "HTML",
              ...(inTopic ? { message_thread_id: topicThread } : {}),
            },
            threadId: inTopic ? topicThread : undefined,
          });
          pushLog(BOT_ID, "duplink", `Removed a repeat link from @${actor.username}`, actor.id);
          continue;
        }
        for (const key of keys) {
          const id = `${msg.chat.id}\n${key}`;
          if (recentLinks.has(id)) continue;
          recentLinks.set(id, ts);
          freshLinks.push({ chatId: msg.chat.id, key, at: ts });
        }
      }
    }

    if (isGroup && !isPrivileged(actor.role)) {
      const hit = settings.blacklist.find((w) => w && text.toLowerCase().includes(w));
      if (hit) {
        calls.push({
          method: "deleteMessage",
          params: { chat_id: msg.chat.id, message_id: msg.message_id },
        });
        const warns = actor.warns + 1;
        members = members.map((m) => (m.id === actor.id ? { ...m, warns, status: warns >= settings.warnLimit ? "banned" as const : m.status } : m));
        if (actor.telegramId) {
          markProfile(msg.chat.id, actor.telegramId, {
            username: actor.username,
            displayName: actor.displayName,
            warns,
            status: warns >= settings.warnLimit ? "banned" : actor.status,
            warnedAt: Date.now(),
            bannedAt: warns >= settings.warnLimit ? Date.now() : undefined,
          });
        }
        const who =
          actor.username && !/^\d+$/.test(actor.username)
            ? `@${actor.username.replace(/^@/, "")}`
            : actor.displayName || `user ${actor.telegramId ?? ""}`.trim();
        let extra = `Filtered “${hit}” from ${who}. Warn ${warns}/${settings.warnLimit}.`;
        if (warns >= settings.warnLimit && actor.telegramId) {
          members = members.map((m) => (m.id === actor.id ? { ...m, status: "banned" as const, warns } : m));
          calls.push({
            method: "banChatMember",
            params: { chat_id: msg.chat.id, user_id: actor.telegramId, revoke_messages: false },
          });
          extra += ` Warn limit reached — @${actor.username} is banned.`;
        }
        calls.push(replyMsg(msg.chat.id, extra, undefined, true));
        pushLog(BOT_ID, "filter", extra, actor.id);
        continue;
      }
    }

    if (isGroup && !isPrivileged(actor.role) && settings.antiFlood) {
      const recent = messages.filter(
        (m) => m.senderId === actor.id && Date.now() - m.ts < settings.floodWindowMs && !m.deleted,
      ).length;
      if (recent >= settings.floodLimit && actor.telegramId) {
        members = members.map((m) =>
          m.id === actor.id
            ? { ...m, status: "muted" as const, mutedUntil: Date.now() + 10 * 60_000 }
            : m,
        );
        calls.push({
          method: "restrictChatMember",
          params: {
            chat_id: msg.chat.id,
            user_id: actor.telegramId,
            until_date: Math.floor(Date.now() / 1000) + 600,
            permissions: mutePermissions(true),
          },
        });
        calls.push(replyMsg(msg.chat.id, `Muted @${actor.username} for 10m — flood protection.`));
        pushLog(BOT_ID, "flood", `Auto-muted @${actor.username}`, actor.id);
        notices.push({ tone: "warn", text: `Auto-muted @${actor.username} for flooding.` });
        continue;
      }
    }

    if (!text.startsWith("/")) {
      const adminPing = isGroup && msg.reply_to_message && /^@(admin|admins)\b/i.test(text);
      if (!adminPing) continue;
    }

    const adminPing = isGroup && /^@(admin|admins)\b/i.test(text);
    const parts = adminPing
      ? ["report", ...text.replace(/^@(admin|admins)\b/i, "").trim().split(/\s+/).filter(Boolean)]
      : text.slice(1).split(/\s+/);
    const rawCmd = (parts[0] ?? "").toLowerCase();
    const addressedTo = rawCmd.match(/@([\w_]+)$/)?.[1];
    const cmd = rawCmd.replace(/@[\w_]+$/, "");
    const botName = (hints?.botUsername || "shadowlandsbastionbot").replace(/^@/, "").toLowerCase();
    if (addressedTo && addressedTo !== botName) {
      if (isGroup) calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
      continue;
    }
    const args = parts.slice(1);
    if (cmd === "ld" && !isPrivileged(bastionRole) && adminChatIds(groupAdmins, actor).length) {
      actor = { ...actor, role: "authorised" };
    }
    if ((cmd === "screenexempt" || cmd === "screenunexempt") && !isPrivileged(bastionRole) && isGroupAdmin(groupAdmins, msg.chat.id, actor)) {
      actor = { ...actor, role: "authorised" };
    }
    const replyUser = commandReplyUser(msg);
    if (isGroup && replyUser && !replyUser.is_bot) {
      members = upsertUser(members, replyUser, hints);
    }

    if (!canRun(actor.role, cmd)) {
      calls.push(
        replyMsg(
          msg.chat.id,
          isOwnerOnlyCommand(cmd)
            ? "Only the owner can run that command."
            : "You are not authorised. Bastion acts for people on its allowlist — they do not need to be Telegram group admins.",
        ),
      );
      pushLog(actor.id, "denied", `@${actor.username} tried /${cmd}`);
      notices.push({ tone: "warn", text: `@${actor.username} was refused /${cmd}.` });
      if (isGroup) calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
      continue;
    }

    const rawId = numericUserId(args[0]);
    const replyPerson = replyUser && !replyUser.is_bot ? replyUser : undefined;
    const explicitUser =
      cmd !== "tag" &&
      Boolean(args[0] && (args[0].startsWith("@") || rawId || findMember(members, args[0])));
    let target = resolveTarget(members, explicitUser ? args[0] : undefined, replyPerson);
    if (!target && rawId && (cmd === "ban" || cmd === "unban")) {
      target = memberByTelegramId(members, rawId);
      if (!target) {
        target = stubForId(rawId);
        members = [...members, target];
      }
    }
    if (isGroup && target && target.role !== "owner" && target.role !== "authorised" && isGroupAdmin(groupAdmins, msg.chat.id, target)) {
      target = { ...target, role: "authorised" };
    }
    if (isGroup && target?.telegramId) {
      const saved = profiles.get(`${msg.chat.id}:${target.telegramId}`);
      const current = target;
      if (saved && saved.warns > current.warns) {
        target = { ...current, warns: saved.warns };
        members = members.map((m) => (m.id === current.id ? { ...m, warns: saved.warns } : m));
      }
    }
    const named = Boolean(target && args[0]?.replace(/^@/, "").toLowerCase() === target.username.toLowerCase());
    const reason = args.slice(named ? 1 : 0).join(" ").trim() || "no reason given";

    const needTarget = new Set(["ban", "unban", "kick", "mute", "unmute", "warn", "unwarn", "free", "jail"]);
    if (needTarget.has(cmd) && !target) {
      const seen = seenUserId(args[0], replyUser && !replyUser.is_bot ? replyUser : undefined);
      const missing = args[0]?.replace(/^@/, "").trim();
      if (seen) {
        target = stubForId(seen);
        if (missing && !/^\d+$/.test(missing)) target = { ...target, username: missing.toLowerCase() };
        members = [...members, target];
      } else if (missing && !/^\d+$/.test(missing) && isGroup && (cmd === "ban" || cmd === "kick" || cmd === "unban")) {
        calls.push({
          method: "getChat",
          params: { chat_id: `@${missing}` },
          ignoreError: true,
          resolveUsername: {
            name: missing,
            command: cmd,
            chatId: msg.chat.id,
            chatTitle: msg.chat.title,
          },
        });
        calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
        continue;
      } else {
        calls.push(
          replyMsg(
            msg.chat.id,
            cmd === "ban" || cmd === "unban"
              ? `Usage: /${cmd} @user or /${cmd} (user id) — or reply to their message.`
              : `Usage: /${cmd} @user — or reply to their message. I need to have seen them in this chat.`,
          ),
        );
        if (isGroup) calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
        continue;
      }
    }

    const againstOps = new Set(["warn", "unwarn", "mute", "unmute", "kick", "ban", "unban", "jail"]);
    if (target && againstOps.has(cmd) && !canActOn(actor.role, target.role)) {
      calls.push(
        replyMsg(
          msg.chat.id,
          actor.role === "owner"
            ? "You cannot take that action against that user."
            : "Operators cannot warn, mute, kick, or ban each other. Only the owner can.",
        ),
      );
      if (isGroup) calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
      continue;
    }

    const runMod = (label: string, extraCalls: TelegramApiCall[], memberPatch?: Partial<Member>, keep = false) => {
      const who = target;
      if (who && memberPatch) {
        members = members.map((m) => (m.id === who.id ? { ...m, ...memberPatch } : m));
      }
      calls.push(...extraCalls);
      const withReason = Boolean(reason && reason !== "no reason given" && (cmd === "warn" || cmd === "ban"));
      const line = `${label}${withReason ? `. Reason: ${reason}` : reason && reason !== "no reason given" ? ` · ${reason}` : ""}`;
      calls.push(replyMsg(msg.chat.id, line, undefined, keep));
      if (isGroup && who?.telegramId) {
        const updated = members.find((m) => m.id === who.id) ?? who;
        markProfile(msg.chat.id, who.telegramId, {
          username: updated.username,
          displayName: updated.displayName,
          role: updated.role,
          status: memberPatch?.status || updated.status,
          warns: memberPatch?.warns ?? updated.warns,
          mutedUntil: memberPatch?.mutedUntil === undefined ? updated.mutedUntil : memberPatch.mutedUntil,
          bannedAt:
            memberPatch?.status === "banned" ? Date.now() : memberPatch?.status === "active" ? null : undefined,
          warnedAt:
            typeof memberPatch?.warns === "number" && memberPatch.warns > who.warns
              ? Date.now()
              : memberPatch?.warns === 0
                ? null
                : undefined,
        });
      }
      pushLog(actor.id, cmd, line, who?.id);
      notices.push({ tone: "ok", text: line });
    };

    switch (cmd) {
      case "help":
      case "start":
        calls.push(replyMsg(msg.chat.id, helpText(actor.role)));
        break;
      case "rules": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /rules in the group."));
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "This group";
        const body = groupRules[String(msg.chat.id)] || "";
        calls.push(
          replyMsg(
            msg.chat.id,
            body ? `${title} rules\n${body}` : `No rules set for ${title}.`,
            undefined,
            Boolean(body),
          ),
        );
        break;
      }
      case "welcome": {
        const spec = isGroup ? welcomeFor(msg.chat.id, welcomes, settings) : { text: settings.welcomeMessage, photoId: settings.welcomePhotoId };
        calls.push(previewWelcome(msg.chat.id, spec.text.replaceAll("{name}", actor.displayName), spec.photoId));
        break;
      }
      case "setwelcome": {
        const dm = isPrivate ? msg.chat.id : actor.telegramId;
        if (isGroup) {
          calls.push(replyMsg(msg.chat.id, "I’ll set the welcome for this group in our private chat."));
        }
        if (!dm) {
          calls.push(replyMsg(msg.chat.id, "Open a private chat with me, then send /setwelcome."));
          break;
        }
        startWelcomeSetup(dm, isGroup, isGroup ? msg.chat.id : undefined);
        break;
      }
      case "welcomeoff":
      case "welcomeon": {
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can pause the welcome."));
          break;
        }
        if (!isGroup) {
          calls.push({
            method: "getChat",
            params: {},
            listPicker: cmd,
            followUpDm: msg.chat.id,
            ignoreError: true,
          });
          break;
        }
        const current = welcomeFor(msg.chat.id, welcomes, settings);
        const title = msg.chat.title || "this group";
        welcomes[String(msg.chat.id)] = {
          text: current.text,
          photoId: current.photoId,
          enabled: cmd === "welcomeon",
        };
        calls.push(
          replyMsg(
            msg.chat.id,
            cmd === "welcomeoff"
              ? `Welcome is paused in ${title}. The text and image are unchanged. Send /welcomeon to turn it back on.`
              : `Welcome is on again in ${title}. Same text and image as before.`,
          ),
        );
        pushLog(actor.id, cmd, `${cmd} in ${title}`);
        break;
      }
      case "cancel": {
        if (welcomeSetup[String(from.id)] || welcomeSetup[String(msg.chat.id)] || rulesPending[String(from.id)]) {
          delete welcomeSetup[String(from.id)];
          delete welcomeSetup[String(msg.chat.id)];
          delete rulesPending[String(from.id)];
          calls.push(replyMsg(msg.chat.id, "Cancelled."));
        } else {
          calls.push(replyMsg(msg.chat.id, "Nothing to cancel."));
        }
        break;
      }
      case "skip": {
        const active = welcomeSetup[String(from.id)] ?? welcomeSetup[String(msg.chat.id)];
        if (actor.role === "owner" && active?.step === "photo" && active.chatId) {
          finishWelcome(
            isPrivate ? msg.chat.id : from.id,
            active.chatId,
            active.text || welcomeFor(active.chatId, welcomes, settings).text,
            null,
            actor.id,
            actor.username,
          );
        } else {
          calls.push(replyMsg(msg.chat.id, "Nothing to skip. Send /setwelcome to start."));
        }
        break;
      }
      case "setrules": {
        if (!isGroup) {
          const groups = [...knownGroups.entries()];
          if (groups.length === 0) {
            calls.push(replyMsg(msg.chat.id, "I have not seen a group yet. Add me there, then send /setrules."));
            break;
          }
          calls.push({
            method: "sendMessage",
            params: {
              chat_id: msg.chat.id,
              text: "Which group should these rules be for?",
              reply_markup: markup(groups.map(([id, title]) => [{ text: title.slice(0, 64), data: `r:g:${id}` }])),
            },
          });
          break;
        }
        rulesPending[String(from.id)] = msg.chat.id;
        calls.push(replyMsg(msg.chat.id, "Send the new rules in your next message. /cancel stops it."));
        break;
      }
      case "admins":
      case "authorised":
      case "authorized": {
        const owners = new Set((hints?.owners ?? []).map((u) => u.replace(/^@/, "").trim().toLowerCase()).filter(Boolean));
        const global = new Set((hints?.authorised ?? []).map((u) => u.replace(/^@/, "").trim().toLowerCase()).filter(Boolean));
        const lines = [
          ...[...owners].sort().map((u) => `· @${u} — owner, all groups`),
          ...[...global].filter((u) => !owners.has(u)).sort().map((u) => `· @${u} — all groups`),
        ];
        const byUser = new Map<string, string[]>();
        for (const [chatId, bucket] of groupAdmins) {
          const title = knownGroups.get(chatId) || `group ${chatId}`;
          for (const name of bucket.keys()) {
            if (owners.has(name) || global.has(name)) continue;
            const titles = byUser.get(name) ?? [];
            if (!titles.includes(title)) titles.push(title);
            byUser.set(name, titles);
          }
        }
        const specific = [...byUser.entries()].sort(([a], [b]) => a.localeCompare(b));
        const specificBody = specific.length
          ? `\n\nSpecific groups only\n${specific.map(([name, titles]) => `· @${name} — ${titles.sort().join(", ")}`).join("\n")}`
          : "";
        const body = lines.length
          ? lines.join("\n")
          : "Nobody yet. Add Telegram usernames with /addadmin.";
        calls.push(replyMsg(msg.chat.id, `Authorised operators — not Telegram group admins\n${body}${specificBody}`));
        break;
      }
      case "leave": {
        if (isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /leave to me in a private chat. I’ll show the groups I can leave."));
          break;
        }
        if ([...knownGroups.keys()].length === 0) {
          calls.push(replyMsg(msg.chat.id, "I’m not in any groups right now."));
          break;
        }
        calls.push({
          method: "getChat",
          params: {},
          listPicker: "leave",
          followUpDm: msg.chat.id,
          ignoreError: true,
        });
        break;
      }
      case "invite": {
        if (isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /invite to me in a private chat. I create the link as group admin so it is not voided."));
          break;
        }
        const groups = [...knownGroups.entries()].map(([id, title]) => ({ id, title }));
        if (groups.length === 0) {
          calls.push(
            replyMsg(
              msg.chat.id,
              "I have not seen a group yet. Add me as admin and send any message in that group, then /invite here.",
            ),
          );
          break;
        }
        calls.push({
          method: "getChat",
          params: {},
          listPicker: "invite",
          followUpDm: msg.chat.id,
          ignoreError: true,
        });
        break;
      }
      case "revoke": {
        if (isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /revoke to me in a private chat."));
          break;
        }
        const pasted =
          args.join(" ").match(/https?:\/\/t\.me\/\+\S+/i)?.[0]?.replace(/[)>.,]+$/, "") ||
          msg.reply_to_message?.text?.match(/https?:\/\/t\.me\/\+\S+/i)?.[0]?.replace(/[)>.,]+$/, "");
        if (pasted) {
          const hit = knownInvites.find((i) => !i.revoked && i.link === pasted);
          if (hit) {
            calls.push({
              method: "revokeChatInviteLink",
              params: { chat_id: hit.chatId, invite_link: hit.link },
              followUpDm: msg.chat.id,
              inviteNote: `Revoked invite for ${hit.title || "the group"}.`,
            });
            knownInvites = knownInvites.map((i) => (i.id === hit.id ? { ...i, revoked: true } : i));
            pushLog(actor.id, "revoke", `Revoked invite for ${hit.title}`);
            break;
          }
          const groups = [...knownGroups.keys()];
          if (groups.length === 1) {
            calls.push({
              method: "revokeChatInviteLink",
              params: { chat_id: groups[0], invite_link: pasted },
              followUpDm: msg.chat.id,
              inviteNote: "Revoked that invite.",
            });
            break;
          }
          calls.push(replyMsg(msg.chat.id, "I don’t have that link stored. Pick the group with /revoke, then tap the invite."));
          break;
        }
        const groups = [...knownGroups.entries()].map(([id, title]) => ({ id, title }));
        if (groups.length === 0) {
          calls.push(replyMsg(msg.chat.id, "I have not seen a group yet."));
          break;
        }
        calls.push({
          method: "getChat",
          params: {},
          listPicker: "revoke",
          followUpDm: msg.chat.id,
          ignoreError: true,
        });
        break;
      }
      case "links": {
        if (isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /links to me in a private chat."));
          break;
        }
        const groups = [...knownGroups.entries()].map(([id, title]) => ({ id, title }));
        if (groups.length === 0) {
          calls.push(replyMsg(msg.chat.id, "I have not seen a group yet."));
          break;
        }
        calls.push({
          method: "getChat",
          params: {},
          listPicker: "links",
          followUpDm: msg.chat.id,
          ignoreError: true,
        });
        break;
      }
      case "id":
        calls.push(
          replyMsg(
            msg.chat.id,
            `@${actor.username}\nid: ${actor.telegramId ?? actor.id}\nrole: ${actor.role}\nwarns: ${actor.warns}/${settings.warnLimit}`,
          ),
        );
        break;
      case "info": {
        const asked = Boolean(args[0] || (replyUser && !replyUser.is_bot));
        const idFromArg = numericUserId(args[0]);
        const named = args[0]?.replace(/^@/, "");
        const replied = replyUser && !replyUser.is_bot ? replyUser : undefined;
        const wanted = named?.replace(/^@/, "").trim().toLowerCase();
        const member = idFromArg
          ? memberByTelegramId(members, idFromArg)
          : wanted
            ? findMember(members, wanted)
            : replied
              ? actorOf(members, replied)
              : actor;
        const username = member?.username || replied?.username || wanted || "";
        const samePerson = (row: GroupProfile) => {
          if (idFromArg) return row.userId === idFromArg;
          if (member?.telegramId) return row.userId === member.telegramId;
          if (replied?.id) return row.userId === replied.id;
          if (!wanted) return false;
          const uname = row.username.replace(/^@/, "").toLowerCase();
          const display = row.displayName.trim().toLowerCase();
          return uname === wanted || display === wanted;
        };
        let profileList = [...profiles.values()].filter(samePerson);
        const userId =
          idFromArg ||
          member?.telegramId ||
          replied?.id ||
          profileList.find((row) => row.chatId === msg.chat.id)?.userId ||
          profileList[0]?.userId;
        if (userId) profileList = [...profiles.values()].filter((row) => row.userId === userId);
        const here = isGroup ? profileList.find((row) => row.chatId === msg.chat.id) : undefined;
        const subject = here || member;
        if (asked && !userId && !subject && profileList.length === 0) {
          const missing = wanted?.replace(/^@/, "");
          if (missing && !/^\d+$/.test(missing)) {
            calls.push({
              method: "getChat",
              params: { chat_id: `@${missing}` },
              ignoreError: true,
              resolveUsername: { name: missing, command: "info", chatId: msg.chat.id, chatTitle: msg.chat.title },
            });
          } else {
            calls.push(replyMsg(msg.chat.id, "I can't find that user. Reply to them, or send /info @username or /info (user id).", undefined, true));
          }
          break;
        }
        const name = subject?.displayName || (userId ? `user ${userId}` : actor.displayName);
        const handle = username && !/^\d+$/.test(username) ? `@${username.replace(/^@/, "")}` : userId ? `id ${userId}` : `@${actor.username}`;
        const lines = [`${name} ${handle}`];
        if (userId) lines.push(`id: ${userId}`);
        const probe = (chatId: number) => `checking:${chatId}:${userId || 0}`;
        const show = (row: GroupProfile, title: string) => {
          const groupBan = userId != null && prebanAt.has(`${row.chatId}:${userId}`) ? prebanAt.get(`${row.chatId}:${userId}`) || 0 : null;
          lines.push(
            "",
            title,
            `in group: ${probe(row.chatId)}`,
            `first seen: ${stamp(row.joinedAt)}`,
            `last active: ${stamp(row.lastActiveAt)}`,
            `warns: ${row.warns}/${settings.warnLimit}${row.warnedAt ? ` · last warn ${stamp(row.warnedAt)}` : ""}`,
            `banned: ${row.bannedAt ? stamp(row.bannedAt) : row.status === "banned" ? "yes, date not recorded" : "no"}`,
            `muted: ${row.mutedUntil && row.mutedUntil > Date.now() ? `until ${stamp(row.mutedUntil)}` : "no"}`,
            `blacklist: ${groupBan == null ? "no" : groupBan > 0 ? stamp(groupBan) : "yes, date not recorded"}`,
            `media: ${probe(row.chatId)}`,
            `bastion admin: ${row.role === "owner" ? "owner" : row.role === "authorised" ? "yes" : "no"}${row.authorisedAt ? ` · ${stamp(row.authorisedAt)}` : row.role === "authorised" || row.role === "owner" ? " · date not recorded" : ""}`,
            `telegram admin: ${probe(row.chatId)}`,
          );
        };
        if (isGroup) {
          if (here) show(here, msg.chat.title || "This group");
          else if (userId) {
            lines.push("", msg.chat.title || "This group", `in group: ${probe(msg.chat.id)}`, "No saved record in this group yet.");
          } else if (member) {
            const localBan = userId != null && prebanAt.has(`${msg.chat.id}:${userId}`) ? prebanAt.get(`${msg.chat.id}:${userId}`) || 0 : null;
            lines.push(
              "",
              msg.chat.title || "This group",
              `in group: ${probe(msg.chat.id)}`,
              `first seen: ${stamp(member.joinedAt)}`,
              `last active: ${stamp(member.lastActiveAt)}`,
              `warns: ${member.warns}/${settings.warnLimit}`,
              `banned: ${member.status === "banned" ? "yes, date not recorded" : "no"}`,
              `muted: ${member.mutedUntil && member.mutedUntil > Date.now() ? `until ${stamp(member.mutedUntil)}` : "no"}`,
              `blacklist: ${localBan == null ? "no" : localBan > 0 ? stamp(localBan) : "yes, date not recorded"}`,
              `media: ${probe(msg.chat.id)}`,
              `bastion admin: ${member.role === "owner" ? "owner" : member.role === "authorised" ? "yes · date not recorded" : "no"}`,
              `telegram admin: ${probe(msg.chat.id)}`,
            );
          } else {
            lines.push("", "Not seen in this group yet.");
          }
          for (const row of profileList) {
            if (row.chatId === msg.chat.id || row.chatId === 0) continue;
            show(row, knownGroups.get(row.chatId) || `Group ${row.chatId}`);
          }
        } else if (profileList.length) {
          for (const row of profileList) {
            if (row.chatId === 0) continue;
            show(row, knownGroups.get(row.chatId) || `Group ${row.chatId}`);
          }
        } else if (!asked) {
          lines.push(`role: ${actor.role}`, `status: ${actor.status}`, `warns: ${actor.warns}/${settings.warnLimit}`);
        } else {
          lines.push("Not seen in any group I manage.");
        }
        const globalKey = userId != null ? `0:${userId}` : "";
        const globalListed = globalKey ? prebanAt.has(globalKey) : false;
        const globalBan = globalListed ? prebanAt.get(globalKey) || 0 : 0;
        lines.push(
          "",
          `global blacklist: ${globalListed ? (globalBan > 0 ? stamp(globalBan) : "yes, date not recorded") : "no"}`,
        );
        const infoCall = replyMsg(msg.chat.id, lines.join("\n"), undefined, true);
        infoCall.ephemeral = true;
        infoCall.ephemeralMs = 30_000;
        const checks: { chatId: number; userId: number }[] = [];
        if (userId && isGroup) {
          checks.push({ chatId: msg.chat.id, userId });
          for (const row of profileList) {
            if (row.chatId !== msg.chat.id) checks.push({ chatId: row.chatId, userId });
          }
        } else if (userId) {
          for (const row of profileList) checks.push({ chatId: row.chatId, userId });
        }
        if (checks.length) infoCall.liveMember = checks;
        calls.push(infoCall);
        break;
      }
      case "warn": {
        if (!target) {
          calls.push(replyMsg(msg.chat.id, "You cannot warn that user."));
          break;
        }
        if (target.telegramId) {
          const saved = profiles.get(`${msg.chat.id}:${target.telegramId}`);
          const current = target;
          if (saved && saved.warns > current.warns) {
            target = { ...current, warns: saved.warns };
            members = members.map((m) => (m.id === current.id ? { ...m, warns: saved.warns } : m));
          }
        }
        const warns = target.warns + 1;
        let patch: Partial<Member> = { warns };
        const extra: TelegramApiCall[] = [];
        let label = `Warned @${target.username} (${warns}/${settings.warnLimit})`;
        if (warns >= settings.warnLimit && target.telegramId) {
          patch = { ...patch, status: "banned" };
          extra.push({
            method: "banChatMember",
            params: { chat_id: msg.chat.id, user_id: target.telegramId, revoke_messages: false },
          });
          label += `. Warn limit reached — banned.`;
        }
        runMod(label, extra, patch, true);
        break;
      }
      case "unwarn":
        if (target) {
          if (target.telegramId) {
            const saved = profiles.get(`${msg.chat.id}:${target.telegramId}`);
            const current = target;
            if (saved && saved.warns > current.warns) {
              target = { ...current, warns: saved.warns };
              members = members.map((m) => (m.id === current.id ? { ...m, warns: saved.warns } : m));
            }
          }
          runMod(`Removed a warn from @${target.username}`, [], { warns: Math.max(0, target.warns - 1) });
        } else {
          calls.push(replyMsg(msg.chat.id, "Reply to their post with /unwarn, or /unwarn @username."));
        }
        break;
      case "mute": {
        if (!target?.telegramId) {
          calls.push(replyMsg(msg.chat.id, "You cannot mute that user."));
          break;
        }
        const named = Boolean(target && args[0]?.replace(/^@/, "").toLowerCase() === target.username);
        const { dur } = durationFromArgs(args, named);
        runMod(`Muted @${target.username} for ${dur.label}`, [
          {
            method: "restrictChatMember",
            params: {
              chat_id: msg.chat.id,
              user_id: target.telegramId,
              until_date: Math.floor((Date.now() + dur.ms) / 1000),
              permissions: mutePermissions(true),
            },
          },
        ], { status: "muted", mutedUntil: Date.now() + dur.ms });
        break;
      }
      case "unmute":
        if (target?.telegramId) {
          runMod(`Unmuted @${target.username}`, [
            {
              method: "restrictChatMember",
              params: {
                chat_id: msg.chat.id,
                user_id: target.telegramId,
                permissions: mutePermissions(false),
              },
            },
          ], { status: "active", mutedUntil: null });
        }
        break;
      case "free": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Reply to their message in the group with /free."));
          break;
        }
        if (!target?.telegramId) {
          calls.push(replyMsg(msg.chat.id, "Reply to their post with /free so I can allow their media."));
          break;
        }
        calls.push({
          method: "restrictChatMember",
          params: {
            chat_id: msg.chat.id,
            user_id: target.telegramId,
            use_independent_chat_permissions: true,
            permissions: mediaPermissions(true),
          },
        });
        calls.push(
          replyMsg(
            msg.chat.id,
            `@${target.username} can post stickers, GIFs, photos, videos, and files in this group.`,
          ),
        );
        markProfile(msg.chat.id, target.telegramId, {
          username: target.username,
          displayName: target.displayName,
          role: target.role,
          media: "free",
          mediaAt: Date.now(),
        });
        pushLog(actor.id, "free", `Allowed media for @${target.username}`, target.id);
        notices.push({ tone: "ok", text: `Allowed media for @${target.username}.` });
        break;
      }
      case "jail": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Reply to their message in the group with /jail."));
          break;
        }
        if (!target?.telegramId) {
          calls.push(replyMsg(msg.chat.id, "Reply to their post with /jail so I can remove their media."));
          break;
        }
        calls.push({
          method: "restrictChatMember",
          params: {
            chat_id: msg.chat.id,
            user_id: target.telegramId,
            use_independent_chat_permissions: true,
            permissions: mediaPermissions(false),
          },
        });
        calls.push(
          replyMsg(
            msg.chat.id,
            `@${target.username} can still type, but stickers, GIFs, photos, videos, and files are blocked.`,
          ),
        );
        markProfile(msg.chat.id, target.telegramId, {
          username: target.username,
          displayName: target.displayName,
          role: target.role,
          media: "jailed",
          mediaAt: Date.now(),
        });
        pushLog(actor.id, "jail", `Removed media from @${target.username}`, target.id);
        notices.push({ tone: "warn", text: `Removed media from @${target.username}.` });
        break;
      }
      case "zombies":
      case "zombieson":
      case "zombiesoff": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /zombies inside the group. /zombieson checks it every 12 hours. /zombiesoff stops that."));
          break;
        }
        const title = msg.chat.title || "this group";
        if (cmd === "zombiesoff") {
          zombieOn.delete(msg.chat.id);
          calls.push(replyMsg(msg.chat.id, `I will no longer scan ${title} for deleted accounts.`));
          break;
        }
        if (cmd === "zombieson") zombieOn.add(msg.chat.id);
        queueZombie(msg.chat.id, title, msg.chat.id);
        calls.push(
          replyMsg(
            msg.chat.id,
            cmd === "zombieson"
              ? `Scanning ${title} for deleted accounts now, then again about every 12 hours.`
              : `Scanning ${title} for deleted accounts. This can take a minute.`,
          ),
        );
        pushLog(actor.id, cmd, `${cmd} in ${title}`);
        break;
      }
      case "screenon":
      case "screenoff": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /screenon inside the group. /screenoff stops it."));
          break;
        }
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can turn active member screening on or off."));
          break;
        }
        const title = msg.chat.title || "this group";
        if (cmd === "screenoff") {
          screenOn.delete(msg.chat.id);
          screenStarted.delete(msg.chat.id);
          calls.push(
            replyMsg(
              msg.chat.id,
              `Active member screening is off in ${title}. Silent members will no longer be removed.`,
              undefined,
              true,
            ),
          );
          pushLog(actor.id, "screenoff", `Screening off in ${title}`);
          break;
        }
        const started = Date.now();
        screenOn.add(msg.chat.id);
        screenStarted.set(msg.chat.id, started);
        calls.push(
          replyMsg(
            msg.chat.id,
            `Active member screening is now on in ${title}. Any member who does not post for 7 days will be removed. Admins are not affected. If you feel you have a genuine reason to be inactive for more than 7 days in this chat group please reach out to @ShadowlandsContactBot.`,
            undefined,
            true,
          ),
        );
        pushLog(actor.id, "screenon", `Screening on in ${title}`);
        break;
      }
      case "screennow": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /screennow inside the group."));
          break;
        }
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can start the inactive-member removal."));
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        const started = Date.now();
        screenOn.add(msg.chat.id);
        screenStarted.set(msg.chat.id, started);
        screenCaught.add(msg.chat.id);
        screenRetry.set(msg.chat.id, Date.now() + 7 * 24 * 60 * 60 * 1000);
        calls.push(
          replyMsg(
            msg.chat.id,
            `Restarting active member screening in ${title}. I am recording every current member now. Anyone who does not post in the next 7 days will be removed. New members get 7 days from the moment they join. Nobody is removed today.`,
            undefined,
            true,
          ),
        );
        calls.push({
          method: "getChatMember",
          params: {},
          ignoreError: true,
          screenCapture: { chatId: msg.chat.id, title },
        });
        pushLog(actor.id, "screennow", `Recorded the member list and restarted the 7-day clock in ${title}`);
        break;
      }
      case "unscreen": {
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can clear screening bans."));
          break;
        }
        calls.push(replyMsg(msg.chat.id, "Clearing screening bans now. They can rejoin. Blacklists are left alone."));
        calls.push({
          method: "getChat",
          params: { chat_id: msg.chat.id },
          ignoreError: true,
          unscreen: true,
        });
        pushLog(actor.id, "unscreen", "Clear screening bans");
        break;
      }
      case "screenexempt":
      case "screenunexempt": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /screenexempt inside the group, as a reply or with @username."));
          break;
        }
        const allowed = actor.role === "owner" || isPrivileged(actor.role) || isGroupAdmin(groupAdmins, msg.chat.id, actor);
        if (!allowed) {
          calls.push(replyMsg(msg.chat.id, "Only the owner or an admin can exempt a member from screening."));
          break;
        }
        const id = numericUserId(args[0]) ?? target?.telegramId ?? seenUserId(args[0], replyUser);
        if (!id) {
          calls.push(replyMsg(msg.chat.id, "Reply to their message, or send /screenexempt @username."));
          break;
        }
        const label = target?.username ? `@${target.username}` : `user ${id}`;
        if (cmd === "screenunexempt") {
          screenExcept.delete(`${msg.chat.id}:${id}`);
          calls.push(replyMsg(msg.chat.id, `${label} is no longer exempt from active member screening.`, undefined, true));
          pushLog(actor.id, "screenunexempt", `${label} exempt removed`);
          break;
        }
        screenExcept.add(`${msg.chat.id}:${id}`);
        calls.push(replyMsg(msg.chat.id, `${label} is exempt from active member screening in this group.`, undefined, true));
        pushLog(actor.id, "screenexempt", `${label} exempted`);
        break;
      }
      case "jailoff":
      case "jailon": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /jailon or /jailoff inside the group it should apply to."));
          break;
        }
        const title = msg.chat.title || "this group";
        if (cmd === "jailon") jailOn.add(msg.chat.id);
        else jailOn.delete(msg.chat.id);
        calls.push(
          replyMsg(
            msg.chat.id,
            cmd === "jailon"
              ? `New members in ${title} join with media blocked. Admins can still type. Reply /free to give a member their media back. /jailoff turns this off.`
              : `New members in ${title} are no longer jailed on join.`,
          ),
        );
        pushLog(actor.id, cmd, `${cmd} in ${title}`);
        break;
      }
      case "kick":
        if (target?.telegramId) {
          runMod(`Kicked @${target.username}`, [
            { method: "banChatMember", params: { chat_id: msg.chat.id, user_id: target.telegramId } },
            { method: "unbanChatMember", params: { chat_id: msg.chat.id, user_id: target.telegramId, only_if_banned: true } },
          ], { status: "kicked" });
        }
        break;
      case "bl":
      case "unbl": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /bl in the group. Example: /bl (user id)"));
          break;
        }
        const id = numericUserId(args[0]) ?? target?.telegramId ?? seenUserId(args[0], replyUser);
        if (!id) {
          calls.push(replyMsg(msg.chat.id, "Send /bl (user id), /bl @username, or reply to their message. /unbl removes them from this group."));
          break;
        }
        if (target && !canActOn(actor.role, target.role)) {
          calls.push(replyMsg(msg.chat.id, "Operators cannot blacklist each other. Only the owner can."));
          break;
        }
        if (cmd === "unbl") {
          clearPreban(msg.chat.id, id);
          calls.push(replyMsg(msg.chat.id, `user ${id} was removed from this group’s blacklist.`));
          break;
        }
        const listed = setPreban(msg.chat.id, id);
        calls.push(
          replyMsg(
            msg.chat.id,
            listed.added
              ? `user ${id} is now blacklisted in this group. They cannot join.`
              : listed.at
                ? `user ${id} was already blacklisted in this group since ${stamp(listed.at)}.`
                : `user ${id} was already blacklisted in this group.`,
          ),
        );
        calls.push({
          method: "banChatMember",
          params: { chat_id: msg.chat.id, user_id: id },
          ignoreError: true,
          prebanOk: true,
        });
        calls.push({
          method: "declineChatJoinRequest",
          params: { chat_id: msg.chat.id, user_id: id },
          ignoreError: true,
        });
        pushLog(actor.id, "bl", `Blacklisted user ${id} in ${msg.chat.title || msg.chat.id}`);
        break;
      }
      case "gbl":
      case "ungbl": {
        const id = numericUserId(args[0]) ?? target?.telegramId ?? seenUserId(args[0], replyUser);
        if (!id) {
          const missing = args[0]?.replace(/^@/, "").trim();
          if (missing && !/^\d+$/.test(missing)) {
            calls.push({
              method: "getChat",
              params: { chat_id: `@${missing}` },
              ignoreError: true,
              resolveUsername: {
                name: missing,
                command: cmd === "ungbl" ? "ungbl" : "gbl",
                chatId: msg.chat.id,
                chatTitle: msg.chat.title,
                threadId: msg.message_thread_id,
              },
            });
          } else {
            calls.push(replyMsg(msg.chat.id, "Send /gbl @username, /gbl (user id), or reply to them. /ungbl removes them from every group."));
          }
          break;
        }
        if (cmd === "ungbl") {
          clearPreban(0, id);
          calls.push({
            method: "getChat",
            params: {},
            ignoreError: true,
            globalUnban: { userId: id, replyChat: msg.chat.id, threadId: msg.message_thread_id },
          });
          calls.push(
            replyMsg(
              msg.chat.id,
              `user ${id} was removed from the global blacklist. I am unbanning them in every group. They are not added back, but they can join again.`,
            ),
          );
          pushLog(actor.id, "ungbl", `Removed user ${id} from the global blacklist`);
          break;
        }
        const listed = setPreban(0, id);
        calls.push({
          method: "getChat",
          params: {},
          ignoreError: true,
          globalBan: { userId: id, replyChat: msg.chat.id, threadId: msg.message_thread_id },
        });
        calls.push(
          replyMsg(
            msg.chat.id,
            listed.added
              ? `user ${id} is on the global blacklist. I am banning them in every group, including topic groups.`
              : `user ${id} was already on the global blacklist. I am banning them in every group again, including topic groups.`,
          ),
        );
        pushLog(actor.id, "gbl", `Globally blacklisted user ${id}`);
        break;
      }
      case "ban":
        if (target?.telegramId) {
          const who = /^\d+$/.test(target.username) ? `user ${target.telegramId}` : `@${target.username}`;
          runMod(`Banned ${who}`, [
            {
              method: "banChatMember",
              params: { chat_id: msg.chat.id, user_id: target.telegramId, revoke_messages: true },
            },
          ], { status: "banned" });
        } else {
          calls.push(replyMsg(msg.chat.id, "You cannot ban that user. For someone never seen, use /bl (user id) in this group, or /gbl (user id) for every group."));
        }
        break;
      case "unban":
        if (target?.telegramId) {
          clearPreban(msg.chat.id, target.telegramId);
          const who = /^\d+$/.test(target.username) ? `user ${target.telegramId}` : `@${target.username}`;
          runMod(`Unbanned ${who}`, [
            { method: "unbanChatMember", params: { chat_id: msg.chat.id, user_id: target.telegramId, only_if_banned: true } },
          ], { status: "active" });
        }
        break;
      case "report": {
        const hit = commandReply(msg);
        const replied = hit.message;
        const reportedUser = hit.user;
        const person =
          (reportedUser ? actorOf(members, reportedUser) : undefined) ??
          target;
        const handle = person
          ? `@${person.username}`
          : reportedUser?.username
            ? `@${reportedUser.username}`
            : reportedUser
              ? reportedUser.first_name || `user ${reportedUser.id}`
              : null;
        if (!handle || !isGroup) {
          calls.push(
            replyMsg(
              msg.chat.id,
              "Reply to a post with /report or @admin — you don’t need their username.",
            ),
          );
          break;
        }
        const named = Boolean(target && args[0]?.replace(/^@/, "").toLowerCase() === target.username);
        const why = (reportedUser ? args : args.slice(named ? 1 : 0)).join(" ").trim();
        const snippet = ((replied?.text || replied?.caption || "") as string).trim().slice(0, 160);
        const ping = [
          ...(hints?.owners ?? []).map((u) => `@${u}`),
          ...(hints?.authorised ?? []).map((u) => `@${u}`),
        ]
          .filter((u) => u.toLowerCase() !== `@${actor.username}`.toLowerCase())
          .join(" ");
        const lines = [
          `Report from @${actor.username} on ${handle}.`,
          why ? `Reason: ${why}` : null,
          snippet ? `Post: “${snippet}”` : replied ? "Post: (no text — media or sticker)" : null,
          ping ? `Mods: ${ping}` : "Authorised mods have been notified.",
        ].filter(Boolean) as string[];
        calls.push(replyMsg(msg.chat.id, lines.join("\n"), replied?.message_id));
        const link = replied ? groupPostLink(msg.chat.id, replied.message_id) : "";
        const dm = [
          `Report in ${msg.chat.title || "the group"}`,
          `From: @${actor.username}`,
          `On: ${handle}`,
          why ? `Reason: ${why}` : null,
          snippet ? `Post: “${snippet}”` : replied ? "Post: (media or sticker)" : null,
          link || null,
          "Open the group to act. /pro if you need Telegram admin.",
        ]
          .filter(Boolean)
          .join("\n");
        const dmIds = new Set<number>();
        for (const [name, id] of Object.entries(hints?.operatorIds ?? {})) {
          if (!id || id === actor.telegramId) continue;
          const key = name.toLowerCase();
          if (
            hints?.owners?.some((u) => u.toLowerCase() === key) ||
            hints?.authorised?.some((u) => u.toLowerCase() === key)
          ) {
            dmIds.add(id);
          }
        }
        for (const m of members) {
          if (!m.telegramId || m.telegramId === actor.telegramId || !isPrivileged(m.role)) continue;
          dmIds.add(m.telegramId);
        }
        for (const id of groupAdmins.get(msg.chat.id)?.values() ?? []) {
          if (id && id !== actor.telegramId) dmIds.add(id);
        }
        for (const id of dmIds) {
          calls.push({
            method: "sendMessage",
            params: { chat_id: id, text: dm },
            ignoreError: true,
          });
        }
        pushLog(actor.id, "report", `@${actor.username} reported ${handle}${why ? ` · ${why}` : ""}`, person?.id);
        notices.push({ tone: "info", text: `Reported ${handle}.` });
        break;
      }
      case "del":
      case "delete": {
        const hit = commandReply(msg);
        if (!hit.messageId || !isGroup) {
          calls.push(replyMsg(msg.chat.id, "Reply to a post with /del to delete it."));
          break;
        }
        calls.push(deleteMsg(msg.chat.id, hit.messageId));
        pushLog(actor.id, "del", `Deleted a post${hit.user?.username ? ` by @${hit.user.username}` : ""}`);
        notices.push({ tone: "ok", text: "Deleted the post." });
        break;
      }
      case "delwarn":
      case "dwarn": {
        const hit = commandReply(msg);
        const replied = hit.message;
        if ((!hit.messageId && !hit.user) || !isGroup) {
          calls.push(replyMsg(msg.chat.id, "Reply to a post with /delwarn to delete it and warn the author."));
          break;
        }
        const author = hit.user;
        if (!author || author.is_bot) {
          calls.push(replyMsg(msg.chat.id, "I can only /delwarn a member’s post."));
          break;
        }
        members = upsertUser(members, author, hints);
        const person = actorOf(members, author);
        if (person && !canActOn(actor.role, person.role)) {
          calls.push(replyMsg(msg.chat.id, "Operators cannot warn each other. Only the owner can."));
          break;
        }
        if (hit.messageId) calls.push(deleteMsg(msg.chat.id, hit.messageId));
        const handle = author.username ? `@${author.username}` : author.first_name || `user ${author.id}`;
        const saved = profiles.get(`${msg.chat.id}:${author.id}`)?.warns ?? 0;
        const warns = Math.max(person?.warns ?? 0, saved) + 1;
        if (person) {
          let patch: Partial<Member> = { warns };
          if (warns >= settings.warnLimit) patch = { ...patch, status: "banned" };
          members = members.map((m) => (m.id === person.id ? { ...m, ...patch } : m));
        }
        markProfile(msg.chat.id, author.id, {
          username: author.username || String(author.id),
          displayName: displayName(author),
          role: person?.role || "member",
          status: warns >= settings.warnLimit ? "banned" : person?.status || "active",
          warns,
          warnedAt: Date.now(),
          bannedAt: warns >= settings.warnLimit ? Date.now() : undefined,
        });
        const why = reason !== "no reason given" ? ` Reason: ${reason}` : "";
        if (warns >= settings.warnLimit) {
          calls.push({
            method: "banChatMember",
            params: { chat_id: msg.chat.id, user_id: author.id, revoke_messages: false },
          });
          calls.push(
            replyMsg(
              msg.chat.id,
              `Deleted the post and warned ${handle} (${warns}/${settings.warnLimit}).${why} Warn limit reached — banned.`,
              undefined,
              true,
            ),
          );
        } else {
          calls.push(
            replyMsg(msg.chat.id, `Deleted the post and warned ${handle} (${warns}/${settings.warnLimit}).${why}`, undefined, true),
          );
        }
        pushLog(actor.id, "delwarn", `Deleted a post and warned ${handle} (${warns}/${settings.warnLimit})${why}`, person?.id);
        notices.push({ tone: "warn", text: `Deleted the post and warned ${handle}.` });
        break;
      }
      case "delban":
      case "dban": {
        const hit = commandReply(msg);
        const replied = hit.message;
        if ((!hit.messageId && !hit.user) || !isGroup) {
          calls.push(replyMsg(msg.chat.id, "Reply to a post with /delban to delete it and ban the author."));
          break;
        }
        const author = hit.user;
        if (!author || author.is_bot) {
          calls.push(replyMsg(msg.chat.id, "I can only /delban a member’s post."));
          break;
        }
        members = upsertUser(members, author, hints);
        const person = actorOf(members, author);
        if (person && !canActOn(actor.role, person.role)) {
          calls.push(
            replyMsg(
              msg.chat.id,
              "Operators cannot ban each other. Only the owner can.",
            ),
          );
          break;
        }
        if (hit.messageId) calls.push(deleteMsg(msg.chat.id, hit.messageId));
        calls.push({
          method: "banChatMember",
          params: { chat_id: msg.chat.id, user_id: author.id, revoke_messages: false },
        });
        if (person) {
          members = members.map((m) => (m.id === person.id ? { ...m, status: "banned" as const } : m));
        }
        const handle = author.username ? `@${author.username}` : author.first_name || `user ${author.id}`;
        const why = reason !== "no reason given" ? ` Reason: ${reason}` : "";
        calls.push(replyMsg(msg.chat.id, `Deleted the post and banned ${handle}.${why}`));
        pushLog(actor.id, "delban", `Deleted a post and banned ${handle}.${why}`, person?.id);
        notices.push({ tone: "danger", text: `Deleted the post and banned ${handle}.${why}` });
        break;
      }
      case "pro":
      case "promote": {
        const ranked = rankTarget(msg, actor, target, args);
        const person = ranked.person;
        const userId = ranked.userId;
        if (ranked.replyMissing) {
          calls.push(
            replyMsg(msg.chat.id, "I can see the reply, but Telegram did not include that person's id. Send /promote @username."),
          );
          break;
        }
        if (person.id !== actor.id && actor.role !== "owner") {
          calls.push(
            replyMsg(
              msg.chat.id,
              "Send /promote with no argument to take Telegram admin yourself. Only the owner can /promote @someone.",
            ),
          );
          break;
        }
        if (!userId) {
          calls.push(replyMsg(msg.chat.id, `@${person.username} has to speak in the group once so I can see their id.`));
          break;
        }
        if (!isGroup) {
          calls.push({
            method: "getChat",
            params: {},
            listPicker: "promote",
            followUpDm: msg.chat.id,
            pickerUserId: userId,
            ignoreError: true,
          });
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        calls.push({
          method: "promoteChatMember",
          params: { chat_id: msg.chat.id, user_id: userId, ...telegramAdminRights(true, person.username) },
          threadId: msg.message_thread_id,
          dedupeKey: `rank:${msg.chat.id}:${msg.message_id}`,
          confirmText: `${ranked.label} now has full Telegram admin in ${title} only. Send /demote when finished. Bastion allowlist is unchanged.`,
          confirmUser: ranked.label.replace(/^@/, ""),
        });
        markProfile(msg.chat.id, userId, {
          username: person.username,
          displayName: person.displayName,
          role: person.role,
        });
        pushLog(actor.id, "tg-promote", `Granted Telegram admin to @${person.username} in ${title}`, person.id);
        notices.push({ tone: "ok", text: `Granted Telegram admin in ${title}.` });
        break;
      }
      case "dem":
      case "demote": {
        const ranked = rankTarget(msg, actor, target, args);
        const person = ranked.person;
        const userId = ranked.userId;
        if (ranked.replyMissing) {
          calls.push(
            replyMsg(msg.chat.id, "I can see the reply, but Telegram did not include that person's id. Send /demote @username."),
          );
          break;
        }
        if (person.id !== actor.id && actor.role !== "owner") {
          calls.push(
            replyMsg(
              msg.chat.id,
              "Send /demote with no argument to drop your Telegram admin. Only the owner can /demote @someone.",
            ),
          );
          break;
        }
        if (!userId) {
          calls.push(replyMsg(msg.chat.id, `@${person.username} has to speak in the group once so I can see their id.`));
          break;
        }
        if (!isGroup) {
          calls.push({
            method: "getChat",
            params: {},
            listPicker: "demote",
            followUpDm: msg.chat.id,
            pickerUserId: userId,
            ignoreError: true,
          });
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        calls.push({
          method: "promoteChatMember",
          params: { chat_id: msg.chat.id, user_id: userId, ...telegramAdminRights(false) },
          threadId: msg.message_thread_id,
          confirmText: `${ranked.label} is a standard user in ${title} again. They stay on Bastion’s allowlist.`,
          rankAction: "demote",
          dedupeKey: `rank:${msg.chat.id}:${msg.message_id}`,
        });
        markProfile(msg.chat.id, userId, {
          username: person.username,
          displayName: person.displayName,
          role: person.role,
          telegramAdmin: false,
          telegramAdminAt: Date.now(),
        });
        pushLog(actor.id, "tg-demote", `Removed Telegram admin from @${person.username} in ${title}`, person.id);
        notices.push({ tone: "info", text: `Removed Telegram admin in ${title}.` });
        break;
      }
      case "tag": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Reply to their message in the group with /tag and the tag. Example: /tag baddy boo"));
          break;
        }
        if (!target?.telegramId) {
          calls.push(replyMsg(msg.chat.id, "Reply to their post with /tag and the words. Example: /tag baddy boo"));
          break;
        }
        const title = args.join(" ").trim();
        if (!title) {
          calls.push(replyMsg(msg.chat.id, "Reply to their post with /tag and the words. Example: /tag baddy boo"));
          break;
        }
        if ([...title].length > 16) {
          calls.push(replyMsg(msg.chat.id, "A tag can be at most 16 characters."));
          break;
        }
        if (/\p{Extended_Pictographic}/u.test(title)) {
          calls.push(replyMsg(msg.chat.id, "Telegram member tags cannot include emoji."));
          break;
        }
        calls.push({
          method: "setChatMemberTag",
          params: {},
          setTag: {
            chatId: msg.chat.id,
            userId: target.telegramId,
            title,
            label: `@${target.username}`,
          },
          ignoreError: true,
        });
        pushLog(actor.id, "tag", `Tagged @${target.username} as ${title}`, target.id);
        break;
      }
      case "addgrpadmin":
      case "addgrpadmim":
      case "removegrpadmin": {
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can set group admins."));
          break;
        }
        const adding = cmd === "addgrpadmin" || cmd === "addgrpadmim";
        const key = args[0]?.replace(/^@/, "").trim().toLowerCase();
        const ranked = rankTarget(msg, actor, target, args);
        let person: Member | undefined;
        if (key) {
          person = members.find((m) => m.username.toLowerCase() === key);
          if (!person && /^[a-z0-9_]{3,32}$/.test(key)) {
            person = {
              id: uid("op"),
              username: key,
              displayName: key,
              role: "member",
              status: "active",
              warns: 0,
              mutedUntil: null,
              joinedAt: Date.now(),
              lastActiveAt: Date.now(),
              avatar: "steel",
              pendingCaptcha: false,
            };
            members = [...members, person];
          }
        } else if (!ranked.replyMissing && ranked.person.id !== actor.id) {
          person = ranked.person;
          if (!members.some((m) => m.id === person!.id || (person!.telegramId && m.telegramId === person!.telegramId))) {
            members = [...members, person];
          }
        }
        const usage = adding
          ? "Reply to their post with /addgrpadmin, or send /addgrpadmin @username."
          : "Reply to their post with /removegrpadmin, or send /removegrpadmin @username.";
        if (!person) {
          calls.push(
            replyMsg(
              msg.chat.id,
              ranked.replyMissing
                ? "Telegram did not say who wrote that post. Send the command with their @username."
                : usage,
            ),
          );
          break;
        }
        if (!person.username || /^user\d+$/i.test(person.username)) {
          const known = person.telegramId
            ? [...profiles.values()].find((row) => {
                const name = row.username.replace(/^@/, "").trim().toLowerCase();
                return row.userId === person!.telegramId && name && !/^user\d+$/i.test(name) && !/^\d+$/.test(name);
              })
            : undefined;
          if (known) {
            person = { ...person, username: known.username.replace(/^@/, "").trim().toLowerCase(), displayName: known.displayName || person.displayName };
          }
        }
        if ((!person.username || /^user\d+$/i.test(person.username)) && isGroup && person.telegramId) {
          const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
          calls.push({
            method: "getChatMember",
            params: { chat_id: msg.chat.id, user_id: person.telegramId },
            ignoreError: true,
            lookupGroupAdmin: {
              op: adding ? "add" : "del",
              chatId: msg.chat.id,
              userId: person.telegramId,
              title,
            },
            threadId: msg.message_thread_id,
          });
          break;
        }
        if (!person.username || /^user\d+$/i.test(person.username)) {
          calls.push(
            replyMsg(
              msg.chat.id,
              "That person has no public @username, so I cannot store them as a group admin. They need to set a username first.",
            ),
          );
          break;
        }
        const username = person.username.replace(/^@/, "").trim().toLowerCase();
        if (person.role === "owner" || (hints?.owners ?? []).some((u) => u.toLowerCase() === username)) {
          calls.push(replyMsg(msg.chat.id, `@${username} is the owner.`));
          break;
        }
        if (person.role === "authorised" || (hints?.authorised ?? []).some((u) => u.toLowerCase() === username)) {
          calls.push(
            replyMsg(
              msg.chat.id,
              `@${username} is already authorised in every group. /removeadmin takes that away.`,
            ),
          );
          break;
        }
        if (!isGroup) {
          calls.push({
            method: "getChat",
            params: {},
            listPicker: adding ? "grpadmin" : "delgrpadmin",
            followUpDm: msg.chat.id,
            pickerUser: username,
            pickerUserId: person.telegramId,
            ignoreError: true,
          });
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        const already = isGroupAdmin(groupAdmins, msg.chat.id, person);
        if (adding && already) {
          calls.push(replyMsg(msg.chat.id, `@${username} is already a group admin in ${title}.`));
          break;
        }
        if (!adding && !already) {
          calls.push(replyMsg(msg.chat.id, `@${username} is not a group admin in ${title}.`));
          break;
        }
        calls.push({
          method: "getMe",
          params: {},
          ignoreError: true,
          setGroupAdmin: {
            op: adding ? "add" : "del",
            chatId: msg.chat.id,
            username,
            telegramId: person.telegramId,
          },
        });
        calls.push(
          replyMsg(
            msg.chat.id,
            adding
              ? `@${username} can use admin commands in ${title} only. Not in other groups.`
              : `@${username} is no longer a group admin in ${title}.`,
          ),
        );
        pushLog(actor.id, cmd, `@${username} ${adding ? "group admin" : "removed"} in ${title}`, person.id);
        break;
      }
      case "wipeall": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /wipeall inside the group. I will ask you to confirm before anything is deleted."));
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        calls.push({
          method: "sendMessage",
          params: {
            chat_id: msg.chat.id,
            ...(msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {}),
            text: `Wipe every message in ${title}? This includes every topic and cannot be undone.`,
            reply_markup: {
              inline_keyboard: [[
                { text: "Wipe all", callback_data: `q:y:${msg.chat.id}` },
                { text: "Cancel", callback_data: `q:n:${msg.chat.id}` },
              ]],
            },
          },
        });
        break;
      }
      case "authorize":
      case "authorise":
      case "addadmin":
      case "add_admin": {
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can add authorised operators."));
          break;
        }
        const key = args[0]?.replace(/^@/, "").trim().toLowerCase();
        if (!key && !target) {
          calls.push(
            replyMsg(
              msg.chat.id,
              "Reply to their post with /addadmin, or send /addadmin @username.",
            ),
          );
          break;
        }
        let person = target;
        if (!person && key) {
          person = members.find((m) => m.username.toLowerCase() === key);
        }
        if (!person && key) {
          const stub: Member = {
            id: uid("op"),
            username: key,
            displayName: key,
            role: "authorised",
            status: "active",
            warns: 0,
            mutedUntil: null,
            joinedAt: Date.now(),
            lastActiveAt: Date.now(),
            avatar: "steel",
            pendingCaptcha: false,
          };
          members = [...members, stub];
          person = stub;
        }
        if (!person && !key && target) person = target;
        if (!person) {
          calls.push(replyMsg(msg.chat.id, "Reply to their post with /addadmin, or send /addadmin @username."));
          break;
        }
        if (!person.username || /^user\d+$/i.test(person.username)) {
          calls.push(replyMsg(msg.chat.id, "They need a public @username so I can add them."));
          break;
        }
        if (person.role === "owner") {
          calls.push(replyMsg(msg.chat.id, `@${person.username} is already the owner.`));
          break;
        }
        members = members.map((m) => (m.id === person.id ? { ...m, role: "authorised" as const } : m));
        calls.push({
          method: "sendMessage",
          params: {},
          ignoreError: true,
          setOperator: { username: person.username, role: "authorised", telegramId: person.telegramId },
        });
        if (person.telegramId) {
          const patch = {
            username: person.username,
            displayName: person.displayName,
            role: "authorised",
            authorisedAt: Date.now(),
          };
          for (const row of [...profiles.values()]) {
            if (row.userId === person.telegramId) markProfile(row.chatId, person.telegramId, patch);
          }
          if (isGroup) markProfile(msg.chat.id, person.telegramId, patch);
        }
        calls.push(
          replyMsg(
            msg.chat.id,
            `@${person.username} is now authorised. They do not need to be a Telegram group admin — Bastion will act for them.`,
          ),
        );
        pushLog(actor.id, "addadmin", `@${person.username} is now authorised`, person.id);
        notices.push({ tone: "ok", text: `@${person.username} is now authorised.` });
        break;
      }
      case "deauthorize":
      case "deauthorise":
      case "removeadmin":
      case "remove_admin":
      case "deladmin": {
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can remove operators."));
          break;
        }
        const key = (args[0] || target?.username || "").replace(/^@/, "").trim().toLowerCase();
        if (!key) {
          calls.push(replyMsg(msg.chat.id, "Usage: /removeadmin @username"));
          break;
        }
        if ((hints?.owners ?? []).some((u) => u.replace(/^@/, "").trim().toLowerCase() === key)) {
          calls.push(replyMsg(msg.chat.id, "The owner cannot be demoted."));
          break;
        }
        const person = target?.username?.toLowerCase() === key ? target : members.find((m) => m.username.toLowerCase() === key);
        const listed = (hints?.authorised ?? []).some((u) => u.replace(/^@/, "").trim().toLowerCase() === key);
        if (!person && !listed) {
          calls.push(replyMsg(msg.chat.id, `@${key} is not on the authorised list.`));
          break;
        }
        if (person) {
          members = members.map((m) => (m.id === person.id ? { ...m, role: "member" as const } : m));
        }
        calls.push({
          method: "sendMessage",
          params: {},
          ignoreError: true,
          setOperator: { username: key, role: "member" },
        });
        for (const row of [...profiles.values()]) {
          const sameName = row.username.replace(/^@/, "").trim().toLowerCase() === key;
          const sameId = Boolean(person?.telegramId) && row.userId === person?.telegramId;
          if (sameName || sameId) markProfile(row.chatId, row.userId, { role: "member", authorisedAt: null });
        }
        calls.push(replyMsg(msg.chat.id, `@${key} is no longer authorised.`));
        pushLog(actor.id, "removeadmin", `@${key} was demoted`, person?.id);
        notices.push({ tone: "info", text: `@${key} was demoted.` });
        break;
      }
      case "pin":
        calls.push({
          method: "pinChatMessage",
          params: { chat_id: msg.chat.id, message_id: msg.reply_to_message?.message_id ?? msg.message_id },
        });
        calls.push(replyMsg(msg.chat.id, "Pinned."));
        pushLog(actor.id, "pin", `@${actor.username} pinned a message`);
        break;
      case "unpin":
        calls.push({ method: "unpinChatMessage", params: { chat_id: msg.chat.id } });
        calls.push(replyMsg(msg.chat.id, "Unpinned."));
        break;
      case "simraid":
      case "raidtest": {
        if (actor.role !== "owner") {
          calls.push(replyMsg(msg.chat.id, "Only the owner can run a surge simulation."));
          break;
        }
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /simraid in the group you want to test."));
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        if (lockdowns.has(msg.chat.id)) {
          calls.push(replyMsg(msg.chat.id, `${title} is already locked. Send /restore first.`));
          break;
        }
        const now = Math.floor(Date.now() / 1000);
        const links = knownInvites
          .filter((inv) => inv.chatId === msg.chat.id && !inv.revoked && inv.link && (!inv.expireAt || inv.expireAt > now))
          .map((inv) => ({ chatId: inv.chatId, link: inv.link }));
        lockdowns.add(msg.chat.id);
        calls.push({
          method: "getChat",
          params: {},
          ignoreError: true,
          raidLock: { chatId: msg.chat.id, title, joins: 10, userIds: [], links, simulate: true },
        });
        pushLog(actor.id, "simraid", `Simulated a join surge in ${title}`);
        break;
      }
      case "ld": {
        const managed = adminChatIds(groupAdmins, actor);
        const globalStaff = isPrivileged(bastionRole);
        if (!isGroup) {
          calls.push({
            method: "getChat",
            params: {},
            ignoreError: true,
            listPicker: "lock",
            followUpDm: msg.chat.id,
            pickerChats: globalStaff ? undefined : managed,
          });
          break;
        }
        if (!globalStaff && !managed.includes(msg.chat.id)) {
          calls.push(replyMsg(msg.chat.id, "You can only lock a group you admin."));
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        if (lockdowns.has(msg.chat.id)) {
          calls.push(replyMsg(msg.chat.id, `${title} is already locked. Only the owner can restore it.`));
          break;
        }
        lockdowns.add(msg.chat.id);
        calls.push({
          method: "getChat",
          params: {},
          ignoreError: true,
          lockdown: { op: "lock", chatId: msg.chat.id, title, threadId: msg.message_thread_id, notify: msg.chat.id },
        });
        pushLog(actor.id, "ld", `Locked ${title}`);
        break;
      }
      case "restore": {
        if (!isGroup) {
          calls.push({
            method: "getChat",
            params: {},
            ignoreError: true,
            listPicker: "restore",
            followUpDm: msg.chat.id,
          });
          break;
        }
        const title = msg.chat.title || knownGroups.get(msg.chat.id) || "this group";
        if (!lockdowns.has(msg.chat.id)) {
          calls.push(replyMsg(msg.chat.id, `${title} is not locked.`));
          break;
        }
        lockdowns.delete(msg.chat.id);
        calls.push({
          method: "getChat",
          params: {},
          ignoreError: true,
          lockdown: { op: "restore", chatId: msg.chat.id, title, threadId: msg.message_thread_id, notify: msg.chat.id },
        });
        pushLog(actor.id, "restore", `Restored ${title}`);
        break;
      }
      case "blocked":
      case "blocklink":
      case "unblocklink": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /blocklink in the group. Example: /blocklink https://t.me/PWLINKHUB"));
          break;
        }
        const title = msg.chat.title || "this group";
        if (cmd === "blocked") {
          const listed = [...blockedLinks]
            .filter((entry) => entry.startsWith(`${msg.chat.id}\n`))
            .map((entry) => entry.slice(`${msg.chat.id}\n`.length))
            .filter((key) => key && !key.startsWith("__"));
          calls.push(
            replyMsg(
              msg.chat.id,
              listed.length ? `Blocked in ${title}:\n${listed.join("\n")}` : `No links are blocked in ${title}.`,
              undefined,
              true,
            ),
          );
          break;
        }
        const key = linkKey(args.join(" "));
        if (!key) {
          calls.push(replyMsg(msg.chat.id, "Send the link to block. Example: /blocklink https://t.me/PWLINKHUB"));
          break;
        }
        const id = `${msg.chat.id}\n${key}`;
        if (cmd === "unblocklink") {
          blockedLinks.delete(id);
          calls.push(replyMsg(msg.chat.id, `${key} can be posted in ${title} again.`, undefined, true));
          pushLog(actor.id, "unblocklink", `Unblocked ${key} in ${title}`);
          break;
        }
        blockedLinks.add(id);
        calls.push(replyMsg(msg.chat.id, `${key} is blocked in ${title}. I will delete it every time it is posted.`, undefined, true));
        pushLog(actor.id, "blocklink", `Blocked ${key} in ${title}`);
        break;
      }
      case "unlock":
      case "lock": {
        if (!isGroup) {
          calls.push(replyMsg(msg.chat.id, "Send /lock links or /unlock links inside the group it should apply to."));
          break;
        }
        const key = (args[0] ?? "links").toLowerCase();
        if (key !== "links") {
          calls.push(replyMsg(msg.chat.id, "Usage: /lock links or /unlock links. It only affects this group."));
          break;
        }
        const title = msg.chat.title || "this group";
        if (cmd === "lock") linkLocks.add(msg.chat.id);
        else linkLocks.delete(msg.chat.id);
        calls.push(
          replyMsg(
            msg.chat.id,
            cmd === "lock"
              ? `Links are locked in ${title}. Members’ links will be deleted. Authorised users can still post them.`
              : `Links are allowed in ${title}.`,
          ),
        );
        pushLog(actor.id, cmd, `${cmd} links in ${title}`);
        break;
      }
      default:
        if (!(isGroup && !addressedTo)) {
          calls.push(replyMsg(msg.chat.id, `Unknown command /${cmd}. Try /help.`));
        }
        break;
    }
    if (isGroup) calls.push(deleteMsg(msg.chat.id, msg.message_id, true));
  }

  const zombieEvery = 12 * 60 * 60 * 1000;
  for (const chatId of zombieOn) {
    const last = zombieScan.get(chatId) || 0;
    if (Date.now() - last < zombieEvery) continue;
    queueZombie(chatId, knownGroups.get(chatId) || "the group", chatId, true);
  }

  const screenEvery = 12 * 60 * 60 * 1000;
  const screenRemoveAfter = 7 * 24 * 60 * 60 * 1000;
  for (const chatId of screenOn) {
    const started = screenStarted.get(chatId) || 0;
    if (!started) continue;
    const title = knownGroups.get(chatId) || "this group";
    const lastNotice = screenScan.get(chatId) || 0;
    if (!lastNotice) {
      screenScan.set(chatId, Date.now());
    } else if (Date.now() - lastNotice >= screenEvery) {
      screenScan.set(chatId, Date.now());
      calls.push({
        method: "sendMessage",
        params: {
          chat_id: chatId,
          text: `Active member screening is now on in ${title}. Any member who does not post for 7 days will be removed. Admins are not affected. If you feel you have a genuine reason to be inactive for more than 7 days in this chat group please reach out to @ShadowlandsContactBot.`,
        },
        ephemeral: false,
        dedupeKey: `screen-notice:${chatId}:${Math.floor(Date.now() / screenEvery)}`,
        deletePriorScreen: chatId,
      });
    }
    if (Date.now() - started < screenRemoveAfter) continue;
    if (!screenCaught.has(chatId)) continue;
    const retryAt = screenRetry.get(chatId) || 0;
    if (retryAt && Date.now() < retryAt) continue;
    screenRetry.set(chatId, Date.now() + 20 * 60 * 1000);
    calls.push({
      method: "getChatMember",
      params: {},
      ignoreError: true,
      dedupeKey: `screen:${chatId}`,
      sweepScreen: { chatId, title, startedAt: started },
    });
  }

  return {
    members,
    messages,
    logs,
    calls,
    notices,
    chatId,
    chatTitle,
    groups: [...knownGroups.entries()].map(([id, title]) => ({ id, title })),
    invites: knownInvites,
    settings,
    welcomeSetup,
    rulesPending,
    groupRules,
    welcomes,
    linkLocks: [...linkLocks],
    linkPosts: freshLinks,
    blockedLinks: [...blockedLinks],
    jailOn: [...jailOn],
    zombieOn: [...zombieOn],
    zombieScan: [...zombieScan.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenOn: [...screenOn],
    screenStarted: [...screenStarted.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenScan: [...screenScan.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenRetry: [...screenRetry.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenCaught: [...screenCaught],
    screenExcept: [...screenExcept],
    joinBurst: [...joinBurst.entries()].map(([chatId, rows]) => ({
      chatId,
      at: rows.map((row) => row.at),
      userIds: rows.map((row) => row.userId),
    })),
    prebans: [...prebanAt.entries()].map(([key, at]) => {
      const [chatId, userId] = key.split(":");
      return { chatId: Number(chatId), userId: Number(userId), at };
    }),
    prebanOps,
    profiles: [...profiles.values()],
  };
}

export function liveActionCalls(
  chatId: number,
  action: "warn" | "mute" | "kick" | "ban" | "unmute" | "unban",
  target: { telegramId?: number },
): TelegramApiCall[] {
  const userId = target.telegramId;
  if (!userId) return [];
  if (action === "ban") {
    return [{ method: "banChatMember", params: { chat_id: chatId, user_id: userId, revoke_messages: true } }];
  }
  if (action === "unban") {
    return [{ method: "unbanChatMember", params: { chat_id: chatId, user_id: userId, only_if_banned: true } }];
  }
  if (action === "kick") {
    return [
      { method: "banChatMember", params: { chat_id: chatId, user_id: userId } },
      { method: "unbanChatMember", params: { chat_id: chatId, user_id: userId, only_if_banned: true } },
    ];
  }
  if (action === "mute") {
    return [
      {
        method: "restrictChatMember",
        params: {
          chat_id: chatId,
          user_id: userId,
          until_date: Math.floor(Date.now() / 1000) + 3600,
          permissions: mutePermissions(true),
        },
      },
    ];
  }
  if (action === "unmute") {
    return [
      {
        method: "restrictChatMember",
        params: { chat_id: chatId, user_id: userId, permissions: mutePermissions(false) },
      },
    ];
  }
  return [];
}
