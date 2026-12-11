create table if not exists bastion_invites (
  id text primary key,
  chat_id bigint not null,
  title text not null default '',
  link text not null,
  approval boolean not null default false,
  ttl_label text not null default '',
  expire_at bigint,
  created_by text not null default '',
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
