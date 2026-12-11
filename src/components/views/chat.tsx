import { useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Check,
  ChevronDown,
  Megaphone,
  Pin,
  Send,
  Shield,
  UserPlus,
  VolumeX,
} from "lucide-react";
import { MemberAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { isPrivileged } from "@/lib/bot/engine";
import { BOT_ID } from "@/lib/bot/seed";
import { useBotStore } from "@/lib/bot/store";
import type { ChatMessage, Member } from "@/lib/bot/types";
import { cn, formatClock, formatDay } from "@/lib/utils";
import type { TelegramLive } from "@/lib/telegram/use-live";

function groupedDays(messages: ChatMessage[]) {
  const visible = messages.filter((m) => !m.deleted);
  const groups: { day: string; items: ChatMessage[] }[] = [];
  for (const m of visible) {
    const day = formatDay(m.ts);
    const last = groups[groups.length - 1];
    if (!last || last.day !== day) groups.push({ day, items: [m] });
    else last.items.push(m);
  }
  return groups;
}

function Bubble({
  message,
  sender,
  mine,
  showName,
  selected,
  onSelect,
}: {
  message: ChatMessage;
  sender: Member | undefined;
  mine: boolean;
  showName: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  if (message.kind === "service") {
    return (
      <p className="mx-auto max-w-prose px-6 py-1 text-center text-xs text-tg-service">
        {message.text}
      </p>
    );
  }

  const isBot = message.kind === "bot" || sender?.role === "bot";

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full gap-2 px-3 text-left",
        mine ? "flex-row-reverse" : "flex-row",
      )}
    >
      {!mine && (
        <div className="mt-1">
          {sender ? <MemberAvatar member={sender} size="sm" /> : <div className="size-8" />}
        </div>
      )}
      <div
        className={cn(
          "max-w-[78%] rounded-lg px-3 py-2 shadow-[var(--shadow-border)] transition-[box-shadow] duration-150",
          mine ? "rounded-br-xs bg-tg-out text-fg" : "rounded-bl-xs bg-tg-in text-fg",
          selected && "shadow-[var(--shadow-border-hover)] ring-1 ring-accent/40",
        )}
      >
        {showName && !mine && sender && (
          <p className={cn("mb-0.5 text-xs font-medium", isBot ? "text-ok" : "text-tg-meta")}>
            {sender.displayName}
            {isBot ? " · bot" : ""}
          </p>
        )}
        <p className="whitespace-pre-wrap text-sm leading-snug">{message.text}</p>
        <p className={cn("mt-1 text-right text-[0.625rem] tabular-nums", mine ? "text-fg/60" : "text-subtle")}>
          {formatClock(message.ts)}
        </p>
      </div>
    </button>
  );
}

export function ChatView({ live }: { live: TelegramLive }) {
  const members = useBotStore((s) => s.members);
  const messages = useBotStore((s) => s.messages);
  const actingAsId = useBotStore((s) => s.actingAsId);
  const settings = useBotStore((s) => s.settings);
  const setActingAs = useBotStore((s) => s.setActingAs);
  const send = useBotStore((s) => s.send);
  const join = useBotStore((s) => s.join);
  const spam = useBotStore((s) => s.spam);
  const moderate = useBotStore((s) => s.moderate);
  const telegram = useBotStore((s) => s.telegram);
  const liveOn = telegram.connected;

  const [draft, setDraft] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const actor = members.find((m) => m.id === actingAsId);
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const humans = members.filter((m) => m.role !== "bot");
  const pinned = messages.find((m) => m.pinned && !m.deleted);
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const privileged = actor ? isPrivileged(actor.role) : false;
  const online = members.filter((m) => m.status === "active" && m.role !== "bot").length;

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  function submit() {
    const text = draft.trim();
    if (!text) return;
    if (liveOn) void live.sendLive(text);
    else send(text);
    setDraft("");
  }

  const days = groupedDays(messages);

  return (
    <div className="flex h-full min-h-0 flex-col bg-tg-bg">
      <header className="flex shrink-0 items-center gap-3 border-b border-border/80 bg-surface px-3 py-2.5">
        <div className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-fg">
          <Shield className="size-4" strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-fg">
            {liveOn ? telegram.chatTitle || settings.groupName : settings.groupName}
          </p>
          <p className="truncate text-xs text-muted tabular-nums">
            {liveOn
              ? telegram.chatTitle
                ? `@${telegram.botUsername} · live`
                : `Waiting for a group message · @${telegram.botUsername}`
              : `${online} members · Bastion online`}
          </p>
        </div>
        {!liveOn && (
          <>
            <Button variant="ghost" size="sm" onClick={() => join()} className="hidden sm:inline-flex">
              <UserPlus />
              Join
            </Button>
            <Button variant="ghost" size="sm" onClick={() => spam()} className="hidden sm:inline-flex">
              <Megaphone />
              Raid
            </Button>
          </>
        )}
      </header>

      {pinned && (
        <div className="flex items-center gap-2 border-b border-border bg-elevated px-3 py-2 text-xs text-muted">
          <Pin className="size-3.5 text-accent" />
          <span className="truncate">{pinned.text}</span>
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto py-3">
        {days.map((g) => (
          <section key={g.day}>
            <p className="sticky top-1 z-10 mx-auto mb-3 w-fit rounded-full bg-elevated px-3 py-1 text-[0.6875rem] text-muted">
              {g.day}
            </p>
            <div className="space-y-1.5">
              {g.items.map((m, i) => {
                const prev = g.items[i - 1];
                const showName = !prev || prev.senderId !== m.senderId || prev.kind === "service";
                return (
                  <Bubble
                    key={m.id}
                    message={m}
                    sender={byId.get(m.senderId)}
                    mine={m.senderId === actingAsId && m.kind === "text"}
                    showName={showName}
                    selected={selectedId === m.senderId && m.kind === "text"}
                    onSelect={() => {
                      if (m.kind !== "text" || m.senderId === BOT_ID) return;
                      setSelectedId((id) => (id === m.senderId ? null : m.senderId));
                    }}
                  />
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {selected && selected.id !== actingAsId && privileged && selected.role !== "bot" && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border bg-surface px-3 py-2">
          <span className="mr-1 text-xs text-muted">On @{selected.username}</span>
          <Button size="sm" variant="warn" onClick={() => (liveOn && selected.telegramId ? live.liveModerate("warn", selected) : moderate("warn", selected.id, "from chat"))}>
            Warn
          </Button>
          <Button size="sm" variant="secondary" onClick={() => (liveOn && selected.telegramId ? live.liveModerate("mute", selected) : moderate("mute", selected.id, "1h"))}>
            <VolumeX /> 1h
          </Button>
          <Button size="sm" variant="danger" onClick={() => (liveOn && selected.telegramId ? live.liveModerate("ban", selected) : moderate("ban", selected.id, "from chat"))}>
            <Ban /> Ban
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setSelectedId(null)} aria-label="Clear selection">
            <ChevronDown />
          </Button>
        </div>
      )}

      <div className="shrink-0 border-t border-border bg-surface">
        {!liveOn && (
          <div className="flex gap-2 overflow-x-auto px-3 py-2">
            {humans.map((m) => {
              const active = m.id === actingAsId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActingAs(m.id)}
                  className={cn(
                    "flex h-11 shrink-0 items-center gap-2 rounded-full px-2.5 text-xs transition-[background-color,box-shadow] duration-150",
                    active ? "bg-accent text-accent-fg" : "bg-elevated text-muted shadow-[var(--shadow-border)]",
                  )}
                >
                  <MemberAvatar member={m} size="sm" />
                  <span className="pr-1 font-medium">{m.displayName.split(" ")[0]}</span>
                </button>
              );
            })}
          </div>
        )}

        {liveOn ? (
          <p className="px-4 py-2 text-xs text-muted">
            Live as @{telegram.botUsername}. People on Authorised command here — they do not need to be Telegram group admins.
            This box sends a message as the bot.
          </p>
        ) : actor ? (
          <p className="px-4 pb-1 text-xs text-muted">
            Issuing as <span className="text-fg">{actor.displayName}</span>
            {actor.role === "owner"
              ? " · owner — full command"
              : actor.role === "authorised"
                ? " · authorised — Bastion will act for you"
                : " · member — admin commands will be refused"}
          </p>
        ) : null}

        {!liveOn && privileged && (
          <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
            {["/help", "/rules", "/warn @rex", "/mute @rex 10m", "/ban @rex", "/admins"].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setDraft(c + (c.startsWith("/warn") || c.startsWith("/mute") || c.startsWith("/ban") ? " " : ""));
                  inputRef.current?.focus();
                }}
                className="h-8 shrink-0 rounded-full bg-elevated px-3 font-mono text-xs text-muted shadow-[var(--shadow-border)] transition-colors duration-150 hover:text-fg"
              >
                {c}
              </button>
            ))}
          </div>
        )}

        <form
          className="flex items-end gap-2 px-3 pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={liveOn ? "Message the live group as the bot" : privileged ? "Message or /command" : "Message the group"}
            className="h-11 min-w-0 flex-1 rounded-full bg-elevated px-4 text-sm text-fg shadow-[var(--shadow-border)] placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            autoComplete="off"
          />
          <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim()}>
            {draft.startsWith("/") ? <Check /> : <Send />}
          </Button>
        </form>
      </div>
    </div>
  );
}
