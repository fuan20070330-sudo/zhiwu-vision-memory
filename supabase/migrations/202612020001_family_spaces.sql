-- 智物精管·视忆 v0.5 家庭空间
-- 在 Supabase SQL Editor 中执行一次。
-- 功能：家庭、成员、邀请码、共享快照、RLS 权限与 Realtime。

begin;

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 40),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create table if not exists public.family_data (
  family_id uuid primary key references public.families(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index if not exists family_members_user_id_idx on public.family_members(user_id);
create index if not exists family_members_family_id_idx on public.family_members(family_id);

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_data enable row level security;

create or replace function public.is_family_member(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = auth.uid()
  );
$$;

create or replace function public.is_family_owner(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.families
    where id = fid and owner_id = auth.uid()
  );
$$;

drop policy if exists "families_select_members" on public.families;
create policy "families_select_members" on public.families
for select to authenticated using (public.is_family_member(id));

drop policy if exists "families_insert_owner" on public.families;
create policy "families_insert_owner" on public.families
for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "families_update_owner" on public.families;
create policy "families_update_owner" on public.families
for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "families_delete_owner" on public.families;
create policy "families_delete_owner" on public.families
for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "family_members_select_members" on public.family_members;
create policy "family_members_select_members" on public.family_members
for select to authenticated using (public.is_family_member(family_id));

drop policy if exists "family_members_delete_self_or_owner" on public.family_members;
create policy "family_members_delete_self_or_owner" on public.family_members
for delete to authenticated using (user_id = auth.uid() or public.is_family_owner(family_id));

drop policy if exists "family_data_select_members" on public.family_data;
create policy "family_data_select_members" on public.family_data
for select to authenticated using (public.is_family_member(family_id));

drop policy if exists "family_data_insert_members" on public.family_data;
create policy "family_data_insert_members" on public.family_data
for insert to authenticated with check (public.is_family_member(family_id));

drop policy if exists "family_data_update_members" on public.family_data;
create policy "family_data_update_members" on public.family_data
for update to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

create or replace function public.create_family_space(p_name text)
returns table(id uuid, name text, invite_code text, role text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_family public.families%rowtype;
  v_code text;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if char_length(trim(p_name)) < 1 then raise exception '家庭名称不能为空'; end if;
  loop
    v_code := upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
    begin
      insert into public.families(name, owner_id, invite_code)
      values (trim(p_name), v_uid, v_code)
      returning * into v_family;
      exit;
    exception when unique_violation then
      -- 邀请码碰撞时重新生成
    end;
  end loop;
  insert into public.family_members(family_id, user_id, email, role)
  values (v_family.id, v_uid, coalesce(auth.jwt() ->> 'email', ''), 'owner')
  on conflict (family_id, user_id) do update set role = 'owner';
  insert into public.family_data(family_id, payload, updated_by)
  values (v_family.id, '{}'::jsonb, v_uid)
  on conflict (family_id) do nothing;
  return query select v_family.id, v_family.name, v_family.invite_code, 'owner'::text;
end;
$$;

drop function if exists public.join_family_space(text);

create or replace function public.join_family_space(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $
declare
  v_uid uuid := auth.uid();
  v_family public.families%rowtype;
  v_role text;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select * into v_family from public.families
  where invite_code = upper(trim(p_code));
  if not found then raise exception '邀请码无效或已失效'; end if;
  insert into public.family_members(family_id, user_id, email, role)
  values (v_family.id, v_uid, coalesce(auth.jwt() ->> 'email', ''), 'member')
  on conflict (family_id, user_id) do nothing;
  select fm.role into v_role from public.family_members fm
  where fm.family_id = v_family.id and fm.user_id = v_uid;
  return jsonb_build_object(
    'id', v_family.id,
    'name', v_family.name,
    'invite_code', v_family.invite_code,
    'role', coalesce(v_role, 'member')
  );
end;
$;

grant execute on function public.join_family_space(text) to authenticated;

create or replace function public.regenerate_family_invite(p_family_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not public.is_family_owner(p_family_id) then raise exception '只有家庭创建者可以刷新邀请码'; end if;
  loop
    v_code := upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
    begin
      update public.families set invite_code = v_code, updated_at = now() where id = p_family_id;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return v_code;
end;
$$;

create or replace function public.delete_family_space(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_family_owner(p_family_id) then raise exception '只有家庭创建者可以解散家庭空间'; end if;
  delete from public.families where id = p_family_id;
end;
$$;

grant select, insert, update, delete on public.families to authenticated;
grant select, delete on public.family_members to authenticated;
grant select, insert, update on public.family_data to authenticated;
grant execute on function public.create_family_space(text) to authenticated;
grant execute on function public.join_family_space(text) to authenticated;
grant execute on function public.regenerate_family_invite(uuid) to authenticated;
grant execute on function public.delete_family_space(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'family_data'
  ) then
    alter publication supabase_realtime add table public.family_data;
  end if;
end $$;

commit;