-- =====================================================================
-- 0003: 결제 원장(품목별거래원장) 대조 + 일괄반품 처리
-- =====================================================================

-- 원장 상호 ↔ 매장 상호 비교용 (공백 제거, 소문자)
create or replace function public.norm_name(t text)
returns text language sql immutable set search_path = '' as $$
  select lower(regexp_replace(coalesce(t, ''), '\s+', '', 'g'));
$$;

-- ---------- 테이블 ----------
alter table public.event_items
  add column ledger_uploaded_at timestamptz,
  add column ledger_file_name text,
  add column ledger_product text;          -- 원장 품명 (예: 델몬트바나나15수)

-- 상품별 결제 원장 (업로드할 때마다 통째로 교체)
create table public.ledger_entries (
  id             bigint generated always as identity primary key,
  event_item_id  bigint not null references public.event_items (id) on delete cascade,
  store_name     text not null,            -- 원장의 주문거래처명 그대로 (반품 엑셀에 사용)
  store_id       uuid references public.profiles (id) on delete set null,  -- 상호로 매칭된 매장
  order_date     date,
  quantity       int not null default 0,
  amount         bigint not null default 0,
  created_at     timestamptz not null default now(),
  unique (event_item_id, store_name)
);
create index ledger_entries_store_idx on public.ledger_entries (store_id);

-- 반품 엑셀 1회 다운로드 = 배치 1개
create table public.return_batches (
  id             bigint generated always as identity primary key,
  event_item_id  bigint not null references public.event_items (id) on delete restrict,
  return_date    date not null,
  unit_price     int not null check (unit_price >= 0),
  reason         text not null,
  product_code   text not null default '300694',
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index return_batches_item_idx on public.return_batches (event_item_id);

-- 배치에 포함된 지점 (거래처명·수량은 다운로드 당시 값으로 고정)
create table public.return_batch_items (
  id                  bigint generated always as identity primary key,
  batch_id            bigint not null references public.return_batches (id) on delete cascade,
  submission_item_id  bigint not null unique references public.submission_items (id),
  store_name          text not null,
  quantity            int not null
);
create index return_batch_items_batch_idx on public.return_batch_items (batch_id);

-- ---------- RLS: 관리자 전용 ----------
alter table public.ledger_entries     enable row level security;
alter table public.return_batches     enable row level security;
alter table public.return_batch_items enable row level security;

create policy ledger_entries_admin on public.ledger_entries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy return_batches_admin on public.return_batches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy return_batch_items_admin on public.return_batch_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- 트리거 보강: 반품된 지점은 상태 변경 불가 ----------
create or replace function public.guard_submission_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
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
    if exists (select 1 from public.return_batch_items where submission_item_id = old.id) then
      raise exception '반품 처리된 지점은 상태를 바꿀 수 없습니다. 반품 취소 후 변경해 주세요';
    end if;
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

-- ---------- RPC ----------
-- 원장 ↔ 매장 재매칭 후, '미확인' 인증을 결제 여부로 판정
--   결제 있음 → 인증완료, 결제 없음 → 보류. 관리자가 이미 바꾼 상태와 반품된 건은 그대로.
create or replace function public.apply_ledger_status(p_item_id bigint)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_verified int;
  v_hold int;
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다';
  end if;
  if not exists (
    select 1 from public.event_items where id = p_item_id and ledger_uploaded_at is not null
  ) then
    raise exception '먼저 품목별거래원장을 업로드해 주세요';
  end if;

  -- 원장 업로드 뒤에 매장이 등록/상호 수정된 경우를 위해 매번 다시 매칭
  update public.ledger_entries le
  set store_id = (
    select p.id from public.profiles p
    where p.role = 'store' and public.norm_name(p.store_name) = public.norm_name(le.store_name)
    order by p.active desc, p.created_at
    limit 1
  )
  where le.event_item_id = p_item_id;

  with targets as (
    select si.id,
      exists (
        select 1 from public.ledger_entries le
        where le.event_item_id = p_item_id and le.store_id = s.store_id and le.quantity > 0
      ) as paid
    from public.submission_items si
    join public.submissions s on s.id = si.submission_id
    where si.event_item_id = p_item_id
      and si.status = 'pending'
      and not exists (select 1 from public.return_batch_items r where r.submission_item_id = si.id)
  ), updated as (
    update public.submission_items si
    set status = case when t.paid then 'verified'::public.item_status else 'hold'::public.item_status end
    from targets t
    where si.id = t.id
    returning si.status
  )
  select count(*) filter (where status = 'verified'), count(*) filter (where status = 'hold')
  into v_verified, v_hold
  from updated;

  return jsonb_build_object('verified', v_verified, 'hold', v_hold);
end;
$$;

-- 원장 업로드: 해당 상품 원장을 교체하고 바로 대조
-- p_rows: [{"store_name": "배곧점", "order_date": "2026-12-14", "quantity": 10, "amount": 170000}, ...]
create or replace function public.apply_ledger(
  p_item_id bigint,
  p_rows jsonb,
  p_file_name text,
  p_product text
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_status jsonb;
  v_total int;
  v_unmatched int;
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다';
  end if;
  if not exists (select 1 from public.event_items where id = p_item_id) then
    raise exception '상품을 찾을 수 없습니다';
  end if;
  if coalesce(jsonb_array_length(p_rows), 0) = 0 then
    raise exception '원장에서 지점 데이터를 찾지 못했습니다';
  end if;

  delete from public.ledger_entries where event_item_id = p_item_id;

  insert into public.ledger_entries (event_item_id, store_name, order_date, quantity, amount)
  select p_item_id, r.store_name, min(r.order_date), sum(r.quantity), sum(r.amount)
  from (
    select
      btrim(e ->> 'store_name') as store_name,
      nullif(e ->> 'order_date', '')::date as order_date,
      coalesce((e ->> 'quantity')::int, 0) as quantity,
      coalesce((e ->> 'amount')::bigint, 0) as amount
    from jsonb_array_elements(p_rows) e
  ) r
  where r.store_name <> ''
  group by r.store_name;

  update public.event_items
  set ledger_uploaded_at = now(), ledger_file_name = p_file_name, ledger_product = p_product
  where id = p_item_id;

  v_status := public.apply_ledger_status(p_item_id);

  select count(*), count(*) filter (where store_id is null)
  into v_total, v_unmatched
  from public.ledger_entries where event_item_id = p_item_id;

  return v_status || jsonb_build_object('stores', v_total, 'unmatched', v_unmatched);
end;
$$;

-- 반품 배치 생성 (반품 엑셀 다운로드 = 반품완료). 반환: 배치 id
create or replace function public.create_return_batch(
  p_item_id bigint,
  p_submission_item_ids bigint[],
  p_unit_price int,
  p_reason text
)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_ids bigint[];
  v_ok int;
  v_batch bigint;
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다';
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_submission_item_ids) x;
  if coalesce(cardinality(v_ids), 0) = 0 then
    raise exception '반품할 지점을 선택해 주세요';
  end if;
  if p_unit_price is null or p_unit_price < 0 then
    raise exception '단가를 입력해 주세요';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception '반품사유를 입력해 주세요';
  end if;

  select count(distinct si.id) into v_ok
  from public.submission_items si
  join public.submissions s on s.id = si.submission_id
  join public.ledger_entries le
    on le.event_item_id = p_item_id and le.store_id = s.store_id and le.quantity > 0
  where si.id = any (v_ids)
    and si.event_item_id = p_item_id
    and si.status = 'verified'
    and not exists (select 1 from public.return_batch_items r where r.submission_item_id = si.id);
  if v_ok <> cardinality(v_ids) then
    raise exception '반품할 수 없는 지점이 포함되어 있습니다 (인증완료 + 결제 확인 + 미반품 지점만 가능). 새로고침 후 다시 시도해 주세요';
  end if;

  insert into public.return_batches (event_item_id, return_date, unit_price, reason, created_by)
  values (p_item_id, (now() at time zone 'Asia/Seoul')::date, p_unit_price, btrim(p_reason), auth.uid())
  returning id into v_batch;

  insert into public.return_batch_items (batch_id, submission_item_id, store_name, quantity)
  select distinct on (si.id) v_batch, si.id, le.store_name, le.quantity
  from public.submission_items si
  join public.submissions s on s.id = si.submission_id
  join public.ledger_entries le
    on le.event_item_id = p_item_id and le.store_id = s.store_id and le.quantity > 0
  where si.id = any (v_ids)
  order by si.id, le.quantity desc;

  return v_batch;
end;
$$;

-- ---------- 권한 ----------
grant select, insert, update, delete on public.ledger_entries, public.return_batches, public.return_batch_items
  to authenticated;
grant all on public.ledger_entries, public.return_batches, public.return_batch_items to service_role;
grant usage, select on all sequences in schema public to authenticated;
grant all on all sequences in schema public to service_role;
grant execute on function
  public.norm_name(text),
  public.apply_ledger_status(bigint),
  public.apply_ledger(bigint, jsonb, text, text),
  public.create_return_batch(bigint, bigint[], int, text)
  to authenticated, service_role;
revoke execute on function
  public.apply_ledger_status(bigint),
  public.apply_ledger(bigint, jsonb, text, text),
  public.create_return_batch(bigint, bigint[], int, text)
  from anon, public;
