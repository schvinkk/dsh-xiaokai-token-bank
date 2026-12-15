-- AI 中转站存储（与主站 xiaokai-useful-box 共用同一个 Supabase 项目）
-- 在 Supabase SQL Editor 里整段执行一次即可。

create table if not exists public.llm_users (
  id bigint generated always as identity primary key,
  username text not null unique,
  email text not null unique,
  password_hash text not null,
  is_active boolean not null default true,
  balance numeric(12,6) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.llm_api_keys (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.llm_users(id) on delete cascade,
  key_hash text not null,
  prefix text not null,
  name text not null default 'default',
  is_active boolean not null default true,
  last_used timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create index if not exists llm_api_keys_user_idx on public.llm_api_keys(user_id);

create table if not exists public.llm_usage_logs (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.llm_users(id) on delete cascade,
  api_key_id bigint not null references public.llm_api_keys(id) on delete cascade,
  model text not null,
  endpoint text not null,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  cost numeric(12,6) not null default 0,
  ip_address text,
  created_at timestamptz not null default now()
);
create index if not exists llm_usage_logs_user_idx on public.llm_usage_logs(user_id, created_at desc);

create table if not exists public.llm_signin_logs (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.llm_users(id) on delete cascade,
  amount numeric(12,6) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists llm_signin_logs_user_idx on public.llm_signin_logs(user_id, created_at desc);

-- 开启 RLS 并收回匿名/登录角色的直接访问，只允许后端角色读写
alter table public.llm_users enable row level security;
alter table public.llm_api_keys enable row level security;
alter table public.llm_usage_logs enable row level security;
alter table public.llm_signin_logs enable row level security;

revoke all on public.llm_users, public.llm_api_keys, public.llm_usage_logs, public.llm_signin_logs from anon, authenticated;
grant all on public.llm_users, public.llm_api_keys, public.llm_usage_logs, public.llm_signin_logs to service_role;

-- 后端专用角色（换成自己的密码）
do $$
begin
  if not exists (select 1 from pg_roles where rolname='llm_proxy_app') then
    create role llm_proxy_app login password 'LlmProxy_2026_a8f3c1e9';
  else
    alter role llm_proxy_app with login password 'LlmProxy_2026_a8f3c1e9';
  end if;
end $$;
grant usage on schema public to llm_proxy_app;
grant select, insert, update, delete on all tables in schema public to llm_proxy_app;
grant usage, select on all sequences in schema public to llm_proxy_app;
alter default privileges in schema public grant select, insert, update, delete on tables to llm_proxy_app;
alter default privileges in schema public grant usage, select on sequences to llm_proxy_app;
alter role llm_proxy_app bypassrls;
