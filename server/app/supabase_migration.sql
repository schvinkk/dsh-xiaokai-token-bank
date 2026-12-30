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
  alias text not null default '',
  upstream text not null default '',
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  cost numeric(12,6) not null default 0,
  ip_address text,
  created_at timestamptz not null default now()
);
create index if not exists llm_usage_logs_user_idx on public.llm_usage_logs(user_id, created_at desc);

-- 存量库补列（幂等）
alter table public.llm_usage_logs add column if not exists alias text not null default '';
alter table public.llm_usage_logs add column if not exists upstream text not null default '';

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

-- 后端专用角色（部署前务必改成自己的强密码，切勿提交真实密码）
do $$
begin
  if not exists (select 1 from pg_roles where rolname='llm_proxy_app') then
    create role llm_proxy_app login password 'CHANGE_ME_BEFORE_RUNNING';
  else
    alter role llm_proxy_app with login password 'CHANGE_ME_BEFORE_RUNNING';
  end if;
end $$;
grant usage on schema public to llm_proxy_app;
grant select, insert, update, delete on all tables in schema public to llm_proxy_app;
grant usage, select on all sequences in schema public to llm_proxy_app;
alter default privileges in schema public grant select, insert, update, delete on tables to llm_proxy_app;
alter default privileges in schema public grant usage, select on sequences to llm_proxy_app;
alter role llm_proxy_app bypassrls;

-- 原子余额操作（供 Supabase Edge Function 通过 rpc 调用，避免读-改-写竞态）
-- security definer：以迁移执行者（表 owner）身份运行，绕过 RLS
create or replace function public.llm_deduct_balance(p_user_id bigint, p_amount numeric)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  update public.llm_users
     set balance = balance - p_amount
   where id = p_user_id
     and is_active
     and balance >= p_amount;
  v_ok := found;
  return v_ok;
end;
$$;

create or replace function public.llm_add_balance(p_user_id bigint, p_amount numeric)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance numeric;
begin
  update public.llm_users
     set balance = balance + p_amount
   where id = p_user_id
   returning balance into v_balance;
  return v_balance;
end;
$$;

grant execute on function public.llm_deduct_balance(bigint, numeric) to llm_proxy_app, service_role;
grant execute on function public.llm_add_balance(bigint, numeric) to llm_proxy_app, service_role;

-- v2.0: 邀请关系（llm_referrals）
create table if not exists public.llm_referrals (
  id bigserial primary key,
  inviter_id bigint not null references public.llm_users(id) on delete cascade,
  invitee_id bigint not null unique references public.llm_users(id) on delete cascade,
  bonus numeric(12,6) not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_llm_referrals_inviter on public.llm_referrals(inviter_id);
grant select, insert, update, delete on table public.llm_referrals to llm_proxy_app;
