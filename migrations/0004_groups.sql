create table if not exists bastion_groups (
  chat_id bigint primary key,
  title text not null default '',
  updated_at timestamptz not null default now()
);
