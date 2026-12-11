import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useBotStore } from "@/lib/bot/store";
import type { TelegramLive } from "@/lib/telegram/use-live";

export function SettingsView({ live }: { live: TelegramLive }) {
  const settings = useBotStore((s) => s.settings);
  const telegram = useBotStore((s) => s.telegram);
  const updateSettings = useBotStore((s) => s.updateSettings);
  const resetDemo = useBotStore((s) => s.resetDemo);
  const [token, setToken] = useState(telegram.token);
  const [username, setUsername] = useState(telegram.botUsername);
  const [busy, setBusy] = useState(false);

  async function onConnect() {
    setBusy(true);
    await live.connect(token, username);
    setBusy(false);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-8">
      <header>
        <h1 className="text-2xl font-medium tracking-tight">Settings</h1>
        <p className="mt-2 text-sm text-muted">Connect a real BotFather bot, or keep using the demo group.</p>
      </header>

      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
        <h2 className="text-sm font-medium text-fg">Bot picture</h2>
        <p className="text-sm text-muted">
          Long-press the square shield → Save image. Then send it to BotFather with /setuserpic.
        </p>
        <div className="flex flex-wrap items-start gap-4">
          <a href="/bastion-pfp.png" download="bastion-pfp.png" className="block">
            <img
              src="/bastion-pfp.png"
              alt="Bastion profile picture"
              width={192}
              height={192}
              className="size-48 rounded-2xl bg-elevated object-cover"
            />
          </a>
          <a href="/bastion-cover.jpg" download="bastion-cover.jpg" className="block">
            <img
              src="/bastion-cover.jpg"
              alt="Bastion cover"
              width={320}
              height={168}
              className="h-48 w-auto max-w-full rounded-2xl bg-elevated object-cover"
            />
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary">
            <a href="/bastion-pfp.png" download="bastion-pfp.png">
              Download square PFP
            </a>
          </Button>
          <Button asChild variant="ghost">
            <a href="/bastion-cover.jpg" download="bastion-cover.jpg">
              Download cover
            </a>
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-fg">Live Telegram</h2>
            <p className="mt-1 text-sm text-muted">
              Paste the token in this form — not in chat. It stays in this browser only.
            </p>
          </div>
          <span
            className={`mt-0.5 rounded-full px-2 py-0.5 text-xs font-medium ${
              telegram.connected ? "bg-ok/15 text-ok" : "bg-elevated text-muted"
            }`}
          >
            {telegram.connected ? "Live" : "Demo"}
          </span>
        </div>

        {telegram.alwaysOn ? (
          <p className="rounded-md bg-elevated px-3 py-2 text-sm text-fg">
            The live bot stays on 24/7. This public page cannot pause it, change the token, or run
            admin actions. Operators are managed in Telegram with /addadmin.
          </p>
        ) : null}

        {telegram.connected && (
          <p className="rounded-md bg-elevated px-3 py-2 text-sm text-fg">
            Signed in as @{telegram.botUsername || "bot"}
            {telegram.chatTitle ? ` · listening in ${telegram.chatTitle}` : " · waiting for a group message"}
          </p>
        )}

        {telegram.error && <p className="text-sm text-danger">{telegram.error}</p>}

        {!telegram.alwaysOn && (
          <>
        <label className="flex flex-col gap-2 text-sm">
          Bot username
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/^@/, ""))}
            placeholder="bastionbot"
            autoComplete="off"
          />
        </label>
        <label className="flex flex-col gap-2 text-sm">
          BotFather token
          <Input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value.trim())}
            placeholder="123456:ABC…"
            autoComplete="off"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {!telegram.connected ? (
            <Button onClick={() => void onConnect()} disabled={busy || telegram.connecting || !token}>
              {busy || telegram.connecting ? "Connecting…" : "Go live"}
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => live.disconnect()}>
              Pause live
            </Button>
          )}
          {telegram.token && (
            <Button variant="ghost" onClick={() => { setToken(""); live.forget(); }}>
              Forget token
            </Button>
          )}
        </div>
          </>
        )}

        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Paste the BotFather token once. The published app keeps Bastion answering 24/7 after that.</li>
          <li>Add the bot to your group and promote it to admin. Enable “Add new admins” so /promote works.</li>
          <li>Owner /addadmin @user puts people on the allowlist. They do not need to be group admins.</li>
          <li>/promote gives them real Telegram admin; /demote takes it away.</li>
          <li>Come back here when you want new commands. Upgrades go out with the next publish — the live bot does not stop in between.</li>
        </ol>
      </section>

      <section className="flex flex-col gap-4 rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
        <label className="flex flex-col gap-2 text-sm">
          Group name
          <Input
            value={settings.groupName}
            onChange={(e) => updateSettings({ groupName: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm">
          Username
          <Input
            value={settings.groupUsername}
            onChange={(e) => updateSettings({ groupUsername: e.target.value.replace(/^@/, "") })}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm">
          Description
          <Textarea
            value={settings.description}
            onChange={(e) => updateSettings({ description: e.target.value })}
          />
        </label>
      </section>

      <div>
        <Button variant="outline" onClick={() => resetDemo()}>
          Reset demo group
        </Button>
      </div>
    </div>
  );
}
