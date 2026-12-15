import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, formatDateKo, isValidDate, todayKST } from "@/lib/date";
import { getSignedUrls } from "@/lib/storage";
import { DateNav } from "@/components/DateNav";
import type { Status } from "@/lib/status";
import { StoreForm, type ExistingSubmission } from "./StoreForm";

export default async function StorePage({ searchParams }: PageProps<"/store">) {
  const profile = await requireRole("store");
  const { date: dateParam } = await searchParams;
  const today = todayKST();
  const date = isValidDate(dateParam) && dateParam <= today ? dateParam : today;
  const supabase = await createClient();

  const [itemsRes, subRes, recentRes] = await Promise.all([
    supabase
      .from("event_items")
      .select("id, name")
      .eq("event_date", date)
      .order("sort_order")
      .order("id"),
    supabase
      .from("submissions")
      .select(
        "id, updated_at, items:submission_items(event_item_id, sale_price, status), photos:submission_photos(id, storage_path)",
      )
      .eq("store_id", profile.id)
      .eq("event_date", date)
      .maybeSingle(),
    // 최근 14일 중 행사가 있었던 날짜
    supabase
      .from("event_items")
      .select("event_date")
      .gte("event_date", addDays(today, -13))
      .lte("event_date", today)
      .order("event_date", { ascending: false }),
  ]);

  const items = (itemsRes.data ?? []) as { id: number; name: string }[];
  const recentDates = [...new Set((recentRes.data ?? []).map((r) => r.event_date as string))];

  let existing: ExistingSubmission | null = null;
  if (subRes.data) {
    const sub = subRes.data as unknown as {
      id: number;
      updated_at: string;
      items: { event_item_id: number; sale_price: number; status: Status }[];
      photos: { id: number; storage_path: string }[];
    };
    const photos = [...sub.photos].sort((a, b) => a.id - b.id);
    const urls = await getSignedUrls(
      supabase,
      photos.map((p) => p.storage_path),
    );
    existing = {
      updatedAt: sub.updated_at,
      items: sub.items,
      photos: photos.map((p) => ({ id: p.id, url: urls[p.storage_path] ?? "" })),
      locked: sub.items.some((i) => i.status !== "pending"),
    };
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h1 className="text-xl font-bold">{formatDateKo(date)} 행사 인증</h1>
        <DateNav date={date} basePath="/store" maxDate={today} markEvents />
        {recentDates.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">최근 행사일</span>
            {recentDates.map((d) => (
              <Link
                key={d}
                href={`/store?date=${d}`}
                className={`rounded-full px-3 py-1 text-sm ring-1 ${
                  d === date
                    ? "bg-orange-500 font-semibold text-white ring-orange-500"
                    : "bg-white text-slate-600 ring-slate-300"
                }`}
              >
                {d === today ? "오늘" : formatDateKo(d)}
              </Link>
            ))}
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <p className="card py-10 text-center text-slate-500">
          {date === today ? "오늘은" : "이 날은"} 등록된 행사 상품이 없습니다.
        </p>
      ) : (
        <StoreForm
          key={`${date}-${existing?.updatedAt ?? "new"}`}
          date={date}
          storeCode={profile.store_code}
          items={items}
          existing={existing}
        />
      )}
    </div>
  );
}
