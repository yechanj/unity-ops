import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { requireRole } from "@/lib/auth";
import { isUnread, loadThreads } from "@/lib/comments";
import { createClient } from "@/lib/supabase/server";
import { formatDateKo } from "@/lib/date";
import type { Status } from "@/lib/status";

type HistoryRow = {
  id: number;
  event_date: string;
  items: { sale_price: number; status: Status; item: { name: string; sort_order: number } }[];
  photos: { count: number }[];
};

export default async function HistoryPage() {
  const profile = await requireRole("store");
  const supabase = await createClient();
  const { data } = await supabase
    .from("submissions")
    .select(
      "id, event_date, items:submission_items(sale_price, status, item:event_items(name, sort_order)), photos:submission_photos(count)",
    )
    .eq("store_id", profile.id)
    .order("event_date", { ascending: false })
    .limit(60);
  const rows = (data ?? []) as unknown as HistoryRow[];
  const threads = new Map((await loadThreads()).map((t) => [t.event_date, t]));

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">내 인증 내역</h1>
      {rows.length === 0 && <p className="card text-center text-slate-500">아직 제출한 인증이 없습니다.</p>}
      {rows.map((r) => (
        <Link key={r.id} href={`/store?date=${r.event_date}`} className="card block hover:ring-orange-300">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold">{formatDateKo(r.event_date)}</span>
            <span className="flex items-center gap-2 text-xs text-slate-500">
              {threads.has(r.event_date) && (
                <span className="relative rounded-full bg-amber-50 px-2 py-0.5 text-amber-900 ring-1 ring-amber-300">
                  💬 {threads.get(r.event_date)!.total}
                  {isUnread(threads.get(r.event_date)!, "store") && (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                  )}
                </span>
              )}
              사진 {r.photos[0]?.count ?? 0}장
            </span>
          </div>
          <ul className="space-y-1">
            {[...r.items]
              .sort((a, b) => a.item.sort_order - b.item.sort_order)
              .map((i) => (
                <li key={i.item.name} className="flex items-center justify-between gap-2 text-sm">
                  <span>{i.item.name}</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-slate-600">
                      {i.sale_price.toLocaleString("ko-KR")}원
                    </span>
                    <StatusBadge status={i.status} />
                  </span>
                </li>
              ))}
          </ul>
        </Link>
      ))}
    </div>
  );
}
