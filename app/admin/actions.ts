"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isValidDate } from "@/lib/date";
import { isStatus } from "@/lib/status";
import { removePhotos } from "@/lib/storage";
import type { LedgerRow, ReturnExport } from "@/lib/excel";

export type ActionResult = { error?: string; message?: string };

async function adminClient() {
  const profile = await getProfile();
  if (!profile || profile.role !== "admin" || !profile.active) {
    throw new Error("관리자만 사용할 수 있습니다.");
  }
  return { supabase: await createClient(), profile };
}

function done(message?: string): ActionResult {
  revalidatePath("/admin", "layout");
  revalidatePath("/store", "layout");
  return { message };
}

export async function addItems(date: string, text: string): Promise<ActionResult> {
  if (!isValidDate(date)) return { error: "날짜가 올바르지 않습니다." };
  const names = [
    ...new Set(
      text
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (names.length === 0) return { error: "상품명을 입력해 주세요." };
  if (names.some((n) => n.length > 50)) return { error: "상품명은 50자 이하로 입력해 주세요." };

  const { supabase, profile } = await adminClient();
  const { data: existing } = await supabase
    .from("event_items")
    .select("name, sort_order")
    .eq("event_date", date);
  const existingNames = new Set((existing ?? []).map((r) => r.name));
  const fresh = names.filter((n) => !existingNames.has(n));
  if (fresh.length === 0) return { error: "이미 등록된 상품입니다." };
  const maxOrder = Math.max(-1, ...(existing ?? []).map((r) => r.sort_order));

  const { error } = await supabase.from("event_items").insert(
    fresh.map((name, i) => ({
      event_date: date,
      name,
      sort_order: maxOrder + 1 + i,
      created_by: profile.id,
    })),
  );
  if (error) return { error: `등록 실패: ${error.message}` };
  const skipped = names.length - fresh.length;
  return done(skipped > 0 ? `${fresh.length}개 등록 (중복 ${skipped}개 제외)` : undefined);
}

export async function renameItem(id: number, name: string): Promise<ActionResult> {
  const trimmed = name.trim();
  if (!trimmed) return { error: "상품명을 입력해 주세요." };
  const { supabase } = await adminClient();
  const { error } = await supabase.from("event_items").update({ name: trimmed }).eq("id", id);
  if (error) {
    return { error: error.code === "23505" ? "같은 이름의 상품이 이미 있습니다." : error.message };
  }
  return done();
}

// 잘못 올린 상품 삭제: 이 상품의 환급 내역·인증 내역도 함께 지운다.
// 사진은 날짜별 제출 단위라, 그날 다른 상품 인증이 남지 않은 매장의 제출(사진 포함)만 지운다.
export async function deleteItem(id: number): Promise<ActionResult> {
  const { supabase } = await adminClient();

  const { error: e1 } = await supabase.from("return_batches").delete().eq("event_item_id", id);
  if (e1) return { error: e1.message };

  const { data: deleted, error: e2 } = await supabase
    .from("submission_items")
    .delete()
    .eq("event_item_id", id)
    .select("submission_id");
  if (e2) return { error: e2.message };

  const subIds = [...new Set((deleted ?? []).map((r) => r.submission_id as number))];
  for (let i = 0; i < subIds.length; i += 200) {
    const chunk = subIds.slice(i, i + 200);
    const { data: left } = await supabase
      .from("submission_items")
      .select("submission_id")
      .in("submission_id", chunk);
    const nonEmpty = new Set((left ?? []).map((r) => r.submission_id as number));
    const empty = chunk.filter((sid) => !nonEmpty.has(sid));
    if (empty.length === 0) continue;
    const { data: photos } = await supabase
      .from("submission_photos")
      .select("storage_path")
      .in("submission_id", empty);
    const { error: e3 } = await supabase.from("submissions").delete().in("id", empty);
    if (e3) return { error: e3.message };
    await removePhotos(
      supabase,
      (photos ?? []).map((p) => p.storage_path as string),
    );
  }

  const { error } = await supabase.from("event_items").delete().eq("id", id);
  if (error) return { error: error.message };
  return done();
}

export async function moveItem(id: number, direction: -1 | 1): Promise<ActionResult> {
  const { supabase } = await adminClient();
  const { data: item } = await supabase
    .from("event_items")
    .select("event_date")
    .eq("id", id)
    .single();
  if (!item) return { error: "상품을 찾을 수 없습니다." };
  const { data: items } = await supabase
    .from("event_items")
    .select("id")
    .eq("event_date", item.event_date)
    .order("sort_order")
    .order("id");
  const ids = (items ?? []).map((r) => r.id as number);
  const from = ids.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return {};
  [ids[from], ids[to]] = [ids[to], ids[from]];
  await Promise.all(
    ids.map((itemId, index) =>
      supabase.from("event_items").update({ sort_order: index }).eq("id", itemId),
    ),
  );
  return done();
}

export async function copyItems(fromDate: string, toDate: string): Promise<ActionResult> {
  if (!isValidDate(fromDate) || !isValidDate(toDate)) return { error: "날짜가 올바르지 않습니다." };
  const { supabase } = await adminClient();
  const { data } = await supabase
    .from("event_items")
    .select("name")
    .eq("event_date", fromDate)
    .order("sort_order")
    .order("id");
  const names = (data ?? []).map((r) => r.name as string);
  if (names.length === 0) return { error: "불러올 상품이 없습니다." };
  return addItems(toDate, names.join("\n"));
}

export async function setStatus(rowIds: number[], status: string): Promise<ActionResult> {
  if (!isStatus(status)) return { error: "상태 값이 올바르지 않습니다." };
  if (rowIds.length === 0) return { error: "선택된 매장이 없습니다." };
  const { supabase } = await adminClient();
  // 환급 엑셀로 환급된 지점을 다른 상태로 바꾸면 그 지점만 환급 내역에서 뺀다 (DB 가 환급 건의 상태 변경을 막음)
  if (status !== "returned") {
    const { data: refunded, error: e1 } = await supabase
      .from("return_batch_items")
      .select("batch_id")
      .in("submission_item_id", rowIds);
    if (e1) return { error: e1.message };
    if (refunded && refunded.length > 0) {
      const { error: e2 } = await supabase
        .from("return_batch_items")
        .delete()
        .in("submission_item_id", rowIds);
      if (e2) return { error: e2.message };
      // 지점이 하나도 안 남은 환급 내역은 삭제
      const batchIds = [...new Set(refunded.map((r) => r.batch_id as number))];
      const { data: left } = await supabase
        .from("return_batch_items")
        .select("batch_id")
        .in("batch_id", batchIds);
      const nonEmpty = new Set((left ?? []).map((r) => r.batch_id as number));
      const empty = batchIds.filter((id) => !nonEmpty.has(id));
      if (empty.length > 0) await supabase.from("return_batches").delete().in("id", empty);
    }
  }
  const { error } = await supabase.from("submission_items").update({ status }).in("id", rowIds);
  if (error) return { error: error.message };
  return done();
}

export async function setNote(rowId: number, note: string): Promise<ActionResult> {
  const { supabase } = await adminClient();
  const { error } = await supabase
    .from("submission_items")
    .update({ admin_note: note.trim() || null })
    .eq("id", rowId);
  if (error) return { error: error.message };
  return done();
}

// beforeDate 이전(미포함) 행사일의 사진 파일과 기록을 삭제
export async function cleanupPhotos(beforeDate: string): Promise<ActionResult> {
  if (!isValidDate(beforeDate)) return { error: "날짜가 올바르지 않습니다." };
  const { supabase } = await adminClient();
  const { data: subs } = await supabase
    .from("submissions")
    .select("id")
    .lt("event_date", beforeDate);
  const subIds = (subs ?? []).map((s) => s.id as number);
  if (subIds.length === 0) return { message: "삭제할 사진이 없습니다." };

  let deleted = 0;
  for (let i = 0; i < subIds.length; i += 200) {
    const chunk = subIds.slice(i, i + 200);
    const { data: photos } = await supabase
      .from("submission_photos")
      .select("id, storage_path")
      .in("submission_id", chunk);
    const rows = photos ?? [];
    if (rows.length === 0) continue;
    await removePhotos(
      supabase,
      rows.map((p) => p.storage_path as string),
    );
    await supabase
      .from("submission_photos")
      .delete()
      .in(
        "id",
        rows.map((p) => p.id as number),
      );
    deleted += rows.length;
  }
  return done(`사진 ${deleted}장을 삭제했습니다. (인증 기록과 상태는 유지됩니다)`);
}

// ---------------- 결제 원장 대조 ----------------

type LedgerSummary = { verified: number; hold: number; stores?: number; unmatched?: number };

function summaryText(s: LedgerSummary) {
  const parts = [`인증완료 ${s.verified}곳`, `보류 ${s.hold}곳`];
  if (s.unmatched) parts.push(`앱에 없는 거래처 ${s.unmatched}곳`);
  return parts.join(" · ");
}

export async function applyLedger(
  itemId: number,
  rows: LedgerRow[],
  fileName: string,
  product: string | null,
): Promise<ActionResult> {
  if (!Array.isArray(rows) || rows.length === 0) return { error: "원장에 지점 데이터가 없습니다." };
  if (rows.length > 3000) return { error: "원장 행이 너무 많습니다." };
  const clean = rows.map((r) => ({
    store_name: String(r.store_name ?? "").trim().slice(0, 100),
    order_date: isValidDate(r.order_date) ? r.order_date : null,
    quantity: Math.max(0, Math.round(Number(r.quantity) || 0)),
    amount: Math.round(Number(r.amount) || 0),
  }));
  const { supabase } = await adminClient();
  const { data, error } = await supabase.rpc("apply_ledger", {
    p_item_id: itemId,
    p_rows: clean,
    p_file_name: fileName.slice(0, 200),
    p_product: product?.slice(0, 100) ?? null,
  });
  if (error) return { error: error.message };
  const s = data as LedgerSummary;
  return done(`원장 ${s.stores}곳 저장 · 미확인 인증 판정: ${summaryText(s)}`);
}

export async function reapplyLedger(itemId: number): Promise<ActionResult> {
  const { supabase } = await adminClient();
  const { data, error } = await supabase.rpc("apply_ledger_status", { p_item_id: itemId });
  if (error) return { error: error.message };
  return done(`다시 대조했습니다: ${summaryText(data as LedgerSummary)}`);
}

// 결제수량 수기 입력 (원장 없이 눈으로 확인한 경우). null = 입력 지우기
export async function setPaidQuantity(
  itemId: number,
  storeId: string,
  quantity: number | null,
): Promise<ActionResult> {
  if (quantity !== null && (!Number.isInteger(quantity) || quantity < 0 || quantity > 100000)) {
    return { error: "결제수량은 0 이상의 숫자로 입력해 주세요." };
  }
  const { supabase } = await adminClient();
  const { error } = await supabase.rpc("set_paid_quantity", {
    p_item_id: itemId,
    p_store_id: storeId,
    p_quantity: quantity,
  });
  if (error) return { error: error.message };
  return done();
}

// ---------------- 일괄환급 ----------------

export type ReturnResult = ActionResult & { export?: ReturnExport };

async function loadReturnExport(
  supabase: Awaited<ReturnType<typeof createClient>>,
  batchId: number,
): Promise<ReturnExport | null> {
  const { data } = await supabase
    .from("return_batches")
    .select(
      "return_date, unit_price, reason, product_code, item:event_items(name), items:return_batch_items(store_name, quantity)",
    )
    .eq("id", batchId)
    .single();
  if (!data) return null;
  const batch = data as unknown as {
    return_date: string;
    unit_price: number;
    reason: string;
    product_code: string;
    item: { name: string };
    items: { store_name: string; quantity: number }[];
  };
  return {
    itemName: batch.item.name,
    returnDate: batch.return_date,
    unitPrice: batch.unit_price,
    reason: batch.reason,
    productCode: batch.product_code,
    rows: [...batch.items].sort((a, b) => a.store_name.localeCompare(b.store_name, "ko")),
  };
}

export async function createReturnBatch(
  itemId: number,
  submissionItemIds: number[],
  unitPrice: number,
  reason: string,
): Promise<ReturnResult> {
  if (!Number.isInteger(unitPrice) || unitPrice < 0) return { error: "단가를 숫자로 입력해 주세요." };
  if (!reason.trim()) return { error: "환급사유를 입력해 주세요." };
  if (submissionItemIds.length === 0) return { error: "환급할 지점을 선택해 주세요." };
  const { supabase } = await adminClient();
  const { data: batchId, error } = await supabase.rpc("create_return_batch", {
    p_item_id: itemId,
    p_submission_item_ids: submissionItemIds,
    p_unit_price: unitPrice,
    p_reason: reason.trim().slice(0, 100),
  });
  if (error) return { error: error.message };
  const exportData = await loadReturnExport(supabase, batchId as number);
  if (!exportData) return { error: "환급 내역을 불러오지 못했습니다. 환급 내역에서 다시 받아 주세요." };
  return { ...done(`${exportData.rows.length}곳 환급 처리했습니다.`), export: exportData };
}

export async function getReturnExport(batchId: number): Promise<ReturnResult> {
  const { supabase } = await adminClient();
  const exportData = await loadReturnExport(supabase, batchId);
  if (!exportData) return { error: "환급 내역을 찾을 수 없습니다." };
  return { export: exportData };
}

export async function cancelReturnBatch(batchId: number): Promise<ActionResult> {
  const { supabase } = await adminClient();
  const { error } = await supabase.from("return_batches").delete().eq("id", batchId);
  if (error) return { error: error.message };
  return done("환급을 취소했습니다. 해당 지점은 다시 '인증완료'로 돌아갑니다.");
}
