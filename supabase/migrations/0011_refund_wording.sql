-- =====================================================================
-- 0011: 화면 용어 '반품' → '환급' (0010 다음에 Run)
--  - 관리자에게 보이는 오류 문구만 바꿈. 함수 동작은 0003 / 0007 / 0009 와 같음.
-- =====================================================================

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
    -- 반품 배치 생성/취소가 상태를 맞출 때(app.return_sync)는 통과
    if coalesce(current_setting('app.return_sync', true), '') <> 'on'
       and exists (select 1 from public.return_batch_items where submission_item_id = old.id) then
      raise exception '환급 엑셀로 환급 처리된 지점은 상태를 바꿀 수 없습니다. 환급 내역에서 환급 취소 후 변경해 주세요';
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
    raise exception '환급할 지점을 선택해 주세요';
  end if;
  if p_unit_price is null or p_unit_price < 0 then
    raise exception '단가를 입력해 주세요';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception '환급사유를 입력해 주세요';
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
    raise exception '환급할 수 없는 지점이 포함되어 있습니다 (인증완료 + 결제 확인 + 미환급 지점만 가능). 새로고침 후 다시 시도해 주세요';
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

create or replace function public.set_paid_quantity(p_item_id bigint, p_store_id uuid, p_quantity int)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_si bigint;
  v_name text;
begin
  if not public.is_admin() then
    raise exception '관리자만 사용할 수 있습니다';
  end if;
  if p_quantity is not null and (p_quantity < 0 or p_quantity > 100000) then
    raise exception '결제수량이 올바르지 않습니다';
  end if;

  select si.id into v_si
  from public.submission_items si
  join public.submissions s on s.id = si.submission_id
  where si.event_item_id = p_item_id and s.store_id = p_store_id;

  if v_si is not null
     and exists (select 1 from public.return_batch_items where submission_item_id = v_si) then
    raise exception '환급 엑셀로 환급된 지점은 결제수량을 바꿀 수 없습니다';
  end if;

  -- 원장에서 온 행이면 원장 상호를 그대로 유지 (반품 엑셀에 쓰임)
  select store_name into v_name
  from public.ledger_entries
  where event_item_id = p_item_id and store_id = p_store_id
  order by quantity desc
  limit 1;
  if v_name is null then
    select store_name into v_name from public.profiles where id = p_store_id and role = 'store';
  end if;
  if v_name is null then
    raise exception '매장을 찾을 수 없습니다';
  end if;

  delete from public.ledger_entries where event_item_id = p_item_id and store_id = p_store_id;

  if p_quantity is not null then
    insert into public.ledger_entries (event_item_id, store_name, store_id, quantity, manual)
    values (p_item_id, v_name, p_store_id, p_quantity, true)
    on conflict (event_item_id, store_name)
      do update set store_id = excluded.store_id, quantity = excluded.quantity, manual = true;

    if v_si is not null then
      update public.submission_items
      set status = case when p_quantity > 0 then 'verified'::public.item_status else 'hold'::public.item_status end
      where id = v_si and status = 'pending';
    end if;
  end if;

  return (select status::text from public.submission_items where id = v_si);
end;
$$;
