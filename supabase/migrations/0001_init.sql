-- =====================================================================
-- 할인차감 인증 앱 초기 스키마
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여넣고 실행하세요. (재실행 불가, 최초 1회)
-- =====================================================================

-- ---------- 타입 ----------
create type public.user_role as enum ('admin', 'store');
-- pending=미확인, verified=인증완료, hold=보류, na=해당없음
create type public.item_status as enum ('pending', 'verified', 'hold', 'na');

-- ---------- 테이블 ----------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  store_code  text not null unique,          -- 로그인 ID = 거래처코드 (2차 엑셀 매칭 키)
  store_name  text not null,                 -- 상호
  role        public.user_role not null default 'store',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.event_items (
  id          bigint generated always as identity primary key,
  event_date  date not null,
  name        text not null check (length(btrim(name)) > 0),
  sort_order  int not null default 0,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (event_date, name)
);
create index event_items_date_idx on public.event_items (event_date);

create table public.submissions (
  id          bigint generated always as identity primary key,
  store_id    uuid not null references public.profiles (id) on delete cascade,
  event_date  date not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (store_id, event_date)              -- 매장당 하루 1건
);
create index submissions_date_idx on public.submissions (event_date);

create table public.submission_items (
  id             bigint generated always as identity primary key,
  submission_id  bigint not null references public.submissions (id) on delete cascade,
  event_item_id  bigint not null references public.event_items (id) on delete restrict,
  sale_price     int not null check (sale_price >= 0),
  status         public.item_status not null default 'pending',
  admin_note     text,
  reviewed_at    timestamptz,
  reviewed_by    uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (submission_id, event_item_id)
);
create index submission_items_item_idx on public.submission_items (event_item_id);

create table public.submission_photos (
  id             bigint generated always as identity primary key,
  submission_id  bigint not null references public.submissions (id) on delete cascade,
  storage_path   text not null unique,       -- {event_date}/{store_code}/{uuid}.jpg
  created_at     timestamptz not null default now()
);
create index submission_photos_sub_idx on public.submission_photos (submission_id);

-- ---------- 헬퍼 함수 (RLS 재귀 방지를 위해 security definer) ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and active
  );
$$;

create or replace function public.my_store_code()
returns text language sql stable security definer set search_path = '' as $$
  select store_code from public.profiles where id = auth.uid() and active;
$$;

create or replace function public.owns_submission(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.submissions where id = sid and store_id = auth.uid());
$$;

-- 관리자가 상품 하나라도 상태를 바꾸면(미확인 이외) 점주는 수정 불가
create or replace function public.is_submission_locked(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.submission_items
    where submission_id = sid and status <> 'pending'
  );
$$;

-- ---------- 트리거: 점주는 상태/메모를 바꿀 수 없음 + 검토 시각 기록 ----------
create or replace function public.guard_submission_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- auth.uid() 가 없으면 SQL Editor / service key 작업이므로 통과
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.status := 'pending';
      new.admin_note := null;
      new.reviewed_at := null;
      new.reviewed_by := null;
    else
      new.status := old.status;
      new.admin_note := old.admin_note;
      new.reviewed_at := old.reviewed_at;
      new.reviewed_by := old.reviewed_by;
    end if;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'pending' then
      new.reviewed_at := null;
      new.reviewed_by := null;
    else
      new.reviewed_at := now();
      new.reviewed_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

create trigger submission_items_guard
before insert or update on public.submission_items
for each row execute function public.guard_submission_item();

-- ---------- RLS ----------
alter table public.profiles          enable row level security;
alter table public.event_items       enable row level security;
alter table public.submissions       enable row level security;
alter table public.submission_items  enable row level security;
alter table public.submission_photos enable row level security;

-- profiles: 본인 또는 관리자만 조회. 생성/수정은 서버(service key)에서만.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- event_items: 로그인 사용자 조회, 관리자만 쓰기
create policy event_items_select on public.event_items for select to authenticated
  using (true);
create policy event_items_admin_write on public.event_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- submissions
create policy submissions_select on public.submissions for select to authenticated
  using (store_id = auth.uid() or public.is_admin());
create policy submissions_insert on public.submissions for insert to authenticated
  with check (
    (store_id = auth.uid() and public.my_store_code() is not null)
    or public.is_admin()
  );
create policy submissions_update on public.submissions for update to authenticated
  using ((store_id = auth.uid() and not public.is_submission_locked(id)) or public.is_admin())
  with check ((store_id = auth.uid()) or public.is_admin());
create policy submissions_delete on public.submissions for delete to authenticated
  using ((store_id = auth.uid() and not public.is_submission_locked(id)) or public.is_admin());

-- submission_items
create policy submission_items_select on public.submission_items for select to authenticated
  using (public.owns_submission(submission_id) or public.is_admin());
create policy submission_items_insert on public.submission_items for insert to authenticated
  with check (
    public.is_admin()
    or (
      public.owns_submission(submission_id)
      and not public.is_submission_locked(submission_id)
      and exists (
        select 1 from public.event_items ei
        join public.submissions s on s.id = submission_id
        where ei.id = event_item_id and ei.event_date = s.event_date
      )
    )
  );
create policy submission_items_update on public.submission_items for update to authenticated
  using (
    public.is_admin()
    or (public.owns_submission(submission_id) and not public.is_submission_locked(submission_id))
  );
create policy submission_items_delete on public.submission_items for delete to authenticated
  using (
    public.is_admin()
    or (public.owns_submission(submission_id) and not public.is_submission_locked(submission_id))
  );

-- submission_photos
create policy submission_photos_select on public.submission_photos for select to authenticated
  using (public.owns_submission(submission_id) or public.is_admin());
create policy submission_photos_insert on public.submission_photos for insert to authenticated
  with check (
    public.is_admin()
    or (public.owns_submission(submission_id) and not public.is_submission_locked(submission_id))
  );
create policy submission_photos_delete on public.submission_photos for delete to authenticated
  using (
    public.is_admin()
    or (public.owns_submission(submission_id) and not public.is_submission_locked(submission_id))
  );

-- ---------- RPC: 점주 제출 저장 (한 트랜잭션) ----------
-- p_items: [{"event_item_id": 1, "sale_price": 9900}, ...]
-- 반환: 삭제된 사진의 storage 경로 (앱에서 Storage 파일 삭제용)
create or replace function public.save_submission(
  p_date date,
  p_items jsonb,
  p_add_paths text[] default '{}',
  p_remove_photo_ids bigint[] default '{}'
)
returns text[] language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_code text := public.my_store_code();
  v_sid bigint;
  v_removed text[];
  v_count int;
begin
  if v_uid is null or v_code is null then
    raise exception '로그인이 필요하거나 비활성화된 계정입니다';
  end if;
  if p_date > (now() at time zone 'Asia/Seoul')::date then
    raise exception '미래 날짜에는 인증할 수 없습니다';
  end if;
  if coalesce(jsonb_array_length(p_items), 0) = 0 then
    raise exception '상품을 1개 이상 선택해 주세요';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where (e ->> 'sale_price') is null or (e ->> 'sale_price')::int < 0
  ) then
    raise exception '선택한 상품의 판매가를 입력해 주세요';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    left join public.event_items ei on ei.id = (e ->> 'event_item_id')::bigint
    where ei.id is null or ei.event_date <> p_date
  ) then
    raise exception '해당 날짜의 행사 상품이 아닙니다. 새로고침 후 다시 시도해 주세요';
  end if;
  if exists (
    select 1 from unnest(p_add_paths) p
    where p not like (p_date::text || '/' || v_code || '/%')
  ) then
    raise exception '사진 경로가 올바르지 않습니다';
  end if;

  select id into v_sid from public.submissions
  where store_id = v_uid and event_date = p_date;

  if v_sid is not null and public.is_submission_locked(v_sid) then
    raise exception '관리자 검토가 시작되어 수정할 수 없습니다';
  end if;

  if v_sid is null then
    insert into public.submissions (store_id, event_date)
    values (v_uid, p_date) returning id into v_sid;
  else
    update public.submissions set updated_at = now() where id = v_sid;
  end if;

  delete from public.submission_items si
  where si.submission_id = v_sid
    and si.event_item_id not in (
      select (e ->> 'event_item_id')::bigint from jsonb_array_elements(p_items) e
    );

  insert into public.submission_items (submission_id, event_item_id, sale_price)
  select v_sid, (e ->> 'event_item_id')::bigint, (e ->> 'sale_price')::int
  from jsonb_array_elements(p_items) e
  on conflict (submission_id, event_item_id)
  do update set sale_price = excluded.sale_price;

  with d as (
    delete from public.submission_photos
    where submission_id = v_sid and id = any (p_remove_photo_ids)
    returning storage_path
  )
  select coalesce(array_agg(storage_path), '{}') into v_removed from d;

  insert into public.submission_photos (submission_id, storage_path)
  select v_sid, p from unnest(p_add_paths) p;

  select count(*) into v_count from public.submission_photos where submission_id = v_sid;
  if v_count = 0 then
    raise exception '사진을 1장 이상 올려 주세요';
  end if;
  if v_count > 10 then
    raise exception '사진은 최대 10장까지 올릴 수 있습니다';
  end if;

  return v_removed;
end;
$$;

-- 점주 제출 취소. 반환: 삭제할 사진 경로
create or replace function public.delete_submission(p_date date)
returns text[] language plpgsql security invoker set search_path = '' as $$
declare
  v_sid bigint;
  v_paths text[];
begin
  select id into v_sid from public.submissions
  where store_id = auth.uid() and event_date = p_date;
  if v_sid is null then
    return '{}';
  end if;
  if public.is_submission_locked(v_sid) then
    raise exception '관리자 검토가 시작되어 삭제할 수 없습니다';
  end if;
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.submission_photos where submission_id = v_sid;
  delete from public.submissions where id = v_sid;
  return v_paths;
end;
$$;

-- 관리자: 사진 저장공간 사용량(바이트)
create or replace function public.photo_storage_usage()
returns bigint language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then
    coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint
  end
  from storage.objects where bucket_id = 'photos';
$$;

-- ---------- 권한 부여 ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema public from anon, public;

-- ---------- Storage: 사진 버킷 (비공개, 장당 5MB, 이미지만) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- 경로 규칙: {event_date}/{store_code}/{파일명}
create policy photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'photos'
    and (public.is_admin() or (storage.foldername(name))[2] = public.my_store_code())
  );
create policy photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[2] = public.my_store_code()
  );
create policy photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'photos'
    and (
      public.is_admin()
      or (
        (storage.foldername(name))[2] = public.my_store_code()
        and not exists (
          select 1 from public.submission_photos p
          where p.storage_path = name and public.is_submission_locked(p.submission_id)
        )
      )
    )
  );
