import Link from "next/link";
import { DateNav } from "@/components/DateNav";
import { StatusBadge } from "@/components/StatusBadge";
import { createClient } from "@/lib/supabase/server";
import { isValidDate, todayKST, formatDateKo } from "@/lib/date";
import { STATUSES, type Status } from "@/lib/status";
import { AddItemsForm, CopyItemsButton, ItemControls, StorageCleanup } from "./ItemTools";

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const { date: dateParam } = await searchParams;
  const date = isValidDate(dateParam) ? dateParam : todayKST();
  const supabase = await createClient();

  const [itemsRes, subsRes, storesRes, prevRes, usageRes] = await Promise.all([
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
    supabase.rpc("photo_storage_usage"),
  ]);

  const items = (itemsRes.data ?? []) as {
    id: number;
    name: string;
    ledger_uploaded_at: string | null;
  }[];
  const prevDate = (prevRes.data?.[0]?.event_date as string | undefined) ?? null;

  // 상품별 상태 집계
  const counts = new Map<number, Record<Status, number>>();
  const returnedCounts = new Map<number, number>();
  if (items.length > 0) {
    const itemIds = items.map((i) => i.id);
    const [{ data: rows }, { data: batches }] = await Promise.all([
      supabase.from("submission_items").select("event_item_id, status").in("event_item_id", itemIds),
      supabase
        .from("return_batches")
        .select("event_item_id, items:return_batch_items(count)")
        .in("event_item_id", itemIds),
    ]);
    for (const r of rows ?? []) {
      const c = counts.get(r.event_item_id) ?? { pending: 0, verified: 0, hold: 0, na: 0 };
      c[r.status as Status]++;
      counts.set(r.event_item_id, c);
    }
    for (const b of (batches ?? []) as unknown as { event_item_id: number; items: { count: number }[] }[]) {
      returnedCounts.set(b.event_item_id, (returnedCounts.get(b.event_item_id) ?? 0) + (b.items[0]?.count ?? 0));
    }
  }

  const usageBytes = Number(usageRes.data ?? 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <DateNav date={date} basePath="/admin" markEvents />
        <div className="text-sm text-slate-600">
          제출 매장 <b className="text-slate-900">{subsRes.count ?? 0}</b> / 전체{" "}
          {storesRes.count ?? 0}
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
            const c = counts.get(item.id) ?? { pending: 0, verified: 0, hold: 0, na: 0 };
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
                    {(returnedCounts.get(item.id) ?? 0) > 0 && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
                        반품완료 {returnedCounts.get(item.id)}
                      </span>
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

      <StorageCleanup usageBytes={usageBytes} today={todayKST()} />
    </div>
  );
}
