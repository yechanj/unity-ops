import Link from "next/link";
import { DateNav } from "@/components/DateNav";
import { StatusBadge } from "@/components/StatusBadge";
import { createClient } from "@/lib/supabase/server";
import { isValidDate, todayKST, formatDateKo } from "@/lib/date";
import { fetchAll } from "@/lib/pending";
import { STATUSES, type Status } from "@/lib/status";
import { AddItemsForm, CopyItemsButton, ItemControls } from "../ItemTools";

export default async function AdminDay({ searchParams }: PageProps<"/admin/day">) {
  const { date: dateParam } = await searchParams;
  const date = isValidDate(dateParam) ? dateParam : todayKST();
  const supabase = await createClient();

  const [itemsRes, subsRes, storesRes, prevRes] = await Promise.all([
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
  ]);

  const items = (itemsRes.data ?? []) as {
    id: number;
    name: string;
    ledger_uploaded_at: string | null;
  }[];
  const prevDate = (prevRes.data?.[0]?.event_date as string | undefined) ?? null;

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

  const pendingTotal = [...counts.values()].reduce((sum, c) => sum + c.pending, 0);

  return (
    <div className="space-y-5">
      <Link href="/admin" className="text-sm text-amber-900/60 hover:text-orange-600">
        ← 처리 현황
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <DateNav date={date} basePath="/admin/day" markEvents />
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          {pendingTotal > 0 && (
            <Link
              href={`/admin/review?date=${date}`}
              className="rounded-full bg-orange-500 px-3 py-1.5 font-semibold text-white shadow-sm hover:bg-orange-600"
            >
              이 날 미확인 {pendingTotal}건 처리 →
            </Link>
          )}
          <span>
            제출 매장 <b className="text-slate-900">{subsRes.count ?? 0}</b> / 전체{" "}
            {storesRes.count ?? 0}
          </span>
        </div>
      </div>

      <section className="card space-y-3">
        <h2 className="font-bold">{formatDateKo(date)} 행사 상품 등록</h2>
        <AddItemsForm date={date} />
        {items.length === 0 && prevDate && <CopyItemsButton fromDate={prevDate} toDate={date} />}
      </section>

      <section className="space-y-2">
        {items.length === 0 ? (
          <p className="card text-center text-sm text-slate-500">
            이 날짜에 등록된 행사 상품이 없습니다.
          </p>
        ) : (
          items.map((item, index) => {
            const c = counts.get(item.id) ?? emptyCounts();
            const total = STATUSES.reduce((sum, s) => sum + c[s], 0);
            return (
              <div key={item.id} className="card flex flex-wrap items-center gap-3">
                <Link
                  href={`/admin/items/${item.id}`}
                  className="group mr-auto min-w-0 flex-1 basis-60"
                >
                  <div className="text-lg font-bold group-hover:text-orange-600">
                    {item.name} <span className="text-sm font-normal text-slate-400">→</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
                    <span className="mr-1">제출 {total}</span>
                    {STATUSES.map((s) =>
                      c[s] > 0 ? (
                        <span key={s} className="inline-flex items-center gap-1">
                          <StatusBadge status={s} />
                          <span>{c[s]}</span>
                        </span>
                      ) : null,
                    )}
                    <span
                      className={`text-xs ${item.ledger_uploaded_at ? "text-emerald-700" : "text-slate-400"}`}
                    >
                      {item.ledger_uploaded_at ? "원장 ✓" : "원장 미업로드"}
                    </span>
                  </div>
                </Link>
                <ItemControls
                  id={item.id}
                  name={item.name}
                  isFirst={index === 0}
                  isLast={index === items.length - 1}
                />
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
