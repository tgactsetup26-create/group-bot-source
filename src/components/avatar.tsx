import { Shield } from "lucide-react";
import { cn, initials } from "@/lib/utils";
import type { Member } from "@/lib/bot/types";

const AVATAR_CLASS: Record<string, string> = {
  steel: "avatar-steel",
  sage: "avatar-sage",
  slate: "avatar-slate",
  clay: "avatar-clay",
  khaki: "avatar-khaki",
  ink: "avatar-ink",
  mist: "avatar-mist",
  bot: "avatar-bot",
};

export function MemberAvatar({
  member,
  size = "md",
}: {
  member: Member;
  size?: "sm" | "md" | "lg";
}) {
  const dim = size === "sm" ? "size-8 text-[0.625rem]" : size === "lg" ? "size-12 text-sm" : "size-9 text-[0.6875rem]";
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-full font-medium",
        dim,
        AVATAR_CLASS[member.avatar] ?? "avatar-ink",
      )}
      aria-hidden
    >
      {member.role === "bot" ? (
        <Shield className={size === "sm" ? "size-3.5" : "size-4"} strokeWidth={2} />
      ) : (
        initials(member.displayName)
      )}
    </div>
  );
}
