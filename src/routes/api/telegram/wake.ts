import { readFileSync } from "node:fs";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/telegram/wake")({
  server: {
    handlers: {
      GET: async () => {
        const { startRuntime, ensureRuntimeFromDisk, TOKEN_RE } = await import(
          "@/lib/telegram/runtime.server"
        );
        let fileToken = "";
        try {
          fileToken = readFileSync("/tmp/bastion-token", "utf8").trim();
        } catch {
          fileToken = "";
        }
        const status = TOKEN_RE.test(fileToken)
          ? await startRuntime(fileToken)
          : await ensureRuntimeFromDisk();
        const { kickoffScreening, unbanScreeningBans } = await import("@/lib/telegram/runtime.server");
        const screening = await kickoffScreening().catch(() => ({ groups: 0, titles: [] as string[] }));
        const unbanned = await unbanScreeningBans().catch(() => ({ found: 0, cleared: 0 }));
        return Response.json({
          ...status,
          hasFileToken: TOKEN_RE.test(fileToken),
          screening,
          unbanned,
        });
      },
    },
  },
});
