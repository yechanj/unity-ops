-- =====================================================================
-- 0005: 잠금 단위를 "날짜(제출 건)" → "상품" 으로 변경
--  - 관리자가 상태를 바꾼 상품(미확인 이외)만 수정/삭제 불가
--  - 같은 날짜의 다른 상품은 계속 체크해서 판매가 입력·추가 등록 가능
--  - 검토가 시작된 뒤에는 기존 사진 삭제 불가(사진 추가는 가능), 날짜 전체 삭제 불가
-- =====================================================================

-- ---------- RLS 변경 ----------
-- submissions: 검토가 시작돼도 점주가 updated_at 갱신 가능 (삭제는 기존대로 잠금)
drop policy submissions_update on public.submissions;
create policy submissions_update on public.submissions for update to authenticated
  using (store_id = auth.uid() or public.is_admin())
  with check (store_id = auth.uid() or public.is_admin());

-- submission_items: 새 상품 추가는 항상 가능 (트리거가 status=pending 으로 강제)
drop policy submission_items_insert on public.submission_items;
create policy submission_items_insert on public.submission_items for insert to authenticated
  with check (
    public.is_admin()
    or (
      public.owns_submission(submission_id)
      and exists (
        select 1 from public.event_items ei
        join public.submissions s on s.id = submission_id
        where ei.id = event_item_id and ei.event_date = s.event_date
      )
    )
  );

-- submission_items: 미확인 상품만 점주가 수정/삭제
drop policy submission_items_update on public.submission_items;
create policy submission_items_update on public.submission_items for update to authenticated
  using (
    public.is_admin()
    or (public.owns_submission(submission_id) and status = 'pending')
  );

drop policy submission_items_delete on public.submission_items;
create policy submission_items_delete on public.submission_items for delete to authenticated
  using (
    public.is_admin()
    or (public.owns_submission(submission_id) and status = 'pending')
  );

-- submission_photos: 사진 추가는 항상 가능 (삭제는 기존대로 잠금)
drop policy submission_photos_insert on public.submission_photos;
create policy submission_photos_insert on public.submission_photos for insert to authenticated
  with check (public.is_admin() or public.owns_submission(submission_id));

-- ---------- RPC: 점주 제출 저장 ----------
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
    -- 검토된 상품은 빼거나 판매가를 바꿀 수 없음
    if exists (
      select 1 from public.submission_items si
      where si.submission_id = v_sid and si.status <> 'pending'
        and not exists (
          select 1 from jsonb_array_elements(p_items) e
          where (e ->> 'event_item_id')::bigint = si.event_item_id
            and (e ->> 'sale_price')::int = si.sale_price
        )
    ) then
      raise exception '관리자가 확인한 상품은 수정할 수 없습니다. 새로고침 후 다시 시도해 주세요';
    end if;
    if coalesce(array_length(p_remove_photo_ids, 1), 0) > 0 then
      raise exception '관리자 검토가 시작되어 기존 사진은 삭제할 수 없습니다';
    end if;
  end if;

  if v_sid is null then
    insert into public.submissions (store_id, event_date)
    values (v_uid, p_date) returning id into v_sid;
  else
    update public.submissions set updated_at = now() where id = v_sid;
  end if;

  delete from public.submission_items si
  where si.submission_id = v_sid
    and si.status = 'pending'
    and si.event_item_id not in (
      select (e ->> 'event_item_id')::bigint from jsonb_array_elements(p_items) e
    );

  -- 검토된 상품은 그대로 두고, 미확인/새 상품만 저장
  insert into public.submission_items (submission_id, event_item_id, sale_price)
  select v_sid, (e ->> 'event_item_id')::bigint, (e ->> 'sale_price')::int
  from jsonb_array_elements(p_items) e
  where not exists (
    select 1 from public.submission_items si
    where si.submission_id = v_sid
      and si.event_item_id = (e ->> 'event_item_id')::bigint
      and si.status <> 'pending'
  )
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
