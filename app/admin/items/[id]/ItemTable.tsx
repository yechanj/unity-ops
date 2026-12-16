"use client";

import { useMemo, useState, useTransition } from "react";
import { PhotoViewer } from "@/components/PhotoViewer";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateTimeKo } from "@/lib/date";
import { downloadReturnExcel } from "@/lib/excel";
import { STATUSES, STATUS_LABEL, STATUS_STYLE, type Status } from "@/lib/status";
import { createReturnBatch, setNote, setStatus } from "../../actions";

// 화면 구분: 상태 + 원장 결제 + 반품 여부를 합친 것
export type Category = "pending" | "ready" | "returned" | "hold" | "na" | "paid_only" | "none";

const CATEGORY_LABEL: Record<Category, string> = {
  pending: "미확인",
  ready: "반품대기",
  returned: "반품완료",
  hold: "보류",
  na: "해당없음",
  paid_only: "결제O·미인증",
  none: "미제출",
};
const FILTER_ORDER: Category[] = ["pending", "ready", "returned", "hold", "na", "paid_only"];

export type Row = {
  key: string;
  rowId: number | null; // null = 인증 안 함
  storeCode: string;
  storeName: string;
  salePrice: number | null;
  status: Status | null;
  note: string;
  submittedAt: string | null;
  photos: string[];
  paidQty: number | null; // null = 원장 미업로드
  returned: { batchId: number; date: string } | null;
  unregistered: boolean; // 원장에만 있고 앱 계정 없음
  category: Category;
};

type Filter = "all" | Category;

const canReturn = (r: Row) => r.category === "ready" && (r.paidQty ?? 0) > 0;
const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function ItemTable({
  rows,
  itemId,
  itemName,
  eventDate,
  ledgerUploaded,
  defaultUnitPrice,
  defaultReason,
}: {
  rows: Row[];
  itemId: number;
  itemName: string;
  eventDate: string;
  ledgerUploaded: boolean;
  defaultUnitPrice: number | null;
  defaultReason: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [showUnsubmitted, setShowUnsubmitted] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [viewer, setViewer] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [unitPrice, setUnitPrice] = useState(defaultUnitPrice === null ? "" : String(defaultUnitPrice));
  const [reason, setReason] = useState(defaultReason);
  const [pending, startTransition] = useTransition();

  const counts = useMemo(() => {
    const c = Object.fromEntries(
      Object.keys(CATEGORY_LABEL).map((k) => [k, 0]),
    ) as Record<Category, number>;
    for (const r of rows) c[r.category]++;
    return c;
  }, [rows]);
  const submittedCount = rows.filter((r) => r.rowId !== null).length;

  const visible = rows.filter((r) => {
    if (filter === "all") {
      if (r.category === "none" && !showUnsubmitted) return false;
    } else if (r.category !== filter) {
      return false;
    }
    const q = query.trim().toLowerCase();
    return !q || r.storeName.toLowerCase().includes(q) || r.storeCode.toLowerCase().includes(q);
  });
  const selectable = (r: Row) => r.rowId !== null && !r.returned;
  const visibleIds = visible.filter(selectable).map((r) => r.rowId!);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const selectedRows = rows.filter((r) => r.rowId !== null && selected.has(r.rowId));
  const returnRows = selectedRows.filter(canReturn);
  const readyIds = rows.filter(canReturn).map((r) => r.rowId!);

  function run(fn: () => Promise<{ error?: string; message?: string }>, after?: () => void) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const r = await fn();
        if (r.error) setError(r.error);
        else {
          if (r.message) setMessage(r.message);
          after?.();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "오류가 발생했습니다.");
      }
    });
  }

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submitReturn() {
    const price = Number(unitPrice);
    if (!unitPrice || !Number.isInteger(price)) return setError("단가를 입력해 주세요.");
    if (!reason.trim()) return setError("반품사유를 입력해 주세요.");
    if (
      !confirm(
        `${returnRows.length}곳을 반품 처리하고 일괄반품등록 엑셀을 받을까요?\n단가 ${price.toLocaleString("ko-KR")}원 · 사유 "${reason.trim()}"\n\n받는 즉시 '반품완료'로 표시됩니다.`,
      )
    ) {
      return;
    }
    run(async () => {
      const r = await createReturnBatch(
        itemId,
        returnRows.map((x) => x.rowId!),
        price,
        reason,
      );
      if (r.export) await downloadReturnExcel(r.export);
      return r;
    }, () => setSelected(new Set()));
  }

  function exportCsv() {
    const header = [
      "날짜", "상품", "거래처코드", "상호", "판매가", "결제수량", "구분", "상태", "반품일", "메모", "제출시각", "사진수",
    ];
    const lines = visible.map((r) => [
      eventDate,
      itemName,
      r.storeCode,
      r.storeName,
      r.salePrice ?? "",
      r.paidQty ?? "",
      CATEGORY_LABEL[r.category],
      r.status ? STATUS_LABEL[r.status] : "",
      r.returned?.date ?? "",
      r.note,
      r.submittedAt ? formatDateTimeKo(r.submittedAt) : "",
      r.rowId === null ? "" : r.photos.length,
    ]);
    const csv = [header, ...lines]
      .map((cols) => cols.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    // BOM: 엑셀에서 한글 깨짐 방지
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${eventDate}_${itemName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const chip = (value: Filter, label: string, count: number) => (
    <button
      key={value}
      type="button"
      onClick={() => setFilter(value)}
      className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${
        filter === value
          ? "bg-slate-800 text-white ring-slate-800"
          : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
      }`}
    >
      {label} {count}
    </button>
  );

  // 표(넓은 화면)와 카드(휴대폰)에서 같이 쓰는 칸들
  const photoCell = (r: Row, size: string) =>
    r.photos.length > 0 ? (
      <button
        type="button"
        onClick={() => setViewer(r)}
        className={`relative block shrink-0 overflow-hidden rounded-lg ring-1 ring-slate-200 ${size}`}
        aria-label={`${r.storeName} 사진 보기`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.photos[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
        {r.photos.length > 1 && (
          <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[10px] text-white">
            +{r.photos.length - 1}
          </span>
        )}
      </button>
    ) : (
      r.rowId !== null && <span className="text-xs text-slate-400">없음</span>
    );

  const paidCell = (r: Row) =>
    r.paidQty === null ? (
      <span className="text-slate-300">-</span>
    ) : r.paidQty > 0 ? (
      <b>{r.paidQty}</b>
    ) : (
      <span className="text-xs text-rose-500">없음</span>
    );

  const statusCell = (r: Row) =>
    r.rowId === null ? (
      <span
        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ring-1 ${
          r.category === "paid_only" ? "bg-amber-50 text-amber-800 ring-amber-300" : "bg-slate-50 ring-slate-200"
        }`}
      >
        {CATEGORY_LABEL[r.category]}
      </span>
    ) : r.returned ? (
      <StatusBadge status={r.status!} />
    ) : (
      <select
        value={r.status!}
        disabled={pending}
        onChange={(e) => run(() => setStatus([r.rowId!], e.target.value))}
        className={`rounded-full px-2.5 py-1 text-base font-semibold ring-1 md:px-2 md:text-xs ${STATUS_STYLE[r.status!]}`}
        aria-label={`${r.storeName} 상태`}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
    );

  const returnCell = (r: Row) =>
    r.returned ? (
      <span className="whitespace-nowrap rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
        반품완료 {shortDate(r.returned.date)}
      </span>
    ) : r.category === "ready" ? (
      <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
        반품대기
      </span>
    ) : null;

  const rowTone = (r: Row) =>
    r.rowId === null
      ? r.category === "paid_only"
        ? "bg-amber-50/40"
        : "text-slate-400"
      : selected.has(r.rowId)
        ? "bg-orange-50/50"
        : "";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold">{itemName}</h1>
        <span className="text-sm text-slate-500">
          인증 {submittedCount}곳
          {ledgerUploaded && ` · 결제O·미인증 ${counts.paid_only}곳`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {chip("all", "전체", rows.length - (showUnsubmitted ? 0 : counts.none))}
        {FILTER_ORDER.filter((c) => c !== "paid_only" || ledgerUploaded).map((c) =>
          chip(c, CATEGORY_LABEL[c], counts[c]),
        )}
        <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={showUnsubmitted}
            onChange={(e) => setShowUnsubmitted(e.target.checked)}
            className="h-4 w-4"
          />
          미제출 매장 보기 ({counts.none})
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="상호 / 거래처코드 검색"
          className="input w-full sm:max-w-xs"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-slate-600">선택 {selected.size}곳 상태 →</span>
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={pending || selected.size === 0}
              onClick={() => run(() => setStatus([...selected], s), () => setSelected(new Set()))}
              className={`btn px-3 py-1.5 ring-1 ${STATUS_STYLE[s]}`}
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <button type="button" className="btn-secondary ml-auto" onClick={exportCsv}>
          CSV 다운로드
        </button>
      </div>

      {ledgerUploaded && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
          <span className="text-sm font-semibold text-emerald-900">일괄반품</span>
          <button
            type="button"
            className="btn-secondary px-3 py-1.5"
            disabled={pending || readyIds.length === 0}
            onClick={() => {
              setFilter("ready");
              setSelected(new Set(readyIds));
            }}
          >
            반품대기 전체 선택 ({readyIds.length})
          </button>
          <label className="flex items-center gap-1 text-sm">
            단가
            <input
              inputMode="numeric"
              value={unitPrice ? Number(unitPrice).toLocaleString("ko-KR") : ""}
              onChange={(e) => setUnitPrice(e.target.value.replace(/\D/g, "").slice(0, 9))}
              placeholder="0"
              className="input w-28 py-1.5 text-right"
            />
            원
          </label>
          <label className="flex flex-1 items-center gap-1 text-sm">
            반품사유
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="예: 할인차감"
              className="input min-w-32 flex-1 py-1.5"
            />
          </label>
          <button
            type="button"
            className="btn-primary"
            disabled={pending || returnRows.length === 0}
            onClick={submitReturn}
          >
            반품 엑셀 받기 ({returnRows.length}곳)
          </button>
          {selectedRows.length > returnRows.length && (
            <p className="w-full text-xs text-emerald-800">
              선택한 {selectedRows.length}곳 중 반품대기(인증완료 + 결제 확인)인 {returnRows.length}곳만 반품됩니다.
            </p>
          )}
        </div>
      )}

      {error && <p className="text-sm text-rose-600">{error}</p>}
      {message && <p className="text-sm text-emerald-700">{message}</p>}

      {/* 휴대폰: 매장별 카드 */}
      <div className="space-y-2 md:hidden">
        {visibleIds.length > 0 && (
          <label className="flex items-center gap-2 px-1 text-sm text-slate-600">
            <input
              type="checkbox"
              className="h-5 w-5 accent-orange-500"
              checked={allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(visibleIds))}
            />
            보이는 매장 전체 선택 ({visibleIds.length})
          </label>
        )}
        {visible.length === 0 && (
          <p className="card py-10 text-center text-sm text-slate-400">표시할 매장이 없습니다.</p>
        )}
        {visible.map((r) => (
          <div key={r.key} className={`card flex gap-3 p-3 ${rowTone(r)}`}>
            {selectable(r) ? (
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 accent-orange-500"
                checked={selected.has(r.rowId!)}
                onChange={() => toggle(r.rowId!)}
                aria-label={`${r.storeName} 선택`}
              />
            ) : (
              <span className="w-5 shrink-0" />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{r.storeName}</div>
                  <div className="text-xs text-slate-500">
                    {r.unregistered ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">앱 미등록</span>
                    ) : (
                      r.storeCode
                    )}
                    {r.submittedAt && ` · ${formatDateTimeKo(r.submittedAt)}`}
                  </div>
                </div>
                {r.salePrice !== null && (
                  <span className="shrink-0 font-bold tabular-nums">{r.salePrice.toLocaleString("ko-KR")}원</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                {statusCell(r)}
                {returnCell(r)}
                {r.paidQty !== null && (
                  <span className="text-xs text-slate-600">결제수량 {paidCell(r)}</span>
                )}
              </div>
              {r.rowId !== null && (
                <NoteInput
                  key={r.note}
                  initial={r.note}
                  onSave={(note) => run(() => setNote(r.rowId!, note))}
                />
              )}
            </div>
            {r.photos.length > 0 && photoCell(r, "h-16 w-16")}
          </div>
        ))}
      </div>

      {/* 넓은 화면: 표 */}
      <div className="hidden overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 md:block">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(visibleIds))}
                  aria-label="전체 선택"
                />
              </th>
              <th className="px-3 py-2">상호</th>
              <th className="px-3 py-2">거래처코드</th>
              <th className="px-3 py-2 text-right">판매가</th>
              <th className="px-3 py-2">사진</th>
              <th className="px-3 py-2">제출시각</th>
              <th className="px-3 py-2 text-right">결제수량</th>
              <th className="px-3 py-2">상태</th>
              <th className="px-3 py-2">반품</th>
              <th className="px-3 py-2">메모</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-10 text-center text-slate-400">
                  표시할 매장이 없습니다.
                </td>
              </tr>
            )}
            {visible.map((r) => (
              <tr key={r.key} className={rowTone(r)}>
                <td className="px-3 py-2">
                  {selectable(r) && (
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={selected.has(r.rowId!)}
                      onChange={() => toggle(r.rowId!)}
                    />
                  )}
                </td>
                <td className="px-3 py-2 font-medium">{r.storeName}</td>
                <td className="px-3 py-2 text-slate-500">
                  {r.unregistered ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
                      앱 미등록
                    </span>
                  ) : (
                    r.storeCode
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {r.salePrice !== null && `${r.salePrice.toLocaleString("ko-KR")}원`}
                </td>
                <td className="px-3 py-2">{photoCell(r, "h-12 w-12")}</td>
                <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                  {r.submittedAt && formatDateTimeKo(r.submittedAt)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{paidCell(r)}</td>
                <td className="px-3 py-2">{statusCell(r)}</td>
                <td className="px-3 py-2">{returnCell(r)}</td>
                <td className="px-3 py-2">
                  {r.rowId !== null && (
                    <NoteInput
                      key={r.note}
                      initial={r.note}
                      onSave={(note) => run(() => setNote(r.rowId!, note))}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-500">
        상태를 <StatusBadge status="pending" /> 이외로 바꾸면 해당 매장은 그날 인증을 더 이상 수정할 수
        없습니다. 반품완료된 지점의 상태를 바꾸려면 아래 반품 내역에서 먼저 반품을 취소하세요.
      </p>

      {viewer && (
        <PhotoViewer
          photos={viewer.photos}
          title={`${viewer.storeName} · ${itemName} ${viewer.salePrice?.toLocaleString("ko-KR")}원`}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}

function NoteInput({ initial, onSave }: { initial: string; onSave: (note: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => value !== initial && onSave(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
      }}
      placeholder="메모"
      className="w-full min-w-32 rounded-lg border border-slate-200 px-2 py-1.5 text-base hover:border-slate-300 focus:border-orange-400 focus:outline-none md:rounded md:border-transparent md:py-1 md:text-sm"
    />
  );
}
