-- =====================================================================
-- 0009: 결제수량 수기 입력 (0008 다음에 Run)
--  - 원장 업로드 없이도 관리자가 지점별 결제수량을 직접 입력
--  - 미확인 인증은 입력과 동시에 판정: 수량 > 0 → 인증완료, 0 → 보류 (원장 대조와 같은 규칙)
--  - 나중에 원장을 업로드하면 원장 수량으로 통째로 교체됨 (apply_ledger 가 기존 행을 모두 지움)
-- =====================================================================

alter table public.ledger_entries add column manual boolean not null default false;

-- p_quantity 가 null 이면 입력 지우기. 반환: 그 지점 인증의 현재 상태 (인증 안 했으면 null)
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
    raise exception '반품 엑셀로 반품된 지점은 결제수량을 바꿀 수 없습니다';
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

grant execute on function public.set_paid_quantity(bigint, uuid, int) to authenticated, service_role;
revoke execute on function public.set_paid_quantity(bigint, uuid, int) from anon, public;
