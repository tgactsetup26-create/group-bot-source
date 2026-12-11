import { useMemo, useState } from "react";
import { Ban, ShieldPlus, VolumeX } from "lucide-react";
import { MemberAvatar } from "@/components/avatar";
import { RoleBadge, StatusBadge } from "@/components/role-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isPrivileged } from "@/lib/bot/engine";
import { useBotStore } from "@/lib/bot/store";
import { formatDuration, formatRelative } from "@/lib/utils";
import type { TelegramLive } from "@/lib/telegram/use-live";
import type { Member } from "@/lib/bot/types";

export function MembersView({ live }: { live: TelegramLive }) {
  const members = useBotStore((s) => s.members);
  const actingAsId = useBotStore((s) => s.actingAsId);
  const moderate = useBotStore((s) => s.moderate);
  const verify = useBotStore((s) => s.verify);
  const settings = useBotStore((s) => s.settings);
  const liveOn = useBotStore((s) => s.telegram.connected);
  const [q, setQ] = useState("");

  const actor = members.find((m) => m.id === actingAsId);
  const canMod = liveOn || (actor ? isPrivileged(actor.role) : false);
  const isOwner = liveOn || actor?.role === "owner";

  function act(action: "warn" | "mute" | "kick" | "ban" | "unmute" | "unban", m: Member, extra?: string) {
    if (liveOn && m.telegramId) void live.liveModerate(action, m);
    else moderate(action === "kick" ? "kick" : action, m.id, extra);
  }

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return members
      .filter((m) => m.role !== "bot")
      .filter(
        (m) =>
          !needle ||
          m.displayName.toLowerCase().includes(needle) ||
          m.username.toLowerCase().includes(needle),
      )
      .sort((a, b) => {
        const rank = (r: string) => (r === "owner" ? 0 : r === "authorised" ? 1 : 2);
        return rank(a.role) - rank(b.role) || a.displayName.localeCompare(b.displayName);
      });
  }, [members, q]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Members</h1>
          <p className="mt-1 text-sm text-muted">
            Acting as {actor?.displayName ?? "—"}. Moderation buttons honour that role.
          </p>
        </div>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search members"
          className="sm:max-w-xs"
        />
      </header>

      <ul className="divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
        {list.map((m) => (
          <li key={m.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <MemberAvatar member={m} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{m.displayName}</p>
                <p className="truncate font-mono text-xs text-muted">
                  @{m.username} · {m.warns}/{settings.warnLimit} warns · {formatRelative(m.lastActiveAt)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RoleBadge role={m.role} />
              <StatusBadge status={m.status} pending={m.pendingCaptcha} />
              {m.status === "muted" && m.mutedUntil && (
                <span className="text-xs text-subtle">{formatDuration(m.mutedUntil - Date.now())} left</span>
              )}
              {m.pendingCaptcha && canMod && (
                <Button size="sm" variant="secondary" onClick={() => verify(m.id)}>
                  Verify
                </Button>
              )}
              {canMod && m.id !== actingAsId && m.role !== "owner" && (
                <>
                  {m.status === "active" && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => act("warn", m)}>
                        Warn
                      </Button>
                      {!isPrivileged(m.role) && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => act("mute", m, "1h")} aria-label={`Mute ${m.displayName}`}>
                            <VolumeX />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => act("ban", m)} aria-label={`Ban ${m.displayName}`}>
                            <Ban />
                          </Button>
                        </>
                      )}
                    </>
                  )}
                  {m.status === "muted" && (
                    <Button size="sm" variant="secondary" onClick={() => act("unmute", m)}>
                      Unmute
                    </Button>
                  )}
                  {m.status === "banned" && (
                    <Button size="sm" variant="secondary" onClick={() => act("unban", m)}>
                      Unban
                    </Button>
                  )}
                  {isOwner && m.role === "member" && (
                    <Button size="sm" variant="outline" onClick={() => moderate("promote", m.id)}>
                      <ShieldPlus />
                      Authorise
                    </Button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
