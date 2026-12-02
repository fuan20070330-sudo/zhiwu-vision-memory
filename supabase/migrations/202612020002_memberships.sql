-- 智物精管·视忆 v0.6 会员权益
-- 在 Supabase SQL Editor 中执行一次。
-- 正式运营时建议由订单/订阅服务调用 service role 写入 memberships。

begin;

create table if not exists public.memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'premium' check (plan in ('premium')),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  expires_at timestamptz not null,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.memberships enable row level security;

drop policy if exists "memberships_select_self" on public.memberships;
create policy "memberships_select_self" on public.memberships
for select to authenticated using (user_id = auth.uid());

create or replace function public.activate_membership_code(p_code text)
returns table(plan text, status text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_expiry timestamptz;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if upper(trim(p_code)) <> 'ZHIWU-VIP-2026' then raise exception '会员激活码无效或已过期'; end if;
  select greatest(now() + interval '365 days', coalesce(m.expires_at, now())) into v_expiry
  from public.memberships m where m.user_id = v_uid;
  if v_expiry is null then v_expiry := now() + interval '365 days'; end if;
  insert into public.memberships(user_id, plan, status, expires_at, source, updated_at)
  values (v_uid, 'premium', 'active', v_expiry, 'activation-code', now())
  on conflict (user_id) do update
    set plan = 'premium', status = 'active', expires_at = v_expiry, source = 'activation-code', updated_at = now();
  return query select m.plan, m.status, m.expires_at from public.memberships m where m.user_id = v_uid;
end;
$$;

grant select on public.memberships to authenticated;
grant execute on function public.activate_membership_code(text) to authenticated;

commit;