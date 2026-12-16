-- =====================================================================
-- 0008: '해당없음' 정리 + 관리자↔점주 날짜별 코멘트 (0007 다음에 Run)
--  - 해당없음(na) 이던 인증은 모두 보류(hold)로 옮김 (enum 값 na 는 남겨두지만 앱에서 쓰지 않음)
--  - 코멘트는 매장 × 행사일 단위로 주고받음 (제출을 지워도 대화는 남음)
-- =====================================================================

-- ---------- 해당없음 → 보류 ----------
update public.submission_items set status = 'hold' where status = 'na';

-- ---------- 테이블 ----------
create table public.comments (
  id           bigint generated always as identity primary key,
  store_id     uuid not null references public.profiles (id) on delete cascade,
  event_date   date not null,
  author_role  public.user_role not null,
  author_id    uuid references public.profiles (id) on delete set null,
  body         text not null check (length(btrim(body)) between 1 and 500),
  created_at   timestamptz not null default now()
);
create index comments_thread_idx on public.comments (store_id, event_date, created_at);

-- 각자 마지막으로 읽은 시각 (상대 코멘트가 이보다 늦으면 안 읽음)
create table public.comment_reads (
  store_id    uuid not null references public.profiles (id) on delete cascade,
  event_date  date not null,
  role        public.user_role not null,
  read_at     timestamptz not null default now(),
  primary key (store_id, event_date, role)
);

-- 작성자/역할/시각은 서버가 정함 (점주가 관리자인 척할 수 없음)
create or replace function public.guard_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.author_id := auth.uid();
    new.author_role := case when public.is_admin() then 'admin'::public.user_role else 'store'::public.user_role end;
  end if;
  new.created_at := now();
  return new;
end;
$$;

create trigger comments_guard
before insert on public.comments
for each row execute function public.guard_comment();

-- ---------- RLS ----------
alter table public.comments      enable row level security;
alter table public.comment_reads enable row level security;

create policy comments_select on public.comments for select to authenticated
  using (store_id = auth.uid() or public.is_admin());
create policy comments_insert on public.comments for insert to authenticated
  with check (
    public.is_admin()
    or (store_id = auth.uid() and public.my_store_code() is not null)
  );
-- 점주는 수정/삭제 불가, 관리자는 삭제만
create policy comments_delete on public.comments for delete to authenticated
  using (public.is_admin());

create policy comment_reads_select on public.comment_reads for select to authenticated
  using (store_id = auth.uid() or public.is_admin());
create policy comment_reads_write on public.comment_reads for all to authenticated
  using ((role = 'store' and store_id = auth.uid()) or (role = 'admin' and public.is_admin()))
  with check ((role = 'store' and store_id = auth.uid()) or (role = 'admin' and public.is_admin()));

-- ---------- 대화 목록 (매장 × 날짜별 요약) ----------
-- security_invoker: 조회하는 사람의 RLS 가 그대로 적용됨
create view public.comment_threads with (security_invoker = true) as
select
  c.store_id,
  p.store_code,
  p.store_name,
  c.event_date,
  count(*)::int as total,
  max(c.created_at) as last_at,
  (array_agg(c.body order by c.created_at desc))[1] as last_body,
  (array_agg(c.author_role order by c.created_at desc))[1] as last_role,
  max(c.created_at) filter (where c.author_role = 'store') as last_store_at,
  max(c.created_at) filter (where c.author_role = 'admin') as last_admin_at,
  ra.read_at as admin_read_at,
  rs.read_at as store_read_at
from public.comments c
join public.profiles p on p.id = c.store_id
left join public.comment_reads ra
  on ra.store_id = c.store_id and ra.event_date = c.event_date and ra.role = 'admin'
left join public.comment_reads rs
  on rs.store_id = c.store_id and rs.event_date = c.event_date and rs.role = 'store'
group by c.store_id, p.store_code, p.store_name, c.event_date, ra.read_at, rs.read_at;

-- ---------- 권한 ----------
grant select, insert, delete on public.comments to authenticated;
grant select, insert, update, delete on public.comment_reads to authenticated;
grant select on public.comment_threads to authenticated;
grant all on public.comments, public.comment_reads, public.comment_threads to service_role;
grant usage, select on all sequences in schema public to authenticated;
grant all on all sequences in schema public to service_role;
