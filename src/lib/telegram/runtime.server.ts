import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { createSeedState } from "@/lib/bot/seed";
import type { BotState, Member, Operator } from "@/lib/bot/types";
import {
  addOperator as persistAddOperator,
  isPublishedApp,
  loadConfig,
  loadGroups as loadGroupsFromDb,
  loadInvites as loadInvitesFromDb,
  loadLinkLocks as loadLinkLocksFromDb,
  loadLinkPosts as loadLinkPostsFromDb,
  loadBlockedLinks as loadBlockedLinksFromDb,
  saveBlockedLinks,
  saveLinkPosts,
  loadJailGroups as loadJailGroupsFromDb,
  loadGroupAdmins as loadGroupAdminsFromDb,
  saveGroupAdmins,
  loadPrebans as loadPrebansFromDb,
  loadProfiles as loadProfilesFromDb,
  loadOperators as loadOperatorsFromDb,
  operatorRestoreDone,
  markOperatorRestore,
  loadRefusals,
  saveRefusal,
  refusalSweepDone,
  markRefusalSweep,
  loadWelcomes as loadWelcomesFromDb,
  publicWebhookUrl,
  removeOperator as persistRemoveOperator,
  saveConfig,
  saveGroups,
  saveInvites,
  saveLinkLocks,
  saveJailGroups,
  loadLockdowns as loadLockdownsFromDb,
  saveLockdowns,
  loadZombieGroups as loadZombieGroupsFromDb,
  saveZombieGroups,
  loadZombieQueue as loadZombieQueueFromDb,
  saveZombieQueue,
  loadZombieSkip as loadZombieSkipFromDb,
  saveZombieSkip,
  savePrebans,
  applyPrebanOp,
  saveProfiles,
  forgetChatRecords,
  saveEphemeral,
  loadDueEphemeral,
  removeEphemeral,
  saveOperators,
  saveWelcomes,
  loadWelcomePostMap,
  saveWelcomePostIds,
  type StoredInvite,
  type StoredWelcome,
} from "@/lib/telegram/persist.server";
import { processUpdates, isLinkshare, joinLooksNormal, type GroupProfile, type GroupWelcome, type TelegramApiCall, type TelegramUpdate, type WelcomeSetup } from "@/lib/telegram/process";

const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{20,}$/;
const TOKEN_FILE = "/tmp/bastion-token";
const OPS_FILE = "/tmp/bastion-operators.json";
const GROUPS_FILE = "/tmp/bastion-groups.json";
const INVITES_FILE = "/tmp/bastion-invites.json";
const WELCOME_POSTS_FILE = "/tmp/bastion-welcome-posts.json";
const WELCOME_SETUP_FILE = "/tmp/bastion-welcome-setup.json";
const WELCOMES_FILE = "/tmp/bastion-welcomes.json";
const LINK_LOCKS_FILE = "/tmp/bastion-link-locks.json";
const BLOCKED_LINKS_FILE = "/tmp/bastion-blocked-links.json";
const LINK_POSTS_FILE = "/tmp/bastion-link-posts.json";
const JAIL_FILE = "/tmp/bastion-jail-groups.json";
const LOCK_FILE = "/tmp/bastion-lockdowns.json";
const JOIN_BURST_FILE = "/tmp/bastion-join-burst.json";
const ZOMBIE_FILE = "/tmp/bastion-zombie-groups.json";
const SCREEN_FILE = "/tmp/bastion-screen-groups.json";
const SCREEN_EXCEPT_FILE = "/tmp/bastion-screen-except.json";
const SCREEN_NOTICE_FILE = "/tmp/bastion-screen-notices.json";
const PREBANS_FILE = "/tmp/bastion-prebans.json";
const PROFILES_FILE = "/tmp/bastion-profiles.json";
const OFFSET_FILE = "/tmp/bastion-offset";
const POLL_PORT = 38473;
const DEFAULT_OWNER = "predicttherise";

type PublicStatus = {
  connected: boolean;
  connecting: boolean;
  error: string | null;
  botUsername: string;
  botName: string;
  botId: number | null;
  chatId: number | null;
  chatTitle: string | null;
  alwaysOn: boolean;
};

type Slot = {
  token: string;
  looping: boolean;
  stopped: boolean;
  inFlight: boolean;
  generation: number;
  error: string | null;
  botUsername: string;
  botName: string;
  botId: number | null;
  extraAuth: Set<string>;
  extraOwners: Set<string>;
  operatorIds: Map<string, number>;
  groups: Map<number, string>;
  invites: StoredInvite[];
  welcomePosts: Map<number, number[]>;
  welcomeSetup: Map<number, WelcomeSetup>;
  rulesPending: Map<number, number>;
  groupRules: Map<number, string>;
  welcomes: Map<number, GroupWelcome>;
  linkLocks: Set<number>;
  linkPosts: Map<string, number>;
  blockedLinks: Set<string>;
  jailOn: Set<number>;
  lockdowns: Map<number, Record<string, boolean>>;
  joinBurst: Map<number, { at: number; userId: number }[]>;
  groupAdmins: Map<number, Map<string, number>>;
  zombieOn: Set<number>;
  zombieScan: Map<number, number>;
  zombieQueue: Map<number, number[]>;
  zombieSkip: Map<number, number[]>;
  zombieBusy: Set<number>;
  screenOn: Set<number>;
  screenStarted: Map<number, number>;
  screenScan: Map<number, number>;
  screenPriorNotice?: Map<number, number>;
  screenRetry: Map<number, number>;
  screenCaught: Set<number>;
  screenExcept: Set<string>;
  screenNotice: Map<number, number>;
  screenBusy: Set<number>;
  wipeBusy: Set<number>;
  prebans: Map<string, number>;
  profiles: Map<string, GroupProfile>;
  profileSig: Map<string, string>;
  hydratedAt: number;
  hydrating?: boolean;
  operatorsReady?: boolean;
  configSig?: string;
  groupsCheckedAt: number;
  groupsRefreshing: boolean;
  dedupe: Map<string, number>;
  state: BotState;
  seen: Set<number>;
  poll: () => Promise<void>;
  isPoller: boolean;
  lockServer: Server | null;
};

const g = globalThis as unknown as { __bastionRuntime?: Slot };

function liveSeed(): BotState {
  const seed = createSeedState();
  return {
    ...seed,
    members: seed.members.filter((m) => m.role === "bot"),
    messages: [],
    logs: [],
    operators: [],
  };
}

function readOffset() {
  try {
    const n = Number(readFileSync(OFFSET_FILE, "utf8").trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function persistOffset(n: number) {
  try {
    writeFileSync(OFFSET_FILE, String(n), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

function readStoredToken() {
  if (process.env.TELEGRAM_BOT_TOKEN && TOKEN_RE.test(process.env.TELEGRAM_BOT_TOKEN)) {
    return process.env.TELEGRAM_BOT_TOKEN.trim();
  }
  try {
    const t = readFileSync(TOKEN_FILE, "utf8").trim();
    return TOKEN_RE.test(t) ? t : "";
  } catch {
    return "";
  }
}

function persistToken(value: string) {
  try {
    if (value) writeFileSync(TOKEN_FILE, value, { mode: 0o600 });
    else unlinkSync(TOKEN_FILE);
  } catch {
    /* ignore */
  }
}

function persistOperators(s: Slot) {
  try {
    writeFileSync(
      OPS_FILE,
      JSON.stringify({
        owners: [...s.extraOwners],
        authorised: [...s.extraAuth],
        ids: Object.fromEntries(s.operatorIds),
      }),
      { mode: 0o600 },
    );
  } catch {
    /* ignore */
  }
}

function loadOperatorsInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(OPS_FILE, "utf8")) as {
      owners?: string[];
      authorised?: string[];
      ids?: Record<string, number>;
    };
    for (const u of raw.owners ?? []) s.extraOwners.add(u.toLowerCase());
    for (const u of raw.authorised ?? []) s.extraAuth.add(u.toLowerCase());
    for (const [u, id] of Object.entries(raw.ids ?? {})) {
      if (Number.isFinite(id)) s.operatorIds.set(u.toLowerCase(), id);
    }
  } catch {
    /* keep current */
  }
  s.extraOwners.add(DEFAULT_OWNER);
  s.extraAuth.delete(DEFAULT_OWNER);
}

function persistGroups(s: Slot) {
  try {
    writeFileSync(
      GROUPS_FILE,
      JSON.stringify([...s.groups.entries()].map(([id, title]) => ({ id, title }))),
      { mode: 0o600 },
    );
  } catch {
    /* ignore */
  }
}

function loadGroupsInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(GROUPS_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { id?: unknown; title?: unknown };
      const id = Number(rec.id);
      const title = typeof rec.title === "string" ? rec.title : "";
      if (Number.isFinite(id)) s.groups.set(id, title || `Group ${id}`);
    }
  } catch {
    /* keep current */
  }
}

function persistInvites(s: Slot) {
  try {
    writeFileSync(INVITES_FILE, JSON.stringify(s.invites), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

function loadInvitesInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(INVITES_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    s.invites = raw.filter(
      (row): row is StoredInvite =>
        Boolean(row && typeof row === "object" && (row as StoredInvite).id && (row as StoredInvite).link),
    );
  } catch {
    /* keep current */
  }
}

function persistWelcomeSetup(s: Slot) {
  try {
    writeFileSync(WELCOME_SETUP_FILE, JSON.stringify(Object.fromEntries(s.welcomeSetup)), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

function loadWelcomeSetupInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(WELCOME_SETUP_FILE, "utf8")) as Record<string, WelcomeSetup>;
    for (const [key, value] of Object.entries(raw ?? {})) {
      const id = Number(key);
      if (Number.isFinite(id) && value && (value.step === "text" || value.step === "photo" || value.step === "group")) {
        s.welcomeSetup.set(id, value);
      }
    }
  } catch {
    /* keep current */
  }
}

function persistWelcomes(s: Slot) {
  try {
    writeFileSync(
      WELCOMES_FILE,
      JSON.stringify([...s.welcomes.entries()].map(([chatId, welcome]) => ({ chatId, ...welcome }))),
      { mode: 0o600 },
    );
  } catch {
    /* ignore */
  }
}

function loadWelcomesInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(WELCOMES_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; text?: unknown; photoId?: unknown; enabled?: unknown };
      const chatId = Number(rec.chatId);
      if (!Number.isFinite(chatId) || typeof rec.text !== "string") continue;
      s.welcomes.set(chatId, {
        text: rec.text,
        photoId: typeof rec.photoId === "string" ? rec.photoId : null,
        enabled: rec.enabled !== false,
      });
    }
  } catch {
    /* keep current */
  }
}

async function hydrateWelcomes(s: Slot) {
  loadWelcomesInto(s);
  try {
    const rows = await loadWelcomesFromDb();
    if (rows) {
      for (const row of rows) {
        s.welcomes.set(row.chatId, { text: row.text, photoId: row.photoId, enabled: row.enabled !== false });
      }
    }
  } catch {
    /* file already loaded */
  }
}

async function hydrateWelcomePosts(s: Slot) {
  const map = await loadWelcomePostMap().catch(() => null);
  if (map && map.size > 0) {
    for (const [chatId, ids] of map) s.welcomePosts.set(chatId, ids);
    return;
  }
  for (const [chatId, ids] of s.welcomePosts) {
    if (ids.length) await saveWelcomePostIds(chatId, ids).catch(() => undefined);
  }
}

async function flushWelcomes(s: Slot) {
  persistWelcomes(s);
  try {
    const rows: StoredWelcome[] = [...s.welcomes.entries()].map(([chatId, welcome]) => ({
      chatId,
      text: welcome.text,
      photoId: welcome.photoId,
      enabled: welcome.enabled !== false,
    }));
    await saveWelcomes(rows);
  } catch {
    /* preview without db still has the file */
  }
}

function persistWelcomePosts(s: Slot) {
  try {
    writeFileSync(WELCOME_POSTS_FILE, JSON.stringify(Object.fromEntries(s.welcomePosts)), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

function loadWelcomePostsInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(WELCOME_POSTS_FILE, "utf8")) as Record<string, unknown>;
    for (const [key, value] of Object.entries(raw ?? {})) {
      const chatId = Number(key);
      if (!Number.isFinite(chatId)) continue;
      const ids = Array.isArray(value)
        ? value.map(Number).filter((n) => Number.isFinite(n))
        : Number.isFinite(Number(value))
          ? [Number(value)]
          : [];
      if (ids.length) s.welcomePosts.set(chatId, ids);
    }
  } catch {
    /* keep current */
  }
}

async function flushWelcomePosts(s: Slot) {
  persistWelcomePosts(s);
  try {
    await saveConfig({ welcomePosts: Object.fromEntries(s.welcomePosts) });
  } catch {
    /* ignore */
  }
}

function parseStoredRules(raw?: string): { fallback: string; groups: Record<string, string> } {
  if (!raw) return { fallback: "", groups: {} };
  try {
    const parsed = JSON.parse(raw) as { v?: number; fallback?: unknown; groups?: Record<string, unknown> };
    if (parsed && parsed.v === 1 && parsed.groups && typeof parsed.groups === "object") {
      const groups: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed.groups)) {
        if (typeof value === "string") groups[key] = value;
      }
      return { fallback: typeof parsed.fallback === "string" ? parsed.fallback : "", groups };
    }
  } catch {
    /* plain text from older saves */
  }
  return { fallback: raw, groups: {} };
}

function applyPersistedSettings(
  s: Slot,
  cfg: {
    chatTitle?: string | null;
    welcomeMessage?: string;
    rules?: string;
    welcomePhotoId?: string | null;
    welcomePosts?: Record<string, number[]>;
  },
) {
  s.state = {
    ...s.state,
    settings: {
      ...s.state.settings,
      welcomeMessage: cfg.welcomeMessage || s.state.settings.welcomeMessage,
      rules: parseStoredRules(cfg.rules).fallback || s.state.settings.rules,
      groupName: cfg.chatTitle || s.state.settings.groupName,
      welcomePhotoId:
        cfg.welcomePhotoId === undefined ? s.state.settings.welcomePhotoId : cfg.welcomePhotoId,
    },
  };
  const storedRules = parseStoredRules(cfg.rules);
  if (!s.groupRules) s.groupRules = new Map();
  for (const [key, value] of Object.entries(storedRules.groups)) {
    const chatId = Number(key);
    if (Number.isFinite(chatId) && value) s.groupRules.set(chatId, value);
  }
  if (cfg.welcomePosts) {
    for (const [key, value] of Object.entries(cfg.welcomePosts)) {
      const chatId = Number(key);
      if (!Number.isFinite(chatId)) continue;
      const ids = Array.isArray(value)
        ? value.map(Number).filter((n) => Number.isFinite(n))
        : [Number(value)].filter((n) => Number.isFinite(n));
      if (ids.length) s.welcomePosts.set(chatId, ids);
    }
  }
}

function slot(): Slot {
  if (!g.__bastionRuntime) {
    const state = liveSeed();
    state.telegram.offset = readOffset();
    g.__bastionRuntime = {
      token: "",
      looping: false,
      stopped: true,
      inFlight: false,
      generation: 0,
      error: null,
      botUsername: "",
      botName: "",
      botId: null,
      extraAuth: new Set(),
      extraOwners: new Set(),
      operatorIds: new Map(),
      groups: new Map(),
      invites: [],
      welcomePosts: new Map(),
      welcomeSetup: new Map(),
      rulesPending: new Map(),
      groupRules: new Map(),
      welcomes: new Map(),
      linkLocks: new Set(),
      linkPosts: new Map(),
      blockedLinks: new Set(),
      jailOn: new Set(),
      lockdowns: new Map(),
      joinBurst: new Map(),
      groupAdmins: new Map(),
      zombieOn: new Set(),
      zombieScan: new Map(),
      zombieQueue: new Map(),
      zombieSkip: new Map(),
      zombieBusy: new Set(),
      screenOn: new Set(),
      screenStarted: new Map(),
      screenScan: new Map(),
      screenRetry: new Map(),
      screenCaught: new Set(),
      screenExcept: new Set(),
      screenNotice: new Map(),
      screenBusy: new Set(),
      wipeBusy: new Set(),
      prebans: new Map(),
      profiles: new Map(),
      profileSig: new Map(),
      hydratedAt: 0,
      groupsCheckedAt: 0,
      groupsRefreshing: false,
      dedupe: new Map(),
      state,
      seen: new Set(),
      poll: async () => undefined,
      isPoller: false,
      lockServer: null,
    };
    loadOperatorsInto(g.__bastionRuntime);
    persistOperators(g.__bastionRuntime);
    loadGroupsInto(g.__bastionRuntime);
    persistGroups(g.__bastionRuntime);
    loadInvitesInto(g.__bastionRuntime);
    persistInvites(g.__bastionRuntime);
    loadJoinBurstInto(g.__bastionRuntime);
    void hydrateJoinBurst(g.__bastionRuntime);
    loadWelcomePostsInto(g.__bastionRuntime);
    loadWelcomeSetupInto(g.__bastionRuntime);
    loadWelcomesInto(g.__bastionRuntime);
  }
  if (!g.__bastionRuntime.operatorIds) g.__bastionRuntime.operatorIds = new Map();
  if (!g.__bastionRuntime.groups) g.__bastionRuntime.groups = new Map();
  if (!g.__bastionRuntime.invites) g.__bastionRuntime.invites = [];
  if (!g.__bastionRuntime.welcomePosts) g.__bastionRuntime.welcomePosts = new Map();
  if (!g.__bastionRuntime.welcomeSetup) g.__bastionRuntime.welcomeSetup = new Map();
  if (!g.__bastionRuntime.rulesPending) g.__bastionRuntime.rulesPending = new Map();
  if (!g.__bastionRuntime.groupRules) g.__bastionRuntime.groupRules = new Map();
  if (!g.__bastionRuntime.welcomes) g.__bastionRuntime.welcomes = new Map();
  if (!g.__bastionRuntime.linkLocks) g.__bastionRuntime.linkLocks = new Set();
  if (!g.__bastionRuntime.linkPosts) g.__bastionRuntime.linkPosts = new Map();
  if (!g.__bastionRuntime.blockedLinks) g.__bastionRuntime.blockedLinks = new Set();
  if (!g.__bastionRuntime.lockdowns) g.__bastionRuntime.lockdowns = new Map();
  if (!g.__bastionRuntime.joinBurst) g.__bastionRuntime.joinBurst = new Map();
  if (!g.__bastionRuntime.dedupe) g.__bastionRuntime.dedupe = new Map();
  if (!g.__bastionRuntime.screenOn) g.__bastionRuntime.screenOn = new Set();
  if (!g.__bastionRuntime.screenStarted) g.__bastionRuntime.screenStarted = new Map();
  if (!g.__bastionRuntime.screenScan) g.__bastionRuntime.screenScan = new Map();
  if (!g.__bastionRuntime.screenRetry) g.__bastionRuntime.screenRetry = new Map();
  if (!g.__bastionRuntime.screenCaught) g.__bastionRuntime.screenCaught = new Set();
  if (!g.__bastionRuntime.screenExcept) g.__bastionRuntime.screenExcept = new Set();
  if (!g.__bastionRuntime.screenNotice) g.__bastionRuntime.screenNotice = new Map();
  if (!g.__bastionRuntime.screenBusy) g.__bastionRuntime.screenBusy = new Set();
  if (!g.__bastionRuntime.groupsCheckedAt) g.__bastionRuntime.groupsCheckedAt = 0;
  return g.__bastionRuntime;
}

function claimPoller(): Promise<boolean> {
  const s = slot();
  if (s.isPoller) return Promise.resolve(true);
  return new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen(POLL_PORT, "127.0.0.1", () => {
      s.lockServer = server;
      s.isPoller = true;
      resolve(true);
    });
  });
}

async function tg(method: string, params: Record<string, unknown> = {}) {
  const s = slot();
  const res = await fetch(`https://api.telegram.org/bot${s.token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
  });
  return (await res.json()) as {
    ok?: boolean;
    result?: unknown;
    description?: string;
    parameters?: { retry_after?: number };
  };
}

function publicStatus(): PublicStatus {
  const s = slot();
  return {
    connected: Boolean(s.token) && !s.stopped,
    connecting: false,
    error: s.error,
    botUsername: s.botUsername,
    botName: s.botName,
    botId: s.botId,
    chatId: s.state.telegram.chatId,
    chatTitle: s.state.telegram.chatTitle,
    alwaysOn: isPublishedApp() && Boolean(publicWebhookUrl()),
  };
}

function operatorList(s: Slot): Operator[] {
  const out: Operator[] = [{ username: DEFAULT_OWNER, role: "owner", telegramId: s.operatorIds.get(DEFAULT_OWNER) }];
  for (const username of s.extraAuth) {
    if (username === DEFAULT_OWNER) continue;
    out.push({ username, role: "authorised", telegramId: s.operatorIds.get(username) });
  }
  return out;
}

let holdTask: (p: Promise<unknown>) => void = (p) => {
  void p;
};

export function setWebhookHold(fn: ((p: Promise<unknown>) => void) | null) {
  holdTask = fn ?? ((p) => {
    void p;
  });
}

async function scheduleEphemeralDeletes(items: { chat_id: number; message_id: number; deleteAt?: number }[]) {
  if (items.length === 0) return;
  const now = Date.now();
  const rows = items.map((item) => ({
    chatId: item.chat_id,
    messageId: item.message_id,
    deleteAt: item.deleteAt ?? now + 15_000,
  }));
  await saveEphemeral(rows).catch(() => undefined);
  for (const row of rows) {
    const wait = Math.max(0, row.deleteAt - Date.now());
    const task = (async () => {
      await new Promise((resolve) => setTimeout(resolve, wait));
      await tg("deleteMessage", { chat_id: row.chatId, message_id: row.messageId });
      await removeEphemeral(row.chatId, row.messageId).catch(() => undefined);
    })();
    try {
      holdTask(task);
    } catch {
      /* the timer is already running */
    }
  }
}

async function sweepEphemeral() {
  const due = await loadDueEphemeral(Date.now());
  for (const item of due) {
    await tg("deleteMessage", { chat_id: item.chatId, message_id: item.messageId });
    await removeEphemeral(item.chatId, item.messageId).catch(() => undefined);
  }
}

function groupGone(description: string | undefined) {
  return /deactivated|upgraded to a supergroup|group chat was deleted|chat was deleted/i.test(description || "");
}

const DROPPED_CHAT = -1003874019469;

async function forgetChat(s: Slot, chatId: number) {
  s.groups.delete(chatId);
  s.welcomes.delete(chatId);
  s.welcomePosts.delete(chatId);
  s.groupRules.delete(chatId);
  s.linkLocks.delete(chatId);
  for (const key of [...s.blockedLinks.keys()]) {
    if (key.startsWith(`${chatId}\n`)) s.blockedLinks.delete(key);
  }
  s.jailOn.delete(chatId);
  s.lockdowns.delete(chatId);
  s.groupAdmins.delete(chatId);
  s.zombieOn.delete(chatId);
  s.zombieScan.delete(chatId);
  s.zombieQueue.delete(chatId);
  s.zombieSkip.delete(chatId);
  s.invites = s.invites.filter((invite) => invite.chatId !== chatId);
  for (const key of [...s.prebans.keys()]) {
    if (key.startsWith(`${chatId}:`)) s.prebans.delete(key);
  }
  for (const key of [...s.profiles.keys()]) {
    if (s.profiles.get(key)?.chatId === chatId) {
      s.profiles.delete(key);
      s.profileSig.delete(key);
    }
  }
  persistGroups(s);
  persistProfiles(s);
  persistWelcomes(s);
  persistPrebans(s);
  persistInvites(s);
  await forgetChatRecords(chatId).catch(() => undefined);
}

async function refreshLiveGroups(s: Slot) {
  if (!s.hydratedAt) {
    await Promise.all([
      hydrateGroups(s),
      hydrateProfiles(s),
      hydrateWelcomes(s),
      hydratePrebans(s),
      hydrateInvites(s),
    ]);
  }
  await forgetChat(s, DROPPED_CHAT);
  const ids = new Set<number>(s.groups.keys());
  for (const row of s.profiles.values()) if (row.chatId < 0) ids.add(row.chatId);
  for (const id of s.welcomes.keys()) ids.add(id);
  ids.delete(DROPPED_CHAT);
  for (const id of ids) {
    const chat = await tg("getChat", { chat_id: id });
    if (!chat.ok) {
      if (groupGone(chat.description)) await forgetChat(s, id);
      continue;
    }
    if (s.botId) {
      const me = await tg("getChatMember", { chat_id: id, user_id: s.botId });
      const status = String((me.result as { status?: string } | undefined)?.status || "");
      if ((!me.ok && groupGone(me.description)) || status === "left" || status === "kicked") {
        await forgetChat(s, id);
        continue;
      }
    }
    const title =
      String((chat.result as { title?: string } | undefined)?.title || "").trim() || s.groups.get(id) || `Group ${id}`;
    s.groups.set(id, title);
  }
  await flushGroups(s);
  await flushWelcomes(s);
  await flushJail(s);
  await flushGroupAdmins(s);
  await flushZombie(s);
  await flushPrebans(s);
  await flushInvites(s);
  s.groupsCheckedAt = Date.now();
}

async function sendFreshGroupPicker(
  s: Slot,
  dm: number,
  kind: "invite" | "revoke" | "links" | "promote" | "demote" | "leave" | "welcomeoff" | "welcomeon" | "grpadmin" | "delgrpadmin" | "lock" | "restore",
  userId?: number,
  username?: string,
  allow?: number[],
) {
  const live: { id: number; title: string }[] = [];
  for (const [id, stored] of [...s.groups.entries()]) {
    const chat = await tg("getChat", { chat_id: id });
    if (!chat.ok) {
      if (groupGone(chat.description)) s.groups.delete(id);
      continue;
    }
    if (s.botId) {
      const me = await tg("getChatMember", { chat_id: id, user_id: s.botId });
      const status = String((me.result as { status?: string } | undefined)?.status || "");
      if (!me.ok) {
        if (groupGone(me.description)) s.groups.delete(id);
        continue;
      }
      if (status === "left" || status === "kicked") {
        s.groups.delete(id);
        continue;
      }
    }
    const title =
      String((chat.result as { title?: string } | undefined)?.title || "").trim() || stored || `Group ${id}`;
    s.groups.set(id, title);
    live.push({ id, title });
  }
  await flushGroups(s);
  live.sort((a, b) => a.title.localeCompare(b.title));
  const shown = allow?.length ? live.filter((group) => allow.includes(group.id)) : live;
  if (shown.length === 0) {
    await tg("sendMessage", {
      chat_id: dm,
      text: allow?.length
        ? "You can only do that in a group you admin, and I am not in one of those."
        : "I’m not in any groups right now. Add me as admin, then try again.",
    });
    return;
  }
  const prompt =
    kind === "invite"
      ? "Which group should this invite be for?"
      : kind === "revoke"
        ? "Revoke invites for which group?"
        : kind === "links"
          ? "List active invites for which group?"
        : kind === "promote"
          ? "Which group should get Telegram admin? Only that group — not the others."
          : kind === "leave"
            ? "Which group should I leave?"
            : kind === "grpadmin"
          ? `Which group can @${username || "that user"} admin? Only that group.`
          : kind === "delgrpadmin"
            ? `Remove @${username || "that user"} as group admin from which group?`
          : kind === "welcomeoff"
              ? "Pause the welcome in which group?"
              : kind === "welcomeon"
                ? "Turn the welcome back on in which group?"
                : kind === "lock"
                  ? "Lock which group? Members will not be able to post, and new joins will wait for you."
                  : kind === "restore"
                    ? "Restore which group? Posting and automatic approvals go back as they were."
                : "Which group should lose Telegram admin? Only that group.";
  const dataFor = (id: number) => {
    if (kind === "invite") return `i:g:${id}`;
    if (kind === "revoke") return `i:l:${id}`;
    if (kind === "links") return `i:s:${id}`;
    if (kind === "leave") return `x:g:${id}`;
    if (kind === "grpadmin") return `ga:${id}:${username || ""}`;
    if (kind === "delgrpadmin") return `gd:${id}:${username || ""}`;
    if (kind === "welcomeoff") return `v:off:${id}`;
    if (kind === "welcomeon") return `v:on:${id}`;
    if (kind === "lock") return `k:on:${id}`;
    if (kind === "restore") return `k:off:${id}`;
    return `${kind === "promote" ? "p" : "d"}:${id}:${userId}`;
  };
  await tg("sendMessage", {
    chat_id: dm,
    text: prompt,
    reply_markup: {
      inline_keyboard: shown.map((group) => [
        { text: group.title.slice(0, 64), callback_data: dataFor(group.id).slice(0, 64) },
      ]),
    },
  });
}

const PERMISSION_KEYS = [
  "can_send_messages",
  "can_send_audios",
  "can_send_documents",
  "can_send_photos",
  "can_send_videos",
  "can_send_video_notes",
  "can_send_voice_notes",
  "can_send_polls",
  "can_send_other_messages",
  "can_add_web_page_previews",
  "can_change_info",
  "can_invite_users",
  "can_pin_messages",
  "can_manage_topics",
] as const;

function readChatPermissions(raw: unknown) {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sending = src.can_send_messages !== false;
  const pick = (key: string, fallback: boolean) => (typeof src[key] === "boolean" ? src[key] : fallback);
  return {
    can_send_messages: typeof src.can_send_messages === "boolean" ? src.can_send_messages : true,
    can_send_audios: pick("can_send_audios", sending),
    can_send_documents: pick("can_send_documents", sending),
    can_send_photos: pick("can_send_photos", sending),
    can_send_videos: pick("can_send_videos", sending),
    can_send_video_notes: pick("can_send_video_notes", sending),
    can_send_voice_notes: pick("can_send_voice_notes", sending),
    can_send_polls: pick("can_send_polls", sending),
    can_send_other_messages: pick("can_send_other_messages", sending),
    can_add_web_page_previews: pick("can_add_web_page_previews", sending),
    can_change_info: pick("can_change_info", false),
    can_invite_users: pick("can_invite_users", true),
    can_pin_messages: pick("can_pin_messages", false),
    can_manage_topics: pick("can_manage_topics", false),
  };
}

function closedChatPermissions() {
  return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, false])) as ReturnType<typeof readChatPermissions>;
}

function persistJoinBurst(s: Slot) {
  try {
    const now = Date.now();
    const rows = [...s.joinBurst.entries()]
      .map(([chatId, rows]) => ({
        chatId,
        at: rows.filter((row) => now - row.at < 15_000).map((row) => row.at),
        userIds: rows.filter((row) => now - row.at < 15_000).map((row) => row.userId),
      }))
      .filter((row) => row.at.length);
    writeFileSync(JOIN_BURST_FILE, JSON.stringify(rows), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function hydrateJoinBurst(s: Slot) {
  loadJoinBurstInto(s);
  try {
    const { loadJoinBurst } = await import("./persist.server");
    const rows = await loadJoinBurst();
    if (rows) {
      s.joinBurst = new Map(
        rows.map((row) => [
          row.chatId,
          (row.at || []).map((at, i) => ({ at, userId: row.userIds?.[i] || 0 })),
        ]),
      );
    }
  } catch {
    /* file already loaded */
  }
}

async function flushJoinBurst(s: Slot) {
  persistJoinBurst(s);
  try {
    const { saveJoinBurst } = await import("./persist.server");
    await saveJoinBurst([...s.joinBurst.entries()].map(([chatId, rows]) => ({
      chatId,
      at: rows.map((row) => row.at),
      userIds: rows.map((row) => row.userId),
    })));
  } catch {
    /* file still has the times */
  }
}
function loadJoinBurstInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(JOIN_BURST_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    const now = Date.now();
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; at?: unknown };
      const chatId = Number(rec.chatId);
      const at = Array.isArray(rec.at) ? rec.at.map(Number).filter((t) => Number.isFinite(t) && now - t < 15_000) : [];
      const userIds = Array.isArray(rec.userIds) ? rec.userIds.map(Number) : [];
      if (Number.isFinite(chatId) && at.length) {
        s.joinBurst.set(
          chatId,
          at.map((t, i) => ({ at: t, userId: userIds[i] || 0 })),
        );
      }
    }
  } catch {
    /* keep current */
  }
}
function persistLockdowns(s: Slot) {
  try {
    const rows = [...s.lockdowns.entries()].map(([chatId, permissions]) => ({ chatId, permissions }));
    writeFileSync(LOCK_FILE, JSON.stringify(rows), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function flushLockdowns(s: Slot) {
  persistLockdowns(s);
  try {
    await saveLockdowns([...s.lockdowns.entries()].map(([chatId, permissions]) => ({ chatId, permissions })));
  } catch {
    /* memory still has the saved permissions */
  }
}

async function applyLockdown(
  s: Slot,
  job: { op: "lock" | "restore"; chatId: number; title: string; threadId?: number; notify?: number; quiet?: boolean },
) {
  const say = async (chatId: number, text: string) => {
    await tg("sendMessage", {
      chat_id: chatId,
      text,
      ...(job.threadId && chatId < 0 ? { message_thread_id: job.threadId } : {}),
    });
  };
  const announce = async (text: string) => {
    await say(job.chatId, text);
    if (job.notify && job.notify !== job.chatId) await say(job.notify, text);
  };
  const title = job.title || s.groups.get(job.chatId) || "the group";
  if (job.op === "lock") {
    if (s.lockdowns.has(job.chatId)) {
      await announce(`${title} is already locked. Only the owner can restore it.`);
      return;
    }
    const chat = await tg("getChat", { chat_id: job.chatId });
    const previous = readChatPermissions((chat.result as { permissions?: unknown } | undefined)?.permissions);
    const locked = await tg("setChatPermissions", {
      chat_id: job.chatId,
      permissions: closedChatPermissions(),
      use_independent_chat_permissions: true,
    });
    if (!locked.ok) {
      await announce(`Could not lock ${title}: ${locked.description || "Telegram refused."} I need permission to restrict members.`);
      return;
    }
    s.lockdowns.set(job.chatId, previous);
    await flushLockdowns(s);
    if (!job.quiet) {
      await announce(
        `${title} is locked. Members cannot post. Telegram admins still can, and /promote in a private chat still works. New join requests wait for Accept or Deny. Only the owner can restore this.`,
      );
    }
    return;
  }
  const previous = s.lockdowns.get(job.chatId);
  if (!previous) {
    await announce(`${title} is not locked.`);
    return;
  }
  const restored = await tg("setChatPermissions", {
    chat_id: job.chatId,
    permissions: previous,
    use_independent_chat_permissions: true,
  });
  if (!restored.ok) {
    await announce(`Could not restore ${title}: ${restored.description || "Telegram refused."} It is still locked.`);
    return;
  }
  s.lockdowns.delete(job.chatId);
  await flushLockdowns(s);
  await announce(`${title} is open again. Posting and automatic approvals are back as they were.`);
}

async function applyMemberTag(tag: { chatId: number; userId: number; title: string; label: string }) {
  const say = async (text: string) => {
    const sent = await tg("sendMessage", { chat_id: tag.chatId, text });
    const mid = (sent.result as { message_id?: number } | undefined)?.message_id;
    if (sent.ok && mid) await scheduleEphemeralDeletes([{ chat_id: tag.chatId, message_id: mid }]);
  };
  const titled = await tg("setChatMemberTag", {
    chat_id: tag.chatId,
    user_id: tag.userId,
    tag: tag.title,
  });
  if (!titled.ok) {
    const why = titled.description || "Telegram refused.";
    const hint = /CHAT_CREATOR_REQUIRED|not enough rights|manage_tags|administrator/i.test(why)
      ? " The group owner needs to give me the Manage tags admin right."
      : "";
    await say(`Could not tag ${tag.label}: ${why}.${hint}`);
    return;
  }
  await say(`${tag.label} is tagged “${tag.title}”. They stay a normal member.`);
}

function liveMembershipLines(live: { ok?: boolean; description?: string; result?: unknown }) {
  const body = (live.result ?? {}) as {
    status?: string;
    is_member?: boolean;
    can_send_messages?: boolean;
    can_send_photos?: boolean;
    can_send_other_messages?: boolean;
  };
  const status = live.ok ? String(body.status || "") : "";
  const media =
    status === "restricted"
      ? body.can_send_messages === false
        ? "media: jailed. They also cannot type."
        : body.can_send_photos === false || body.can_send_other_messages === false
          ? "media: jailed"
          : "media: free"
      : status === "left" || status === "kicked"
        ? "media: not in the group"
        : "media: free";
  if (!live.ok) {
    const why = live.description || "Telegram refused";
    const inGroup = /PARTICIPANT_ID_INVALID|user not found|member not found/i.test(why)
      ? "In this group: no. Telegram has no record of them here."
      : `In this group: ${why}.`;
    return { inGroup, tgAdmin: "Telegram admin: unknown", media: "media: unknown", status };
  }
  if (status === "left") return { inGroup: "In this group: no. They left.", tgAdmin: "Telegram admin: no", media, status };
  if (status === "kicked") return { inGroup: "In this group: no. They are banned.", tgAdmin: "Telegram admin: no", media, status };
  if (status === "creator") return { inGroup: "In this group: yes. Group owner.", tgAdmin: "Telegram admin: yes, owner", media, status };
  if (status === "administrator") return { inGroup: "In this group: yes. Telegram admin.", tgAdmin: "Telegram admin: yes", media, status };
  if (status === "restricted" && body.is_member === false) {
    return { inGroup: "In this group: no. They left.", tgAdmin: "Telegram admin: no", media: "media: not in the group", status };
  }
  if (status === "member" || status === "restricted") {
    return { inGroup: "In this group: yes.", tgAdmin: "Telegram admin: no", media, status };
  }
  return { inGroup: `In this group: ${status || "unknown"}.`, tgAdmin: "Telegram admin: unknown", media, status };
}

async function fillLiveMembership(call: TelegramApiCall) {
  if (typeof call.params.text !== "string" || !call.params.text.includes("checking:")) return;
  const s = slot();
  let text = call.params.text.replace(/\nbastion role: member/g, "");
  const pairs = [...text.matchAll(/checking:(-?\d+):(\d+)/g)].map((match) => ({
    chatId: Number(match[1]),
    userId: Number(match[2]),
  }));
  const seen = new Set<string>();
  let changed = false;
  for (const pair of pairs) {
    const key = `${pair.chatId}:${pair.userId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const token = `${pair.chatId}:${pair.userId}`;
    if (!pair.userId) {
      text = text.replaceAll(`checking:${token}`, "no user id stored for this person");
      continue;
    }
    let lines = {
      inGroup: "In this group: request failed.",
      tgAdmin: "Telegram admin: unknown",
      media: "media: unknown",
      status: "",
    };
    try {
      lines = liveMembershipLines(await tg("getChatMember", { chat_id: pair.chatId, user_id: pair.userId }));
    } catch (err) {
      const why = err instanceof Error ? err.message : "request failed";
      lines = { inGroup: `In this group: ${why}.`, tgAdmin: "Telegram admin: unknown", media: "media: unknown", status: "" };
    }
    text = text.replaceAll(`in group: checking:${token}`, lines.inGroup);
    text = text.replaceAll(`telegram admin: checking:${token}`, lines.tgAdmin);
    text = text.replaceAll(`media: checking:${token}`, lines.media);
    const prev = s.profiles.get(key);
    if (prev && lines.status) {
      const nextStatus =
        lines.status === "kicked"
          ? "banned"
          : lines.status === "left" || lines.inGroup.startsWith("In this group: no")
            ? "left"
            : "active";
      const admin = lines.status === "administrator" || lines.status === "creator";
      const liveMedia = lines.media.startsWith("media: jailed") ? "jailed" : lines.media === "media: free" ? "free" : undefined;
      if (prev.status !== nextStatus || prev.telegramAdmin !== admin || (liveMedia && prev.media !== liveMedia)) {
        s.profiles.set(key, {
          ...prev,
          status: nextStatus,
          media: liveMedia ?? prev.media,
          mediaAt: liveMedia && prev.media !== liveMedia ? Date.now() : prev.mediaAt,
          telegramAdmin: admin,
          telegramAdminAt: admin !== prev.telegramAdmin ? Date.now() : prev.telegramAdminAt,
          bannedAt: lines.status === "kicked" ? prev.bannedAt || Date.now() : prev.bannedAt,
        });
        changed = true;
      }
    }
  }
  call.params.text = text;
  if (changed) await flushProfiles(s);
}

async function banMemberInChat(chatId: number, userId: number) {
  const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, Math.min(seconds, 5) * 1000));
  const attempt = async (revoke: boolean) => {
    let res = await tg("banChatMember", { chat_id: chatId, user_id: userId, revoke_messages: revoke });
    const wait = res.parameters?.retry_after ?? 0;
    if (!res.ok && wait > 0) {
      await pause(wait);
      res = await tg("banChatMember", { chat_id: chatId, user_id: userId, revoke_messages: revoke });
    }
    if (!res.ok && /PARTICIPANT_ID_INVALID/i.test(res.description || "")) {
      const token = slot().token;
      const url = `https://api.telegram.org/bot${token}/banChatMember?chat_id=${encodeURIComponent(String(chatId))}&user_id=${encodeURIComponent(String(userId))}&revoke_messages=${revoke}`;
      const raw = (await (await fetch(url)).json()) as { ok?: boolean; description?: string };
      if (raw.ok) return { ok: true, description: "" };
      return { ok: false, description: raw.description || res.description || "" };
    }
    return { ok: Boolean(res.ok), description: res.description || "" };
  };
  const statusOf = async () => {
    const member = await tg("getChatMember", { chat_id: chatId, user_id: userId });
    if (!member.ok && /USER_NOT_PARTICIPANT|user not found|PARTICIPANT_ID_INVALID|member not found/i.test(member.description || "")) return "absent";
    return String((member.result as { status?: string } | undefined)?.status || "");
  };
  let status = await statusOf();
  if (status === "creator") return { ok: false, description: "they own that group" };
  if (status === "kicked") return { ok: true, description: "" };
  if (status === "administrator") {
    await tg("promoteChatMember", {
      chat_id: chatId,
      user_id: userId,
      is_anonymous: false,
      can_manage_chat: false,
      can_delete_messages: false,
      can_manage_video_chats: false,
      can_restrict_members: false,
      can_promote_members: false,
      can_change_info: false,
      can_invite_users: false,
      can_pin_messages: false,
      can_manage_topics: false,
      can_manage_direct_messages: false,
      can_manage_tags: false,
    });
    status = await statusOf();
  }
  let result = await attempt(false);
  status = await statusOf();
  if (status === "member" || status === "restricted" || status === "administrator") {
    await tg("unbanChatMember", { chat_id: chatId, user_id: userId });
    result = await attempt(true);
    status = await statusOf();
  }
  if (status === "left") result = await attempt(true);
  status = await statusOf();
  if (status === "kicked" || status === "absent" || (status === "left" && result.ok) || /USER_NOT_PARTICIPANT/i.test(result.description)) {
    return { ok: true, description: "" };
  }
  return { ok: result.ok && status !== "member" && status !== "restricted", description: result.description || (status ? `still ${status}` : "Telegram refused") };
}

async function enforceGlobalBan(s: Slot, job: { userId: number; replyChat: number; threadId?: number }) {
  const waitUntil = Date.now() + 20_000;
  while (s.groupsRefreshing && Date.now() < waitUntil) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!s.groupsRefreshing && Date.now() - (s.groupsCheckedAt || 0) > 60_000) {
    s.groupsRefreshing = true;
    try {
      await refreshLiveGroups(s);
    } finally {
      s.groupsRefreshing = false;
    }
  }
  const failed: string[] = [];
  let removed = 0;
  for (const [chatId, title] of s.groups) {
    const name = title || `group ${chatId}`;
    const banned = await banMemberInChat(chatId, job.userId);
    if (/chat not found|bot is not a member|kicked from|group chat was deleted/i.test(banned.description)) {
      await forgetChat(s, chatId);
      continue;
    }
    await tg("declineChatJoinRequest", { chat_id: chatId, user_id: job.userId });
    if (banned.ok) removed += 1;
    else failed.push(`${name} (${banned.description})`);
  }
  const text = failed.length
    ? `user ${job.userId} is on the global blacklist. Removed from ${removed} group(s). Still in: ${failed.join("; ")}`
    : `user ${job.userId} is on the global blacklist and was removed from every group Bastion is in.`;
  await tg("sendMessage", {
    chat_id: job.replyChat,
    text,
    ...(job.threadId ? { message_thread_id: job.threadId } : {}),
  });
}

async function liftGlobalBan(s: Slot, job: { userId: number; replyChat: number; threadId?: number }) {
  const failed: string[] = [];
  let lifted = 0;
  for (const [chatId, title] of s.groups) {
    const name = title || `group ${chatId}`;
    const result = await tg("unbanChatMember", { chat_id: chatId, user_id: job.userId, only_if_banned: true });
    if (/chat not found|bot is not a member|kicked from|group chat was deleted/i.test(result.description || "")) {
      await forgetChat(s, chatId);
      continue;
    }
    if (result.ok) lifted += 1;
    else failed.push(`${name} (${result.description || "Telegram refused"})`);
  }
  let changed = false;
  for (const [key, row] of s.profiles) {
    if (row.userId !== job.userId || row.chatId === 0 || row.status !== "banned") continue;
    s.profiles.set(key, { ...row, status: "active", bannedAt: null });
    changed = true;
  }
  if (changed) await flushProfiles(s).catch(() => undefined);
  const text = failed.length
    ? `user ${job.userId} is off the global blacklist. Unbanned in ${lifted} group(s). Not lifted: ${failed.join("; ")}. They can join again. They are not added back.`
    : `user ${job.userId} is off the global blacklist and unbanned in every group Bastion is in. They can join again. They are not added back.`;
  await tg("sendMessage", {
    chat_id: job.replyChat,
    text,
    ...(job.threadId ? { message_thread_id: job.threadId } : {}),
  });
}

async function resolveNamedUser(s: Slot, call: TelegramApiCall) {
  const job = call.resolveUsername;
  if (!job) return;
  const name = job.name.replace(/^@/, "");
  const say = async (text: string) => {
    const sent = await tg("sendMessage", { chat_id: job.chatId, text });
    const mid = (sent.result as { message_id?: number } | undefined)?.message_id;
    if (!sent.ok || !mid) return;
    await scheduleEphemeralDeletes([
      {
        chat_id: job.chatId,
        message_id: mid,
        deleteAt: Date.now() + (job.command === "info" ? 30_000 : 15_000),
      },
    ]);
  };
  const found = await tg("getChat", { chat_id: `@${name}` });
  const body = (found.result ?? {}) as {
    id?: number;
    type?: string;
    first_name?: string;
    last_name?: string;
    username?: string;
  };
  const id = found.ok && typeof body.id === "number" && (!body.type || body.type === "private") ? body.id : undefined;
  if (!id) {
    await say(
      `I have not stored @${name} from any group. Telegram will not turn that username into an id unless they have already sent a message where I could see it. Reply to one of their messages, or send the user id.`,
    );
    return;
  }
  const display = [body.first_name, body.last_name].filter(Boolean).join(" ") || `@${name}`;
  s.profiles.set(`0:${id}`, {
    chatId: 0,
    userId: id,
    username: (body.username || name).toLowerCase(),
    displayName: display,
    role: "member",
    status: "active",
    warns: 0,
    mutedUntil: null,
    joinedAt: 0,
    lastActiveAt: Date.now(),
    bannedAt: null,
    warnedAt: null,
    media: null,
    mediaAt: null,
    telegramAdmin: null,
    telegramAdminAt: null,
    authorisedAt: null,
  });
  await flushProfiles(s);
  if (job.command === "kick" || job.command === "ban" || job.command === "unban") {
    if (job.chatId >= 0) {
      await say("Send that command in the group.");
      return;
    }
    if (job.command === "unban") {
      const lifted = await tg("unbanChatMember", { chat_id: job.chatId, user_id: id, only_if_banned: true });
      await say(lifted.ok ? `@${name} was unbanned.` : `Could not unban @${name}: ${lifted.description || "Telegram refused."}`);
      return;
    }
    const banned = await tg("banChatMember", {
      chat_id: job.chatId,
      user_id: id,
      revoke_messages: job.command === "ban",
    });
    if (!banned.ok) {
      await say(`Could not ${job.command} @${name}: ${banned.description || "Telegram refused."}`);
      return;
    }
    if (job.command === "kick") {
      await tg("unbanChatMember", { chat_id: job.chatId, user_id: id, only_if_banned: true });
      await say(`Kicked @${name}. They can join again.`);
      return;
    }
    await say(`Banned @${name}.`);
    return;
  }
  if (job.command === "ungbl") {
    s.prebans.delete(`0:${id}`);
    persistPrebans(s);
    await applyPrebanOp({ op: "del", chatId: 0, userId: id }).catch(() => undefined);
    await say(`user ${id} was removed from the global blacklist. I am unbanning them in every group.`);
    await liftGlobalBan(s, { userId: id, replyChat: job.chatId, threadId: job.threadId });
    return;
  }
  if (job.command === "gbl") {
    if (!s.prebans.has(`0:${id}`)) s.prebans.set(`0:${id}`, Date.now());
    persistPrebans(s);
    await applyPrebanOp({ op: "add", chatId: 0, userId: id, at: s.prebans.get(`0:${id}`) || Date.now() }).catch(() => undefined);
    await enforceGlobalBan(s, { userId: id, replyChat: job.chatId, threadId: job.threadId });
    return;
  }
  const lines = [`${display} @${name}`, `id: ${id}`];
  if (job.chatId < 0) {
    const live = liveMembershipLines(await tg("getChatMember", { chat_id: job.chatId, user_id: id }));
    lines.push("", job.chatTitle || "This group", live.inGroup, live.media, live.tgAdmin);
  }
  const globalBan = s.prebans.get(`0:${id}`);
  lines.push("", `global blacklist: ${globalBan ? "yes" : "no"}`);
  await say(lines.join("\n"));
}

async function wipeGroup(
  s: Slot,
  job: { chatId: number; fromId: number; title: string; ownerDm: number | null },
) {
  if (s.wipeBusy.has(job.chatId)) {
    if (job.ownerDm) {
      await tg("sendMessage", { chat_id: job.ownerDm, text: `A wipe is already running in ${job.title}.` });
    }
    return;
  }
  s.wipeBusy.add(job.chatId);
  const say = async (text: string) => {
    if (!job.ownerDm) return;
    await tg("sendMessage", { chat_id: job.ownerDm, text });
  };
  let removed = 0;
  let id = job.fromId;
  try {
    await say(`Wiping ${job.title}. Every topic is included. I will message you when it finishes.`);
    while (id > 0) {
      const batch: number[] = [];
      for (let n = 0; n < 3 && id > 0; n += 1) {
        batch.push(id);
        id -= 1;
      }
      const results = await Promise.all(
        batch.map((messageId) => tg("deleteMessage", { chat_id: job.chatId, message_id: messageId })),
      );
      let wait = 0;
      for (const res of results) {
        if (res.ok) removed += 1;
        const retry = res.parameters?.retry_after ?? 0;
        if (retry > wait) wait = retry;
        if (/not enough rights|CHAT_ADMIN_REQUIRED/i.test(res.description || "")) {
          await say(`Stopped wiping ${job.title}. I need permission to delete messages. Removed ${removed}.`);
          return;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, wait > 0 ? wait * 1000 : 80));
    }
    await say(
      `Finished wiping ${job.title}. Removed ${removed} messages. Anything posted after you confirmed is still there — send /wipeall again if you need those gone too.`,
    );
  } catch (err) {
    const why = err instanceof Error ? err.message : "Telegram stopped the wipe";
    await say(`Wipe of ${job.title} stopped: ${why}. Removed ${removed}. Send /wipeall again to continue.`);
  } finally {
    s.wipeBusy.delete(job.chatId);
  }
}

async function sweepDeletedAccounts(s: Slot, job: { chatId: number; title: string; replyChat: number }) {
  if (s.zombieBusy.has(job.chatId)) return;
  s.zombieBusy.add(job.chatId);
  const deadline = Date.now() + 45_000;
  let text = "";
  try {
    if (!s.zombieSkip) s.zombieSkip = new Map();
    if (!s.zombieSkip.has(job.chatId)) {
      const savedSkip = await loadZombieSkipFromDb().catch(() => null);
      const row = savedSkip?.find((item) => item.chatId === job.chatId);
      if (row?.ids.length) s.zombieSkip.set(job.chatId, row.ids);
    }
    const skipped = new Set(s.zombieSkip.get(job.chatId) ?? []);
    let pending = s.zombieQueue.get(job.chatId);
    if (!pending?.length) {
      const saved = await loadZombieQueueFromDb().catch(() => null);
      pending = saved?.find((row) => row.chatId === job.chatId)?.ids;
    }
    if (!pending?.length) {
      const { listDeletedMemberIds } = await import("./members.server");
      const found = await listDeletedMemberIds(s.token, job.chatId);
      const fresh = found.ids.filter((id) => !skipped.has(id));
      pending = fresh;
      await rememberZombieQueue(s, job.chatId, pending);
      if (pending.length === 0) {
        if (found.ids.length > 0 && found.ids.every((id) => skipped.has(id))) {
          text = "";
        } else {
          const short = found.reported > found.scanned ? ` Telegram only gave me ${found.scanned} of ${found.reported} members.` : "";
          text = `No deleted accounts in the ${found.scanned} members Telegram returned for ${job.title}.${short}`;
        }
      }
    } else {
      pending = pending.filter((id) => !skipped.has(id));
    }
    let removed = 0;
    let stuck = 0;
    const tried: number[] = [];
    while (pending && pending.length > 0 && Date.now() < deadline && !text.startsWith("No deleted")) {
      const userId = pending[0]!;
      let banned = await tg("banChatMember", { chat_id: job.chatId, user_id: userId });
      const wait = banned.parameters?.retry_after ?? 0;
      if (!banned.ok && wait > 0 && Date.now() + wait * 1000 < deadline) {
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        banned = await tg("banChatMember", { chat_id: job.chatId, user_id: userId });
      }
      if (!banned.ok && (banned.parameters?.retry_after ?? 0) > 0) break;
      pending.shift();
      tried.push(userId);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    if (tried.length > 0) {
      const { listDeletedMemberIds } = await import("./members.server");
      const after = await listDeletedMemberIds(s.token, job.chatId);
      const still = new Set(after.ids);
      for (const userId of tried) {
        if (still.has(userId)) {
          stuck += 1;
          skipped.add(userId);
        } else {
          removed += 1;
        }
      }
      pending = (pending || []).filter((id) => !skipped.has(id));
    }
    if (skipped.size) {
      const ids = [...skipped];
      s.zombieSkip.set(job.chatId, ids);
      await saveZombieSkip(job.chatId, ids).catch(() => undefined);
    }
    if (!text) {
      await rememberZombieQueue(s, job.chatId, pending || []);
      const stuckNote =
        stuck === 1
          ? " 1 deleted account is still in the member list. Telegram will not let me remove them, so I will not report that one again."
          : stuck > 1
            ? ` ${stuck} deleted accounts are still in the member list. I will not report those again.`
            : "";
      text =
        pending && pending.length > 0
          ? removed > 0
            ? `Removed ${removed} deleted accounts from ${job.title}. ${pending.length} left, so I stopped before Telegram cut me off. Send /zombies again and I will continue from here.${stuckNote}`
            : `Found ${pending.length} deleted accounts in ${job.title}. Send /zombies again and I will start removing them.`
          : removed > 0
            ? `Removed ${removed} deleted account${removed === 1 ? "" : "s"} from ${job.title}. That list is finished.${stuckNote}`
            : stuck > 0
              ? `Nobody was removed from ${job.title}.${stuckNote}`
              : "";
    }
  } catch (err) {
    const why = err instanceof Error ? err.message : "Telegram refused the member list";
    const connection = /unsuccessful|timeout|connection|not connected/i.test(why);
    text = connection
      ? ""
      : `I could not finish the deleted-account scan for ${job.title}: ${why}. Send /zombies again to continue.`;
    if (connection) s.zombieScan.set(job.chatId, Date.now());
  } finally {
    s.zombieBusy.delete(job.chatId);
  }
  if (!s.zombieQueue.get(job.chatId)?.length) {
    s.zombieScan.set(job.chatId, Date.now());
    if (s.zombieOn.has(job.chatId)) await flushZombie(s);
  }
  if (text) await tg("sendMessage", { chat_id: job.replyChat, text });
}

const SCREEN_DAYS = 7;
const SCREEN_MS = SCREEN_DAYS * 24 * 60 * 60 * 1000;

async function captureScreenRoster(s: Slot, chatId: number, title: string) {
  try {
    const { listGroupMemberIds } = await import("./members.server");
    const { replaceScreenRoster } = await import("./persist.server");
    let found: { ids: number[]; scanned: number; reported: number } | null = null;
    for (let attempt = 0; attempt < 4 && !found; attempt += 1) {
      try {
        found = await listGroupMemberIds(s.token, chatId);
        if (!found.ids.length && found.reported > 0) found = null;
      } catch {
        found = null;
      }
      if (!found && attempt < 3) await new Promise((resolve) => setTimeout(resolve, 8_000));
    }
    if (!found || !found.ids.length) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: `I could not read the member list for ${title}. Screening is on, but nobody is on the 7-day clock yet. Send /screennow again.`,
      });
      return;
    }
    const since = s.screenStarted.get(chatId) || Date.now();
    await replaceScreenRoster(chatId, found.ids, since);
    await tg("sendMessage", {
      chat_id: chatId,
      text: `Recorded ${found.ids.length} member${found.ids.length === 1 ? "" : "s"} in ${title}. Anyone who does not post in the next 7 days will be removed. New members get 7 days from when they join. Admins are not removed.`,
    });
  } catch {
    await tg("sendMessage", {
      chat_id: chatId,
      text: `I could not record the member list for ${title}. Send /screennow again.`,
    }).catch(() => undefined);
  }
}

async function sweepInactiveMembers(s: Slot, job: { chatId: number; title: string; startedAt: number; catchup?: boolean }) {
  if (s.screenBusy.has(job.chatId)) return;
  s.screenBusy.add(job.chatId);
  let text = "";
  let listed = false;
  try {
    const { listGroupMemberIds } = await import("./members.server");
    let found: { ids: number[]; scanned: number; reported: number } | null = null;
    for (let attempt = 0; attempt < 4 && !found; attempt += 1) {
      try {
        found = await listGroupMemberIds(s.token, job.chatId);
        if (!found.ids.length && found.reported > 0) found = null;
      } catch {
        found = null;
      }
      if (!found && attempt < 3) await new Promise((resolve) => setTimeout(resolve, 8_000));
    }
    if (!found) {
      s.screenCaught.delete(job.chatId);
      s.screenRetry.set(job.chatId, Date.now() + 15 * 60 * 1000);
      await flushScreen(s);
      return;
    }
    listed = true;
    const admins = await tg("getChatAdministrators", { chat_id: job.chatId });
    const protectedIds = new Set<number>();
    if (s.botId) protectedIds.add(s.botId);
    for (const id of s.operatorIds.values()) if (Number.isFinite(id)) protectedIds.add(id);
    const adminRows = Array.isArray(admins.result) ? admins.result : [];
    for (const row of adminRows) {
      const user = (row as { user?: { id?: number } }).user;
      if (user?.id) protectedIds.add(user.id);
    }
    const due: number[] = [];
    const { loadScreenRoster, watchScreenMember, dropScreenRoster } = await import("./persist.server");
    const roster = (await loadScreenRoster(job.chatId)) || new Map<number, number>();
    const now = Date.now();
    for (const userId of found.ids) {
      if (protectedIds.has(userId)) continue;
      if (s.screenExcept.has(`${job.chatId}:${userId}`)) continue;
      const since = roster.get(userId) || 0;
      if (!since) {
        await watchScreenMember(job.chatId, userId, now);
        continue;
      }
      if (now - since < SCREEN_MS) continue;
      const profile = s.profiles.get(`${job.chatId}:${userId}`);
      const last = profile?.lastActiveAt || 0;
      if (last >= since && last >= now - SCREEN_MS) continue;
      due.push(userId);
    }
    let removed = 0;
    let finished = true;
    const deadline = Date.now() + 90_000;
    for (const userId of due) {
      if (Date.now() > deadline) {
        finished = false;
        break;
      }
      const banned = await tg("banChatMember", { chat_id: job.chatId, user_id: userId, revoke_messages: false });
      if (banned.ok) {
        await tg("unbanChatMember", { chat_id: job.chatId, user_id: userId, only_if_banned: true });
        removed += 1;
        const key = `${job.chatId}:${userId}`;
        const prev = s.profiles.get(key);
        if (prev) s.profiles.set(key, { ...prev, status: "kicked", bannedAt: null });
        await dropScreenRoster(job.chatId, userId).catch(() => undefined);
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    if (finished) {
      s.screenCaught.add(job.chatId);
      s.screenRetry.set(job.chatId, Date.now() + 12 * 60 * 60 * 1000);
    } else {
      s.screenCaught.delete(job.chatId);
      s.screenRetry.set(job.chatId, Date.now() + 2 * 60 * 1000);
    }
    await flushScreen(s);
    if (removed > 0) {
      text = job.catchup
        ? `Active member screening removed ${removed} inactive member${removed === 1 ? "" : "s"} from ${job.title} who had not posted since screening started.`
        : `Active member screening removed ${removed} inactive member${removed === 1 ? "" : "s"} from ${job.title} who had not posted for ${SCREEN_DAYS} days.`;
    }
  } catch {
    if (!listed) {
      s.screenCaught.delete(job.chatId);
      s.screenRetry.set(job.chatId, Date.now() + 15 * 60 * 1000);
    }
    await flushScreen(s);
  } finally {
    s.screenBusy.delete(job.chatId);
  }
  if (text) await tg("sendMessage", { chat_id: job.chatId, text });
}

async function runCalls(calls: TelegramApiCall[]) {
  const s = slot();
  const sweep: { chat_id: number; message_id: number; deleteAt?: number }[] = [];
  const rememberGroupReply = (sent: { result?: unknown }, chatId: unknown) => {
    const mid = (sent.result as { message_id?: number } | undefined)?.message_id;
    if (typeof chatId === "number" && chatId < 0 && mid) {
      sweep.push({ chat_id: chatId, message_id: mid, deleteAt: Date.now() + 15_000 });
    }
  };
  for (const call of calls) {
    if (call.dedupeKey?.startsWith("screen-notice:")) {
      const chatId = Number(call.params.chat_id);
      const last = s.screenPriorNotice?.get(chatId) || 0;
      if (last && Date.now() - last < 12 * 60 * 60 * 1000) continue;
      if (!last) {
        s.screenScan.set(chatId, Date.now());
        await flushScreen(s);
        continue;
      }
      s.screenScan.set(chatId, Date.now());
      await flushScreen(s);
    }
    if (call.dedupeKey) {
      const until = s.dedupe.get(call.dedupeKey) ?? 0;
      if (until > Date.now()) continue;
      s.dedupe.set(call.dedupeKey, Date.now() + 120_000);
    }
    if (call.listPicker && call.followUpDm) {
      await sendFreshGroupPicker(s, call.followUpDm, call.listPicker, call.pickerUserId, call.pickerUser, call.pickerChats);
      continue;
    }
    if (call.lockdown) {
      await applyLockdown(s, call.lockdown);
      continue;
    }
    if (call.raidLock) {
      const job = call.raidLock;
      let revoked = 0;
      let banned = 0;
      let canBan = true;
      let canRevoke = true;
      if (job.simulate) {
        const mine = await tg("getChatMember", { chat_id: job.chatId, user_id: s.botId || 0 });
        const held = (mine.result || {}) as { status?: string; can_restrict_members?: boolean; can_invite_users?: boolean };
        const isAdmin = held.status === "administrator" || held.status === "creator";
        canBan = isAdmin && held.can_restrict_members !== false;
        canRevoke = isAdmin && held.can_invite_users !== false;
        revoked = job.links.length;
        banned = job.userIds?.length || 0;
      } else {
        for (const link of job.links) {
          const result = await tg("revokeChatInviteLink", { chat_id: link.chatId, invite_link: link.link });
          if (result.ok) revoked += 1;
        }
        for (const userId of job.userIds || []) {
          const result = await tg("banChatMember", { chat_id: job.chatId, user_id: userId, revoke_messages: true });
          if (result.ok) banned += 1;
          const key = `${job.chatId}:${userId}`;
          const prev = s.profiles.get(key);
          if (prev) s.profiles.set(key, { ...prev, status: "banned", bannedAt: Date.now() });
        }
      }
      s.lockdowns.delete(job.chatId);
      await applyLockdown(s, { op: "lock", chatId: job.chatId, title: job.title, notify: job.chatId, quiet: true });
      await tg("sendMessage", {
        chat_id: job.chatId,
        text: job.simulate
          ? "SIMULATION. Join surge detected. Emergency protocols activated. Group locked down. Invite links revoked. Everyone who joined in the surge is being removed. The group stays locked until the owner checks it and releases the lockdown."
          : "Join surge detected. Emergency protocols activated. Group locked down. Invite links revoked. Everyone who joined in the surge is being removed. The group stays locked until the owner checks it and releases the lockdown.",
      });
      const ownerId = s.operatorIds.get(DEFAULT_OWNER);
      if (ownerId) {
        await tg("sendMessage", {
          chat_id: ownerId,
          text: job.simulate
            ? [
                `Simulation in ${job.title}. Group is locked.`,
                `Ban members: ${canBan ? "possible. I have the right." : "NOT possible. I need Restrict members."}`,
                `Revoke links: ${canRevoke ? "possible. I have the right." : "NOT possible. I need Invite users."}`,
                `Would revoke ${revoked} stored link${revoked === 1 ? "" : "s"} for this group only. Nothing was banned or revoked.`,
                "Send /restore to open it.",
              ].join("\n")
            : `${job.title} locked after ${job.joins} joins in 10 seconds. Banned ${banned} account${banned === 1 ? "" : "s"} that got in. Revoked ${revoked} invite link${revoked === 1 ? "" : "s"}. Only you can /restore.`,
        });
      }
      continue;
    }
    if (call.setTag) {
      await applyMemberTag(call.setTag);
      continue;
    }
    if (call.leaveGroup) {
      const left = await tg("leaveChat", { chat_id: call.leaveGroup.chatId });
      await tg("sendMessage", {
        chat_id: call.leaveGroup.dm,
        text: left.ok
          ? `I left ${call.leaveGroup.title}.`
          : `I could not leave ${call.leaveGroup.title}: ${left.description || "Telegram refused."}`,
      });
      continue;
    }
    if (call.resolveUsername) {
      await resolveNamedUser(s, call);
      continue;
    }
    if (call.lookupGroupAdmin) {
      const job = call.lookupGroupAdmin;
      const member = await tg("getChatMember", { chat_id: job.chatId, user_id: job.userId });
      const user = (member.result as { user?: { username?: string; first_name?: string; last_name?: string } } | undefined)?.user;
      const username = (user?.username || "").replace(/^@/, "").trim().toLowerCase();
      const thread = call.threadId ? { message_thread_id: call.threadId } : {};
      const say = async (text: string) => {
        const sent = await tg("sendMessage", { chat_id: job.chatId, text, ...thread });
        rememberGroupReply(sent, job.chatId);
      };
      if (!member.ok || !username) {
        await say("That person has no public @username, so I cannot store them as a group admin. They need to set a username first.");
        continue;
      }
      const bucket = s.groupAdmins.get(job.chatId) ?? new Map<string, number>();
      const already = [...bucket.entries()].some(([name, id]) => name === username || id === job.userId);
      if (job.op === "add") {
        if (already) {
          await say(`@${username} is already a group admin in ${job.title}.`);
          continue;
        }
        bucket.set(username, job.userId);
        s.groupAdmins.set(job.chatId, bucket);
        await flushGroupAdmins(s);
        await say(`@${username} can use admin commands in ${job.title} only. Not in other groups.`);
      } else {
        if (!already) {
          await say(`@${username} is not a group admin in ${job.title}.`);
          continue;
        }
        for (const [name, id] of [...bucket.entries()]) {
          if (name === username || id === job.userId) bucket.delete(name);
        }
        if (bucket.size === 0) s.groupAdmins.delete(job.chatId);
        else s.groupAdmins.set(job.chatId, bucket);
        await flushGroupAdmins(s);
        await say(`@${username} is no longer a group admin in ${job.title}.`);
      }
      continue;
    }
    if (call.joinDecision) {
      const decision = call.joinDecision;
      const method = decision.accept ? "approveChatJoinRequest" : "declineChatJoinRequest";
      const result = await tg(method, { chat_id: decision.chatId, user_id: decision.userId });
      const why = result.description || "";
      const already = /HIDE_REQUESTER|USER_ALREADY|REQUEST_MISSING|not found/i.test(why);
      const tooMany = /USER_CHANNELS_TOO_MUCH/i.test(why);
      const noRights = /not enough rights|CHAT_ADMIN_REQUIRED|need administrator rights/i.test(why);
      const head = result.ok
        ? decision.accept
          ? "Accepted"
          : "Denied"
        : already
          ? "Already handled"
          : tooMany
            ? "Telegram refused. That user is in too many groups and channels, so they cannot be accepted. They have to leave some, then request again."
            : noRights
              ? `Could not ${decision.accept ? "accept" : "deny"}. I need the Invite users admin right.`
              : `Could not ${decision.accept ? "accept" : "deny"}: ${why || "Telegram refused."}`;
      if ((result.ok || already) && decision.messageId) {
        await tg("editMessageText", {
          chat_id: decision.dm,
          message_id: decision.messageId,
          text: decision.note ? `${head}\n\n${decision.note}` : `${head}. ${decision.label}.`,
        });
      } else {
        await tg("sendMessage", { chat_id: decision.dm, text: head });
      }
      continue;
    }
    if (call.setGroupAdmin) {
      const username = call.setGroupAdmin.username.replace(/^@/, "").trim().toLowerCase();
      const chatId = call.setGroupAdmin.chatId;
      const bucket = s.groupAdmins.get(chatId) ?? new Map<string, number>();
      if (call.setGroupAdmin.op === "del") bucket.delete(username);
      else bucket.set(username, call.setGroupAdmin.telegramId || bucket.get(username) || 0);
      if (bucket.size === 0) s.groupAdmins.delete(chatId);
      else s.groupAdmins.set(chatId, bucket);
      await flushGroupAdmins(s);
      continue;
    }
    if (call.setOperator) {
      const username = call.setOperator.username.replace(/^@/, "").trim().toLowerCase();
      if (username && username !== DEFAULT_OWNER) {
        if (call.setOperator.role === "authorised") s.extraAuth.add(username);
        else s.extraAuth.delete(username);
        if (call.setOperator.telegramId) s.operatorIds.set(username, call.setOperator.telegramId);
        if (call.setOperator.role === "member") {
          s.operatorIds.delete(username);
          await persistRemoveOperator(username);
        }
        await flushOperators(s);
      }
      continue;
    }
    if (call.globalBan) {
      holdTask(enforceGlobalBan(s, call.globalBan));
      continue;
    }
    if (call.globalUnban) {
      holdTask(liftGlobalBan(s, call.globalUnban));
      continue;
    }
    if (call.wipeChat) {
      holdTask(wipeGroup(s, call.wipeChat));
      continue;
    }
    if (call.sweepDeleted) {
      const job = call.sweepDeleted;
      const task = sweepDeletedAccounts(s, job);
      holdTask(task);
      continue;
    }
    if (call.sweepScreen) {
      holdTask(sweepInactiveMembers(s, call.sweepScreen));
      continue;
    }
    if (call.screenCapture) {
      holdTask(captureScreenRoster(s, call.screenCapture.chatId, call.screenCapture.title));
      continue;
    }
    if (call.screenWatch) {
      const { watchScreenMember } = await import("./persist.server");
      await watchScreenMember(call.screenWatch.chatId, call.screenWatch.userId, Date.now()).catch(() => undefined);
      continue;
    }
    if (call.unscreen) {
      const chatId = Number(call.params.chat_id) || s.state.telegram.chatId;
      holdTask(
        unbanScreeningBans(chatId).then(async (result) => {
          await tg("sendMessage", {
            chat_id: chatId,
            text: `Cleared ${result.cleared} screening ban${result.cleared === 1 ? "" : "s"} in this group out of ${result.found} found since 27 Nov. They can rejoin. Blacklists were left alone.`,
          });
        }),
      );
      continue;
    }
    if (call.deletePriorScreen) {
      const prior = s.screenNotice.get(call.deletePriorScreen);
      if (prior) {
        await tg("deleteMessage", { chat_id: call.deletePriorScreen, message_id: prior });
      }
    }
    if (call.guardDecline) {
      const job = call.guardDecline;
      const key = `${job.chatId}:${job.userId}`;
      const prior = joinGateResult.get(key);
      const declined = prior ?? (await tg("declineChatJoinRequest", { chat_id: job.chatId, user_id: job.userId }));
      const why = ("description" in declined ? declined.description : "") || "";
      const say = async (text: string) => {
        if (!job.ownerId || prior?.told) return;
        if (prior) prior.told = true;
        await tg("sendMessage", { chat_id: job.ownerId, text });
      };
      await saveRefusal({
        chatId: job.chatId,
        userId: job.userId,
        title: job.title,
        reason: job.why,
        at: Date.now(),
      }).catch(() => undefined);
      if (declined.ok) {
        await say(`Rejected ${job.label} for ${job.title} while the request was still pending. ${job.why}. Id: ${job.userId}`);
      } else if (/USER_ALREADY_PARTICIPANT|already a member/i.test(why)) {
        await kickMember(job.chatId, job.userId);
        await say(`${job.label} was already a member of ${job.title} when the rejection ran. I kicked them. ${job.why}. They can request again. Id: ${job.userId}`);
      } else if (/HIDE_REQUESTER_MISSING|JOIN_REQUEST|not found/i.test(why)) {
        const member = await tg("getChatMember", { chat_id: job.chatId, user_id: job.userId });
        const status = (member.result as { status?: string } | undefined)?.status || "";
        if (["member", "restricted", "administrator"].includes(status)) {
          await kickMember(job.chatId, job.userId);
          await say(`${job.label} got into ${job.title} before the request closed. I kicked them. ${job.why}. They can request again. Id: ${job.userId}`);
        } else {
          await say(`Rejected ${job.label} for ${job.title} while the request was still pending. ${job.why}. Id: ${job.userId}`);
        }
      } else {
        await say(`Could not reject ${job.label} for ${job.title}. Telegram said: ${why || "refused"}. ${job.why}. Id: ${job.userId}`);
      }
      continue;
    }
    if (call.recordRefusal) {
      await saveRefusal({ ...call.recordRefusal, at: Date.now() }).catch(() => undefined);
    }
    if (call.method === "sendMessage" && typeof call.params.text === "string" && call.params.text.includes("checking:")) {
      try {
        await fillLiveMembership(call);
      } catch {
        call.params.text = String(call.params.text)
          .replace(/in group:\s*checking:-?\d+:\d+/g, "In this group: request failed.")
          .replace(/telegram admin:\s*checking:-?\d+:\d+/g, "Telegram admin: unknown")
          .replace(/\nbastion role: member/g, "");
      }
    }
    const res = await tg(call.method, call.params);
    if (res.ok && call.deletePriorScreen && call.method === "sendMessage") {
      const mid = (res.result as { message_id?: number } | undefined)?.message_id;
      if (mid) {
        s.screenNotice.set(call.deletePriorScreen, mid);
        persistScreenNotice(s);
      }
    }
    if (!res.ok && call.method === "banChatMember" && /PARTICIPANT_ID_INVALID/i.test(res.description || "")) {
      const bare = await tg("banChatMember", { chat_id: call.params.chat_id, user_id: call.params.user_id });
      if (bare.ok) Object.assign(res, bare);
    }
    if (res.ok && call.kickAfter && call.method === "banChatMember") {
      await tg("unbanChatMember", {
        chat_id: call.params.chat_id,
        user_id: call.params.user_id,
        only_if_banned: true,
      });
    }
    if (call.method === "promoteChatMember" && call.params.can_delete_messages === true) {
      if (!res.ok && s.botId) {
        const mine = await tg("getChatMember", { chat_id: call.params.chat_id, user_id: s.botId });
        const held = (mine.result || {}) as Record<string, boolean>;
        const yes = (key: string) => held[key] === true;
        const payload: Record<string, unknown> = {
          chat_id: call.params.chat_id,
          user_id: call.params.user_id,
          is_anonymous: false,
          can_manage_chat: yes("can_manage_chat"),
          can_delete_messages: yes("can_delete_messages"),
          can_manage_video_chats: yes("can_manage_video_chats"),
          can_restrict_members: yes("can_restrict_members"),
          can_promote_members: yes("can_promote_members"),
          can_change_info: yes("can_change_info"),
          can_invite_users: yes("can_invite_users"),
          can_pin_messages: yes("can_pin_messages"),
          can_manage_topics: yes("can_manage_topics"),
          can_manage_tags: call.params.can_manage_tags === false ? false : yes("can_manage_tags"),
        };
        if (yes("can_manage_direct_messages")) payload.can_manage_direct_messages = true;
        if (yes("can_send_welcome_messages")) payload.can_send_welcome_messages = true;
        if (yes("can_post_stories") || yes("can_edit_stories") || yes("can_delete_stories")) {
          payload.can_post_stories = false;
          payload.can_edit_stories = false;
          payload.can_delete_stories = false;
        }
        const retry = await tg("promoteChatMember", payload);
        if (retry.ok) Object.assign(res, retry);
        else res.description = retry.description || res.description;
      }
      if (res.ok && call.confirmText) {
        const reportChat = call.followUpDm || call.params.chat_id;
        const sent = await tg("sendMessage", {
          chat_id: reportChat,
          text: call.confirmText,
          ...(!call.followUpDm && call.threadId ? { message_thread_id: call.threadId } : {}),
        });
        if (!call.followUpDm) rememberGroupReply(sent, reportChat);
        const key = `${call.params.chat_id}:${call.params.user_id}`;
        const prev = s.profiles.get(key);
        if (prev) s.profiles.set(key, { ...prev, telegramAdmin: true, telegramAdminAt: Date.now() });
      }
    }
    if (call.rankAction === "demote") {
      const chatId = call.params.chat_id;
      const userId = call.params.user_id;
      const reportChat = call.followUpDm || chatId;
      const reportThread = call.followUpDm ? undefined : call.threadId;
      await tg("setChatMemberTag", { chat_id: chatId, user_id: userId, tag: "" });
      const statusOf = async () => {
        const member = await tg("getChatMember", { chat_id: chatId, user_id: userId });
        return String((member.result as { status?: string } | undefined)?.status || "");
      };
      let status = await statusOf();
      if (status === "administrator") {
        await tg("promoteChatMember", {
          chat_id: chatId,
          user_id: userId,
          is_anonymous: false,
          can_manage_chat: false,
          can_delete_messages: false,
          can_manage_video_chats: false,
          can_restrict_members: false,
          can_promote_members: false,
          can_change_info: false,
          can_invite_users: false,
          can_pin_messages: false,
          can_manage_topics: false,
          can_manage_direct_messages: false,
          can_manage_tags: false,
        });
        await tg("setChatMemberTag", { chat_id: chatId, user_id: userId, tag: "" });
        status = await statusOf();
      }
      if (status === "administrator" || status === "creator") {
        res.ok = false;
        res.description =
          status === "creator"
            ? "The group owner cannot be demoted."
            : "Telegram still shows the Admin badge. I need permission to add and remove admins.";
      } else if (status === "member" || status === "restricted" || status === "left" || status === "kicked") {
        res.ok = true;
        if (call.confirmText) {
          const sent = await tg("sendMessage", {
            chat_id: reportChat,
            text: call.confirmText,
            ...(reportThread ? { message_thread_id: reportThread } : {}),
          });
          if (!call.followUpDm) rememberGroupReply(sent, reportChat);
        }
        const key = `${chatId}:${userId}`;
        const prev = s.profiles.get(key);
        if (prev) s.profiles.set(key, { ...prev, telegramAdmin: false, telegramAdminAt: Date.now() });
      } else {
        res.ok = false;
        res.description = "I could not check whether the Admin badge was removed.";
      }
    }
    if (!res.ok && call.prebanOk && /PARTICIPANT_ID_INVALID/i.test(res.description || "")) continue;
    if (!res.ok && call.saveWelcome && call.method === "sendPhoto" && call.fallbackText) {
      const retry = await tg("sendMessage", { chat_id: call.params.chat_id, text: call.fallbackText });
      if (retry.ok) {
        Object.assign(res, retry);
        const chat = Number(call.params.chat_id);
        const stored = s.welcomes.get(chat);
        if (stored?.photoId) {
          s.welcomes.set(chat, { ...stored, photoId: null });
          await flushWelcomes(s).catch(() => undefined);
        }
      }
    }
    if (!res.ok) {
      if (call.ignoreError) continue;
      s.error = res.description || `${call.method} failed`;
      const chat = (call.params.chat_id as number | undefined) ?? s.state.telegram.chatId;
      const errChat = call.followUpDm ?? (call.method !== "sendMessage" ? chat : undefined);
      if (errChat) {
        const err = await tg("sendMessage", {
          chat_id: errChat,
          ...(call.threadId ? { message_thread_id: call.threadId } : {}),
          text:
            call.method === "banChatMember" && /PARTICIPANT_ID_INVALID/i.test(s.error)
              ? "Telegram has never seen that user, so /ban cannot remove them yet. Use /bl (user id) in this group, or /gbl (user id) for every group I manage."
              : call.method === "promoteChatMember"
              ? /RIGHT_FORBIDDEN/i.test(s.error)
                ? "Telegram refused the promotion. Bastion tried to grant a right it does not have in that group."
                : s.error
              : call.method === "createChatInviteLink"
                ? `Could not create invite: ${s.error}. I need “Invite users” as group admin.`
                : call.method === "revokeChatInviteLink"
                  ? `Could not revoke that invite: ${s.error}`
                  : s.error,
        });
        const mid = (err.result as { message_id?: number } | undefined)?.message_id;
        if (typeof errChat === "number" && errChat < 0 && mid) sweep.push({ chat_id: errChat, message_id: mid });
      }
      break;
    }
    if (call.method === "createChatInviteLink" && call.followUpDm) {
      const link = (res.result as { invite_link?: string } | undefined)?.invite_link;
      const body = link
        ? `${call.inviteNote || "Invite link"}\n\n${link}`
        : "Could not read the invite link from Telegram.";
      await tg("sendMessage", { chat_id: call.followUpDm, text: body });
      if (link && call.inviteSave) {
        s.invites.push({
          id: Math.random().toString(36).slice(2, 10),
          chatId: call.inviteSave.chatId,
          title: call.inviteSave.title,
          link,
          approval: call.inviteSave.approval,
          ttlLabel: call.inviteSave.ttlLabel,
          expireAt: call.inviteSave.expireAt,
          createdBy: call.inviteSave.createdBy,
          revoked: false,
        });
        await flushInvites(s);
      }
    }
    if (call.method === "revokeChatInviteLink" && call.followUpDm) {
      const link = typeof call.params.invite_link === "string" ? call.params.invite_link : "";
      s.invites = s.invites.map((i) => (i.link === link ? { ...i, revoked: true } : i));
      await flushInvites(s);
      await tg("sendMessage", {
        chat_id: call.followUpDm,
        text: call.inviteNote || "Invite revoked.",
      });
    }
    if (call.saveWelcome) {
      const mid = (res.result as { message_id?: number } | undefined)?.message_id;
      const chat = Number(call.params.chat_id);
      if (typeof mid === "number" && Number.isFinite(chat)) {
        if (call.welcomeReset) {
          const stored = await loadWelcomePostMap().catch(() => null);
          const previous = [...new Set([...(s.welcomePosts.get(chat) ?? []), ...(stored?.get(chat) ?? [])])];
          for (const id of previous) {
            if (id && id !== mid) await tg("deleteMessage", { chat_id: chat, message_id: id });
          }
          s.welcomePosts.set(chat, [mid]);
        } else {
          const list = s.welcomePosts.get(chat) ?? [];
          if (!list.includes(mid)) list.push(mid);
          s.welcomePosts.set(chat, list);
        }
        await saveWelcomePostIds(chat, s.welcomePosts.get(chat) ?? []).catch(() => undefined);
        await flushWelcomePosts(s);
      }
    }
    if (call.ephemeral && call.method === "sendMessage") {
      const mid = (res.result as { message_id?: number } | undefined)?.message_id;
      const chat = call.params.chat_id;
      if (mid && typeof chat === "number") {
        sweep.push({
          chat_id: chat,
          message_id: mid,
          deleteAt: Date.now() + (call.ephemeralMs || 15_000),
        });
      }
    }
  }
  await scheduleEphemeralDeletes(sweep);
}

async function hydrateOperators(s: Slot) {
  try {
    const ops = await loadOperatorsFromDb();
    if (ops) {
      for (const op of ops) {
        if (op.username !== DEFAULT_OWNER && op.role === "authorised") s.extraAuth.add(op.username);
        if (op.telegramId) s.operatorIds.set(op.username, op.telegramId);
      }
    }
  } catch {
    /* file merge below still applies */
  }
  loadOperatorsInto(s);
  s.extraOwners.add(DEFAULT_OWNER);
  s.extraAuth.delete(DEFAULT_OWNER);
}

async function flushOperators(s: Slot) {
  persistOperators(s);
  try {
    await saveOperators(operatorList(s));
  } catch {
    /* preview without db still has the file */
  }
}

function loadLinkLocksInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(LINK_LOCKS_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const id of raw) {
      const n = Number(id);
      if (Number.isFinite(n)) s.linkLocks.add(n);
    }
  } catch {
    /* keep current */
  }
}

function persistLinkLocks(s: Slot) {
  try {
    writeFileSync(LINK_LOCKS_FILE, JSON.stringify([...s.linkLocks]), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function hydrateBlockedLinks(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(BLOCKED_LINKS_FILE, "utf8")) as unknown;
    if (Array.isArray(raw)) {
      for (const row of raw) {
        if (typeof row === "string" && row.includes("\n")) s.blockedLinks.add(row);
      }
    }
  } catch {
    /* keep current */
  }
  try {
    const rows = await loadBlockedLinksFromDb();
    if (rows) {
      s.blockedLinks = new Set(rows.map((row) => `${row.chatId}\n${row.key}`));
    }
  } catch {
    /* file already loaded */
  }
  const marker = "-1003707592342\n__seeded__";
  if (!s.blockedLinks.has(marker)) {
    s.blockedLinks.add(marker);
    s.blockedLinks.add("-1003707592342\nt.me/pwlinkhub");
    await flushBlockedLinks(s);
  }
}

async function flushBlockedLinks(s: Slot) {
  try {
    writeFileSync(BLOCKED_LINKS_FILE, JSON.stringify([...s.blockedLinks]), { mode: 0o600 });
  } catch {
    /* ignore */
  }
  try {
    await saveBlockedLinks(
      [...s.blockedLinks].map((entry) => {
        const split = entry.indexOf("\n");
        return { chatId: Number(entry.slice(0, split)), key: entry.slice(split + 1) };
      }),
    );
  } catch {
    /* preview without db still has the file */
  }
}

async function hydrateLinkLocks(s: Slot) {
  loadLinkLocksInto(s);
  try {
    const rows = await loadLinkLocksFromDb();
    if (rows) {
      s.linkLocks = new Set(rows);
    }
  } catch {
    /* file already loaded */
  }
}

async function flushLinkLocks(s: Slot) {
  persistLinkLocks(s);
  try {
    await saveLinkLocks([...s.linkLocks]);
  } catch {
    /* preview without db still has the file */
  }
}

const LINK_WINDOW = 24 * 60 * 60 * 1000;

function linkPostId(chatId: number, key: string) {
  return `${chatId}\n${key}`;
}

function pruneLinkPosts(s: Slot) {
  const cutoff = Date.now() - LINK_WINDOW;
  for (const [id, at] of s.linkPosts) if (at < cutoff) s.linkPosts.delete(id);
}

function loadLinkPostsInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(LINK_POSTS_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; key?: unknown; at?: unknown };
      const chatId = Number(rec.chatId);
      const key = typeof rec.key === "string" ? rec.key : "";
      const at = Number(rec.at);
      if (Number.isFinite(chatId) && key && Number.isFinite(at)) s.linkPosts.set(linkPostId(chatId, key), at);
    }
  } catch {
    /* keep current */
  }
}

function persistLinkPosts(s: Slot) {
  pruneLinkPosts(s);
  try {
    const rows = [...s.linkPosts.entries()].map(([id, at]) => {
      const split = id.indexOf("\n");
      return { chatId: Number(id.slice(0, split)), key: id.slice(split + 1), at };
    });
    writeFileSync(LINK_POSTS_FILE, JSON.stringify(rows), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function hydrateLinkPosts(s: Slot) {
  loadLinkPostsInto(s);
  try {
    const rows = await loadLinkPostsFromDb();
    if (rows) {
      for (const row of rows) s.linkPosts.set(linkPostId(row.chatId, row.key), row.at);
    }
  } catch {
    /* file already loaded */
  }
  pruneLinkPosts(s);
}

async function flushLinkPosts(s: Slot) {
  persistLinkPosts(s);
  try {
    const rows = [...s.linkPosts.entries()].map(([id, at]) => {
      const split = id.indexOf("\n");
      return { chatId: Number(id.slice(0, split)), key: id.slice(split + 1), at };
    });
    await saveLinkPosts(rows);
  } catch {
    /* preview without db still has the file */
  }
}

function loadJailInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(JAIL_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const id of raw) {
      const n = Number(id);
      if (Number.isFinite(n)) s.jailOn.add(n);
    }
  } catch {
    /* keep current */
  }
}

function persistJail(s: Slot) {
  try {
    writeFileSync(JAIL_FILE, JSON.stringify([...s.jailOn]), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function hydrateGroupAdmins(s: Slot) {
  try {
    const rows = await loadGroupAdminsFromDb();
    if (!rows) return;
    const next = new Map<number, Map<string, number>>();
    for (const row of rows) {
      const bucket = next.get(row.chatId) ?? new Map<string, number>();
      bucket.set(row.username, row.telegramId || 0);
      next.set(row.chatId, bucket);
    }
    s.groupAdmins = next;
  } catch {
    /* keep memory */
  }
}

async function flushGroupAdmins(s: Slot) {
  const rows: { chatId: number; username: string; telegramId: number }[] = [];
  for (const [chatId, bucket] of s.groupAdmins) {
    for (const [username, telegramId] of bucket) rows.push({ chatId, username, telegramId: telegramId || 0 });
  }
  try {
    await saveGroupAdmins(rows);
  } catch {
    /* preview without db keeps memory */
  }
}

async function hydrateJail(s: Slot) {
  loadJailInto(s);
  try {
    const rows = await loadJailGroupsFromDb();
    if (rows) s.jailOn = new Set(rows);
  } catch {
    /* file already loaded */
  }
}

function loadLockdownsInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(LOCK_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const chatId = Number((row as { chatId?: unknown }).chatId);
      const permissions = (row as { permissions?: unknown }).permissions;
      if (!Number.isFinite(chatId) || !permissions || typeof permissions !== "object") continue;
      s.lockdowns.set(chatId, readChatPermissions(permissions));
    }
  } catch {
    /* keep current */
  }
}

async function hydrateLockdowns(s: Slot) {
  if (s.lockdowns.size === 0) loadLockdownsInto(s);
  try {
    const rows = await loadLockdownsFromDb();
    if (!rows) return;
    for (const row of rows) s.lockdowns.set(row.chatId, readChatPermissions(row.permissions));
  } catch {
    /* file or memory already loaded */
  }
}

async function flushJail(s: Slot) {
  persistJail(s);
  try {
    await saveJailGroups([...s.jailOn]);
  } catch {
    /* preview without db still has the file */
  }
}

function loadZombieInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(ZOMBIE_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; at?: unknown };
      const chatId = Number(rec.chatId);
      if (!Number.isFinite(chatId)) continue;
      s.zombieOn.add(chatId);
      s.zombieScan.set(chatId, Number(rec.at) || 0);
    }
  } catch {
    /* keep current */
  }
}

function persistZombie(s: Slot) {
  try {
    const rows = [...s.zombieOn].map((chatId) => ({ chatId, at: s.zombieScan.get(chatId) || 0 }));
    writeFileSync(ZOMBIE_FILE, JSON.stringify(rows), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function hydrateZombie(s: Slot) {
  loadZombieInto(s);
  try {
    const rows = await loadZombieGroupsFromDb();
    if (rows) {
      s.zombieOn = new Set(rows.map((row) => row.chatId));
      s.zombieScan = new Map(rows.map((row) => [row.chatId, row.at || 0]));
    }
  } catch {
    /* file already loaded */
  }
}

async function flushZombie(s: Slot) {
  persistZombie(s);
  try {
    await saveZombieGroups([...s.zombieOn].map((chatId) => ({ chatId, at: s.zombieScan.get(chatId) || 0 })));
  } catch {
    /* preview without db still has the file */
  }
}

function persistScreenNotice(s: Slot) {
  try {
    writeFileSync(
      SCREEN_NOTICE_FILE,
      JSON.stringify([...s.screenNotice.entries()].map(([chatId, messageId]) => ({ chatId, messageId }))),
      { mode: 0o600 },
    );
  } catch {
    /* ignore */
  }
}

function loadScreenNotice(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(SCREEN_NOTICE_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; messageId?: unknown };
      const chatId = Number(rec.chatId);
      const messageId = Number(rec.messageId);
      if (Number.isFinite(chatId) && Number.isFinite(messageId)) s.screenNotice.set(chatId, messageId);
    }
  } catch {
    /* keep current */
  }
}

function loadScreenInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(SCREEN_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; at?: unknown; notice?: unknown; retry?: unknown; caught?: unknown };
      const chatId = Number(rec.chatId);
      if (!Number.isFinite(chatId)) continue;
      s.screenOn.add(chatId);
      s.screenStarted.set(chatId, Number(rec.at) || 0);
      if (Number(rec.notice)) s.screenScan.set(chatId, Number(rec.notice));
      if (Number(rec.retry)) s.screenRetry.set(chatId, Number(rec.retry));
      if (rec.caught) s.screenCaught.add(chatId);
    }
  } catch {
    /* keep current */
  }
  try {
    const raw = JSON.parse(readFileSync(SCREEN_EXCEPT_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const key of raw) {
      if (typeof key === "string" && key.includes(":")) s.screenExcept.add(key);
    }
  } catch {
    /* keep current */
  }
}

function persistScreen(s: Slot) {
  try {
    const rows = [...s.screenOn].map((chatId) => ({
      chatId,
      at: s.screenStarted.get(chatId) || 0,
      notice: s.screenScan.get(chatId) || 0,
      retry: s.screenRetry.get(chatId) || 0,
      caught: s.screenCaught.has(chatId),
    }));
    writeFileSync(SCREEN_FILE, JSON.stringify(rows), { mode: 0o600 });
    writeFileSync(SCREEN_EXCEPT_FILE, JSON.stringify([...s.screenExcept]), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function flushScreen(s: Slot) {
  persistScreen(s);
  try {
    const { saveScreenGroups } = await import("./persist.server");
    await saveScreenGroups(
      [...s.screenOn].map((chatId) => ({
        chatId,
        at: s.screenStarted.get(chatId) || 0,
        notice: s.screenScan.get(chatId) || 0,
        retry: s.screenRetry.get(chatId) || 0,
        caught: s.screenCaught.has(chatId),
      })),
    );
  } catch {
    /* file still has the change */
  }
}

async function hydrateScreen(s: Slot) {
  loadScreenInto(s);
  loadScreenNotice(s);
  try {
    const { loadScreenGroups } = await import("./persist.server");
    const rows = await loadScreenGroups();
    if (rows) {
      s.screenOn = new Set(rows.map((row) => row.chatId));
      s.screenStarted = new Map(rows.map((row) => [row.chatId, row.at || 0]));
      for (const row of rows) {
        if (row.notice) s.screenScan.set(row.chatId, row.notice);
        if (row.retry) s.screenRetry.set(row.chatId, row.retry);
        if (row.caught) s.screenCaught.add(row.chatId);
      }
    }
  } catch {
    /* file already loaded */
  }
}

async function hydrateZombieQueue(s: Slot) {
  try {
    const rows = await loadZombieQueueFromDb();
    if (!rows) return;
    s.zombieQueue = new Map(rows.filter((row) => row.ids.length > 0).map((row) => [row.chatId, row.ids]));
  } catch {
    /* keep current */
  }
}

async function rememberZombieQueue(s: Slot, chatId: number, ids: number[]) {
  if (ids.length === 0) s.zombieQueue.delete(chatId);
  else s.zombieQueue.set(chatId, ids);
  try {
    await saveZombieQueue(chatId, ids);
  } catch {
    /* memory still has the rest */
  }
}

function loadPrebansInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(PREBANS_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as { chatId?: unknown; userId?: unknown; at?: unknown };
      const chatId = Number(rec.chatId);
      const userId = Number(rec.userId);
      if (Number.isFinite(chatId) && Number.isFinite(userId)) s.prebans.set(`${chatId}:${userId}`, Number(rec.at) || 0);
    }
  } catch {
    /* keep current */
  }
}

function persistPrebans(s: Slot) {
  try {
    const rows = [...s.prebans.entries()].map(([key, at]) => {
      const [chatId, userId] = key.split(":");
      return { chatId: Number(chatId), userId: Number(userId), at };
    });
    writeFileSync(PREBANS_FILE, JSON.stringify(rows), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

async function hydratePrebans(s: Slot) {
  loadPrebansInto(s);
  try {
    const rows = await loadPrebansFromDb();
    if (rows) s.prebans = new Map(rows.map((row) => [`${row.chatId}:${row.userId}`, row.at || 0]));
  } catch {
    /* file already loaded */
  }
}

async function flushPrebans(s: Slot) {
  persistPrebans(s);
  try {
    const rows = [...s.prebans.entries()].map(([key, at]) => {
      const [chatId, userId] = key.split(":");
      return { chatId: Number(chatId), userId: Number(userId), at };
    });
    await savePrebans(rows);
  } catch {
    /* preview without db still has the file */
  }
}

function loadProfilesInto(s: Slot) {
  try {
    const raw = JSON.parse(readFileSync(PROFILES_FILE, "utf8")) as unknown;
    if (!Array.isArray(raw)) return;
    for (const row of raw) {
      if (!row || typeof row !== "object") continue;
      const rec = row as GroupProfile;
      if (Number.isFinite(rec.chatId) && Number.isFinite(rec.userId)) s.profiles.set(`${rec.chatId}:${rec.userId}`, rec);
    }
  } catch {
    /* keep current */
  }
}

function persistProfiles(s: Slot) {
  try {
    writeFileSync(PROFILES_FILE, JSON.stringify([...s.profiles.values()]), { mode: 0o600 });
  } catch {
    /* ignore */
  }
}

function profileSig(row: GroupProfile) {
  return [
    row.username,
    row.displayName,
    row.role,
    row.status,
    row.warns,
    row.mutedUntil ?? "",
    row.joinedAt,
    row.lastActiveAt,
    row.bannedAt ?? "",
    row.warnedAt ?? "",
    row.media ?? "",
    row.mediaAt ?? "",
    row.telegramAdmin ?? "",
    row.telegramAdminAt ?? "",
    row.authorisedAt ?? "",
  ].join("\t");
}

function stampProfiles(s: Slot) {
  if (!s.profileSig) s.profileSig = new Map();
  s.profileSig.clear();
  for (const [key, row] of s.profiles) s.profileSig.set(key, profileSig(row));
}

async function hydrateProfiles(s: Slot) {
  loadProfilesInto(s);
  try {
    const rows = await loadProfilesFromDb();
    if (rows) {
      s.profiles = new Map(rows.map((row) => [`${row.chatId}:${row.userId}`, row]));
    }
  } catch {
    /* file already loaded */
  }
  stampProfiles(s);
}

async function flushProfiles(s: Slot) {
  persistProfiles(s);
  if (!s.profileSig) s.profileSig = new Map();
  const dirty: GroupProfile[] = [];
  for (const [key, row] of s.profiles) {
    const sig = profileSig(row);
    if (s.profileSig.get(key) === sig) continue;
    dirty.push(row);
    s.profileSig.set(key, sig);
  }
  if (dirty.length === 0) return;
  try {
    await saveProfiles(dirty);
  } catch {
    for (const row of dirty) s.profileSig.delete(`${row.chatId}:${row.userId}`);
  }
}

const KNOWN_GROUPS: { id: number; title: string }[] = [
  { id: -1003707592342, title: "Shadowlands Linkshare" },
  { id: -1004417545292, title: "Shadowlands Chat (II)" },
  { id: -1003834101774, title: "Squad" },
  { id: -1002493846847, title: "Shadowlands Backup" },
];

async function hydrateGroups(s: Slot) {
  loadGroupsInto(s);
  try {
    const rows = await loadGroupsFromDb();
    if (rows) {
      for (const group of rows) s.groups.set(group.id, group.title);
    }
  } catch {
    /* file already loaded */
  }
  if (s.state.telegram.chatId) {
    s.groups.set(
      s.state.telegram.chatId,
      s.groups.get(s.state.telegram.chatId) || s.state.telegram.chatTitle || `Group ${s.state.telegram.chatId}`,
    );
  }
  let missing = false;
  for (const group of KNOWN_GROUPS) {
    if (!s.groups.has(group.id)) {
      s.groups.set(group.id, group.title);
      missing = true;
    }
  }
  if (missing) await flushGroups(s).catch(() => undefined);
}

async function flushGroups(s: Slot) {
  persistGroups(s);
  try {
    await saveGroups([...s.groups.entries()].map(([id, title]) => ({ id, title })));
  } catch {
    /* preview without db still has the file */
  }
}

async function hydrateInvites(s: Slot) {
  loadInvitesInto(s);
  try {
    const rows = await loadInvitesFromDb();
    if (rows) {
      const byId = new Map(s.invites.map((i) => [i.id, i]));
      for (const row of rows) byId.set(row.id, row);
      s.invites = [...byId.values()];
    }
  } catch {
    /* file already loaded */
  }
}

async function flushInvites(s: Slot) {
  persistInvites(s);
  try {
    await saveInvites(s.invites);
  } catch {
    /* preview without db still has the file */
  }
}

function applyOperatorRoles(members: Member[]) {
  const s = slot();
  for (const member of members) {
    const uname = member.username.toLowerCase();
    if (uname === DEFAULT_OWNER) {
      s.extraAuth.delete(uname);
    } else if (member.role === "authorised") {
      s.extraAuth.add(uname);
    }
    if (member.telegramId && (uname === DEFAULT_OWNER || s.extraAuth.has(uname))) {
      s.operatorIds.set(uname, member.telegramId);
    }
  }
  s.extraOwners = new Set([DEFAULT_OWNER]);
  s.extraAuth.delete(DEFAULT_OWNER);
  persistOperators(s);
}

async function refreshStoredState(s: Slot) {
  await Promise.all([
    hydrateOperators(s),
    hydrateGroups(s),
    hydrateInvites(s),
    hydrateWelcomes(s),
    hydrateWelcomePosts(s),
    hydrateLinkLocks(s),
    hydrateLinkPosts(s),
    hydrateBlockedLinks(s),
    hydrateJail(s),
    hydrateLockdowns(s),
    hydrateJoinBurst(s),
    hydrateGroupAdmins(s),
    hydrateZombie(s),
    hydrateZombieQueue(s),
    hydrateScreen(s),
    hydratePrebans(s),
    hydrateProfiles(s),
  ]);
  s.hydratedAt = Date.now();
}

const SEEDED_REFUSALS = [
  { userId: 7306391391, chatId: 0, title: "Squad", reason: "No username" },
  { userId: 1243954250, chatId: 0, title: "Squad", reason: "No username" },
  { userId: 8672428264, chatId: -1003707592342, title: "Shadowlands Linkshare", reason: "Name is too short" },
];

function foldRefusalTitle(title: string) {
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function chatIdForTitle(s: Slot, title: string) {
  const want = foldRefusalTitle(title);
  if (!want) return 0;
  for (const [id, name] of s.groups) {
    if (foldRefusalTitle(name) === want) return id;
  }
  if (want.includes("linkshare")) {
    for (const [id, name] of s.groups) {
      if (foldRefusalTitle(name).includes("linkshare")) return id;
    }
    return -1003707592342;
  }
  if (want.includes("chatii") || want === "shadowlandschat2") return -1004417545292;
  if (want === "squad") return -1003834101774;
  if (want.includes("backup")) return -1002493846847;
  return 0;
}

let refusalSweepTask: Promise<void> | null = null;

async function sweepPastRefusals(s: Slot) {
  if (await refusalSweepDone().catch(() => false)) return;
  await refreshStoredState(s);
  const rows = new Map<string, { chatId: number; userId: number; title: string; reason: string }>();
  const add = (chatId: number, userId: number, title: string, reason: string) => {
    if (!Number.isFinite(userId) || userId <= 0) return;
    const id = chatId || chatIdForTitle(s, title);
    rows.set(`${id}:${userId}`, { chatId: id, userId, title: title || s.groups.get(id) || "", reason });
  };
  for (const seed of SEEDED_REFUSALS) add(seed.chatId, seed.userId, seed.title, seed.reason);
  for (const log of s.state.logs) {
    const detail = log.detail || "";
    const denied = /Auto-denied\s+.*\((\d+)\)\s+for\s+(.+?)\s+[—-]\s+(.+)$/.exec(detail);
    const removed = /Removed\s+.*\((\d+)\)\s+from\s+(.+?)\s+[—-]\s+(.+)$/.exec(detail);
    const hit = denied || removed;
    if (!hit) continue;
    const place = hit[2].trim();
    const asId = Number(place);
    add(Number.isFinite(asId) && asId < 0 ? asId : 0, Number(hit[1]), place, hit[3].trim());
  }
  for (const row of (await loadRefusals().catch(() => null)) || []) {
    add(row.chatId, row.userId, row.title, row.reason);
  }
  let removed = 0;
  let alreadyOut = 0;
  let missed = 0;
  const notes: string[] = [];
  for (const row of rows.values()) {
    await saveRefusal({ ...row, at: Date.now() }).catch(() => undefined);
    if (!row.chatId) {
      missed += 1;
      notes.push(`${row.userId}: could not find ${row.title || "the group"}.`);
      continue;
    }
    const profile = s.profiles.get(`${row.chatId}:${row.userId}`);
    if (profile && (profile.role === "owner" || profile.role === "authorised")) {
      alreadyOut += 1;
      continue;
    }
    const member = await tg("getChatMember", { chat_id: row.chatId, user_id: row.userId });
    const status = (member.result as { status?: string } | undefined)?.status || "";
    if (!member.ok || status === "left" || status === "kicked" || !status) {
      alreadyOut += 1;
      continue;
    }
    if (status === "creator") {
      missed += 1;
      notes.push(`${row.userId} is the group owner in ${s.groups.get(row.chatId) || row.title}.`);
      continue;
    }
    const banned = await kickMember(row.chatId, row.userId);
    const where = s.groups.get(row.chatId) || row.title || String(row.chatId);
    if (banned.ok) {
      removed += 1;
      notes.push(`Removed ${row.userId} from ${where}. ${row.reason}.`);
    } else {
      missed += 1;
      notes.push(`Could not remove ${row.userId} from ${where}: ${banned.description || "Telegram refused."}`);
    }
  }
  await markRefusalSweep().catch(() => undefined);
  const ownerId = s.operatorIds.get(DEFAULT_OWNER);
  if (ownerId) {
    await tg("sendMessage", {
      chat_id: ownerId,
      text: [
        `Checked ${rows.size} past refusal(s).`,
        `Removed ${removed}. Already out: ${alreadyOut}. Not removed: ${missed}.`,
        ...notes.slice(0, 40),
      ].join("\n").slice(0, 4000),
    });
  }
}

function ensureRefusalSweep(s: Slot) {
  if (!refusalSweepTask) {
    refusalSweepTask = sweepPastRefusals(s).catch(() => {
      refusalSweepTask = null;
    });
  }
  return refusalSweepTask;
}

async function ingestUpdates(updates: TelegramUpdate[]) {
  const s = slot();
  if (updates.length === 0) return;
  if (!s.hydratedAt) {
    await refreshStoredState(s);
  } else if (!s.hydrating && Date.now() - s.hydratedAt > 60_000) {
    s.hydrating = true;
    holdTask(
      refreshStoredState(s)
        .catch(() => undefined)
        .finally(() => {
          s.hydrating = false;
        }),
    );
  }
  if (!s.groupsRefreshing && Date.now() - (s.groupsCheckedAt || 0) > 6 * 60 * 60 * 1000) {
    s.groupsRefreshing = true;
    holdTask(
      refreshLiveGroups(s)
        .catch(() => undefined)
        .finally(() => {
          s.groupsRefreshing = false;
        }),
    );
  }
  const restored = ["sigunc", "ringmasteroftheshitshow"];
  if (!s.operatorsReady) {
    if (!(await operatorRestoreDone().catch(() => true))) {
      for (const username of restored) s.extraAuth.add(username);
      await flushOperators(s);
      await markOperatorRestore().catch(() => undefined);
    }
    s.operatorsReady = true;
  }
  const batch = processUpdates(s.state, updates, {
    owners: [...s.extraOwners],
    authorised: [...s.extraAuth],
    operatorIds: Object.fromEntries(s.operatorIds),
    groups: [...s.groups.entries()].map(([id, title]) => ({ id, title })),
    invites: s.invites,
    botUsername: s.botUsername,
    welcomeSetup: Object.fromEntries([...s.welcomeSetup.entries()].map(([id, setup]) => [String(id), setup])),
    rulesPending: Object.fromEntries([...s.rulesPending.entries()]),
    groupRules: Object.fromEntries([...s.groupRules.entries()]),
    welcomes: Object.fromEntries([...s.welcomes.entries()].map(([id, welcome]) => [String(id), welcome])),
    linkLocks: [...s.linkLocks],
    recentLinks: [...s.linkPosts.entries()].map(([id, at]) => {
      const split = id.indexOf("\n");
      return { chatId: Number(id.slice(0, split)), key: id.slice(split + 1), at };
    }),
    blockedLinks: [...s.blockedLinks],
    jailOn: [...s.jailOn],
    lockdowns: [...s.lockdowns.keys()],
    joinBurst: [...s.joinBurst.entries()].map(([chatId, rows]) => ({
      chatId,
      at: rows.map((row) => row.at),
      userIds: rows.map((row) => row.userId),
    })),
    groupAdmins: [...s.groupAdmins.entries()].flatMap(([chatId, bucket]) =>
      [...bucket.entries()].map(([username, telegramId]) => ({ chatId, username, telegramId })),
    ),
    zombieOn: [...s.zombieOn],
    zombieScan: [...s.zombieScan.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenOn: [...s.screenOn],
    screenStarted: [...s.screenStarted.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenScan: [...s.screenScan.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenRetry: [...s.screenRetry.entries()].map(([chatId, at]) => ({ chatId, at })),
    screenCaught: [...s.screenCaught],
    screenExcept: [...s.screenExcept],
    prebans: [...s.prebans.entries()].map(([key, at]) => {
      const [chatId, userId] = key.split(":");
      return { chatId: Number(chatId), userId: Number(userId), at };
    }),
    profiles: [...s.profiles.values()],
  });
  applyOperatorRoles(batch.members);
  for (const group of batch.groups) s.groups.set(group.id, group.title);
  s.welcomeSetup = new Map(
    Object.entries(batch.welcomeSetup).map(([key, setup]) => [Number(key), setup] as const).filter(([id]) => Number.isFinite(id)),
  );
  s.rulesPending = new Map(
    Object.entries(batch.rulesPending)
      .map(([key, chat]) => [Number(key), Number(chat)] as const)
      .filter(([id, chat]) => Number.isFinite(id) && Number.isFinite(chat)),
  );
  s.groupRules = new Map(
    Object.entries(batch.groupRules)
      .map(([key, text]) => [Number(key), text] as const)
      .filter(([id, text]) => Number.isFinite(id) && typeof text === "string"),
  );
  persistWelcomeSetup(s);
  s.welcomes = new Map(
    Object.entries(batch.welcomes)
      .map(([key, welcome]) => [Number(key), welcome] as const)
      .filter(([id]) => Number.isFinite(id)),
  );
  s.linkLocks = new Set(batch.linkLocks);
  s.blockedLinks = new Set(batch.blockedLinks);
  for (const row of batch.linkPosts) {
    const id = `${row.chatId}\n${row.key}`;
    const prev = s.linkPosts.get(id);
    if (prev == null || row.at < prev) s.linkPosts.set(id, row.at);
  }
  s.jailOn = new Set(batch.jailOn);
  s.joinBurst = new Map(
    (batch.joinBurst || []).map((row) => [
      row.chatId,
      (row.at || []).map((at, i) => ({ at, userId: row.userIds?.[i] || 0 })),
    ]),
  );
  await flushJoinBurst(s);
  s.zombieOn = new Set(batch.zombieOn);
  s.zombieScan = new Map(batch.zombieScan.map((row) => [row.chatId, row.at || 0]));
  s.screenOn = new Set(batch.screenOn);
  s.screenStarted = new Map(batch.screenStarted.map((row) => [row.chatId, row.at || 0]));
  const priorNotice = new Map(s.screenScan);
  s.screenScan = new Map(batch.screenScan.map((row) => [row.chatId, row.at || 0]));
  s.screenPriorNotice = priorNotice;
  await flushScreen(s);
  s.screenRetry = new Map(batch.screenRetry.map((row) => [row.chatId, row.at || 0]));
  s.screenCaught = new Set(batch.screenCaught);
  s.screenExcept = new Set(batch.screenExcept);
  for (const op of batch.prebanOps) {
    const key = `${op.chatId}:${op.userId}`;
    if (op.op === "del") s.prebans.delete(key);
    else if (!s.prebans.has(key)) s.prebans.set(key, op.at || Date.now());
  }
  persistPrebans(s);
  s.profiles = new Map(batch.profiles.map((row) => [`${row.chatId}:${row.userId}`, row]));
  const revoked = new Set(batch.invites.filter((i) => i.revoked).map((i) => i.id));
  if (revoked.size) s.invites = s.invites.map((i) => (revoked.has(i.id) ? { ...i, revoked: true } : i));
  s.state = {
    ...s.state,
    members: batch.members,
    messages: batch.messages,
    logs: batch.logs,
    operators: operatorList(s),
    settings: {
      ...batch.settings,
      groupName: batch.chatTitle || batch.settings.groupName,
    },
    telegram: {
      ...s.state.telegram,
      chatId: batch.chatId,
      chatTitle: batch.chatTitle,
    },
  };
  if (!batch.calls.some((call) => call.sweepDeleted)) {
    for (const [chatId, ids] of s.zombieQueue) {
      if (!ids.length) continue;
      batch.calls.push({
        method: "getChatMember",
        params: {},
        ignoreError: true,
        sweepDeleted: { chatId, title: s.groups.get(chatId) || "the group", replyChat: chatId },
      });
      break;
    }
  }
  await runCalls(batch.calls);
  const prebanOps = batch.prebanOps;
  holdTask(
    (async () => {
      await flushOperators(s);
      await flushGroups(s);
      await flushWelcomes(s);
      await flushLinkLocks(s);
      await flushBlockedLinks(s);
      if (batch.linkPosts.length) await flushLinkPosts(s);
      await flushJail(s);
      await flushLockdowns(s);
      await flushZombie(s);
      await flushScreen(s);
      for (const op of prebanOps) {
        try {
          await applyPrebanOp(op);
        } catch {
          /* file already has the change */
        }
      }
      await flushProfiles(s);
      if (revoked.size) await flushInvites(s);
      const rulesJson = JSON.stringify({
        v: 1,
        fallback: batch.settings.rules,
        groups: Object.fromEntries(s.groupRules),
      });
      const sig = `${batch.chatId}|${batch.chatTitle}|${batch.settings.welcomeMessage}|${batch.settings.welcomePhotoId}|${rulesJson}`;
      if (s.configSig !== sig) {
        s.configSig = sig;
        try {
          await saveConfig({
            chatId: batch.chatId,
            chatTitle: batch.chatTitle,
            botUsername: s.botUsername,
            botName: s.botName,
            botId: s.botId,
            welcomeMessage: batch.settings.welcomeMessage,
            rules: rulesJson,
            welcomePhotoId: batch.settings.welcomePhotoId,
          });
        } catch {
          s.configSig = undefined;
        }
      }
    })(),
  );
}

async function poll() {
  const s = slot();
  const gen = s.generation;
  if (!s.isPoller || s.stopped || !s.token || gen !== slot().generation) {
    s.looping = false;
    return;
  }
  s.looping = true;
  if (s.inFlight) {
    setTimeout(() => void slot().poll(), 400);
    return;
  }
  s.inFlight = true;
  try {
    const res = await tg("getUpdates", {
      offset: s.state.telegram.offset || 0,
      timeout: 25,
      allowed_updates: ["message", "callback_query", "my_chat_member", "chat_member", "chat_join_request"],
    });
    if (gen !== slot().generation) return;
    if (!res.ok) {
      const desc = res.description || "Polling failed.";
      if (/unauthorized|token/i.test(desc)) {
        s.error = desc;
        s.stopped = true;
        return;
      }
      s.error = desc;
    } else {
      const updates = (Array.isArray(res.result) ? res.result : []) as TelegramUpdate[];
      if (updates.length) {
        const nextOffset = Math.max(...updates.map((u) => u.update_id)) + 1;
        persistOffset(nextOffset);
        s.state = {
          ...s.state,
          telegram: { ...s.state.telegram, offset: nextOffset },
        };
        await ingestUpdates(updates);
      }
    }
  } catch (err) {
    s.error = err instanceof Error ? err.message : "Polling failed.";
  } finally {
    s.inFlight = false;
  }
  if (!s.stopped && s.isPoller && gen === slot().generation) setTimeout(() => void slot().poll(), 300);
}

async function configureBot() {
  const s = slot();
  const hook = isPublishedApp() ? publicWebhookUrl() : null;
  if (hook) {
    const cfg = await saveConfig({
      token: s.token,
      botUsername: s.botUsername,
      botName: s.botName,
      botId: s.botId,
    });
    await tg("setWebhook", {
      url: `${hook}?k=${encodeURIComponent(cfg.webhookSecret)}`,
      secret_token: cfg.webhookSecret,
      allowed_updates: ["message", "callback_query", "my_chat_member", "chat_member", "chat_join_request"],
      drop_pending_updates: false,
    });
  }
  await tg("setMyCommands", {
    commands: [
      { command: "help", description: "Command list for your role" },
      { command: "addadmin", description: "Owner: allowlist for every group" },
      { command: "addgrpadmin", description: "Owner: admin commands in one group only" },
      { command: "removegrpadmin", description: "Owner: remove a one-group admin" },
      { command: "removeadmin", description: "Owner: take a username off the allowlist" },
      { command: "promote", description: "Take full Telegram admin until /demote" },
      { command: "demote", description: "Drop Telegram admin; stay on the allowlist" },
      { command: "ld", description: "Lock the group. Only the owner can restore it" },
      { command: "restore", description: "Owner: end a lockdown" },
      { command: "invite", description: "DM only: create a group invite link" },
      { command: "revoke", description: "DM only: revoke a group invite link" },
      { command: "links", description: "DM only: list active invite links" },
      { command: "setwelcome", description: "Owner: set join welcome in a private chat" },
      { command: "tag", description: "Owner: reply with /tag and a short title" },
      { command: "leave", description: "Owner: DM me to leave a group" },
      { command: "wipeall", description: "Owner: delete every message in this group" },
      { command: "screenon", description: "Owner: remove members who do not post for 7 days" },
      { command: "screennow", description: "Owner: start inactive removal now" },
      { command: "screenexempt", description: "Owner or admin: keep a quiet member" },
      { command: "blocklink", description: "Owner: block a link in this group forever" },
      { command: "setrules", description: "Replace the /rules text" },
      { command: "report", description: "Reply to a post to flag it, or reply with @admin" },
      { command: "warn", description: "Warn a user" },
      { command: "mute", description: "Mute a user" },
    ],
  });
}

slot().poll = poll;
const ephemeralSweep = setInterval(() => {
  if (!slot().token) return;
  void sweepEphemeral().catch(() => undefined);
}, 5000);
ephemeralSweep.unref?.();
void ensureRuntimeFromDisk();

export async function kickoffScreening() {
  return { groups: 0, titles: [] as string[] };
}

export async function unbanScreeningBans(onlyChatId?: number) {
  const s = slot();
  await hydrateProfiles(s);
  await hydratePrebans(s);
  const since = Date.parse("2026-11-27T00:00:00Z");
  const loaded = s.profiles.size;
  const due = [...s.profiles.values()].filter((row) => {
    if (!row.userId || !row.chatId) return false;
    if (onlyChatId && row.chatId !== onlyChatId) return false;
    if (!row.bannedAt || row.bannedAt < since) return false;
    if (s.prebans.has(`${row.chatId}:${row.userId}`) || s.prebans.has(`0:${row.userId}`)) return false;
    return true;
  });
  let cleared = 0;
  let failed = 0;
  for (const row of due) {
    const result = await tg("unbanChatMember", {
      chat_id: row.chatId,
      user_id: row.userId,
      only_if_banned: true,
    });
    if (result.ok) {
      cleared += 1;
      s.profiles.set(`${row.chatId}:${row.userId}`, { ...row, status: "kicked", bannedAt: null });
    } else {
      failed += 1;
    }
    if (cleared % 50 === 0) await flushProfiles(s);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  await flushProfiles(s);
  return { loaded, found: due.length, cleared, failed, chatId: onlyChatId || 0 };
}

export async function startRuntime(nextToken: string, expectedUser?: string) {
  const s = slot();
  const trimmed = nextToken.trim();
  if (!TOKEN_RE.test(trimmed)) {
    return { ...publicStatus(), connected: false, error: "That token does not look like a BotFather token." };
  }
  const previous = s.token;
  s.token = trimmed;
  const me = await tg("getMe");
  const bot = me.result as { id?: number; username?: string; first_name?: string } | undefined;
  if (!me.ok || !bot) {
    s.token = previous;
    s.error = me.description || "Could not sign in to Telegram.";
    return { ...publicStatus(), connected: false, error: s.error };
  }
  const username = (bot.username || "").toLowerCase();
  const expect = expectedUser?.replace(/^@/, "").trim().toLowerCase();
  if (expect && username && expect !== username) {
    s.token = previous;
    s.error = `Token belongs to @${username}, not @${expect}.`;
    return { ...publicStatus(), connected: false, error: s.error };
  }
  persistToken(trimmed);
  s.botUsername = bot.username || "";
  s.botName = bot.first_name || "";
  s.botId = bot.id ?? null;
  s.stopped = false;
  s.error = null;
  s.generation += 1;
  await hydrateOperators(s);
  await hydrateGroups(s);
  await hydrateInvites(s);
  s.state = { ...s.state, operators: operatorList(s) };
  await configureBot();
  if (isPublishedApp() && publicWebhookUrl()) {
    s.isPoller = false;
  } else {
    s.isPoller = await claimPoller();
    if (s.isPoller && !s.looping) void s.poll();
  }
  return publicStatus();
}

export async function stopRuntime(forget = false) {
  const s = slot();
  s.stopped = true;
  s.generation += 1;
  s.looping = false;
  if (forget) {
    s.token = "";
    persistToken("");
  }
  return publicStatus();
}

export function getRuntimeStatus() {
  return publicStatus();
}

export function getRuntimeFeed() {
  const s = slot();
  return {
    ...publicStatus(),
    members: s.state.members,
    messages: s.state.messages,
    logs: s.state.logs,
    operators: s.state.operators,
    chatId: s.state.telegram.chatId,
    chatTitle: s.state.telegram.chatTitle,
  };
}

export async function setRuntimeAuthorised(usernames: string[], owners: string[] = []) {
  const s = slot();
  await hydrateOperators(s);
  for (const raw of owners) {
    const u = raw.replace(/^@/, "").trim().toLowerCase();
    if (!u || u !== DEFAULT_OWNER) continue;
    s.extraOwners.add(u);
    s.extraAuth.delete(u);
  }
  for (const raw of usernames) {
    const u = raw.replace(/^@/, "").trim().toLowerCase();
    if (!u || s.extraOwners.has(u)) continue;
    s.extraAuth.add(u);
  }
  s.extraOwners.add(DEFAULT_OWNER);
  s.extraAuth.delete(DEFAULT_OWNER);
  await flushOperators(s);
  s.state = { ...s.state, operators: operatorList(s) };
}

export async function addRuntimeOperator(username: string, _role: "owner" | "authorised" = "authorised") {
  const s = slot();
  const key = username.replace(/^@/, "").trim().toLowerCase();
  if (!key || key === DEFAULT_OWNER) {
    await hydrateOperators(s);
    return;
  }
  await persistAddOperator(key, "authorised");
  await hydrateOperators(s);
  s.state = { ...s.state, operators: operatorList(s) };
}

export async function removeRuntimeOperator(username: string) {
  const s = slot();
  await persistRemoveOperator(username);
  await hydrateOperators(s);
  s.state = { ...s.state, operators: operatorList(s) };
}

let configCache: { at: number; cfg: Awaited<ReturnType<typeof loadConfig>> } | null = null;

async function loadConfigCached() {
  if (configCache && Date.now() - configCache.at < 30_000) return configCache.cfg;
  const cfg = await loadConfig();
  configCache = { at: Date.now(), cfg };
  return cfg;
}

const joinGateResult = new Map<string, { ok: boolean; description: string; why: string; title: string; told: boolean }>();

async function kickMember(chatId: number, userId: number) {
  const removed = await tg("banChatMember", { chat_id: chatId, user_id: userId, revoke_messages: false });
  if (removed.ok) await tg("unbanChatMember", { chat_id: chatId, user_id: userId, only_if_banned: true });
  return removed;
}

async function fastDeclineJoin(update: TelegramUpdate | null | undefined) {
  const req = update?.chat_join_request;
  const person = req?.from;
  const chat = req?.chat;
  if (!person || person.is_bot || !chat) return;
  if (chat.type !== "group" && chat.type !== "supergroup") return;
  if (slot().lockdowns.has(chat.id)) return;
  const check = joinLooksNormal(person, isLinkshare(chat.id, chat.title));
  if (check.ok) return;
  const key = `${chat.id}:${person.id}`;
  if (joinGateResult.has(key)) return;
  const declined = await tg("declineChatJoinRequest", { chat_id: chat.id, user_id: person.id });
  joinGateResult.set(key, {
    ok: Boolean(declined.ok),
    description: declined.description || "",
    why: check.why,
    title: chat.title || "the group",
    told: false,
  });
  if (joinGateResult.size > 500) {
    const oldest = joinGateResult.keys().next().value;
    if (oldest) joinGateResult.delete(oldest);
  }
}

export async function handleTelegramWebhook(secret: string | null, body: unknown, requestUrl?: string) {
  const s = slot();
  const update = body as TelegramUpdate;
  const querySecret = (() => {
    if (!requestUrl) return null;
    try {
      return new URL(requestUrl).searchParams.get("k");
    } catch {
      return null;
    }
  })();
  const provided = (secret || querySecret || "").trim();
  const cached = configCache && Date.now() - configCache.at < 30_000 ? configCache.cfg : null;
  if ((s.token || cached?.token) && cached) {
    if (!s.token && cached.token) s.token = cached.token;
    const expected = (cached.webhookSecret || "").trim();
    if (!(expected && provided && provided !== expected)) {
      await fastDeclineJoin(update).catch(() => undefined);
    }
  }
  const cfg = cached ?? (await loadConfigCached());
  const expected = (cfg?.webhookSecret || "").trim();
  if (expected && provided && provided !== expected) {
    return { ok: false as const, status: 401 };
  }
  if (!s.token && cfg?.token) s.token = cfg.token;
  if (!s.token) s.token = readStoredToken();
  if (!s.token) return { ok: false as const, status: 503 };
  await fastDeclineJoin(update).catch(() => undefined);
  s.stopped = false;
  if (cfg?.botUsername) s.botUsername = cfg.botUsername;
  if (cfg?.botName) s.botName = cfg.botName;
  if (cfg?.botId) s.botId = cfg.botId;
  if (cfg?.welcomeMessage || cfg?.rules || cfg?.welcomePhotoId || cfg?.welcomePosts) {
    applyPersistedSettings(s, cfg);
  }
  if (cfg?.chatId) {
    s.state = {
      ...s.state,
      telegram: { ...s.state.telegram, chatId: cfg.chatId, chatTitle: cfg.chatTitle },
    };
  }
  if (!update || typeof update !== "object" || typeof update.update_id !== "number") {
    return { ok: false as const, status: 400 };
  }
  if (s.seen.has(update.update_id)) {
    await sweepEphemeral().catch(() => undefined);
    return { ok: true as const, status: 200 };
  }
  s.seen.add(update.update_id);
  await sweepEphemeral().catch(() => undefined);
  await ingestUpdates([update]);
  return { ok: true as const, status: 200 };
}

export async function runtimeCall(method: string, params: Record<string, unknown>) {
  if (!slot().token) return { ok: false, description: "Bot is not connected." };
  const res = await tg(method, params);
  return { ok: Boolean(res.ok), description: res.description };
}

let webhookArmed = false;

export async function ensureRuntimeFromDisk() {
  const s = slot();
  if (!s.token) {
    try {
      const cfg = await loadConfig();
      if (cfg?.token) s.token = cfg.token;
      if (cfg?.botUsername) s.botUsername = cfg.botUsername;
      if (cfg?.botName) s.botName = cfg.botName;
      if (cfg?.botId) s.botId = cfg.botId;
      if (cfg?.welcomeMessage || cfg?.rules || cfg?.welcomePhotoId || cfg?.welcomePosts) {
        applyPersistedSettings(s, cfg);
      }
      if (cfg?.chatId) {
        s.state = {
          ...s.state,
          telegram: { ...s.state.telegram, chatId: cfg.chatId, chatTitle: cfg.chatTitle },
        };
      }
    } catch {
      /* no db yet */
    }
  }
  if (s.token && !s.stopped) {
    if (isPublishedApp() && publicWebhookUrl() && !webhookArmed) {
      webhookArmed = true;
      return startRuntime(s.token);
    }
    if (isPublishedApp() && publicWebhookUrl()) {
      s.isPoller = false;
      return getRuntimeStatus();
    }
    if (!s.isPoller) s.isPoller = await claimPoller();
    if (s.isPoller && !s.looping && !s.inFlight) void s.poll();
    return getRuntimeStatus();
  }
  const stored = s.token || readStoredToken();
  if (!stored) return getRuntimeStatus();
  return startRuntime(stored);
}

export { TOKEN_RE };
