// Every table of this app lives in the "pong_classic" schema of the shared database.
export const NAME = 'pong_classic';
export const TABLES = ['users', 'sessions', 'rate_limits', 'meta', 'tickets', 'scores'];
export const SCHEMA_VERSION = 2;
export const LOCK = 72700503;
export const SCHEMA = [
  `create table if not exists meta (id int primary key, version int not null)`,
  `create table if not exists users (
     id serial primary key, name text not null, name_key text not null unique,
     password_hash text not null, created_at timestamptz not null default now())`,
  `create table if not exists sessions (
     token_hash text primary key, user_id int not null references users(id) on delete cascade,
     expires_at timestamptz not null)`,
  `create table if not exists rate_limits (key text primary key, count int not null, reset_at timestamptz not null)`,
  `create table if not exists tickets (
     id text primary key, user_id int not null references users(id) on delete cascade,
     board text not null, day text not null, seed bigint not null, issued_at bigint not null)`,
  `create table if not exists scores (
     id serial primary key, user_id int not null references users(id) on delete cascade,
     board text not null, day text not null, points int not null, left_score int not null,
     right_score int not null, rally int not null, seconds int not null,
     created_at timestamptz not null default now())`,
  `create index if not exists scores_board on scores (board, day, points)`,
  // Version 2: the inputs of each player's best run, so it can be watched.
  `alter table scores add column if not exists seed bigint`,
  `alter table scores add column if not exists inputs text`,
];
