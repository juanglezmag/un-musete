create table if not exists mus_rooms (
  room_code text primary key,
  payload jsonb not null,
  last_activity timestamptz not null default now()
);

create table if not exists mus_signals (
  id bigserial primary key,
  room_code text not null,
  to_player_id text not null,
  from_player_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists mus_signals_recipient on mus_signals (room_code, to_player_id);
