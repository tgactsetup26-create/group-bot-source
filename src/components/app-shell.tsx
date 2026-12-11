import { useEffect, useState } from "react";
import {
  BookOpen,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import { AuthorisedView } from "@/components/views/authorised";
import { AutomationsView } from "@/components/views/automations";
import { ChatView } from "@/components/views/chat";
import { CommandsView } from "@/components/views/commands";
import { LogsView } from "@/components/views/logs";
import { MembersView } from "@/components/views/members";
import { OverviewView } from "@/components/views/overview";
import { SettingsView } from "@/components/views/settings";
import { useBotStore } from "@/lib/bot/store";
import type { ViewId } from "@/lib/bot/types";
import { cn } from "@/lib/utils";
import { useTelegramLive } from "@/lib/telegram/use-live";

const NAV: { id: ViewId; label: string; icon: typeof Shield }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "chat", label: "Group chat", icon: MessageSquare },
  { id: "members", label: "Members", icon: Users },
  { id: "authorised", label: "Authorised", icon: ShieldCheck },
  { id: "automations", label: "Automations", icon: SlidersHorizontal },
  { id: "logs", label: "Audit log", icon: ScrollText },
  { id: "commands", label: "Commands", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];

const MOBILE: ViewId[] = ["overview", "chat", "members", "logs"];

export function AppShell({ view, onView }: { view: ViewId; onView: (v: ViewId) => void }) {
  const lastNotice = useBotStore((s) => s.lastNotice);
  const clearNotice = useBotStore((s) => s.clearNotice);
  const actingAsId = useBotStore((s) => s.actingAsId);
  const members = useBotStore((s) => s.members);
  const telegram = useBotStore((s) => s.telegram);
  const live = useTelegramLive();
  const [more, setMore] = useState(false);
  const actor = members.find((m) => m.id === actingAsId);

  useEffect(() => {
    if (!lastNotice) return;
    const fn =
      lastNotice.tone === "danger"
        ? toast.error
        : lastNotice.tone === "warn"
          ? toast.warning
          : lastNotice.tone === "ok"
            ? toast.success
            : toast;
    fn(lastNotice.text);
    clearNotice();
  }, [lastNotice, clearNotice]);

  useEffect(() => {
    setMore(false);
  }, [view]);

  return (
    <div className="flex h-dvh min-h-0 bg-bg text-fg">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-panel lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <span className="flex size-8 items-center justify-center rounded-sm bg-accent text-accent-fg">
            <Shield className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium tracking-tight">Bastion</p>
            <p className="text-xs text-subtle">
              {telegram.connected ? (
                <span className="text-ok">Live · @{telegram.botUsername}</span>
              ) : (
                "Group command"
              )}
            </p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-3">
          {NAV.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onView(item.id)}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors duration-150",
                  active ? "bg-elevated text-fg" : "text-muted hover:bg-elevated/60 hover:text-fg",
                )}
              >
                <item.icon className="size-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-border px-4 py-4">
          <p className="text-xs text-subtle">Acting as</p>
          <p className="truncate text-sm text-fg">{actor?.displayName ?? "—"}</p>
          <p className="truncate font-mono text-xs capitalize text-muted">{actor?.role}</p>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-panel px-4 lg:hidden">
          <span className="flex size-8 items-center justify-center rounded-sm bg-accent text-accent-fg">
            <Shield className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Bastion</p>
            <p className="truncate text-xs text-subtle">{NAV.find((n) => n.id === view)?.label}</p>
          </div>
        </header>

        <main
          className={cn(
            "relative min-h-0 flex-1",
            view === "chat" ? "overflow-hidden" : "overflow-y-auto pb-20 lg:pb-0",
          )}
        >
          {view === "overview" && <OverviewView onOpen={onView} />}
          {view === "chat" && (
            <div className="absolute inset-0 pb-14 lg:pb-0">
              <ChatView live={live} />
            </div>
          )}
          {view === "members" && <MembersView live={live} />}
          {view === "authorised" && <AuthorisedView />}
          {view === "automations" && <AutomationsView />}
          {view === "logs" && <LogsView />}
          {view === "commands" && <CommandsView />}
          {view === "settings" && <SettingsView live={live} />}
        </main>
      </div>

      {more && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-bg/70"
            aria-label="Close menu"
            onClick={() => setMore(false)}
          />
          <div className="absolute inset-x-0 bottom-16 rounded-t-xl bg-surface p-3 shadow-[var(--shadow-border)]">
            {NAV.filter((n) => !MOBILE.includes(n.id)).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onView(item.id)}
                className="flex h-12 w-full items-center gap-3 rounded-md px-3 text-sm text-fg hover:bg-elevated"
              >
                <item.icon className="size-4 text-muted" />
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-50 flex border-t border-border bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {MOBILE.map((id) => {
          const item = NAV.find((n) => n.id === id)!;
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onView(id)}
              className={cn(
                "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem]",
                active ? "text-fg" : "text-subtle",
              )}
            >
              <item.icon className="size-4" />
              {item.label === "Group chat" ? "Chat" : item.label === "Audit log" ? "Log" : item.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMore((v) => !v)}
          className={cn(
            "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem]",
            more || !MOBILE.includes(view) ? "text-fg" : "text-subtle",
          )}
        >
          <MoreHorizontal className="size-4" />
          More
        </button>
      </nav>

      <Toaster
        theme="dark"
        position="top-right"
        toastOptions={{
          className: "!bg-elevated !text-fg !border-border !font-sans",
        }}
      />
    </div>
  );
}
