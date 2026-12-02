-- 修复家庭邀请码 RPC 的 invite_code 列名歧义
begin;

drop function if exists public.join_family_space(text);

create or replace function public.join_family_space(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
$$;

grant execute on function public.join_family_space(text) to authenticated;
commit;