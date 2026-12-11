import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useBotStore } from "@/lib/bot/store";

function Row({
  title,
  hint,
  control,
}: {
  title: string;
  hint: string;
  control: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="max-w-md">
        <p className="text-sm font-medium text-fg">{title}</p>
        <p className="mt-1 text-sm text-muted">{hint}</p>
      </div>
      {control}
    </div>
  );
}

export function AutomationsView() {
  const settings = useBotStore((s) => s.settings);
  const locks = useBotStore((s) => s.locks);
  const updateSettings = useBotStore((s) => s.updateSettings);
  const toggleLock = useBotStore((s) => s.toggleLock);
  const join = useBotStore((s) => s.join);
  const spam = useBotStore((s) => s.spam);
  const [word, setWord] = useState("");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Automations</h1>
          <p className="mt-2 text-sm text-muted">Bastion enforces these without a human in the loop.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => join()}>
            Simulate join
          </Button>
          <Button variant="secondary" size="sm" onClick={() => spam()}>
            Simulate raid
          </Button>
        </div>
      </header>

      <section className="divide-y divide-border rounded-xl bg-surface px-5 shadow-[var(--shadow-border)]">
        <Row
          title="Welcome new members"
          hint="Sends the welcome text when someone joins."
          control={
            <Switch
              checked={settings.welcomeEnabled}
              onCheckedChange={(v) => updateSettings({ welcomeEnabled: v })}
              aria-label="Welcome new members"
            />
          }
        />
        <Row
          title="Join check"
          hint="New members stay silent until an authorised user verifies them."
          control={
            <Switch
              checked={settings.captcha}
              onCheckedChange={(v) => updateSettings({ captcha: v })}
              aria-label="Join check"
            />
          }
        />
        <Row
          title="Anti-flood"
          hint={`${settings.floodLimit} messages in ${Math.round(settings.floodWindowMs / 1000)}s auto-mutes for 10 minutes.`}
          control={
            <Switch
              checked={settings.antiFlood}
              onCheckedChange={(v) => updateSettings({ antiFlood: v })}
              aria-label="Anti-flood"
            />
          }
        />
        <Row
          title="Strip member links"
          hint="Deletes http and t.me links from unauthorised members."
          control={
            <Switch
              checked={locks.links}
              onCheckedChange={() => toggleLock("links")}
              aria-label="Lock links"
            />
          }
        />
        <Row
          title="Lock media"
          hint="Placeholder lock — members cannot post media when on."
          control={
            <Switch
              checked={locks.media}
              onCheckedChange={() => toggleLock("media")}
              aria-label="Lock media"
            />
          }
        />
      </section>

      <section className="flex flex-col gap-3">
        <label className="text-sm font-medium" htmlFor="welcome">
          Welcome message
        </label>
        <Textarea
          id="welcome"
          value={settings.welcomeMessage}
          onChange={(e) => updateSettings({ welcomeMessage: e.target.value })}
        />
        <p className="text-xs text-subtle">Use {"{name}"} for the person who joined.</p>
      </section>

      <section className="flex flex-col gap-3">
        <label className="text-sm font-medium" htmlFor="rules">
          Rules
        </label>
        <Textarea
          id="rules"
          value={settings.rules}
          onChange={(e) => updateSettings({ rules: e.target.value })}
        />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Warn limit</p>
            <p className="text-sm text-muted">Auto-ban when a member reaches this count.</p>
          </div>
          <Input
            type="number"
            min={1}
            max={10}
            className="w-20"
            value={settings.warnLimit}
            onChange={(e) => updateSettings({ warnLimit: Math.max(1, Number(e.target.value) || 3) })}
          />
        </div>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Slow mode</p>
            <p className="text-sm text-muted">Seconds members must wait between messages. 0 is off.</p>
          </div>
          <Input
            type="number"
            min={0}
            max={300}
            className="w-20"
            value={settings.slowModeSeconds}
            onChange={(e) => updateSettings({ slowModeSeconds: Math.max(0, Number(e.target.value) || 0) })}
          />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <p className="text-sm font-medium">Word filters</p>
        <div className="flex flex-wrap gap-2">
          {settings.blacklist.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() =>
                updateSettings({ blacklist: settings.blacklist.filter((x) => x !== w) })
              }
              className="h-8 rounded-full bg-elevated px-3 font-mono text-xs text-muted shadow-[var(--shadow-border)] hover:text-danger"
            >
              {w} · remove
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = word.trim().toLowerCase();
            if (!v) return;
            if (!settings.blacklist.includes(v)) {
              updateSettings({ blacklist: [...settings.blacklist, v] });
            }
            setWord("");
          }}
        >
          <Input value={word} onChange={(e) => setWord(e.target.value)} placeholder="Add a filtered phrase" />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
      </section>
    </div>
  );
}
