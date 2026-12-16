import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dateKST, formatDateKo, isValidDate } from "@/lib/date";
import { threadMarks } from "@/lib/comments";
import { fetchByIds, loadPendingDays } from "@/lib/pending";
import { getSignedUrls } from "@/lib/storage";
import type { Status } from "@/lib/status";
import { ReviewBoard, type ReviewItem, type ReviewRow } from "./ReviewBoard";

type PendingRaw = {
  id: number;
  event_item_id: number;
  sale_price: number;
  admin_note: string | null;
  submission: {
    id: number;
    updated_at: string;
    store: { id: string; store_code: string; store_name: string };
  };
};

export default async function ReviewPage({ searchParams }: PageProps<"/admin/review">) {
  const { date } = await searchParams;
  if (!isValidDate(date)) redirect("/admin");
  const supabase = await createClient();

  const [days, itemsRes] = await Promise.all([
    loadPendingDays(supabase),
    supabase
      .from("event_items")
      .select("id, name")
      .eq("event_date", date)
      .order("sort_order")
      .order("id"),
  ]);
  const items = (itemsRes.data ?? []) as { id: number; name: string }[];
  const itemIds = items.map((i) => i.id);

  const [pending, statuses] = await Promise.all([
    fetchByIds<PendingRaw>(itemIds, (chunk, from, to) =>
      supabase
        .from("submission_items")
        .select(
          "id, event_item_id, sale_price, admin_note, submission:submissions!inner(id, updated_at, store:profiles!inner(id, store_code, store_name))",
        )
        .eq("status", "pending")
        .in("event_item_id", chunk)
        .order("id")
        .range(from, to),
    ),
    fetchByIds<{ event_item_id: number; status: Status }>(itemIds, (chunk, from, to) =>
      supabase
        .from("submission_items")
        .select("event_item_id, status")
        .in("event_item_id", chunk)
        .order("id")
        .range(from, to),
    ),
  ]);

  // 진행률: 상품별 전체 인증 수 / 처리된 수
  const totals = new Map<number, { total: number; done: number }>();
  for (const r of statuses) {
    const t = totals.get(r.event_item_id) ?? { total: 0, done: 0 };
    t.total++;
    if (r.status !== "pending") t.done++;
    totals.set(r.event_item_id, t);
  }

  // 사진 (매장 제출 단위)
  const submissionIds = [...new Set(pending.map((r) => r.submission.id))];
  const photoRows = await fetchByIds<{ submission_id: number; storage_path: string }>(
    submissionIds,
    (chunk, from, to) =>
      supabase
        .from("submission_photos")
        .select("submission_id, storage_path")
        .in("submission_id", chunk)
        .order("id")
        .range(from, to),
  );
  const urlMap = await getSignedUrls(
    supabase,
    photoRows.map((p) => p.storage_path),
  );
  const photos = new Map<number, string[]>();
  for (const p of photoRows) {
    const url = urlMap[p.storage_path];
    if (!url) continue;
    photos.set(p.submission_id, [...(photos.get(p.submission_id) ?? []), url]);
  }

  const itemName = new Map(items.map((i) => [i.id, i.name]));
  const rows: ReviewRow[] = pending
    .map((r) => ({
      id: r.id,
      itemId: r.event_item_id,
      itemName: itemName.get(r.event_item_id) ?? "",
      submissionId: r.submission.id,
      storeId: r.submission.store.id,
      storeCode: r.submission.store.store_code,
      storeName: r.submission.store.store_name,
      salePrice: r.sale_price,
      note: r.admin_note ?? "",
      submittedAt: r.submission.updated_at,
      late: dateKST(r.submission.updated_at) > date,
      photos: photos.get(r.submission.id) ?? [],
    }))
    .sort((a, b) => a.storeName.localeCompare(b.storeName, "ko"));

  const reviewItems: ReviewItem[] = items.map((i) => ({
    id: i.id,
    name: i.name,
    total: totals.get(i.id)?.total ?? 0,
    done: totals.get(i.id)?.done ?? 0,
  }));

  // 다른 미확인 날짜로 이동하는 띠 (오래된 날 → 최근)
  const rail = [...days].reverse();
  const index = rail.findIndex((d) => d.date === date);
  const next = rail.find((d) => d.date !== date);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin" className="text-sm text-amber-900/60 hover:text-orange-600">
          ← 미확인 현황
        </Link>
        <Link
          href={`/admin/day?date=${date}`}
          className="text-sm text-amber-900/60 hover:text-orange-600"
        >
          이 날 상품 관리 →
        </Link>
      </div>

      {rail.length > 0 && (
        <nav aria-label="미확인이 있는 날짜" className="-mx-4 overflow-x-auto px-4 pb-1">
          <div className="flex w-max gap-1.5">
            {rail.map((d) => {
              const active = d.date === date;
              return (
                <Link
                  key={d.date}
                  href={`/admin/review?date=${d.date}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition ${
                    active
                      ? "bg-amber-900 text-white ring-amber-900"
                      : "bg-white text-amber-950 ring-amber-200 hover:ring-orange-300"
                  }`}
                >
                  {Number(d.date.slice(5, 7))}/{Number(d.date.slice(8))}
                  <span
                    className={`rounded-full px-1.5 text-xs leading-5 tabular-nums ${
                      active ? "bg-white/20" : "bg-orange-500 text-white"
                    }`}
                  >
                    {d.count}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <ReviewBoard
        key={date}
        date={date}
        dateLabel={formatDateKo(date)}
        marks={await threadMarks(date)}
        items={reviewItems}
        rows={rows}
        position={index >= 0 ? { index: index + 1, of: rail.length } : null}
        nextDate={next ? { date: next.date, label: formatDateKo(next.date), count: next.count } : null}
      />
    </div>
  );
}
