import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, formatDateKo, isValidDate, todayKST } from "@/lib/date";
import { getSignedUrls } from "@/lib/storage";
import { CommentThread } from "@/components/CommentThread";
import { DateStrip } from "@/components/DateStrip";
import { fetchComments, isUnread, loadThreads } from "@/lib/comments";
import { buildDayStates, type Status, type SubmissionStatuses } from "@/lib/status";
import { StoreForm, type ExistingSubmission } from "./StoreForm";

export default async function StorePage({ searchParams }: PageProps<"/store">) {
  const profile = await requireRole("store");
  const { date: dateParam } = await searchParams;
  const today = todayKST();
  // 미래 날짜도 미리 인증할 수 있음
  const date = isValidDate(dateParam) ? dateParam : today;
  // 날짜 띠 범위: 고른 날짜 앞뒤 3주
  const stripStart = addDays(date, -21);
  const stripEnd = addDays(date, 20);
  const supabase = await createClient();

  const [itemsRes, subRes, eventDaysRes, stripSubsRes, threads, comments] = await Promise.all([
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
    // 날짜 띠 범위에서 행사가 있는 날짜
    supabase
      .from("event_items")
      .select("event_date")
      .gte("event_date", stripStart)
      .lte("event_date", stripEnd),
    // 날짜 띠 범위의 내 제출 (진행 상태 표시용)
    supabase
      .from("submissions")
      .select("event_date, items:submission_items(status)")
      .eq("store_id", profile.id)
      .gte("event_date", stripStart)
      .lte("event_date", stripEnd),
    loadThreads(),
    fetchComments(profile.id, date),
  ]);

  const items = (itemsRes.data ?? []) as { id: number; name: string }[];
  const dayStates = buildDayStates(
    (eventDaysRes.data ?? []).map((r) => r.event_date as string),
    (stripSubsRes.data ?? []) as unknown as SubmissionStatuses[],
  );
  // 관리자 답장을 아직 안 읽은 날짜
  const unreadDates = threads.filter((t) => isUnread(t, "store")).map((t) => t.event_date);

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
      <DateStrip
        date={date}
        today={today}
        start={stripStart}
        end={stripEnd}
        basePath="/store"
        dayStates={dayStates}
        storeId={profile.id}
        unreadDates={unreadDates}
      />
      {unreadDates.some((d) => d !== date) && (
        <div className="-mt-1 flex items-center gap-2 overflow-x-auto text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="shrink-0 font-semibold text-rose-700">💬 새 답장</span>
          {unreadDates
            .filter((d) => d !== date)
            .map((d) => (
              <Link
                key={d}
                href={`/store?date=${d}`}
                className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-rose-700 ring-1 ring-rose-300 hover:bg-rose-100"
              >
                {formatDateKo(d)}
              </Link>
            ))}
        </div>
      )}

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

      <section className="card space-y-2">
        <h2 className="font-bold">💬 관리자에게 문의 · {formatDateKo(date)}</h2>
        <CommentThread
          key={date}
          storeId={profile.id}
          date={date}
          role="store"
          initial={comments}
          unread={unreadDates.includes(date)}
        />
      </section>
    </div>
  );
}
