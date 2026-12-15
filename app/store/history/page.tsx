import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { requireRole } from "@/lib/auth";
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

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">내 인증 내역</h1>
      {rows.length === 0 && <p className="card text-center text-slate-500">아직 제출한 인증이 없습니다.</p>}
      {rows.map((r) => (
        <Link key={r.id} href={`/store?date=${r.event_date}`} className="card block hover:ring-indigo-300">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold">{formatDateKo(r.event_date)}</span>
            <span className="text-xs text-slate-500">사진 {r.photos[0]?.count ?? 0}장</span>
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
