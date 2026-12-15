-- =====================================================================
-- 0004: 초기 비밀번호(사업자번호 뒷자리) 사용 여부 → 변경 권장 배너
-- =====================================================================
alter table public.profiles
  add column password_changed boolean not null default false;

-- 점주는 profiles 를 직접 수정할 수 없으므로, 본인 행의 표시만 바꾸는 함수
create or replace function public.mark_password_changed()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set password_changed = true where id = auth.uid();
$$;

revoke execute on function public.mark_password_changed() from anon, public;
grant execute on function public.mark_password_changed() to authenticated, service_role;
