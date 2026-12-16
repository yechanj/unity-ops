import Link from "next/link";
import { isUnread, loadThreads } from "@/lib/comments";
import { CommentInbox, type InboxRow } from "./CommentInbox";

export default async function CommentsPage({ searchParams }: PageProps<"/admin/comments">) {
  const { unread: unreadParam } = await searchParams;
  const onlyUnread = unreadParam === "1";
  const threads = await loadThreads();

  const all: InboxRow[] = threads.map((t) => ({
    key: `${t.store_id}_${t.event_date}`,
    storeId: t.store_id,
    storeCode: t.store_code,
    storeName: t.store_name,
    date: t.event_date,
    total: t.total,
    lastAt: t.last_at,
    lastBody: t.last_body,
    lastRole: t.last_role,
    unread: isUnread(t, "admin"),
  }));
  const unreadCount = all.filter((r) => r.unread).length;

  const chip = (active: boolean, href: string, label: string) => (
    <Link
      href={href}
      className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${
        active ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold">코멘트</h1>
        {chip(!onlyUnread, "/admin/comments", `전체 ${all.length}`)}
        {chip(onlyUnread, "/admin/comments?unread=1", `안 읽음 ${unreadCount}`)}
      </div>
      {all.length === 0 ? (
        <p className="card py-10 text-center text-sm text-slate-400">
          아직 주고받은 코멘트가 없습니다.
        </p>
      ) : (
        <CommentInbox key={String(onlyUnread)} rows={all} onlyUnread={onlyUnread} />
      )}
    </div>
  );
}
