const GROUPS = [
  {
    title: "Everyone",
    items: [
      { cmd: "/help", why: "Command list for your role." },
      { cmd: "/rules", why: "Print the group rules." },
      { cmd: "/id", why: "Your handle, role, and warn count." },
      { cmd: "/info @user", why: "Profile for a member." },
      { cmd: "/report  or  @admin", why: "Reply to a post to flag it. Anyone can use this. Mods are tagged in-group and DMed." },
    ],
  },
  {
    title: "Authorised operators",
    items: [
      { cmd: "/admins", why: "Who Bastion will act for. Authorised only." },
      { cmd: "/unwarn @user", why: "Remove one warn." },
      { cmd: "/delwarn", why: "Reply to a post to delete it and warn the author." },
      { cmd: "/mute @user 10m|30m|1h|12h|1d|7d", why: "Silence. Reply to a post with /mute 30m, or /mute @user 1d. Default 1h. Also: 10 min, 2 hours, 3 days, forever." },
      { cmd: "/unmute @user", why: "Restore voice." },
      { cmd: "/kick @user [reason]", why: "Remove; they may rejoin." },
      { cmd: "/ban @user [reason]", why: "Remove and keep out." },
      { cmd: "/unban @user", why: "Lift a ban." },
      { cmd: "/del", why: "Reply to a post to delete it." },
      { cmd: "/delban", why: "Reply to a post to delete it and ban the author." },
      { cmd: "/invite", why: "DM the bot only. Pick group, direct vs admin-approval, then expiry. Bastion creates the link as group admin." },
      { cmd: "/revoke", why: "DM the bot only. Pick a group, then kill an invite Bastion created — or /revoke and paste the t.me/+ link." },
      { cmd: "/promote  /pro", why: "Take full Telegram admin in the group. Use when you actually need the admin star." },
      { cmd: "/demote  /dem", why: "Drop Telegram admin and go back to a standard user. You stay on Bastion’s allowlist." },
      { cmd: "/pin  /unpin", why: "Pin the latest human message." },
      { cmd: "/purge [n]", why: "Delete the last n messages (max 20)." },
      { cmd: "/setrules <text>", why: "Replace the rules." },
      { cmd: "/lock links|media|forwards", why: "Lock a content type for members." },
      { cmd: "/filter add <word>", why: "Delete + warn on a phrase." },
      { cmd: "/slowmode [seconds]", why: "Member cooldown. 0 disables." },
    ],
  },
  {
    title: "Owner only",
    items: [
      { cmd: "/addadmin @user", why: "Authorise a Telegram username. They do not need to be a group admin." },
      { cmd: "/removeadmin @user", why: "Revoke that. Works in the group or in a DM with the bot." },
      { cmd: "/setwelcome", why: "Owner only. In a DM it asks which group, then the text ({name} = joiner), then the image. In a group it sets the welcome for that group via DM." },
    ],
  },
];

export function CommandsView() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8 sm:px-8">
      <header>
        <h1 className="text-2xl font-medium tracking-tight">Commands</h1>
        <p className="mt-2 text-sm text-muted">
          Type these in the group — Bastion deletes the command after it runs. Unauthorised members get a refusal.
        </p>
      </header>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">{g.title}</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
            {g.items.map((item) => (
              <li key={item.cmd} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-6">
                <code className="shrink-0 font-mono text-sm text-accent">{item.cmd}</code>
                <p className="text-sm text-muted">{item.why}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
