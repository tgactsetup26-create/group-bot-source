import { Badge } from "@/components/ui/badge";
import type { Member, MemberStatus, Role } from "@/lib/bot/types";

export function RoleBadge({ role }: { role: Role }) {
  if (role === "owner") return <Badge variant="owner">Owner</Badge>;
  if (role === "authorised") return <Badge variant="accent">Authorised</Badge>;
  if (role === "bot") return <Badge variant="ok">Bot</Badge>;
  return <Badge>Member</Badge>;
}

export function StatusBadge({ status, pending }: { status: MemberStatus; pending?: boolean }) {
  if (pending) return <Badge variant="warn">Join check</Badge>;
  if (status === "banned") return <Badge variant="danger">Banned</Badge>;
  if (status === "muted") return <Badge variant="warn">Muted</Badge>;
  if (status === "kicked") return <Badge variant="danger">Removed</Badge>;
  return null;
}

export function memberHeadline(m: Member) {
  return `${m.displayName} · @${m.username}`;
}
