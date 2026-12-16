import { DateStrip } from "@/components/DateStrip";
import { createClient } from "@/lib/supabase/server";
import { addDays, isValidDate, todayKST } from "@/lib/date";
import { fetchAll } from "@/lib/pending";
import { STATUSES, type DayProgress, type Status } from "@/lib/status";
import { AddItemsForm, CopyItemsButton, ItemCard } from "../ItemTools";

export default async function AdminDay({ searchParams }: PageProps<"/admin/day">) {
  const { date: dateParam } = await searchParams;
  const today = todayKST();
  const date = isValidDate(dateParam) ? dateParam : today;
  // 날짜 띠 범위: 고른 날짜 앞뒤 3주
  const stripStart = addDays(date, -21);
  const stripEnd = addDays(date, 20);
  const supabase = await createClient();

  const [itemsRes, subsRes, storesRes, prevRes, stripRes] = await Promise.all([
    supabase
      .from("event_items")
      .select("id, name, sort_order, ledger_uploaded_at")
      .eq("event_date", date)
      .order("sort_order")
      .order("id"),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("event_date", date),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "store")
      .eq("active", true),
    supabase
      .from("event_items")
      .select("event_date")
      .lt("event_date", date)
      .order("event_date", { ascending: false })
      .limit(1),
    supabase.from("event_items").select("event_date").gte("event_date", stripStart).lte("event_date", stripEnd),
  ]);

  const items = (itemsRes.data ?? []) as {
    id: number;
    name: string;
    ledger_uploaded_at: string | null;
  }[];
  const prevDate = (prevRes.data?.[0]?.event_date as string | undefined) ?? null;
  const storeCount = storesRes.count ?? 0;
  const subCount = subsRes.count ?? 0;
  // 관리자 날짜 띠: 행사가 있는 날에 점
  const eventDays: Record<string, DayProgress> = Object.fromEntries(
    (stripRes.data ?? []).map((r) => [r.event_date as string, "todo" as const]),
  );

  // 상품별 상태 집계
  const counts = new Map<number, Record<Status, number>>();
  const emptyCounts = () => Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  if (items.length > 0) {
    const rows = await fetchAll<{ event_item_id: number; status: Status }>((from, to) =>
      supabase
        .from("submission_items")
        .select("event_item_id, status")
        .in(
          "event_item_id",
          items.map((i) => i.id),
        )
        .order("id")
        .range(from, to),
    );
    for (const r of rows) {
      const c = counts.get(r.event_item_id) ?? emptyCounts();
      c[r.status]++;
      counts.set(r.event_item_id, c);
    }
  }

  const subPercent = storeCount ? Math.min(100, Math.round((subCount / storeCount) * 100)) : 0;

  return (
    <div className="space-y-4">
      <DateStrip
        date={date}
        today={today}
        start={stripStart}
        end={stripEnd}
        basePath="/admin/day"
        dayStates={eventDays}
        wide
      />

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="flex items-center gap-2 font-bold text-amber-950">
            <span aria-hidden className="text-lg">🧺</span> 행사 상품 등록
          </h2>
          {/* 이 날 제출 매장 */}
          <div className="flex items-center gap-2.5 text-xs text-slate-500">
            <span>
              제출 매장 <b className="text-sm font-extrabold tabular-nums text-amber-950">{subCount}</b>
              <span className="tabular-nums"> / {storeCount}</span>
            </span>
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-amber-100">
              <span className="block h-full rounded-full bg-orange-400" style={{ width: `${subPercent}%` }} />
            </span>
          </div>
        </div>
        <AddItemsForm date={date} />
        {items.length === 0 && prevDate && <CopyItemsButton fromDate={prevDate} toDate={date} />}
      </section>

      {items.length === 0 ? (
        <section className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-amber-200 bg-white/60 py-12 text-center">
          <span aria-hidden className="text-4xl">🍉</span>
          <p className="font-bold text-amber-950">이 날 등록된 행사 상품이 없어요</p>
          <p className="text-sm text-slate-500">위에서 상품을 추가하면 점주 화면에 바로 나타납니다.</p>
        </section>
      ) : (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-2 px-1 font-bold text-amber-950">
            <span aria-hidden className="text-lg">🍊</span> 행사 상품
            <span className="rounded-full bg-amber-100 px-2 text-sm font-bold tabular-nums text-amber-900">
              {items.length}
            </span>
          </h2>
          <ul className="space-y-2.5">
            {items.map((item, index) => (
              <ItemCard
                key={item.id}
                id={item.id}
                name={item.name}
                index={index}
                isFirst={index === 0}
                isLast={index === items.length - 1}
                counts={counts.get(item.id) ?? emptyCounts()}
                storeCount={storeCount}
                ledger={!!item.ledger_uploaded_at}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
