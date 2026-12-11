import { LogLevel } from "telegram/extensions/Logger";
import { StringSession } from "telegram/sessions";
import { Api, TelegramClient } from "telegram";
import bigInt from "big-integer";

const API_ID = 2040;
const API_HASH = "b18441a1ff607e10a989891a5462e627";

type MtSlot = { token: string; client: TelegramClient };
const g = globalThis as unknown as { __bastionMt?: Promise<MtSlot>; __bastionMtLock?: Promise<void> };

async function withMemberLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = g.__bastionMtLock ?? Promise.resolve();
  let release!: () => void;
  g.__bastionMtLock = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function resetClient() {
  const current = g.__bastionMt;
  g.__bastionMt = undefined;
  if (!current) return;
  try {
    const slot = await current;
    await slot.client.disconnect();
  } catch {
    /* a dead connection is what we are replacing */
  }
}

async function clientFor(token: string) {
  if (!g.__bastionMt || (await g.__bastionMt).token !== token) {
    g.__bastionMt = (async () => {
      const client = new TelegramClient(new StringSession(""), API_ID, API_HASH, {
        connectionRetries: 2,
        useWSS: true,
        timeout: 15,
      });
      client.setLogLevel(LogLevel.NONE);
      await client.start({ botAuthToken: token });
      return { token, client };
    })();
  }
  return (await g.__bastionMt).client;
}

function userId(user: { id?: unknown }) {
  const raw = user.id == null ? "" : String(user.id);
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : 0;
}

export async function listDeletedMemberIds(token: string, chatId: number) {
  return withMemberLock(async () => {
    try {
      return await readDeleted(token, chatId);
    } catch (err) {
      const why = err instanceof Error ? err.message : "";
      if (/unsuccessful|timeout|connection|not connected/i.test(why)) await resetClient();
      throw err;
    }
  });
}

async function readDeleted(token: string, chatId: number) {
  const client = await clientFor(token);
  const channel = await client.getEntity(chatId);
  const deleted = new Set<number>();
  const seen = new Set<number>();
  let reported = 0;
  let offset = 0;
  for (let page = 0; page < 40; page += 1) {
    const res = await client.invoke(
      new Api.channels.GetParticipants({
        channel,
        filter: new Api.ChannelParticipantsSearch({ q: "" }),
        offset,
        limit: 200,
        hash: bigInt.zero,
      }),
    );
    if (!(res instanceof Api.channels.ChannelParticipants)) break;
    reported = res.count || reported;
    const users = res.users ?? [];
    if (users.length === 0) break;
    let added = 0;
    for (const user of users) {
      if (!(user instanceof Api.User)) continue;
      const id = userId(user);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      added += 1;
      if (user.deleted) deleted.add(id);
    }
    if (added === 0) break;
    offset += users.length;
    if (reported && offset >= reported) break;
  }
  return { ids: [...deleted], scanned: seen.size, reported };
}

export async function listGroupMemberIds(token: string, chatId: number) {
  return withMemberLock(async () => {
    try {
      return await readMembers(token, chatId);
    } catch (err) {
      const why = err instanceof Error ? err.message : "";
      if (/unsuccessful|timeout|connection|not connected/i.test(why)) await resetClient();
      throw err;
    }
  });
}

async function readMembers(token: string, chatId: number) {
  const client = await clientFor(token);
  const channel = await client.getEntity(chatId);
  const ids: number[] = [];
  const seen = new Set<number>();
  let reported = 0;
  let offset = 0;
  for (let page = 0; page < 40; page += 1) {
    const res = await client.invoke(
      new Api.channels.GetParticipants({
        channel,
        filter: new Api.ChannelParticipantsSearch({ q: "" }),
        offset,
        limit: 200,
        hash: bigInt.zero,
      }),
    );
    if (!(res instanceof Api.channels.ChannelParticipants)) break;
    reported = res.count || reported;
    const users = res.users ?? [];
    if (users.length === 0) break;
    let added = 0;
    for (const user of users) {
      if (!(user instanceof Api.User)) continue;
      const id = userId(user);
      if (!id || seen.has(id) || user.bot || user.deleted) continue;
      seen.add(id);
      ids.push(id);
      added += 1;
    }
    if (added === 0 && users.length === 0) break;
    offset += users.length;
    if (reported && offset >= reported) break;
  }
  return { ids, scanned: seen.size, reported };
}
