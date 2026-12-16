import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { threadMarks } from "@/lib/comments";
import { formatDateKo } from "@/lib/date";
import { getSignedUrls } from "@/lib/storage";
import type { Status } from "@/lib/status";
import { ItemTable, type Category, type Row } from "./ItemTable";
import { LedgerPanel } from "./LedgerPanel";
import { ReturnHistory, type BatchSummary } from "./ReturnHistory";

type SubmissionItemRow = {
  id: number;
  sale_price: number;
  status: Status;
  admin_note: string | null;
  submission: {
    id: number;
    created_at: string;
    updated_at: string;
    store: { id: string; store_code: string; store_name: string };
  };
};

type LedgerEntry = { store_name: string; store_id: string | null; quantity: number; manual: boolean };

type BatchRow = {
  id: number;
  return_date: string;
  unit_price: number;
  reason: string;
  created_at: string;
  items: { submission_item_id: number; quantity: number }[];
};

export default async function ItemPage({ params, searchParams }: PageProps<"/admin/items/[id]">) {
  const { id } = await params;
  const { filter } = await searchParams;
  const itemId = Number(id);
  if (!Number.isInteger(itemId)) notFound();
  const supabase = await createClient();

  const { data: item } = await supabase
    .from("event_items")
    .select("id, name, event_date, ledger_uploaded_at, ledger_file_name, ledger_product")
    .eq("id", itemId)
    .single();
  if (!item) notFound();

  const [siblingsRes, rowsRes, storesRes, ledgerRes, batchesRes, lastBatchRes] = await Promise.all([
    supabase
      .from("event_items")
      .select("id, name")
      .eq("event_date", item.event_date)
      .order("sort_order")
      .order("id"),
    supabase
      .from("submission_items")
      .select(
        "id, sale_price, status, admin_note, submission:submissions!inner(id, created_at, updated_at, store:profiles!inner(id, store_code, store_name))",
      )
      .eq("event_item_id", itemId),
    supabase
      .from("profiles")
      .select("id, store_code, store_name, active")
      .eq("role", "store")
      .order("store_name"),
    supabase
      .from("ledger_entries")
      .select("store_name, store_id, quantity, manual")
      .eq("event_item_id", itemId),
    supabase
      .from("return_batches")
      .select("id, return_date, unit_price, reason, created_at, items:return_batch_items(submission_item_id, quantity)")
      .eq("event_item_id", itemId)
      .order("created_at", { ascending: false }),
    // 단가/사유 기본값: 가장 최근 반품
    supabase
      .from("return_batches")
      .select("unit_price, reason")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const submitted = (rowsRes.data ?? []) as unknown as SubmissionItemRow[];
  const stores = (storesRes.data ?? []) as {
    id: string;
    store_code: string;
    store_name: string;
    active: boolean;
  }[];
  const ledger = (ledgerRes.data ?? []) as LedgerEntry[];
  const batches = (batchesRes.data ?? []) as unknown as BatchRow[];
  const ledgerUploaded = !!item.ledger_uploaded_at;
  const manualCount = ledger.filter((e) => e.manual).length;

  // 결제 수량 (매장 id 기준, 원장 + 수기 입력), 반품 정보 (submission_item id 기준)
  const paidByStore = new Map<string, number>();
  const manualStores = new Set<string>();
  for (const e of ledger) {
    if (!e.store_id) continue;
    paidByStore.set(e.store_id, (paidByStore.get(e.store_id) ?? 0) + e.quantity);
    if (e.manual) manualStores.add(e.store_id);
  }
  const returnedBy = new Map<number, { batchId: number; date: string }>();
  for (const b of batches) {
    for (const i of b.items) returnedBy.set(i.submission_item_id, { batchId: b.id, date: b.return_date });
  }

  // 사진
  const submissionIds = submitted.map((r) => r.submission.id);
  const { data: photoRows } = submissionIds.length
    ? await supabase
        .from("submission_photos")
        .select("submission_id, storage_path")
        .in("submission_id", submissionIds)
        .order("id")
    : { data: [] };
  const urlMap = await getSignedUrls(
    supabase,
    (photoRows ?? []).map((p) => p.storage_path as string),
  );
  const photosBySubmission = new Map<number, string[]>();
  for (const p of photoRows ?? []) {
    const url = urlMap[p.storage_path];
    if (!url) continue;
    const list = photosBySubmission.get(p.submission_id) ?? [];
    list.push(url);
    photosBySubmission.set(p.submission_id, list);
  }

  // 원장을 올렸으면 없는 지점은 0, 안 올렸으면 수기 입력한 지점만 숫자 (나머지는 미입력)
  const paidOf = (storeId: string) => paidByStore.get(storeId) ?? (ledgerUploaded ? 0 : null);

  // 인증한 매장
  const submittedStoreIds = new Set(submitted.map((r) => r.submission.store.id));
  const rows: Row[] = submitted.map((r) => {
    const returned = returnedBy.get(r.id) ?? null;
    // 반품 엑셀로 반품했거나 직접 '반품완료'로 바꾼 건은 반품완료
    const category: Category =
      returned || r.status === "returned" ? "returned" : r.status === "verified" ? "ready" : r.status;
    return {
      key: `s${r.id}`,
      rowId: r.id,
      storeId: r.submission.store.id,
      storeCode: r.submission.store.store_code,
      storeName: r.submission.store.store_name,
      salePrice: r.sale_price,
      status: r.status,
      note: r.admin_note ?? "",
      submittedAt: r.submission.updated_at,
      photos: photosBySubmission.get(r.submission.id) ?? [],
      paidQty: paidOf(r.submission.store.id),
      paidManual: manualStores.has(r.submission.store.id),
      returned,
      unregistered: false,
      category,
    };
  });

  // 인증 안 한 매장 (사용 중인 매장 + 원장에 결제가 있는 중지 매장)
  for (const s of stores) {
    if (submittedStoreIds.has(s.id)) continue;
    const paid = paidOf(s.id);
    if (!s.active && !paid) continue;
    rows.push({
      key: `u${s.id}`,
      rowId: null,
      storeId: s.id,
      storeCode: s.store_code,
      storeName: s.store_name,
      salePrice: null,
      status: null,
      note: "",
      submittedAt: null,
      photos: [],
      paidQty: paid,
      paidManual: manualStores.has(s.id),
      returned: null,
      unregistered: false,
      category: paid ? "paid_only" : "none",
    });
  }

  // 원장에만 있고 앱에 계정이 없는 거래처
  const unmatchedNames: string[] = [];
  for (const e of ledger) {
    if (e.store_id) continue;
    unmatchedNames.push(e.store_name);
    rows.push({
      key: `l${e.store_name}`,
      rowId: null,
      storeId: null,
      storeCode: "",
      storeName: e.store_name,
      salePrice: null,
      status: null,
      note: "",
      submittedAt: null,
      photos: [],
      paidQty: e.quantity,
      paidManual: e.manual,
      returned: null,
      unregistered: true,
      category: e.quantity > 0 ? "paid_only" : "none",
    });
  }
  rows.sort((a, b) => a.storeName.localeCompare(b.storeName, "ko"));

  const siblings = (siblingsRes.data ?? []) as { id: number; name: string }[];
  const pendingCount = rows.filter((r) => r.category === "pending").length;
  const batchSummaries: BatchSummary[] = batches.map((b) => ({
    id: b.id,
    returnDate: b.return_date,
    unitPrice: b.unit_price,
    reason: b.reason,
    count: b.items.length,
    totalQuantity: b.items.reduce((sum, i) => sum + i.quantity, 0),
  }));
  const lastBatch = lastBatchRes.data?.[0] as { unit_price: number; reason: string } | undefined;

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={`/admin/day?date=${item.event_date}`}
          className="text-sm text-slate-500 hover:text-orange-600"
        >
          ← {formatDateKo(item.event_date)} 상품 목록
        </Link>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {siblings.map((s) => (
            <Link
              key={s.id}
              href={`/admin/items/${s.id}`}
              className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${
                s.id === item.id
                  ? "bg-orange-500 text-white ring-orange-500"
                  : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
              }`}
            >
              {s.name}
            </Link>
          ))}
        </div>
      </div>

      <LedgerPanel
        itemId={item.id}
        eventDate={item.event_date}
        storeNames={stores.map((s) => s.store_name)}
        ledger={
          ledgerUploaded
            ? {
                uploadedAt: item.ledger_uploaded_at as string,
                fileName: item.ledger_file_name ?? "",
                product: item.ledger_product ?? "",
                storeCount: ledger.length,
                totalQuantity: ledger.reduce((sum, e) => sum + e.quantity, 0),
                unmatchedNames,
              }
            : null
        }
        manualCount={manualCount}
        pendingCount={pendingCount}
      />

      <ItemTable
        rows={rows}
        itemId={item.id}
        itemName={item.name}
        eventDate={item.event_date}
        hasPaidData={ledger.length > 0}
        defaultUnitPrice={lastBatch?.unit_price ?? null}
        defaultReason={lastBatch?.reason ?? ""}
        initialFilter={filter === "pending" || filter === "ready" ? filter : "all"}
        marks={await threadMarks(item.event_date)}
      />

      <ReturnHistory batches={batchSummaries} />
    </div>
  );
}
