-- 中转站原子化：签到与注册限流
-- 背景：签到原本在 edge 里做「读余额 → 加 1 → 写回」，与并发扣费（recharge_charge）
-- 会互相覆盖余额，导致用户已扣的额度被签到写回抹掉。注册也完全无限，可批量薅签到额度。

-- 1) 签到按天唯一
alter table public.llm_signin_logs add column if not exists signin_date date;
create unique index if not exists llm_signin_logs_user_day
  on public.llm_signin_logs (user_id, signin_date) where signin_date is not null;

-- 2) 注册按 IP 计数
create table if not exists public.llm_ip_counters (
  ip text not null,
  window_start timestamptz not null,
  requests integer not null default 0,
  primary key (ip, window_start)
);

-- 3) 注册限流：同 IP 每小时最多 3 次
create or replace function public.recharge_signup_rate(p_ip text, p_limit integer default 3)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_window timestamptz := date_trunc('hour', now());
  v_count integer;
begin
  insert into public.llm_ip_counters (ip, window_start, requests)
  values (p_ip, v_window, 1)
  on conflict (ip, window_start) do update set requests = llm_ip_counters.requests + 1
  returning requests into v_count;

  delete from public.llm_ip_counters where window_start < now() - interval '2 days';

  if v_count > p_limit then
    return jsonb_build_object('ok', false, 'count', v_count, 'limit', p_limit);
  end if;
  return jsonb_build_object('ok', true, 'count', v_count, 'limit', p_limit);
end;
$$;

-- 4) 签到：判重与加款同事务，靠唯一索引兜住并发
create or replace function public.recharge_signin(p_user_id bigint, p_amount numeric default 1.0)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_balance numeric;
  v_inserted bigint;
begin
  insert into public.llm_signin_logs (user_id, amount, signin_date, created_at)
  values (p_user_id, p_amount, v_today, now())
  on conflict (user_id, signin_date) where signin_date is not null do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('ok', false, 'reason', 'already_signed');
  end if;

  update public.llm_users set balance = balance + p_amount where id = p_user_id
    returning balance into v_balance;

  if v_balance is null then
    return jsonb_build_object('ok', false, 'reason', 'user_not_found');
  end if;
  return jsonb_build_object('ok', true, 'amount', p_amount, 'balance', v_balance);
end;
$$;
