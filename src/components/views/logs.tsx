import { MemberAvatar } from "@/components/avatar";
import { BOT_ID } from "@/lib/bot/seed";
import { useBotStore } from "@/lib/bot/store";
import { formatClock, formatDay, formatRelative } from "@/lib/utils";

export function LogsView() {
  const logs = useBotStore((s) => s.logs);
  const members = useBotStore((s) => s.members);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <header>
        <h1 className="text-2xl font-medium tracking-tight">Audit log</h1>
        <p className="mt-2 text-sm text-muted">Every command, refusal, and automation Bastion executed.</p>
      </header>
      {logs.length === 0 ? (
        <p className="rounded-xl bg-surface px-4 py-10 text-center text-sm text-muted shadow-[var(--shadow-border)]">
          No actions yet.
        </p>
      ) : (
        <ol className="relative divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
          {logs.map((l) => {
            const actor = members.find((m) => m.id === l.actorId);
            return (
              <li key={l.id} className="flex gap-3 px-4 py-4">
                {actor ? <MemberAvatar member={actor} /> : <div className="size-9 rounded-full bg-elevated" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg">{l.detail}</p>
                  <p className="mt-1 font-mono text-xs text-subtle">
                    {l.action}
                    {actor && l.actorId !== BOT_ID ? ` · @${actor.username}` : " · bot"} · {formatDay(l.ts)}{" "}
                    {formatClock(l.ts)} · {formatRelative(l.ts)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
