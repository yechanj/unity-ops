"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth";
import { fetchComments, type Comment } from "@/lib/comments";
import { isValidDate } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";

export type CommentResult = { error?: string; comments?: Comment[] };

// 점주는 항상 본인 대화만 (storeId 무시)
async function resolve(storeId: string, date: string) {
  const profile = await getProfile();
  if (!profile || !profile.active) throw new Error("로그인이 필요합니다.");
  if (!isValidDate(date)) throw new Error("날짜가 올바르지 않습니다.");
  return { profile, storeId: profile.role === "admin" ? storeId : profile.id };
}

function refresh() {
  revalidatePath("/admin", "layout");
  revalidatePath("/store", "layout");
}

async function markReadAs(storeId: string, date: string, role: "admin" | "store") {
  const supabase = await createClient();
  await supabase
    .from("comment_reads")
    .upsert({ store_id: storeId, event_date: date, role, read_at: new Date().toISOString() });
}

export async function loadComments(storeId: string, date: string): Promise<CommentResult> {
  const r = await resolve(storeId, date);
  return { comments: await fetchComments(r.storeId, date) };
}

export async function postComment(storeId: string, date: string, body: string): Promise<CommentResult> {
  const text = body.trim();
  if (!text) return { error: "내용을 입력해 주세요." };
  if (text.length > 500) return { error: "500자 이하로 입력해 주세요." };
  const r = await resolve(storeId, date);
  const supabase = await createClient();
  const { error } = await supabase
    .from("comments")
    .insert({ store_id: r.storeId, event_date: date, author_role: r.profile.role, body: text });
  if (error) return { error: error.message };
  // 내가 쓴 시점까지는 읽은 것으로
  await markReadAs(r.storeId, date, r.profile.role);
  refresh();
  return { comments: await fetchComments(r.storeId, date) };
}

export async function markRead(storeId: string, date: string): Promise<void> {
  const r = await resolve(storeId, date);
  await markReadAs(r.storeId, date, r.profile.role);
  refresh();
}

export async function deleteComment(storeId: string, date: string, id: number): Promise<CommentResult> {
  const r = await resolve(storeId, date);
  if (r.profile.role !== "admin") return { error: "관리자만 삭제할 수 있습니다." };
  const supabase = await createClient();
  const { error } = await supabase.from("comments").delete().eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return { comments: await fetchComments(r.storeId, date) };
}
