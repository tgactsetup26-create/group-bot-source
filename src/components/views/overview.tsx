import { ArrowRight, Shield, ShieldCheck, Siren, Users } from "lucide-react";
import { MemberAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { isPrivileged } from "@/lib/bot/engine";
import { BOT_ID } from "@/lib/bot/seed";
import { useBotStore } from "@/lib/bot/store";
import type { ViewId } from "@/lib/bot/types";
import { formatRelative } from "@/lib/utils";

export function OverviewView({ onOpen }: { onOpen: (view: ViewId) => void }) {
  const members = useBotStore((s) => s.members);
  const logs = useBotStore((s) => s.logs);
  const settings = useBotStore((s) => s.settings);
  const messages = useBotStore((s) => s.messages);
  const setActingAs = useBotStore((s) => s.setActingAs);
  const telegram = useBotStore((s) => s.telegram);

  const humans = members.filter((m) => m.role !== "bot");
  const ops = humans.filter((m) => isPrivileged(m.role));
  const muted = humans.filter((m) => m.status === "muted").length;
  const banned = humans.filter((m) => m.status === "banned").length;
  const warns = humans.reduce((n, m) => n + m.warns, 0);
  const today = Date.now() - 24 * 60 * 60 * 1000;
  const commandsToday = logs.filter((l) => l.ts >= today).length;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-8 sm:px-8 sm:py-12">
      <header className="flex flex-col gap-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted">Telegram group command</p>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <h1 className="font-sans text-4xl font-medium tracking-tight text-fg sm:text-5xl">
              Bastion holds the gate.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-muted">
              {telegram.connected
                ? `Live as @${telegram.botUsername}. The published app keeps answering 24/7. You name operators on Authorised — they do not need to be Telegram admins.`
                : `${settings.groupName} is moderated by authorised people. Connect a BotFather token in Settings to go live, or try the demo chat.`}
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            <Button size="lg" onClick={() => onOpen("chat")} className="w-full sm:w-auto">
              Open group chat
              <ArrowRight />
            </Button>
            {!telegram.connected && (
              <Button size="lg" variant="secondary" onClick={() => onOpen("settings")} className="w-full sm:w-auto">
                Connect bot
              </Button>
            )}
          </div>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border shadow-[var(--shadow-border)] sm:grid-cols-4">
        {[
          { label: "Members", value: humans.length, icon: Users },
          { label: "Authorised", value: ops.length, icon: ShieldCheck },
          { label: "Warns on record", value: warns, icon: Siren },
          { label: "Actions today", value: commandsToday, icon: Shield },
        ].map((s) => (
          <div key={s.label} className="bg-surface px-4 py-5">
            <s.icon className="size-4 text-muted" />
            <p className="mt-4 font-mono text-3xl tabular-nums tracking-tight text-fg">{s.value}</p>
            <p className="mt-1 text-xs text-muted">{s.label}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] sm:p-6">
          <h2 className="text-sm font-medium text-fg">Try the authorisation model</h2>
          <ol className="mt-4 space-y-4">
            <li className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-elevated font-mono text-xs text-muted">
                1
              </span>
              <p className="text-sm leading-relaxed text-muted">
                Open chat, switch to{" "}
                <button
                  type="button"
                  className="text-fg underline decoration-border underline-offset-4"
                  onClick={() => {
                    setActingAs("kenji");
                    onOpen("chat");
                  }}
                >
                  Kenji (member)
                </button>{" "}
                and send <code className="font-mono text-accent">/ban @rex</code>. Bastion refuses.
              </p>
            </li>
            <li className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-elevated font-mono text-xs text-muted">
                2
              </span>
              <p className="text-sm leading-relaxed text-muted">
                Switch to{" "}
                <button
                  type="button"
                  className="text-fg underline decoration-border underline-offset-4"
                  onClick={() => {
                    setActingAs("maya");
                    onOpen("chat");
                  }}
                >
                  Maya (authorised)
                </button>{" "}
                and send the same command. The bot bans on her behalf.
              </p>
            </li>
            <li className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-elevated font-mono text-xs text-muted">
                3
              </span>
              <p className="text-sm leading-relaxed text-muted">
                Rex is one warn from a ban. Use Raid to trip flood protection, or warn him from a message.
              </p>
            </li>
          </ol>
          <Separator className="my-5" />
          <p className="text-xs leading-relaxed text-subtle">
            Muted {muted} · banned {banned} · {messages.filter((m) => !m.deleted).length} messages in the live
            transcript. Settings persist in this browser.
          </p>
        </div>

        <div className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-fg">Authorised operators</h2>
            <button
              type="button"
              onClick={() => onOpen("authorised")}
              className="text-xs text-muted hover:text-fg"
            >
              Manage
            </button>
          </div>
          <ul className="mt-4 space-y-3">
            {ops.map((m) => (
              <li key={m.id} className="flex items-center gap-3">
                <MemberAvatar member={m} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-fg">{m.displayName}</p>
                  <p className="truncate font-mono text-xs text-muted">@{m.username}</p>
                </div>
                <span className="text-xs capitalize text-subtle">{m.role}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-medium text-fg">Recent actions</h2>
          <button type="button" onClick={() => onOpen("logs")} className="text-xs text-muted hover:text-fg">
            Full log
          </button>
        </div>
        <ul className="divide-y divide-border rounded-xl bg-surface shadow-[var(--shadow-border)]">
          {logs.slice(0, 6).map((l) => {
            const actor = members.find((m) => m.id === l.actorId);
            return (
              <li key={l.id} className="flex items-start gap-3 px-4 py-3">
                {actor ? <MemberAvatar member={actor} size="sm" /> : <div className="size-8" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg">{l.detail}</p>
                  <p className="mt-0.5 text-xs text-subtle">
                    <span className="font-mono uppercase">{l.action}</span>
                    {l.actorId !== BOT_ID && actor ? ` · ${actor.displayName}` : " · Bastion"} ·{" "}
                    {formatRelative(l.ts)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
