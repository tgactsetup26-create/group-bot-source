import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { useBotStore } from "@/lib/bot/store";
import type { ViewId } from "@/lib/bot/types";

const VIEWS: ViewId[] = [
  "overview",
  "chat",
  "members",
  "authorised",
  "automations",
  "logs",
  "commands",
  "settings",
];

function parseView(v: unknown): ViewId {
  if (typeof v === "string" && (VIEWS as string[]).includes(v)) return v as ViewId;
  return "overview";
}

type Search = { view?: ViewId };

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): Search => {
    if (typeof search.view === "string" && (VIEWS as string[]).includes(search.view)) {
      return { view: search.view as ViewId };
    }
    return {};
  },
  component: Home,
});

function Home() {
  const search = Route.useSearch();
  const view = parseView(search.view);
  const navigate = Route.useNavigate();

  useEffect(() => {
    void Promise.resolve(useBotStore.persist.rehydrate())
      .catch(() => undefined)
      .finally(() => {
        useBotStore.getState().loadTelegramToken();
      });
  }, []);

  return (
    <AppShell
      view={view}
      onView={(next) => {
        void navigate({ search: next === "overview" ? {} : { view: next } });
      }}
    />
  );
}
