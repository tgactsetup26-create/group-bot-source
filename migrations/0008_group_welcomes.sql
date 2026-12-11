create table if not exists bastion_welcomes (
  chat_id bigint primary key,
  body text not null default '',
  photo_id text,
  updated_at timestamptz not null default now()
);
