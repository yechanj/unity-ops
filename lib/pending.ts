// 관리자 할 일을 날짜별 · 상품별로 모은다. (메인 현황 / 미확인 처리 화면 공용)
//  - pending : 미확인
//  - ready   : 인증완료했지만 아직 반품하지 않음
import type { SupabaseClient } from "@supabase/supabase-js";

export type TaskKind = "pending" | "ready";

export type DayItem = {
  itemId: number;
  name: string;
  sortOrder: number;
  count: number;
  ledger: boolean; // 원장 업로드 여부 (반품하려면 필요)
};

export type DayGroup = {
  date: string; // 행사일
  count: number;
  latestAt: string; // 미확인: 가장 최근 제출 시각 / 반품 대기: 가장 최근 인증완료 시각
  items: DayItem[];
};

type Raw = {
  event_item_id: number;
  reviewed_at: string | null;
  item: { name: string; event_date: string; sort_order: number; ledger_uploaded_at: string | null };
  submission: { updated_at: string };
};

const PAGE = 1000; // Supabase 한 번에 최대 1000행

type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** 1000행 제한을 넘어도 끝까지 읽는다. query 는 정렬(order)이 있어야 한다. */
export async function fetchAll<T>(query: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(`목록을 불러오지 못했습니다: ${error.message}`);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/** id 목록을 잘라서(URL 길이 제한) 조회한 뒤 합친다. */
export async function fetchByIds<T>(
  ids: number[],
  query: (chunk: number[], from: number, to: number) => Page,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    out.push(...(await fetchAll<T>((from, to) => query(chunk, from, to))));
  }
  return out;
}

const ITEM = "item:event_items!inner(name, event_date, sort_order, ledger_uploaded_at)";
const SUB = "submission:submissions!inner(updated_at)";

export async function loadDayGroups(supabase: SupabaseClient, kind: TaskKind): Promise<DayGroup[]> {
  // 반품 대기 = 상태가 '인증완료' (반품하면 상태가 '반품완료'로 바뀜)
  const raws = await fetchAll<Raw>((from, to) =>
    supabase
      .from("submission_items")
      .select(`event_item_id, reviewed_at, ${ITEM}, ${SUB}`)
      .eq("status", kind === "pending" ? "pending" : "verified")
      .order("id")
      .range(from, to),
  );

  const days = new Map<string, DayGroup & { byItem: Map<number, DayItem> }>();
  for (const r of raws) {
    const date = r.item.event_date;
    const at = (kind === "ready" && r.reviewed_at) || r.submission.updated_at;
    let day = days.get(date);
    if (!day) {
      day = { date, count: 0, latestAt: at, items: [], byItem: new Map() };
      days.set(date, day);
    }
    day.count++;
    if (at > day.latestAt) day.latestAt = at;
    const item = day.byItem.get(r.event_item_id) ?? {
      itemId: r.event_item_id,
      name: r.item.name,
      sortOrder: r.item.sort_order,
      count: 0,
      ledger: !!r.item.ledger_uploaded_at,
    };
    item.count++;
    day.byItem.set(r.event_item_id, item);
  }

  return [...days.values()]
    .map(({ byItem, ...day }) => ({
      ...day,
      items: [...byItem.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.itemId - b.itemId),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export const loadPendingDays = (supabase: SupabaseClient) => loadDayGroups(supabase, "pending");
