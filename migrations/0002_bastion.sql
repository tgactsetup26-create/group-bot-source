create table if not exists bastion_config (
  id text primary key,
  token text not null default '',
  webhook_secret text not null default '',
  bot_username text not null default '',
  bot_name text not null default '',
  bot_id bigint,
  chat_id bigint,
  chat_title text,
  updated_at timestamptz not null default now()
);

create table if not exists bastion_operators (
  username text primary key,
  role text not null,
  created_at timestamptz not null default now()
);

insert into bastion_config (id) values ('default') on conflict (id) do nothing;
insert into bastion_operators (username, role) values ('predicttherise', 'owner')
  on conflict (username) do nothing;
insert into bastion_operators (username, role) values ('sigunc', 'authorised')
  on conflict (username) do nothing;
