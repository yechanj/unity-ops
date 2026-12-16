import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "admin" | "store";

export type Comment = { id: number; role: Role; body: string; createdAt: string };

// comment_threads 뷰 한 줄 = 매장 × 날짜 대화 하나
export type Thread = {
  store_id: string;
  store_code: string;
  store_name: string;
  event_date: string;
  total: number;
  last_at: string;
  last_body: string;
  last_role: Role;
  last_store_at: string | null;
  last_admin_at: string | null;
  admin_read_at: string | null;
  store_read_at: string | null;
};

/** 상대가 보낸 코멘트를 아직 읽지 않았는지 */
export function isUnread(t: Thread, role: Role): boolean {
  const other = role === "admin" ? t.last_store_at : t.last_admin_at;
  const read = role === "admin" ? t.admin_read_at : t.store_read_at;
  return !!other && (!read || Date.parse(other) > Date.parse(read));
}

/** 볼 수 있는 대화 목록 (점주는 RLS 로 본인 것만), 최근 순. 요청 1회에 한 번만 조회 */
export const loadThreads = cache(async (): Promise<Thread[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("comment_threads")
    .select("*")
    .order("last_at", { ascending: false })
    .limit(1000);
  return (data ?? []) as Thread[];
});

export async function fetchComments(storeId: string, date: string): Promise<Comment[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("comments")
    .select("id, author_role, body, created_at")
    .eq("store_id", storeId)
    .eq("event_date", date)
    .order("created_at");
  return (data ?? []).map((c) => ({
    id: c.id as number,
    role: c.author_role as Role,
    body: c.body as string,
    createdAt: c.created_at as string,
  }));
}

/** 매장별 대화 표시용: storeId → { 코멘트 수, 안 읽음 } (관리자 화면, 날짜 하나) */
export async function threadMarks(date: string): Promise<Record<string, ThreadMark>> {
  const threads = await loadThreads();
  return Object.fromEntries(
    threads
      .filter((t) => t.event_date === date)
      .map((t) => [t.store_id, { total: t.total, unread: isUnread(t, "admin") }]),
  );
}

export type ThreadMark = { total: number; unread: boolean };
