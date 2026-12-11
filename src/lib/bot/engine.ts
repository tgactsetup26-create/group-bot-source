import { uid } from "@/lib/utils";
import { BOT_ID, JOIN_POOL } from "./seed";
import type {
  BotState,
  ChatMessage,
  EngineNotice,
  GroupSettings,
  LockKey,
  LogEntry,
  Member,
  Role,
} from "./types";

const URL_RE = /https?:\/\/[^\s]+|t\.me\/[^\s]+/i;

const MOD_COMMANDS = new Set([
  "ban",
  "unban",
  "kick",
  "mute",
  "unmute",
  "free",
  "jail",
  "jailon",
  "jailoff",
  "warn",
  "unwarn",
  "delwarn",
  "dwarn",
  "warns",
  "pin",
  "unpin",
  "purge",
  "setrules",
  "slowmode",
  "lock",
  "unlock",
  "filter",
  "filters",
  "promote",
  "pro",
  "demote",
  "dem",
  "del",
  "delete",
  "delban",
  "dban",
  "bl",
  "unbl",
  "gbl",
  "invite",
  "revoke",
  "links",
  "ld",
  "admins",
  "authorised",
  "authorized",
  "screenexempt",
  "screenunexempt",
]);

const OWNER_COMMANDS = new Set([
  "authorize",
  "authorise",
  "deauthorize",
  "deauthorise",
  "addadmin",
  "add_admin",
  "addgrpadmin",
  "addgrpadmim",
  "removegrpadmin",
  "removeadmin",
  "remove_admin",
  "deladmin",
  "setwelcome",
  "welcomeoff",
  "welcomeon",
  "tag",
  "leave",
  "ungbl",
  "blocklink",
  "unblocklink",
  "blocked",
  "zombies",
  "zombieson",
  "zombiesoff",
  "screenon",
  "screenoff",
  "screennow",
  "unscreen",
  "wipeall",
  "restore",
]);

export interface ApplyResult {
  state: BotState;
  notice?: EngineNotice;
}

function now() {
  return Date.now();
}

function memberById(members: Member[], id: string) {
  return members.find((m) => m.id === id);
}

export function findMember(members: Member[], token: string | undefined) {
  if (!token) return undefined;
  const key = token.replace(/^@/, "").toLowerCase();
  const asId = /^\d{5,15}$/.test(key) ? Number(key) : undefined;
  return members.find(
    (m) =>
      m.role !== "bot" &&
      (m.username.toLowerCase() === key ||
        m.displayName.toLowerCase() === key ||
        m.id.toLowerCase() === key ||
        (asId !== undefined && (m.telegramId === asId || m.id === `tg_${asId}`))),
  );
}

export function isPrivileged(role: Role) {
  return role === "owner" || role === "authorised";
}

/** Owner can moderate anyone. Authorised operators cannot warn/mute/ban each other or the owner. */
export function canActOn(actor: Role, target: Role) {
  if (target === "bot") return false;
  if (!isPrivileged(target)) return true;
  return actor === "owner";
}

export function canRun(role: Role, cmd: string) {
  if (OWNER_COMMANDS.has(cmd)) return role === "owner";
  if (MOD_COMMANDS.has(cmd)) return isPrivileged(role);
  return true;
}

export function isOwnerOnlyCommand(cmd: string) {
  return OWNER_COMMANDS.has(cmd);
}

function botMsg(text: string, kind: ChatMessage["kind"] = "bot"): ChatMessage {
  return { id: uid("msg"), senderId: BOT_ID, text, ts: now(), kind };
}

function userMsg(actor: Member, text: string): ChatMessage {
  return { id: uid("msg"), senderId: actor.id, text, ts: now(), kind: "text" };
}

function log(
  actorId: string,
  action: string,
  detail: string,
  targetId?: string,
): LogEntry {
  return { id: uid("log"), ts: now(), actorId, action, targetId, detail };
}

function handle(members: Member[], id: string, patch: Partial<Member>) {
  return members.map((m) => (m.id === id ? { ...m, ...patch, lastActiveAt: now() } : m));
}

export function parseDuration(token: string | undefined): { ms: number; label: string } | null {
  if (!token) return { ms: 60 * 60 * 1000, label: "1h" };
  const t = token.toLowerCase().replace(/[_\-]/g, " ").trim();
  if (/^(forever|perm(anent)?|indef(inite)?)$/.test(t)) {
    return { ms: 10 * 365 * 24 * 3600 * 1000, label: "forever" };
  }
  const m = t.match(/^(\d+)\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2] || "m";
  if (unit.startsWith("s") && !unit.startsWith("m")) {
    return { ms: n * 1000, label: `${n}s` };
  }
  if (unit.startsWith("m")) {
    return { ms: n * 60_000, label: `${n}m` };
  }
  if (unit.startsWith("h")) {
    return { ms: n * 3_600_000, label: `${n}h` };
  }
  return { ms: n * 86_400_000, label: `${n}d` };
}

/** Pull a duration from /mute args. If the first arg is @user, the time is after it. */
export function durationFromArgs(args: string[], userTokenUsed: boolean) {
  const rest = userTokenUsed ? args.slice(1) : args;
  if (rest.length === 0) return { dur: parseDuration("1h")!, consumed: 0 };
  const two = rest.length >= 2 ? parseDuration(`${rest[0]} ${rest[1]}`) : null;
  if (two) return { dur: two, consumed: 2 };
  const one = parseDuration(rest[0]!);
  if (one) return { dur: one, consumed: 1 };
  return { dur: parseDuration("1h")!, consumed: 0 };
}

function reasonFrom(args: string[], skip = 0) {
  const rest = args.slice(skip).join(" ").trim();
  return rest.length ? rest : "no reason given";
}

function at(m: Member) {
  return `@${m.username}`;
}

function refuse(state: BotState, actor: Member, text: string): ApplyResult {
  return {
    state: {
      ...state,
      messages: [...state.messages, { ...userMsg(actor, text), deleted: true }, botMsg("You are not authorised to run that command.")],
      logs: [
        log(actor.id, "denied", `${at(actor)} tried a command they cannot run`),
        ...state.logs,
      ].slice(0, 250),
    },
    notice: { tone: "warn", text: "Command refused — you are not authorised." },
  };
}

export function helpText(role: Role) {
  const common = [
    "/help — this list",
    "/rules — group rules",
    "/id — your id and role",
    "/info @user — profile",
    "/report — reply to a post to flag it (or reply with @admin). Mods are tagged and DMed",
  ];
  const mod = [
    "/admins — who can act in all groups, and who is limited to specific groups",
    "/warn @user [reason]",
    "/unwarn @user",
    "/delwarn — reply to a post: delete it and warn them",
    "/mute @user 10m|1h|1d [reason] — reply /mute 30m also works",
    "/unmute @user",
    "/free — reply to a member so they can post stickers, GIFs, photos, and other media",
    "/jail — reply to a member to take that media away. They can still type",
    "/jailon — in that group, every new member joins jailed. /jailoff turns it off",
    "/kick @user [reason]",
    "/ban @user or /ban (user id)",
    "/unban @user",
    "/bl (user id) — blacklist them in this group. /unbl removes it",
    "/pin  /unpin  /purge [n]",
    "/del — reply to a post to delete it",
    "/delban — reply to a post to delete it and ban them",
    "/promote  /pro — become a real Telegram admin until /demote",
    "/demote  /dem — drop Telegram admin, stay on the allowlist",
    "/ld — lock that group. Members cannot post. New joins wait for Accept or Deny. Only the owner can undo it",
    "/invite — DM only: group invite (direct or approval, expiry, and how many can join)",
    "/revoke — DM only: kill a Bastion invite",
    "/links — DM only: list active Bastion invites for a group",
    "/setrules",
    "/lock links — in that group only. /unlock links turns it off",
    "/filter add|remove [word]",
  ];
  const owner = [
    "/addadmin @user — authorise someone in every group (they do not need to be a Telegram admin)",
    "/addgrpadmin @user — owner only. Admin commands in that one group. In a private chat I ask which group. /removegrpadmin removes it",
    "/removeadmin @user — revoke every-group access",
    "/setwelcome — owner only, in a private chat. Pick the group, then the text, then the image",
    "/welcomeoff — pause the welcome. In a private chat I ask which group. /welcomeon turns it back on. Text and image stay",
    "/tag — owner only. Reply to a member: /tag baddy boo",
    "/leave — owner only, in a private chat. Pick a group and I leave it",
    "/gbl (user id) — authorised admin. Blacklist them in every group. /ungbl is owner only and unbans them in every group",
    "/blocklink https://t.me/name — owner only, in that group. That link is deleted every time. /unblocklink removes it. /blocked lists them",
    "/zombies — remove deleted accounts I have seen in this group. /zombieson repeats it about every 12 hours. /zombiesoff stops that",
    "/screenon — owner only, inside the group. Members who do not post for 7 days are removed. /screenoff stops it",
    "/screennow — owner only, inside the group. Starts the inactive-member removal immediately",
    "/screenexempt @user — owner or admin. That member is not removed for being quiet. /screenunexempt puts them back",
    "/wipeall — owner only, inside the group. Asks before deleting every message, including every topic",
    "/restore — owner only. End a lockdown and put posting and automatic approvals back as they were",
    "Join requests are approved automatically. During /ld they wait in private with Accept and Deny",
  ];
  const lines = [...common];
  if (isPrivileged(role)) lines.push("", "Moderation", ...mod);
  if (role === "owner") lines.push("", "Owner", ...owner);
  return `Bastion commands\n${lines.join("\n")}`;
}

function applyCommand(
  state: BotState,
  actor: Member,
  raw: string,
): ApplyResult {
  const trimmed = raw.trim();
  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = (parts[0] ?? "").toLowerCase().replace(/@bastionbot$/, "");
  const args = parts.slice(1);

  if (!canRun(actor.role, cmd)) return refuse(state, actor, trimmed);

  const outbound: ChatMessage[] = [{ ...userMsg(actor, trimmed), deleted: true }];
  let members = state.members.map((m) =>
    m.id === actor.id ? { ...m, lastActiveAt: now() } : m,
  );
  let logs = state.logs;
  let messages = state.messages;
  let settings = state.settings;
  let locks = state.locks;
  let notice: EngineNotice | undefined;
  const pushLog = (action: string, detail: string, targetId?: string) => {
    logs = [log(actor.id, action, detail, targetId), ...logs].slice(0, 250);
  };
  const reply = (text: string, kind: ChatMessage["kind"] = "bot") => {
    outbound.push(botMsg(text, kind));
  };

  const target = findMember(members, args[0]);

  switch (cmd) {
    case "help":
    case "start":
      reply(helpText(actor.role));
      break;
    case "rules":
      reply(`${settings.groupName} rules\n${settings.rules}`);
      break;
    case "setrules": {
      const text = args.join(" ").trim();
      if (!text) {
        reply("Usage: /setrules <text>");
        break;
      }
      settings = { ...settings, rules: text };
      reply("Rules updated.");
      pushLog("setrules", `${at(actor)} updated the rules`);
      notice = { tone: "ok", text: "Rules updated." };
      break;
    }
    case "welcome":
      reply(settings.welcomeMessage.replaceAll("{name}", actor.displayName));
      break;
    case "setwelcome":
      reply("Send /setwelcome to me in a private chat. I’ll ask for the text, then the image.");
      notice = { tone: "info", text: "Use /setwelcome in a DM with Bastion." };
      break;
    case "id":
      reply(`${at(actor)}\nid: ${actor.id}\nrole: ${actor.role}\nstatus: ${actor.status}\nwarns: ${actor.warns}/${settings.warnLimit}`);
      break;
    case "info": {
      const m = target ?? actor;
      reply(
        `${m.displayName} ${at(m)}\nrole: ${m.role}\nstatus: ${m.status}\nwarns: ${m.warns}/${settings.warnLimit}\njoined: ${new Date(m.joinedAt).toLocaleDateString()}`,
      );
      break;
    }
    case "admins":
    case "authorised":
    case "authorized": {
      const ops = members.filter((m) => isPrivileged(m.role));
      reply(
        `Authorised operators\n${ops.map((m) => `· ${m.displayName} ${at(m)} (${m.role})`).join("\n")}`,
      );
      break;
    }
    case "report": {
      let victim = target;
      if (!victim) {
        const last = [...messages].reverse().find(
          (m) => !m.deleted && m.kind === "text" && m.senderId !== BOT_ID && m.senderId !== actor.id,
        );
        victim = last ? members.find((m) => m.id === last.senderId) : undefined;
      }
      if (!victim) {
        reply("Reply to a post with /report or @admin, or /report @user [reason].");
        break;
      }
      const why = reasonFrom(args, target ? 1 : 0);
      reply(`Report filed on ${at(victim)}${why !== "no reason given" ? ` · ${why}` : ""}. Authorised mods have been notified.`);
      pushLog("report", `${at(actor)} reported ${at(victim)}`, victim.id);
      notice = { tone: "info", text: `Reported ${at(victim)}.` };
      break;
    }
    case "warn": {
      if (!target) {
        reply("Usage: /warn @user [reason]");
        break;
      }
      if (!canActOn(actor.role, target.role) || target.id === BOT_ID) {
        reply(
          actor.role === "owner"
            ? "You cannot warn that user."
            : "Operators cannot warn each other. Only the owner can.",
        );
        break;
      }
      const reason = reasonFrom(args, 1);
      const warns = target.warns + 1;
      members = handle(members, target.id, { warns });
      if (warns >= settings.warnLimit) {
        members = handle(members, target.id, { status: "banned", warns });
        reply(
          `Warned ${at(target)} (${warns}/${settings.warnLimit}). Reason: ${reason}\nWarn limit reached — ${at(target)} is banned.`,
        );
        outbound.push(botMsg(`${at(target)} was banned by Bastion on behalf of ${at(actor)}.`, "service"));
        pushLog("ban", `Auto-banned ${at(target)} after ${warns} warns · ${reason}`, target.id);
        notice = { tone: "danger", text: `${at(target)} hit the warn limit and was banned.` };
      } else {
        const next = warns === settings.warnLimit - 1 ? " Next warn is an automatic ban." : "";
        reply(`Warned ${at(target)} (${warns}/${settings.warnLimit}). Reason: ${reason}.${next}`);
        pushLog("warn", `Warned ${at(target)} (${warns}/${settings.warnLimit}) · ${reason}`, target.id);
        notice = { tone: "warn", text: `Warned ${at(target)} (${warns}/${settings.warnLimit}).` };
      }
      break;
    }
    case "unwarn": {
      if (!target) {
        reply("Usage: /unwarn @user");
        break;
      }
      const warns = Math.max(0, target.warns - 1);
      members = handle(members, target.id, { warns });
      reply(`Removed a warn from ${at(target)} (${warns}/${settings.warnLimit}).`);
      pushLog("unwarn", `Removed a warn from ${at(target)}`, target.id);
      notice = { tone: "ok", text: `Unwarned ${at(target)}.` };
      break;
    }
    case "delwarn":
    case "dwarn": {
      if (!target) {
        reply("Reply to a post with /delwarn to delete it and warn the author.");
        break;
      }
      if (!canActOn(actor.role, target.role) || target.id === BOT_ID) {
        reply("Operators cannot warn each other. Only the owner can.");
        break;
      }
      const warns = target.warns + 1;
      members = handle(members, target.id, { warns });
      messages = messages.map((m) => (m.senderId === target.id && !m.deleted ? { ...m, deleted: true } : m));
      if (warns >= settings.warnLimit) {
        members = handle(members, target.id, { status: "banned", warns });
        reply(`Deleted the post and warned ${at(target)} (${warns}/${settings.warnLimit}). Warn limit reached — banned.`);
        notice = { tone: "danger", text: `${at(target)} hit the warn limit and was banned.` };
      } else {
        reply(`Deleted the post and warned ${at(target)} (${warns}/${settings.warnLimit}).`);
        notice = { tone: "warn", text: `Deleted a post and warned ${at(target)}.` };
      }
      pushLog("delwarn", `Deleted a post and warned ${at(target)} (${warns}/${settings.warnLimit})`, target.id);
      break;
    }
    case "warns": {
      const m = target ?? actor;
      reply(`${at(m)} has ${m.warns}/${settings.warnLimit} warns.`);
      break;
    }
    case "mute": {
      if (!target) {
        reply("Usage: /mute @user 10m|1h|1d [reason] — or reply with /mute 30m");
        break;
      }
      if (!canActOn(actor.role, target.role)) {
        reply("Operators cannot mute each other. Only the owner can.");
        break;
      }
      const named = Boolean(target && args[0]?.replace(/^@/, "").toLowerCase() === target.username);
      const picked = durationFromArgs(args, named);
      const dur = picked.dur;
      const reason = reasonFrom(args, (named ? 1 : 0) + picked.consumed);
      members = handle(members, target.id, {
        status: "muted",
        mutedUntil: now() + dur.ms,
      });
      reply(`Muted ${at(target)} for ${dur.label}. Reason: ${reason}`);
      outbound.push(botMsg(`${at(actor)} muted ${at(target)} for ${dur.label}.`, "service"));
      pushLog("mute", `Muted ${at(target)} for ${dur.label} · ${reason}`, target.id);
      notice = { tone: "warn", text: `Muted ${at(target)} for ${dur.label}.` };
      break;
    }
    case "unmute": {
      if (!target) {
        reply("Usage: /unmute @user");
        break;
      }
      members = handle(members, target.id, { status: "active", mutedUntil: null });
      reply(`Unmuted ${at(target)}.`);
      outbound.push(botMsg(`${at(target)} can speak again.`, "service"));
      pushLog("unmute", `Unmuted ${at(target)}`, target.id);
      notice = { tone: "ok", text: `Unmuted ${at(target)}.` };
      break;
    }
    case "kick": {
      if (!target) {
        reply("Usage: /kick @user [reason]");
        break;
      }
      if (!canActOn(actor.role, target.role)) {
        reply("Operators cannot kick each other. Only the owner can.");
        break;
      }
      const reason = reasonFrom(args, 1);
      members = handle(members, target.id, { status: "kicked", mutedUntil: null });
      reply(`Kicked ${at(target)}. Reason: ${reason}`);
      outbound.push(botMsg(`${at(target)} was removed by ${at(actor)}.`, "service"));
      pushLog("kick", `Kicked ${at(target)} · ${reason}`, target.id);
      notice = { tone: "warn", text: `Kicked ${at(target)}.` };
      break;
    }
    case "ban": {
      if (!target) {
        reply("Usage: /ban @user [reason]");
        break;
      }
      if (!canActOn(actor.role, target.role)) {
        reply("Operators cannot ban each other. Only the owner can.");
        break;
      }
      const reason = reasonFrom(args, 1);
      members = handle(members, target.id, { status: "banned", mutedUntil: null });
      reply(`Banned ${at(target)}. Reason: ${reason}`);
      outbound.push(botMsg(`${at(target)} was banned by Bastion on behalf of ${at(actor)}.`, "service"));
      pushLog("ban", `Banned ${at(target)} · ${reason}`, target.id);
      notice = { tone: "danger", text: `Banned ${at(target)}.` };
      break;
    }
    case "unban": {
      if (!target) {
        reply("Usage: /unban @user");
        break;
      }
      members = handle(members, target.id, { status: "active", mutedUntil: null });
      reply(`Unbanned ${at(target)}. They may rejoin.`);
      pushLog("unban", `Unbanned ${at(target)}`, target.id);
      notice = { tone: "ok", text: `Unbanned ${at(target)}.` };
      break;
    }
    case "invite":
      reply("Send /invite to me in a private chat. I create the group link as admin so it is not voided.");
      notice = { tone: "info", text: "Use /invite in a DM with Bastion." };
      break;
    case "revoke":
      reply("Send /revoke to me in a private chat to kill an invite.");
      notice = { tone: "info", text: "Use /revoke in a DM with Bastion." };
      break;
    case "pro":
    case "promote": {
      const person = target ?? actor;
      if (person.id !== actor.id && actor.role !== "owner") {
        reply("Use /promote with no argument to take Telegram admin yourself. Only the owner can /promote @someone.");
        break;
      }
      reply(
        `${at(person)} now has full Telegram admin in this group. Send /demote when finished — Bastion allowlist is unchanged.`,
      );
      outbound.push(botMsg(`${at(person)} was granted Telegram admin by Bastion.`, "service"));
      pushLog("tg-promote", `Granted Telegram admin to ${at(person)}`, person.id);
      notice = { tone: "ok", text: `Granted Telegram admin to ${at(person)}.` };
      break;
    }
    case "dem":
    case "demote": {
      const person = target ?? actor;
      if (person.id !== actor.id && actor.role !== "owner") {
        reply("Use /demote with no argument to drop your Telegram admin. Only the owner can /demote @someone.");
        break;
      }
      reply(`${at(person)} is a standard user in Telegram again. Bastion allowlist is unchanged.`);
      outbound.push(botMsg(`${at(person)} no longer has Telegram admin.`, "service"));
      pushLog("tg-demote", `Removed Telegram admin from ${at(person)}`, person.id);
      notice = { tone: "info", text: `Removed Telegram admin from ${at(person)}.` };
      break;
    }
    case "authorize":
    case "authorise":
    case "addadmin":
    case "add_admin": {
      const key = args[0]?.replace(/^@/, "").trim().toLowerCase();
      if (!target && key) {
        members = [
          ...members,
          {
            id: uid("op"),
            username: key,
            displayName: key,
            role: "authorised",
            status: "active",
            warns: 0,
            mutedUntil: null,
            joinedAt: now(),
            lastActiveAt: now(),
            avatar: "steel",
            pendingCaptcha: false,
          },
        ];
      }
      const person = target ?? findMember(members, key);
      if (!person) {
        reply("Usage: /addadmin @username");
        break;
      }
      if (person.role === "owner") {
        reply(`${at(person)} is already the owner.`);
        break;
      }
      members = handle(members, person.id, { role: "authorised" });
      reply(`${at(person)} is now authorised. They do not need to be a Telegram group admin — Bastion will act for them.`);
      outbound.push(botMsg(`${at(person)} was authorised by ${at(actor)}.`, "service"));
      pushLog("addadmin", `Authorised ${at(person)}`, person.id);
      notice = { tone: "ok", text: `${at(person)} is now authorised.` };
      break;
    }
    case "deauthorize":
    case "deauthorise":
    case "removeadmin":
    case "remove_admin":
    case "deladmin": {
      if (!target) {
        reply("Usage: /removeadmin @user");
        break;
      }
      if (target.role === "owner") {
        reply("The owner cannot be demoted.");
        break;
      }
      members = handle(members, target.id, { role: "member" });
      reply(`${at(target)} is no longer authorised.`);
      outbound.push(botMsg(`${at(target)} was demoted by ${at(actor)}.`, "service"));
      pushLog("removeadmin", `Demoted ${at(target)}`, target.id);
      notice = { tone: "info", text: `${at(target)} was demoted.` };
      break;
    }
    case "del":
    case "delete": {
      let removed = false;
      messages = messages.map((m, i, arr) => {
        if (removed || m.deleted || m.kind !== "text" || m.senderId === BOT_ID) return m;
        const later = arr.slice(i + 1).some((n) => !n.deleted && n.kind === "text" && n.senderId !== BOT_ID);
        if (later) return m;
        removed = true;
        return { ...m, deleted: true };
      });
      reply(removed ? "Deleted the post." : "Reply to a post with /del, or have a message to delete.");
      if (removed) pushLog("del", `${at(actor)} deleted a post`);
      notice = { tone: "ok", text: removed ? "Deleted the post." : "Nothing to delete." };
      break;
    }
    case "delban":
    case "dban": {
      let authorId: string | undefined;
      messages = messages.map((m, i, arr) => {
        if (authorId || m.deleted || m.kind !== "text" || m.senderId === BOT_ID) return m;
        const later = arr.slice(i + 1).some((n) => !n.deleted && n.kind === "text" && n.senderId !== BOT_ID);
        if (later) return m;
        authorId = m.senderId;
        return { ...m, deleted: true };
      });
      const victim = authorId ? members.find((m) => m.id === authorId) : undefined;
      if (!victim) {
        reply("Reply to a post with /delban to delete it and ban the author.");
        break;
      }
      if (isPrivileged(victim.role)) {
        reply("You cannot ban an authorised operator.");
        break;
      }
      members = handle(members, victim.id, { status: "banned", mutedUntil: null });
      reply(`Deleted the post and banned ${at(victim)}.`);
      outbound.push(botMsg(`${at(victim)} was banned by Bastion on behalf of ${at(actor)}.`, "service"));
      pushLog("delban", `Deleted a post and banned ${at(victim)}`, victim.id);
      notice = { tone: "danger", text: `Deleted the post and banned ${at(victim)}.` };
      break;
    }
    case "pin": {
      const last = [...messages].reverse().find((m) => !m.deleted && m.kind === "text");
      if (!last) {
        reply("Nothing to pin.");
        break;
      }
      messages = messages.map((m) => ({ ...m, pinned: m.id === last.id }));
      reply("Pinned a message.");
      pushLog("pin", `${at(actor)} pinned a message`);
      notice = { tone: "ok", text: "Message pinned." };
      break;
    }
    case "unpin":
      messages = messages.map((m) => ({ ...m, pinned: false }));
      reply("Unpinned.");
      pushLog("unpin", `${at(actor)} unpinned`);
      break;
    case "purge": {
      const n = Math.min(20, Math.max(1, Number(args[0]) || 5));
      let left = n;
      messages = messages.map((m, i, arr) => {
        const fromEnd = arr.length - 1 - i;
        if (fromEnd < n && m.kind !== "service" && left > 0) {
          left -= 1;
          return { ...m, deleted: true };
        }
        return m;
      });
      reply(`Purged ${n} messages.`);
      pushLog("purge", `${at(actor)} purged ${n} messages`);
      notice = { tone: "warn", text: `Purged ${n} messages.` };
      break;
    }
    case "slowmode": {
      const n = Math.max(0, Number(args[0]) || 0);
      settings = { ...settings, slowModeSeconds: n };
      reply(n === 0 ? "Slow mode off." : `Slow mode set to ${n}s.`);
      pushLog("slowmode", `Slow mode ${n}s`);
      notice = { tone: "ok", text: n === 0 ? "Slow mode off." : `Slow mode ${n}s.` };
      break;
    }
    case "lock":
    case "unlock": {
      const key = (args[0] ?? "links") as LockKey;
      if (key !== "links" && key !== "media" && key !== "forwards") {
        reply("Usage: /lock links|media|forwards");
        break;
      }
      locks = { ...locks, [key]: cmd === "lock" };
      reply(`${key} ${cmd === "lock" ? "locked" : "unlocked"} for members.`);
      pushLog(cmd, `${key} ${cmd}ed`);
      notice = { tone: "ok", text: `${key} ${cmd}ed.` };
      break;
    }
    case "filter": {
      const sub = (args[0] ?? "").toLowerCase();
      const word = args.slice(1).join(" ").trim().toLowerCase();
      if (sub === "add" && word) {
        if (!settings.blacklist.includes(word)) {
          settings = { ...settings, blacklist: [...settings.blacklist, word] };
        }
        reply(`Filter added: “${word}”.`);
        pushLog("filter", `Added filter “${word}”`);
      } else if ((sub === "remove" || sub === "del") && word) {
        settings = { ...settings, blacklist: settings.blacklist.filter((w) => w !== word) };
        reply(`Filter removed: “${word}”.`);
        pushLog("filter", `Removed filter “${word}”`);
      } else {
        reply(`Filters: ${settings.blacklist.length ? settings.blacklist.join(", ") : "(none)"}\nUsage: /filter add|remove <word>`);
      }
      break;
    }
    case "filters":
      reply(`Filters: ${settings.blacklist.length ? settings.blacklist.join(", ") : "(none)"}`);
      break;
    default:
      reply(`Unknown command /${cmd}. Try /help.`);
      break;
  }

  return {
    state: {
      ...state,
      members,
      settings,
      locks,
      messages: [...messages, ...outbound],
      logs,
    },
    notice,
  };
}

function checkAutomations(state: BotState, actor: Member, text: string): ApplyResult | null {
  if (actor.role === "bot") return null;
  const outbound: ChatMessage[] = [];
  let members = state.members;
  let logs = state.logs;
  const { settings, locks } = state;

  if (actor.status === "banned") {
    return {
      state,
      notice: { tone: "danger", text: "You are banned from this group." },
    };
  }
  if (actor.status === "kicked") {
    return {
      state,
      notice: { tone: "warn", text: "You were removed from this group." },
    };
  }
  if (actor.pendingCaptcha) {
    return {
      state: {
        ...state,
        messages: [
          ...state.messages,
          botMsg(`${at(actor)} must pass the join check before speaking.`, "service"),
        ],
      },
      notice: { tone: "warn", text: "Complete the join check first." },
    };
  }
  if (actor.status === "muted") {
    const until = actor.mutedUntil ?? 0;
    if (until > now()) {
      return {
        state,
        notice: { tone: "warn", text: "You are muted." },
      };
    }
    members = handle(members, actor.id, { status: "active", mutedUntil: null });
    state = { ...state, members };
  }

  if (!isPrivileged(actor.role) && settings.slowModeSeconds > 0) {
    const gap = now() - actor.lastActiveAt;
    if (gap < settings.slowModeSeconds * 1000) {
      return {
        state,
        notice: {
          tone: "info",
          text: `Slow mode: wait ${settings.slowModeSeconds}s between messages.`,
        },
      };
    }
  }

  if (!isPrivileged(actor.role) && settings.antiFlood) {
    const recent = state.messages.filter(
      (m) => m.senderId === actor.id && now() - m.ts < settings.floodWindowMs && !m.deleted,
    ).length;
    if (recent + 1 >= settings.floodLimit) {
      members = handle(members, actor.id, {
        status: "muted",
        mutedUntil: now() + 10 * 60_000,
      });
      outbound.push(userMsg(actor, text));
      outbound.push(
        botMsg(
          `Muted ${at(actor)} for 10m — flood protection (${settings.floodLimit} messages in ${Math.round(settings.floodWindowMs / 1000)}s).`,
          "service",
        ),
      );
      logs = [
        log(BOT_ID, "flood", `Auto-muted ${at(actor)} for flooding`, actor.id),
        ...logs,
      ];
      return {
        state: { ...state, members, messages: [...state.messages, ...outbound], logs },
        notice: { tone: "warn", text: `${at(actor)} was auto-muted for flooding.` },
      };
    }
  }

  if (!isPrivileged(actor.role) && (settings.antiLinks || locks.links) && URL_RE.test(text)) {
    outbound.push(botMsg(`Removed a message from ${at(actor)} — links are locked for members.`, "service"));
    logs = [log(BOT_ID, "autolink", `Removed a link from ${at(actor)}`, actor.id), ...logs];
    return {
      state: { ...state, messages: [...state.messages, ...outbound], logs },
      notice: { tone: "warn", text: "Link removed — members cannot post links." },
    };
  }

  if (!isPrivileged(actor.role)) {
    const hit = settings.blacklist.find((w) => w && text.toLowerCase().includes(w));
    if (hit) {
      const warns = actor.warns + 1;
      members = handle(members, actor.id, { warns });
      outbound.push(
        botMsg(
          `Removed a message from ${at(actor)} — filtered word “${hit}”. Warn ${warns}/${settings.warnLimit}.`,
          "service",
        ),
      );
      logs = [log(BOT_ID, "filter", `Filtered “${hit}” from ${at(actor)}`, actor.id), ...logs];
      if (warns >= settings.warnLimit) {
        members = handle(members, actor.id, { status: "banned", warns });
        outbound.push(botMsg(`${at(actor)} was banned after hitting the warn limit.`, "service"));
      }
      return {
        state: { ...state, members, messages: [...state.messages, ...outbound], logs },
        notice: { tone: "warn", text: `Filtered “${hit}”.` },
      };
    }
  }

  return null;
}

export function applyUserText(state: BotState, text: string): ApplyResult {
  const trimmed = text.trim();
  if (!trimmed) return { state };
  const actor = memberById(state.members, state.actingAsId);
  if (!actor) return { state };

  const blocked = checkAutomations(state, actor, trimmed);
  if (blocked) return blocked;

  if (trimmed.startsWith("/")) {
    return applyCommand(state, actor, trimmed);
  }

  const members = handle(state.members, actor.id, {});
  return {
    state: {
      ...state,
      members,
      messages: [...state.messages, userMsg(actor, trimmed)],
    },
  };
}

export function applyModeration(
  state: BotState,
  action: "warn" | "mute" | "kick" | "ban" | "unmute" | "unban" | "unwarn" | "promote" | "demote",
  targetId: string,
  extra?: string,
): ApplyResult {
  const actor = memberById(state.members, state.actingAsId);
  const target = memberById(state.members, targetId);
  if (!actor || !target) return { state };
  const dur = action === "mute" ? extra ?? "1h" : "";
  const reason = action === "mute" ? "from console" : extra ?? "from console";
  const cmd =
    action === "mute"
      ? `/mute @${target.username} ${dur} ${reason}`
      : `/${action} @${target.username} ${reason}`;
  return applyCommand(state, actor, cmd);
}

export function simulateJoin(state: BotState): ApplyResult {
  const used = new Set(state.members.map((m) => m.username));
  const kicked = state.members.find((m) => m.status === "kicked");
  let members = state.members;
  let joiner: Member;

  if (kicked) {
    joiner = {
      ...kicked,
      status: "active",
      pendingCaptcha: state.settings.captcha,
      joinedAt: now(),
      lastActiveAt: now(),
    };
    members = members.map((m) => (m.id === joiner.id ? joiner : m));
  } else {
    const pool = JOIN_POOL.filter((p) => !used.has(p.username));
    const pick = pool[state.nextJoinSerial % Math.max(1, pool.length)] ?? {
      username: `guest${state.nextJoinSerial}`,
      displayName: `Guest ${state.nextJoinSerial}`,
      avatar: "mist",
    };
    joiner = {
      id: uid("mem"),
      username: pick.username,
      displayName: pick.displayName,
      role: "member",
      status: "active",
      warns: 0,
      mutedUntil: null,
      joinedAt: now(),
      lastActiveAt: now(),
      avatar: pick.avatar,
      pendingCaptcha: state.settings.captcha,
    };
    members = [...members, joiner];
  }

  const messages = [...state.messages];
  messages.push(botMsg(`${joiner.displayName} joined the group.`, "service"));
  if (state.settings.welcomeEnabled) {
    const text = state.settings.welcomeMessage.replaceAll("{name}", joiner.displayName);
    if (state.settings.captcha && joiner.pendingCaptcha) {
      messages.push(
        botMsg(
          `${text}\n\nJoin check: tap Verify on ${at(joiner)} in Members, or they stay silent.`,
        ),
      );
    } else {
      messages.push(botMsg(text));
    }
  }

  return {
    state: {
      ...state,
      members,
      messages,
      nextJoinSerial: state.nextJoinSerial + 1,
      logs: [
        log(BOT_ID, "join", `${at(joiner)} joined`, joiner.id),
        ...state.logs,
      ].slice(0, 250),
    },
    notice: { tone: "info", text: `${joiner.displayName} joined.` },
  };
}

export function verifyCaptcha(state: BotState, memberId: string): ApplyResult {
  const m = memberById(state.members, memberId);
  if (!m) return { state };
  return {
    state: {
      ...state,
      members: handle(state.members, memberId, { pendingCaptcha: false }),
      messages: [...state.messages, botMsg(`${at(m)} passed the join check.`, "service")],
      logs: [log(BOT_ID, "captcha", `${at(m)} verified`, memberId), ...state.logs],
    },
    notice: { tone: "ok", text: `${at(m)} verified.` },
  };
}

export function simulateSpam(state: BotState): ApplyResult {
  const rex = state.members.find((m) => m.username === "rex" && m.status === "active");
  const actorId = rex?.id ?? state.members.find((m) => m.role === "member" && m.status === "active")?.id;
  if (!actorId) return { state, notice: { tone: "info", text: "No active member to spam." } };
  let next = { ...state, actingAsId: actorId };
  const lines = [
    "hey hey hey",
    "check this",
    "FREE CRYPTO GIVEAWAY",
    "join now join now",
    "last chance!!!!",
    "airdrop live",
  ];
  let notice: EngineNotice | undefined;
  for (const line of lines) {
    const r = applyUserText(next, line);
    next = r.state;
    if (r.notice) notice = r.notice;
  }
  return { state: { ...next, actingAsId: state.actingAsId }, notice };
}

export function patchSettings(state: BotState, patch: Partial<GroupSettings>): BotState {
  return {
    ...state,
    settings: { ...state.settings, ...patch },
  };
}

