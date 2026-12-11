import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleTelegramWebhook, setWebhookHold } = await import("@/lib/telegram/runtime.server");
        let body: unknown = null;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false }, { status: 400 });
        }
        const secret = request.headers.get("x-telegram-bot-api-secret-token");
        const raw = request as Request & {
          waitUntil?: (p: Promise<unknown>) => void;
          runtime?: { vercel?: { context?: { waitUntil?: (p: Promise<unknown>) => void } } };
        };
        const ctx = raw.runtime?.vercel?.context;
        const waitUntil = raw.waitUntil || ctx?.waitUntil;
        if (typeof waitUntil === "function") {
          setWebhookHold((p) => {
            try {
              waitUntil(p);
            } catch {
              try {
                waitUntil.call(ctx ?? raw, p);
              } catch {
                /* timer still runs while this instance is awake */
              }
            }
          });
        }
        try {
          const result = await handleTelegramWebhook(secret, body, request.url);
          return Response.json({ ok: result.ok }, { status: result.status });
        } finally {
          setWebhookHold(null);
        }
      },
    },
  },
});
