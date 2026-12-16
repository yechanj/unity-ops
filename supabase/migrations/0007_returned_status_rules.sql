-- =====================================================================
-- 0007: '반품완료' 상태 규칙 (0006 을 먼저 실행한 뒤 Run)
--  - 반품 엑셀 받기(반품 배치 생성) → 해당 지점 상태가 자동으로 '반품완료'
--  - 반품 취소(배치 삭제)          → '반품완료' 였던 지점은 자동으로 '인증완료'
--  - 관리자는 반품 엑셀 없이도 상태를 직접 '반품완료'로 바꿀 수 있음
--  - 반품 엑셀로 반품된 지점은 기존처럼 반품 취소 전에는 상태 변경 불가
-- =====================================================================

-- ---------- 트리거 보강 ----------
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
      raise exception '반품 엑셀로 반품 처리된 지점은 상태를 바꿀 수 없습니다. 반품 내역에서 반품 취소 후 변경해 주세요';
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

-- ---------- 반품 배치 ↔ 상태 자동 동기화 ----------
create or replace function public.sync_return_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.return_sync', 'on', true);
  if tg_op = 'INSERT' then
    update public.submission_items set status = 'returned'
    where id = new.submission_item_id and status <> 'returned';
  else
    update public.submission_items set status = 'verified'
    where id = old.submission_item_id and status = 'returned';
  end if;
  perform set_config('app.return_sync', 'off', true);
  return null;
end;
$$;

drop trigger if exists return_batch_items_sync on public.return_batch_items;
create trigger return_batch_items_sync
after insert or delete on public.return_batch_items
for each row execute function public.sync_return_status();

-- ---------- 기존 반품 건을 '반품완료' 상태로 ----------
select set_config('app.return_sync', 'on', true);
update public.submission_items si
set status = 'returned'
where si.status <> 'returned'
  and exists (select 1 from public.return_batch_items r where r.submission_item_id = si.id);
select set_config('app.return_sync', 'off', true);
