import { Shield, ShieldOff } from "lucide-react";
import { useState } from "react";
import { MemberAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isPrivileged } from "@/lib/bot/engine";
import { useBotStore } from "@/lib/bot/store";

export function AuthorisedView() {
  const members = useBotStore((s) => s.members);
  const operators = useBotStore((s) => s.operators);
  const telegram = useBotStore((s) => s.telegram);
  const actingAsId = useBotStore((s) => s.actingAsId);
  const moderate = useBotStore((s) => s.moderate);
  const addOperator = useBotStore((s) => s.addOperator);
  const actor = members.find((m) => m.id === actingAsId);
  const isOwner = actor?.role === "owner";
  const live = telegram.connected;
  const [newUser, setNewUser] = useState("");

  const ops = live
    ? operators.map((op) => {
        const member = members.find((m) => m.username.toLowerCase() === op.username);
        return {
          id: member?.id ?? `op-${op.username}`,
          username: op.username,
          displayName: member?.displayName ?? op.username,
          role: op.role,
          avatar: member?.avatar ?? "steel",
          member,
        };
      })
    : members.filter((m) => isPrivileged(m.role)).map((m) => ({
        id: m.id,
        username: m.username,
        displayName: m.displayName,
        role: m.role,
        avatar: m.avatar,
        member: m,
      }));

  const candidates = members.filter((m) => m.role === "member" && m.status !== "banned");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-8">
      <header>
        <h1 className="text-2xl font-medium tracking-tight">Authorised users</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
          You tell Bastion who may command it. Those people do not need to be Telegram group admins
          — only the bot does. They type /mute, /warn, /kick, /ban; Bastion executes.
        </p>
      </header>

      <section className="rounded-xl bg-surface p-1 shadow-[var(--shadow-border)]">
        <div className="px-4 py-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted">Allowlist</h2>
        </div>
        <ul className="divide-y divide-border">
          {ops.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted">
              Nobody can command yet. Add their Telegram username below. They must have a public
              @username.
            </li>
          )}
          {ops.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-3">
              {m.member ? <MemberAvatar member={m.member} /> : <div className="size-8 rounded-full bg-elevated" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm text-fg">{m.displayName}</p>
                <p className="font-mono text-xs text-muted">
                  @{m.username} · {m.role}
                </p>
              </div>
              {!live && isOwner && m.role === "authorised" && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (m.member) moderate("demote", m.member.id);
                  }}
                >
                  <ShieldOff />
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {live ? (
        <p className="rounded-xl bg-elevated px-4 py-3 text-sm text-muted">
          Only the owner @PredictTheRise can add or remove operators. DM the bot{" "}
          <span className="font-mono text-fg">/addadmin @user</span> or{" "}
          <span className="font-mono text-fg">/removeadmin @user</span>. Authorised users cannot do this.
        </p>
      ) : (
        <section>
          <h2 className="mb-3 text-sm font-medium text-fg">Add by Telegram username</h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addOperator(newUser);
              setNewUser("");
            }}
          >
            <Input
              value={newUser}
              onChange={(e) => setNewUser(e.target.value.replace(/^@/, ""))}
              placeholder="username"
              autoComplete="off"
            />
            <Button type="submit" variant="secondary">
              Authorise
            </Button>
          </form>
        </section>
      )}

      {!live && (
        <section>
          <h2 className="mb-3 text-sm font-medium text-fg">Promote a demo member</h2>
          {!isOwner && (
            <p className="rounded-lg bg-elevated px-4 py-3 text-sm text-muted">
              Switch to Alex (owner) to authorise someone. You are acting as {actor?.displayName}.
            </p>
          )}
          {isOwner && (
            <ul className="divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
              {candidates.length === 0 && (
                <li className="px-4 py-6 text-sm text-muted">No members available to promote.</li>
              )}
              {candidates.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <MemberAvatar member={m} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fg">{m.displayName}</p>
                    <p className="font-mono text-xs text-muted">@{m.username}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => moderate("promote", m.id)}>
                    <Shield />
                    Authorise
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
