import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import type { Operator } from "@/lib/bot/types";

const DEFAULT_OWNER = "predicttherise";

function hasNeon() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export type PersistedConfig = {
  token: string;
  webhookSecret: string;
  botUsername: string;
  botName: string;
  botId: number | null;
  chatId: number | null;
  chatTitle: string | null;
  welcomeMessage?: string;
  rules?: string;
  welcomePhotoId?: string | null;
  welcomePosts?: Record<string, number[]>;
};

function parseWelcomePosts(raw: string | null | undefined): Record<string, number[]> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return undefined;
    const out: Record<string, number[]> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const ids = Array.isArray(value)
        ? value.map(Number).filter((n) => Number.isFinite(n))
        : Number.isFinite(Number(value))
          ? [Number(value)]
          : [];
      if (ids.length) out[key] = ids;
    }
    return out;
  } catch {
    return undefined;
  }
}

function normalize(name: string) {
  return name.replace(/^@/, "").trim().toLowerCase();
}

export async function loadConfig(): Promise<PersistedConfig | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    const rows = await sql<{
      token: string;
      webhook_secret: string;
      bot_username: string;
      bot_name: string;
      bot_id: number | null;
      chat_id: number | null;
      chat_title: string | null;
      welcome_message?: string | null;
      rules_text?: string | null;
      welcome_photo_id?: string | null;
      welcome_posts?: string | null;
    }>`select token, webhook_secret, bot_username, bot_name, bot_id, chat_id, chat_title, welcome_message, rules_text, welcome_photo_id, welcome_posts from bastion_config where id = ${"default"}`;
    const row = rows[0];
    if (!row) return null;
    return {
      token: row.token || "",
      webhookSecret: row.webhook_secret || "",
      botUsername: row.bot_username || "",
      botName: row.bot_name || "",
      botId: row.bot_id ?? null,
      chatId: row.chat_id ?? null,
      chatTitle: row.chat_title ?? null,
      welcomeMessage: row.welcome_message || undefined,
      rules: row.rules_text || undefined,
      welcomePhotoId: row.welcome_photo_id || null,
      welcomePosts: parseWelcomePosts(row.welcome_posts),
    };
  } catch {
    return null;
  }
}

export async function saveConfig(patch: Partial<PersistedConfig>) {
  const current = (await loadConfig()) ?? {
    token: "",
    webhookSecret: "",
    botUsername: "",
    botName: "",
    botId: null,
    chatId: null,
    chatTitle: null,
    welcomeMessage: undefined,
    rules: undefined,
    welcomePhotoId: null,
    welcomePosts: undefined,
  };
  const next: PersistedConfig = {
    token: patch.token ?? current.token,
    webhookSecret: patch.webhookSecret ?? current.webhookSecret,
    botUsername: patch.botUsername ?? current.botUsername,
    botName: patch.botName ?? current.botName,
    botId: patch.botId === undefined ? current.botId : patch.botId,
    chatId: patch.chatId === undefined ? current.chatId : patch.chatId,
    chatTitle: patch.chatTitle === undefined ? current.chatTitle : patch.chatTitle,
    welcomeMessage: patch.welcomeMessage === undefined ? current.welcomeMessage : patch.welcomeMessage,
    rules: patch.rules === undefined ? current.rules : patch.rules,
    welcomePhotoId: patch.welcomePhotoId === undefined ? current.welcomePhotoId : patch.welcomePhotoId,
    welcomePosts: patch.welcomePosts === undefined ? current.welcomePosts : patch.welcomePosts,
  };
  if (!next.webhookSecret) next.webhookSecret = randomBytes(24).toString("hex");
  if (!hasNeon()) return next;
  const sql = await getSql();
  const writePosts = patch.welcomePosts !== undefined;
  await sql`
    insert into bastion_config (id, token, webhook_secret, bot_username, bot_name, bot_id, chat_id, chat_title, welcome_message, rules_text, welcome_photo_id, welcome_posts, updated_at)
    values (${"default"}, ${next.token}, ${next.webhookSecret}, ${next.botUsername}, ${next.botName}, ${next.botId}, ${next.chatId}, ${next.chatTitle}, ${next.welcomeMessage ?? null}, ${next.rules ?? null}, ${next.welcomePhotoId ?? null}, ${next.welcomePosts ? JSON.stringify(next.welcomePosts) : null}, now())
    on conflict (id) do update set
      token = excluded.token,
      webhook_secret = excluded.webhook_secret,
      bot_username = excluded.bot_username,
      bot_name = excluded.bot_name,
      bot_id = excluded.bot_id,
      chat_id = excluded.chat_id,
      chat_title = excluded.chat_title,
      welcome_message = excluded.welcome_message,
      rules_text = excluded.rules_text,
      welcome_photo_id = excluded.welcome_photo_id,
      welcome_posts = case when ${writePosts} then excluded.welcome_posts else bastion_config.welcome_posts end,
      updated_at = now()
  `;
  return next;
}

export async function loadOperators(): Promise<Operator[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    const rows = await sql<{ username: string; role: "owner" | "authorised"; telegram_id: number | null }>`
      select username, role, telegram_id from bastion_operators order by role desc, username
    `;
    const list = rows
      .map((row) => ({
        username: normalize(row.username),
        role: row.role,
        telegramId: row.telegram_id ?? undefined,
      }))
      .filter((row) => row.username);
    if (!list.some((row) => row.username === DEFAULT_OWNER && row.role === "owner")) {
      list.unshift({ username: DEFAULT_OWNER, role: "owner", telegramId: undefined });
    }
    return list;
  } catch {
    return null;
  }
}

export async function saveOperators(operators: Operator[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  const unique = new Map<string, Operator>();
  unique.set(DEFAULT_OWNER, { username: DEFAULT_OWNER, role: "owner" });
  for (const op of operators) {
    const username = normalize(op.username);
    if (!username) continue;
    const role = username === DEFAULT_OWNER ? "owner" : op.role;
    const prev = unique.get(username);
    unique.set(username, {
      username,
      role,
      telegramId: op.telegramId ?? prev?.telegramId,
    });
  }
  for (const [username, op] of unique) {
    await sql`
      insert into bastion_operators (username, role, telegram_id)
      values (${username}, ${op.role}, ${op.telegramId ?? null})
      on conflict (username) do update set
        role = excluded.role,
        telegram_id = coalesce(excluded.telegram_id, bastion_operators.telegram_id)
    `;
  }
}

export async function addOperator(username: string, role: Operator["role"] = "authorised") {
  const operators = (await loadOperators()) ?? [{ username: DEFAULT_OWNER, role: "owner" as const }];
  const key = normalize(username);
  if (!key) return operators;
  if (key === DEFAULT_OWNER) return operators;
  const next = operators.filter((op) => op.username !== key);
  next.push({ username: key, role: "authorised" });
  await saveOperators(next);
  return next;
}

export async function operatorRestoreDone() {
  if (!hasNeon()) return true;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_flags (
      id text primary key
    )
  `;
  const rows = await sql<{ id: string }>`select id from bastion_flags where id = ${"operators-v1"}`;
  return rows.length > 0;
}

export async function markOperatorRestore() {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_flags (
      id text primary key
    )
  `;
  await sql`
    insert into bastion_flags (id) values (${"operators-v1"})
    on conflict (id) do nothing
  `;
}

export type StoredRefusal = { chatId: number; userId: number; title: string; reason: string; at: number };

export async function loadRefusals(): Promise<StoredRefusal[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_refusals (
        chat_id bigint not null,
        user_id bigint not null,
        title text not null default '',
        reason text not null default '',
        created_at bigint not null default 0,
        primary key (chat_id, user_id)
      )
    `;
    const rows = await sql<{
      chat_id: number | string;
      user_id: number | string;
      title: string | null;
      reason: string | null;
      created_at: number | string | null;
    }>`select chat_id, user_id, title, reason, created_at from bastion_refusals`;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        userId: Number(row.user_id),
        title: row.title || "",
        reason: row.reason || "",
        at: Number(row.created_at) || 0,
      }))
      .filter((row) => Number.isFinite(row.chatId) && Number.isFinite(row.userId));
  } catch {
    return null;
  }
}

export async function saveRefusal(row: StoredRefusal) {
  if (!hasNeon() || !Number.isFinite(row.chatId) || !Number.isFinite(row.userId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_refusals (
      chat_id bigint not null,
      user_id bigint not null,
      title text not null default '',
      reason text not null default '',
      created_at bigint not null default 0,
      primary key (chat_id, user_id)
    )
  `;
  await sql`
    insert into bastion_refusals (chat_id, user_id, title, reason, created_at)
    values (${row.chatId}, ${row.userId}, ${row.title}, ${row.reason}, ${row.at || Date.now()})
    on conflict (chat_id, user_id) do update set
      title = excluded.title,
      reason = excluded.reason
  `;
}

export async function refusalSweepDone() {
  if (!hasNeon()) return false;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_flags (
      id text primary key
    )
  `;
  const rows = await sql<{ id: string }>`select id from bastion_flags where id = ${"refusals-sweep-v1"}`;
  return rows.length > 0;
}

export async function markRefusalSweep() {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_flags (
      id text primary key
    )
  `;
  await sql`
    insert into bastion_flags (id) values (${"refusals-sweep-v1"})
    on conflict (id) do nothing
  `;
}

export async function removeOperator(username: string) {
  const key = normalize(username);
  if (!key || key === DEFAULT_OWNER) {
    return (await loadOperators()) ?? [{ username: DEFAULT_OWNER, role: "owner" as const }];
  }
  const next = ((await loadOperators()) ?? []).filter((op) => op.username !== key);
  await saveOperators(next);
  if (hasNeon()) {
    const sql = await getSql();
    await sql`delete from bastion_operators where username = ${key}`;
  }
  return next;
}

export type BastionGroup = { id: number; title: string };

export async function loadGroups(): Promise<BastionGroup[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    const rows = await sql<{ chat_id: number | string; title: string }>`
      select chat_id, title from bastion_groups order by title
    `;
    return rows
      .map((row) => ({ id: Number(row.chat_id), title: row.title || `Group ${row.chat_id}` }))
      .filter((row) => Number.isFinite(row.id));
  } catch {
    return null;
  }
}

export async function saveGroups(groups: BastionGroup[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  const ids = groups.map((group) => group.id).filter((id) => Number.isFinite(id));
  if (ids.length === 0) {
    await sql`delete from bastion_groups`;
  } else {
    await sql.query(`delete from bastion_groups where not (chat_id = any($1::bigint[]))`, [ids]);
  }
  for (const group of groups) {
    if (!Number.isFinite(group.id)) continue;
    const title = group.title.trim() || `Group ${group.id}`;
    await sql`
      insert into bastion_groups (chat_id, title, updated_at)
      values (${group.id}, ${title}, now())
      on conflict (chat_id) do update set title = excluded.title, updated_at = now()
    `;
  }
}

export async function loadLinkLocks(): Promise<number[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_link_locks (
        chat_id bigint primary key,
        updated_at timestamptz not null default now()
      )
    `;
    const rows = await sql<{ chat_id: number | string }>`select chat_id from bastion_link_locks`;
    return rows.map((row) => Number(row.chat_id)).filter((id) => Number.isFinite(id));
  } catch {
    return null;
  }
}

export async function saveLinkLocks(ids: number[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_link_locks (
      chat_id bigint primary key,
      updated_at timestamptz not null default now()
    )
  `;
  const clean = ids.filter((id) => Number.isFinite(id));
  if (clean.length === 0) {
    await sql`delete from bastion_link_locks`;
    return;
  }
  await sql.query(`delete from bastion_link_locks where not (chat_id = any($1::bigint[]))`, [clean]);
  for (const id of clean) {
    await sql`
      insert into bastion_link_locks (chat_id, updated_at)
      values (${id}, now())
      on conflict (chat_id) do update set updated_at = now()
    `;
  }
}

export async function loadLinkPosts(): Promise<{ chatId: number; key: string; at: number }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_link_posts (
        chat_id bigint not null,
        link_key text not null,
        posted_at bigint not null,
        primary key (chat_id, link_key)
      )
    `;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    await sql`delete from bastion_link_posts where posted_at < ${cutoff}`;
    const rows = await sql<{ chat_id: number | string; link_key: string; posted_at: number | string }>`
      select chat_id, link_key, posted_at from bastion_link_posts
    `;
    return rows
      .map((row) => ({ chatId: Number(row.chat_id), key: String(row.link_key || ""), at: Number(row.posted_at) }))
      .filter((row) => Number.isFinite(row.chatId) && row.key && Number.isFinite(row.at));
  } catch {
    return null;
  }
}

export async function saveLinkPosts(rows: { chatId: number; key: string; at: number }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_link_posts (
      chat_id bigint not null,
      link_key text not null,
      posted_at bigint not null,
      primary key (chat_id, link_key)
    )
  `;
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  await sql`delete from bastion_link_posts where posted_at < ${cutoff}`;
  for (const row of rows) {
    if (!Number.isFinite(row.chatId) || !row.key || !Number.isFinite(row.at)) continue;
    await sql`
      insert into bastion_link_posts (chat_id, link_key, posted_at)
      values (${row.chatId}, ${row.key}, ${row.at})
      on conflict (chat_id, link_key) do update set posted_at = least(bastion_link_posts.posted_at, excluded.posted_at)
    `;
  }
}

export async function loadBlockedLinks(): Promise<{ chatId: number; key: string }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_blocked_links (
        chat_id bigint not null,
        link_key text not null,
        primary key (chat_id, link_key)
      )
    `;
    const rows = await sql<{ chat_id: number | string; link_key: string }>`
      select chat_id, link_key from bastion_blocked_links
    `;
    return rows
      .map((row) => ({ chatId: Number(row.chat_id), key: String(row.link_key || "") }))
      .filter((row) => Number.isFinite(row.chatId) && row.key);
  } catch {
    return null;
  }
}

export async function saveBlockedLinks(rows: { chatId: number; key: string }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_blocked_links (
      chat_id bigint not null,
      link_key text not null,
      primary key (chat_id, link_key)
    )
  `;
  const clean = rows.filter((row) => Number.isFinite(row.chatId) && row.key);
  await sql`delete from bastion_blocked_links`;
  for (const row of clean) {
    await sql`
      insert into bastion_blocked_links (chat_id, link_key)
      values (${row.chatId}, ${row.key})
      on conflict (chat_id, link_key) do nothing
    `;
  }
}

export async function loadPrebans(): Promise<{ chatId: number; userId: number; at: number }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_prebans (
        chat_id bigint not null,
        user_id bigint not null,
        created_at bigint not null default 0,
        primary key (chat_id, user_id)
      )
    `;
    await sql`alter table bastion_prebans add column if not exists created_at bigint not null default 0`;
    const rows = await sql<{ chat_id: number | string; user_id: number | string; created_at: number | string | null }>`
      select chat_id, user_id, created_at from bastion_prebans
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        userId: Number(row.user_id),
        at: Number(row.created_at) || 0,
      }))
      .filter((row) => Number.isFinite(row.chatId) && Number.isFinite(row.userId));
  } catch {
    return null;
  }
}

export async function savePrebans(rows: { chatId: number; userId: number; at?: number }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_prebans (
      chat_id bigint not null,
      user_id bigint not null,
      created_at bigint not null default 0,
      primary key (chat_id, user_id)
    )
  `;
  await sql`alter table bastion_prebans add column if not exists created_at bigint not null default 0`;
  await sql`delete from bastion_prebans`;
  for (const row of rows) {
    if (!Number.isFinite(row.chatId) || !Number.isFinite(row.userId)) continue;
    await sql`
      insert into bastion_prebans (chat_id, user_id, created_at)
      values (${row.chatId}, ${row.userId}, ${row.at || 0})
      on conflict (chat_id, user_id) do update set created_at = excluded.created_at
    `;
  }
}

export type StoredProfile = {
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

let profileColumnsReady = false;

async function ensureProfileTable() {
  const sql = await getSql();
  if (!profileColumnsReady) {
    await sql`
      create table if not exists bastion_profiles (
        chat_id bigint not null,
        user_id bigint not null,
        username text not null default '',
        display_name text not null default '',
        role text not null default 'member',
        status text not null default 'active',
        warns int not null default 0,
        muted_until bigint,
        joined_at bigint not null default 0,
        last_active_at bigint not null default 0,
        banned_at bigint,
        warned_at bigint,
        media text,
        media_at bigint,
        telegram_admin boolean,
        telegram_admin_at bigint,
        authorised_at bigint,
        primary key (chat_id, user_id)
      )
    `;
    await Promise.all([
      sql`alter table bastion_profiles add column if not exists media text`,
      sql`alter table bastion_profiles add column if not exists media_at bigint`,
      sql`alter table bastion_profiles add column if not exists telegram_admin boolean`,
      sql`alter table bastion_profiles add column if not exists telegram_admin_at bigint`,
      sql`alter table bastion_profiles add column if not exists authorised_at bigint`,
    ]);
    profileColumnsReady = true;
  }
  return sql;
}

export async function loadProfiles(): Promise<StoredProfile[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await ensureProfileTable();
    const rows = await sql<{
      chat_id: number | string;
      user_id: number | string;
      username: string;
      display_name: string;
      role: string;
      status: string;
      warns: number;
      muted_until: number | string | null;
      joined_at: number | string;
      last_active_at: number | string;
      banned_at: number | string | null;
      warned_at: number | string | null;
      media: string | null;
      media_at: number | string | null;
      telegram_admin: boolean | null;
      telegram_admin_at: number | string | null;
      authorised_at: number | string | null;
    }>`
      select chat_id, user_id, username, display_name, role, status, warns, muted_until, joined_at, last_active_at, banned_at, warned_at, media, media_at, telegram_admin, telegram_admin_at, authorised_at
      from bastion_profiles
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        userId: Number(row.user_id),
        username: row.username || "",
        displayName: row.display_name || "",
        role: row.role || "member",
        status: row.status || "active",
        warns: Number(row.warns) || 0,
        mutedUntil: row.muted_until == null ? null : Number(row.muted_until),
        joinedAt: Number(row.joined_at) || 0,
        lastActiveAt: Number(row.last_active_at) || 0,
        bannedAt: row.banned_at == null ? null : Number(row.banned_at),
        warnedAt: row.warned_at == null ? null : Number(row.warned_at),
        media: (row.media === "jailed" ? "jailed" : row.media === "free" ? "free" : null) as "free" | "jailed" | null,
        mediaAt: row.media_at == null ? null : Number(row.media_at),
        telegramAdmin: row.telegram_admin == null ? null : Boolean(row.telegram_admin),
        telegramAdminAt: row.telegram_admin_at == null ? null : Number(row.telegram_admin_at),
        authorisedAt: row.authorised_at == null ? null : Number(row.authorised_at),
      }))
      .filter((row) => Number.isFinite(row.chatId) && Number.isFinite(row.userId));
  } catch {
    return null;
  }
}

export async function forgetChatRecords(chatId: number) {
  if (!hasNeon() || !Number.isFinite(chatId)) return;
  const sql = await getSql();
  const tables = [
    "bastion_groups",
    "bastion_profiles",
    "bastion_welcomes",
    "bastion_welcome_posts",
    "bastion_prebans",
    "bastion_invites",
    "bastion_link_locks",
    "bastion_link_posts",
    "bastion_blocked_links",
    "bastion_jail_groups",
    "bastion_group_admins",
    "bastion_zombie_groups",
    "bastion_zombie_queue",
    "bastion_zombie_skip",
    "bastion_ephemeral",
    "bastion_screen_roster",
  ];
  for (const table of tables) {
    try {
      await sql.query(`delete from ${table} where chat_id = $1`, [chatId]);
    } catch {
      /* table may not exist yet */
    }
  }
}

export async function saveProfiles(rows: StoredProfile[]) {
  if (!hasNeon() || rows.length === 0) return;
  const sql = await ensureProfileTable();
  for (const row of rows) {
    if (!Number.isFinite(row.chatId) || !Number.isFinite(row.userId)) continue;
    await sql`
      insert into bastion_profiles (
        chat_id, user_id, username, display_name, role, status, warns, muted_until, joined_at, last_active_at, banned_at, warned_at, media, media_at, telegram_admin, telegram_admin_at, authorised_at
      ) values (
        ${row.chatId}, ${row.userId}, ${row.username}, ${row.displayName}, ${row.role}, ${row.status}, ${row.warns},
        ${row.mutedUntil}, ${row.joinedAt}, ${row.lastActiveAt}, ${row.bannedAt}, ${row.warnedAt},
        ${row.media}, ${row.mediaAt}, ${row.telegramAdmin}, ${row.telegramAdminAt}, ${row.authorisedAt}
      )
      on conflict (chat_id, user_id) do update set
        username = excluded.username,
        display_name = excluded.display_name,
        role = excluded.role,
        status = excluded.status,
        warns = excluded.warns,
        muted_until = excluded.muted_until,
        joined_at = excluded.joined_at,
        last_active_at = excluded.last_active_at,
        banned_at = excluded.banned_at,
        warned_at = excluded.warned_at,
        media = excluded.media,
        media_at = excluded.media_at,
        telegram_admin = excluded.telegram_admin,
        telegram_admin_at = excluded.telegram_admin_at,
        authorised_at = excluded.authorised_at
    `;
  }
}

export async function applyPrebanOp(op: { op: "add" | "del"; chatId: number; userId: number; at?: number }) {
  if (!hasNeon()) return;
  if (!Number.isFinite(op.chatId) || !Number.isFinite(op.userId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_prebans (
      chat_id bigint not null,
      user_id bigint not null,
      created_at bigint not null default 0,
      primary key (chat_id, user_id)
    )
  `;
  await sql`alter table bastion_prebans add column if not exists created_at bigint not null default 0`;
  if (op.op === "del") {
    await sql`delete from bastion_prebans where chat_id = ${op.chatId} and user_id = ${op.userId}`;
    return;
  }
  await sql`
    insert into bastion_prebans (chat_id, user_id, created_at)
    values (${op.chatId}, ${op.userId}, ${op.at || Date.now()})
    on conflict (chat_id, user_id) do nothing
  `;
}

export async function loadScreenGroups(): Promise<{ chatId: number; at: number; notice?: number; retry?: number; caught?: boolean }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_screen_groups (
        chat_id bigint primary key,
        started_at bigint not null default 0
      )
    `;
    await sql`alter table bastion_screen_groups add column if not exists notice_at bigint not null default 0`;
    await sql`alter table bastion_screen_groups add column if not exists retry_at bigint not null default 0`;
    await sql`alter table bastion_screen_groups add column if not exists caught boolean not null default false`;
    const rows = await sql<{
      chat_id: number | string;
      started_at: number | string | null;
      notice_at: number | string | null;
      retry_at: number | string | null;
      caught: boolean | null;
    }>`
      select chat_id, started_at, notice_at, retry_at, caught from bastion_screen_groups
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        at: Number(row.started_at) || 0,
        notice: Number(row.notice_at) || 0,
        retry: Number(row.retry_at) || 0,
        caught: Boolean(row.caught),
      }))
      .filter((row) => Number.isFinite(row.chatId));
  } catch {
    return null;
  }
}

export async function saveScreenGroups(rows: { chatId: number; at: number; notice?: number; retry?: number; caught?: boolean }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_screen_groups (
      chat_id bigint primary key,
      started_at bigint not null default 0
    )
  `;
  await sql`alter table bastion_screen_groups add column if not exists notice_at bigint not null default 0`;
  await sql`alter table bastion_screen_groups add column if not exists retry_at bigint not null default 0`;
  await sql`alter table bastion_screen_groups add column if not exists caught boolean not null default false`;
  const clean = rows.filter((row) => Number.isFinite(row.chatId));
  if (clean.length === 0) {
    await sql`delete from bastion_screen_groups`;
    return;
  }
  const ids = clean.map((row) => row.chatId);
  await sql.query(`delete from bastion_screen_groups where not (chat_id = any($1::bigint[]))`, [ids]);
  for (const row of clean) {
    await sql`
      insert into bastion_screen_groups (chat_id, started_at, notice_at, retry_at, caught)
      values (${row.chatId}, ${row.at || 0}, ${row.notice || 0}, ${row.retry || 0}, ${Boolean(row.caught)})
      on conflict (chat_id) do update set
        started_at = excluded.started_at,
        notice_at = excluded.notice_at,
        retry_at = excluded.retry_at,
        caught = excluded.caught
    `;
  }
}

export async function replaceScreenRoster(chatId: number, userIds: number[], since: number) {
  if (!hasNeon() || !Number.isFinite(chatId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_screen_roster (
      chat_id bigint not null,
      user_id bigint not null,
      since_at bigint not null,
      primary key (chat_id, user_id)
    )
  `;
  await sql`delete from bastion_screen_roster where chat_id = ${chatId}`;
  for (const userId of userIds) {
    if (!Number.isFinite(userId)) continue;
    await sql`
      insert into bastion_screen_roster (chat_id, user_id, since_at)
      values (${chatId}, ${userId}, ${since})
      on conflict (chat_id, user_id) do update set since_at = excluded.since_at
    `;
  }
}

export async function watchScreenMember(chatId: number, userId: number, since: number) {
  if (!hasNeon() || !Number.isFinite(chatId) || !Number.isFinite(userId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_screen_roster (
      chat_id bigint not null,
      user_id bigint not null,
      since_at bigint not null,
      primary key (chat_id, user_id)
    )
  `;
  await sql`
    insert into bastion_screen_roster (chat_id, user_id, since_at)
    values (${chatId}, ${userId}, ${since})
    on conflict (chat_id, user_id) do nothing
  `;
}

export async function loadScreenRoster(chatId: number): Promise<Map<number, number> | null> {
  if (!hasNeon() || !Number.isFinite(chatId)) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_screen_roster (
        chat_id bigint not null,
        user_id bigint not null,
        since_at bigint not null,
        primary key (chat_id, user_id)
      )
    `;
    const rows = await sql<{ user_id: number | string; since_at: number | string }>`
      select user_id, since_at from bastion_screen_roster where chat_id = ${chatId}
    `;
    const map = new Map<number, number>();
    for (const row of rows) {
      const userId = Number(row.user_id);
      const since = Number(row.since_at) || 0;
      if (Number.isFinite(userId) && since) map.set(userId, since);
    }
    return map;
  } catch {
    return null;
  }
}

export async function dropScreenRoster(chatId: number, userId: number) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`delete from bastion_screen_roster where chat_id = ${chatId} and user_id = ${userId}`;
}

export async function loadZombieGroups(): Promise<{ chatId: number; at: number }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_zombie_groups (
        chat_id bigint primary key,
        scanned_at bigint not null default 0
      )
    `;
    const rows = await sql<{ chat_id: number | string; scanned_at: number | string | null }>`
      select chat_id, scanned_at from bastion_zombie_groups
    `;
    return rows
      .map((row) => ({ chatId: Number(row.chat_id), at: Number(row.scanned_at) || 0 }))
      .filter((row) => Number.isFinite(row.chatId));
  } catch {
    return null;
  }
}

export async function saveZombieGroups(rows: { chatId: number; at: number }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_zombie_groups (
      chat_id bigint primary key,
      scanned_at bigint not null default 0
    )
  `;
  const clean = rows.filter((row) => Number.isFinite(row.chatId));
  if (clean.length === 0) {
    await sql`delete from bastion_zombie_groups`;
    return;
  }
  const ids = clean.map((row) => row.chatId);
  await sql.query(`delete from bastion_zombie_groups where not (chat_id = any($1::bigint[]))`, [ids]);
  for (const row of clean) {
    await sql`
      insert into bastion_zombie_groups (chat_id, scanned_at)
      values (${row.chatId}, ${row.at || 0})
      on conflict (chat_id) do update set scanned_at = excluded.scanned_at
    `;
  }
}

export async function loadZombieQueue(): Promise<{ chatId: number; ids: number[] }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_zombie_queue (
        chat_id bigint primary key,
        user_ids text not null default ''
      )
    `;
    const rows = await sql<{ chat_id: number | string; user_ids: string }>`
      select chat_id, user_ids from bastion_zombie_queue
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        ids: String(row.user_ids || "")
          .split(",")
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0),
      }))
      .filter((row) => Number.isFinite(row.chatId));
  } catch {
    return null;
  }
}

export async function saveZombieQueue(chatId: number, ids: number[]) {
  if (!hasNeon() || !Number.isFinite(chatId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_zombie_queue (
      chat_id bigint primary key,
      user_ids text not null default ''
    )
  `;
  if (ids.length === 0) {
    await sql`delete from bastion_zombie_queue where chat_id = ${chatId}`;
    return;
  }
  const packed = ids.join(",");
  await sql`
    insert into bastion_zombie_queue (chat_id, user_ids)
    values (${chatId}, ${packed})
    on conflict (chat_id) do update set user_ids = excluded.user_ids
  `;
}

export async function loadZombieSkip(): Promise<{ chatId: number; ids: number[] }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_zombie_skip (
        chat_id bigint primary key,
        user_ids text not null default ''
      )
    `;
    const rows = await sql<{ chat_id: number | string; user_ids: string }>`
      select chat_id, user_ids from bastion_zombie_skip
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        ids: String(row.user_ids || "")
          .split(",")
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0),
      }))
      .filter((row) => Number.isFinite(row.chatId));
  } catch {
    return null;
  }
}

export async function saveZombieSkip(chatId: number, ids: number[]) {
  if (!hasNeon() || !Number.isFinite(chatId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_zombie_skip (
      chat_id bigint primary key,
      user_ids text not null default ''
    )
  `;
  const clean = [...new Set(ids.filter((id) => Number.isFinite(id) && id > 0))];
  if (clean.length === 0) {
    await sql`delete from bastion_zombie_skip where chat_id = ${chatId}`;
    return;
  }
  await sql`
    insert into bastion_zombie_skip (chat_id, user_ids)
    values (${chatId}, ${clean.join(",")})
    on conflict (chat_id) do update set user_ids = excluded.user_ids
  `;
}

export async function loadGroupAdmins(): Promise<{ chatId: number; username: string; telegramId: number }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_group_admins (
        chat_id bigint not null,
        username text not null,
        telegram_id bigint not null default 0,
        primary key (chat_id, username)
      )
    `;
    const rows = await sql<{ chat_id: number | string; username: string; telegram_id: number | string | null }>`
      select chat_id, username, telegram_id from bastion_group_admins
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        username: String(row.username || "").replace(/^@/, "").trim().toLowerCase(),
        telegramId: Number(row.telegram_id) || 0,
      }))
      .filter((row) => Number.isFinite(row.chatId) && row.username);
  } catch {
    return null;
  }
}

export async function saveGroupAdmins(rows: { chatId: number; username: string; telegramId: number }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_group_admins (
      chat_id bigint not null,
      username text not null,
      telegram_id bigint not null default 0,
      primary key (chat_id, username)
    )
  `;
  await sql`delete from bastion_group_admins`;
  for (const row of rows) {
    const username = row.username.replace(/^@/, "").trim().toLowerCase();
    if (!username || !Number.isFinite(row.chatId)) continue;
    await sql`
      insert into bastion_group_admins (chat_id, username, telegram_id)
      values (${row.chatId}, ${username}, ${row.telegramId || 0})
      on conflict (chat_id, username) do update set telegram_id = excluded.telegram_id
    `;
  }
}

export async function loadJailGroups(): Promise<number[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_jail_groups (
        chat_id bigint primary key,
        updated_at timestamptz not null default now()
      )
    `;
    const rows = await sql<{ chat_id: number | string }>`select chat_id from bastion_jail_groups`;
    return rows.map((row) => Number(row.chat_id)).filter((id) => Number.isFinite(id));
  } catch {
    return null;
  }
}

export async function saveJailGroups(ids: number[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_jail_groups (
      chat_id bigint primary key,
      updated_at timestamptz not null default now()
    )
  `;
  const clean = ids.filter((id) => Number.isFinite(id));
  if (clean.length === 0) {
    await sql`delete from bastion_jail_groups`;
    return;
  }
  await sql.query(`delete from bastion_jail_groups where not (chat_id = any($1::bigint[]))`, [clean]);
  for (const id of clean) {
    await sql`
      insert into bastion_jail_groups (chat_id, updated_at)
      values (${id}, now())
      on conflict (chat_id) do update set updated_at = now()
    `;
  }
}

export type StoredLockdown = { chatId: number; permissions: Record<string, boolean> };

export async function loadLockdowns(): Promise<StoredLockdown[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_lockdowns (
        chat_id bigint primary key,
        permissions text not null,
        updated_at timestamptz not null default now()
      )
    `;
    const rows = await sql<{ chat_id: number | string; permissions: string }>`
      select chat_id, permissions from bastion_lockdowns
    `;
    const out: StoredLockdown[] = [];
    for (const row of rows) {
      const chatId = Number(row.chat_id);
      if (!Number.isFinite(chatId)) continue;
      try {
        const parsed = JSON.parse(row.permissions) as unknown;
        if (!parsed || typeof parsed !== "object") continue;
        const permissions: Record<string, boolean> = {};
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof value === "boolean") permissions[key] = value;
        }
        out.push({ chatId, permissions });
      } catch {
        /* skip a bad row */
      }
    }
    return out;
  } catch {
    return null;
  }
}

export async function loadJoinBurst(): Promise<{ chatId: number; at: number[]; userIds: number[] }[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_join_burst (
        chat_id bigint primary key,
        times text not null,
        updated_at timestamptz not null default now()
      )
    `;
    const since = Date.now() - 15_000;
    const rows = await sql<{ chat_id: number | string; times: string }>`
      select chat_id, times from bastion_join_burst where updated_at > now() - interval '20 seconds'
    `;
    return rows
      .map((row) => {
        const chatId = Number(row.chat_id);
        let at: number[] = [];
        let userIds: number[] = [];
        try {
          const parsed = JSON.parse(row.times) as unknown;
          if (Array.isArray(parsed)) at = parsed.map(Number).filter((t) => Number.isFinite(t) && t >= since);
          else if (parsed && typeof parsed === "object") {
            const body = parsed as { at?: unknown; userIds?: unknown };
            at = Array.isArray(body.at) ? body.at.map(Number).filter((t) => Number.isFinite(t) && t >= since) : [];
            userIds = Array.isArray(body.userIds) ? body.userIds.map(Number).filter((id) => Number.isFinite(id)) : [];
          }
        } catch {
          at = [];
        }
        return { chatId, at, userIds };
      })
      .filter((row) => Number.isFinite(row.chatId) && row.at.length);
  } catch {
    return null;
  }
}

export async function saveJoinBurst(rows: { chatId: number; at: number[]; userIds?: number[] }[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_join_burst (
      chat_id bigint primary key,
      times text not null,
      updated_at timestamptz not null default now()
    )
  `;
  const clean = rows.filter((row) => Number.isFinite(row.chatId) && row.at.length);
  if (clean.length === 0) {
    await sql`delete from bastion_join_burst`;
    return;
  }
  await sql.query(`delete from bastion_join_burst where not (chat_id = any($1::bigint[]))`, [clean.map((row) => row.chatId)]);
  for (const row of clean) {
    await sql`
      insert into bastion_join_burst (chat_id, times, updated_at)
      values (${row.chatId}, ${JSON.stringify({ at: row.at, userIds: row.userIds || [] })}, now())
      on conflict (chat_id) do update set times = excluded.times, updated_at = now()
    `;
  }
}
export async function saveLockdowns(rows: StoredLockdown[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_lockdowns (
      chat_id bigint primary key,
      permissions text not null,
      updated_at timestamptz not null default now()
    )
  `;
  const clean = rows.filter((row) => Number.isFinite(row.chatId));
  if (clean.length === 0) {
    await sql`delete from bastion_lockdowns`;
    return;
  }
  await sql.query(`delete from bastion_lockdowns where not (chat_id = any($1::bigint[]))`, [clean.map((row) => row.chatId)]);
  for (const row of clean) {
    const permissions = JSON.stringify(row.permissions);
    await sql`
      insert into bastion_lockdowns (chat_id, permissions, updated_at)
      values (${row.chatId}, ${permissions}, now())
      on conflict (chat_id) do update set permissions = excluded.permissions, updated_at = now()
    `;
  }
}

export type EphemeralDelete = { chatId: number; messageId: number; deleteAt: number };

export async function saveEphemeral(items: EphemeralDelete[]) {
  if (!hasNeon() || items.length === 0) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_ephemeral (
      chat_id bigint not null,
      message_id bigint not null,
      delete_at bigint not null,
      primary key (chat_id, message_id)
    )
  `;
  for (const item of items) {
    await sql`
      insert into bastion_ephemeral (chat_id, message_id, delete_at)
      values (${item.chatId}, ${item.messageId}, ${item.deleteAt})
      on conflict (chat_id, message_id) do update set delete_at = excluded.delete_at
    `;
  }
}

export async function loadDueEphemeral(now: number): Promise<EphemeralDelete[]> {
  if (!hasNeon()) return [];
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_ephemeral (
        chat_id bigint not null,
        message_id bigint not null,
        delete_at bigint not null,
        primary key (chat_id, message_id)
      )
    `;
    const rows = await sql<{ chat_id: number | string; message_id: number | string; delete_at: number | string }>`
      select chat_id, message_id, delete_at from bastion_ephemeral where delete_at <= ${now}
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        messageId: Number(row.message_id),
        deleteAt: Number(row.delete_at),
      }))
      .filter((row) => Number.isFinite(row.chatId) && Number.isFinite(row.messageId));
  } catch {
    return [];
  }
}

export async function removeEphemeral(chatId: number, messageId: number) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`delete from bastion_ephemeral where chat_id = ${chatId} and message_id = ${messageId}`;
}

export type StoredWelcome = { chatId: number; text: string; photoId: string | null; enabled?: boolean };

export async function loadWelcomes(): Promise<StoredWelcome[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_welcomes (
        chat_id bigint primary key,
        body text not null default '',
        photo_id text,
        enabled boolean not null default true,
        updated_at timestamptz not null default now()
      )
    `;
    await sql`alter table bastion_welcomes add column if not exists enabled boolean not null default true`;
    const rows = await sql<{ chat_id: number | string; body: string; photo_id: string | null; enabled: boolean | null }>`
      select chat_id, body, photo_id, enabled from bastion_welcomes
    `;
    return rows
      .map((row) => ({
        chatId: Number(row.chat_id),
        text: row.body || "",
        photoId: row.photo_id || null,
        enabled: row.enabled !== false,
      }))
      .filter((row) => Number.isFinite(row.chatId));
  } catch {
    return null;
  }
}

export async function loadWelcomePostMap(): Promise<Map<number, number[]> | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    await sql`
      create table if not exists bastion_welcome_posts (
        chat_id bigint primary key,
        message_ids text not null default '[]',
        updated_at timestamptz not null default now()
      )
    `;
    const rows = await sql<{ chat_id: number | string; message_ids: string | null }>`
      select chat_id, message_ids from bastion_welcome_posts
    `;
    const map = new Map<number, number[]>();
    for (const row of rows) {
      const chatId = Number(row.chat_id);
      const ids = parseWelcomePosts(row.message_ids ? `{"x":${row.message_ids}}` : null)?.x ?? [];
      if (Number.isFinite(chatId) && ids.length) map.set(chatId, ids);
    }
    return map;
  } catch {
    return null;
  }
}

export async function saveWelcomePostIds(chatId: number, ids: number[]) {
  if (!hasNeon() || !Number.isFinite(chatId)) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_welcome_posts (
      chat_id bigint primary key,
      message_ids text not null default '[]',
      updated_at timestamptz not null default now()
    )
  `;
  const clean = [...new Set(ids.map(Number).filter((id) => Number.isFinite(id) && id > 0))];
  await sql`
    insert into bastion_welcome_posts (chat_id, message_ids, updated_at)
    values (${chatId}, ${JSON.stringify(clean)}, now())
    on conflict (chat_id) do update set
      message_ids = excluded.message_ids,
      updated_at = now()
  `;
}

export async function saveWelcomes(welcomes: StoredWelcome[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  await sql`
    create table if not exists bastion_welcomes (
      chat_id bigint primary key,
      body text not null default '',
      photo_id text,
      enabled boolean not null default true,
      updated_at timestamptz not null default now()
    )
  `;
  await sql`alter table bastion_welcomes add column if not exists enabled boolean not null default true`;
  for (const welcome of welcomes) {
    if (!Number.isFinite(welcome.chatId)) continue;
    const enabled = welcome.enabled !== false;
    await sql`
      insert into bastion_welcomes (chat_id, body, photo_id, enabled, updated_at)
      values (${welcome.chatId}, ${welcome.text}, ${welcome.photoId}, ${enabled}, now())
      on conflict (chat_id) do update set
        body = excluded.body,
        photo_id = excluded.photo_id,
        enabled = excluded.enabled,
        updated_at = now()
    `;
  }
}

export type StoredInvite = {
  id: string;
  chatId: number;
  title: string;
  link: string;
  approval: boolean;
  ttlLabel: string;
  expireAt: number | null;
  createdBy: string;
  revoked: boolean;
};

export async function loadInvites(): Promise<StoredInvite[] | null> {
  if (!hasNeon()) return null;
  try {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      chat_id: number | string;
      title: string;
      link: string;
      approval: boolean;
      ttl_label: string;
      expire_at: number | string | null;
      created_by: string;
      revoked: boolean;
    }>`select id, chat_id, title, link, approval, ttl_label, expire_at, created_by, revoked from bastion_invites`;
    return rows.map((row) => ({
      id: row.id,
      chatId: Number(row.chat_id),
      title: row.title || "",
      link: row.link,
      approval: Boolean(row.approval),
      ttlLabel: row.ttl_label || "",
      expireAt: row.expire_at == null ? null : Number(row.expire_at),
      createdBy: row.created_by || "",
      revoked: Boolean(row.revoked),
    }));
  } catch {
    return null;
  }
}

export async function saveInvites(invites: StoredInvite[]) {
  if (!hasNeon()) return;
  const sql = await getSql();
  for (const inv of invites) {
    await sql`
      insert into bastion_invites (id, chat_id, title, link, approval, ttl_label, expire_at, created_by, revoked)
      values (${inv.id}, ${inv.chatId}, ${inv.title}, ${inv.link}, ${inv.approval}, ${inv.ttlLabel}, ${inv.expireAt}, ${inv.createdBy}, ${inv.revoked})
      on conflict (id) do update set
        revoked = excluded.revoked,
        title = excluded.title
    `;
  }
}

export function publicWebhookUrl() {
  const explicit = process.env.TELEGRAM_WEBHOOK_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const host = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "").trim();
  if (!host) return null;
  const origin = host.startsWith("http") ? host : `https://${host}`;
  return `${origin.replace(/\/$/, "")}/api/telegram/webhook`;
}

export function isPublishedApp() {
  return Boolean(process.env.GROK_PROJECT_ID || process.env.VERCEL);
}
