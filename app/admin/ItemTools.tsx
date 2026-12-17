"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { addDays, formatDateKo } from "@/lib/date";
import { STATUSES, STATUS_LABEL, type Status } from "@/lib/status";
import {
  addItems,
  cleanupPhotos,
  copyItems,
  deleteItem,
  moveItem,
  renameItem,
  type ActionResult,
} from "./actions";

function useAction() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const run = (fn: () => Promise<ActionResult>, onSuccess?: () => void) =>
    startTransition(async () => {
      try {
        const r = await fn();
        setResult(r);
        if (!r.error) onSuccess?.();
      } catch (e) {
        setResult({ error: e instanceof Error ? e.message : "오류가 발생했습니다." });
      }
    });
  return { pending, result, run };
}

function ResultText({ result }: { result: ActionResult | null }) {
  if (!result) return null;
  if (result.error) return <p className="text-sm text-rose-600">{result.error}</p>;
  if (result.message) return <p className="text-sm text-emerald-600">{result.message}</p>;
  return null;
}

export function AddItemsForm({ date }: { date: string }) {
  const [text, setText] = useState("");
  const { pending, result, run } = useAction();
  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addItems(date, text), () => setText(""));
      }}
    >
      {/* 입력창과 추가 버튼을 한 틀에 */}
      <div className="flex items-end gap-1.5 rounded-2xl border-2 border-amber-200 bg-white p-1.5 transition focus-within:border-orange-400 focus-within:ring-4 focus-within:ring-orange-100">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={1}
          placeholder="예: 딸기, 바나나15입, 귤1kg"
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base leading-6 outline-none [field-sizing:content]"
        />
        <button
          className="h-10 shrink-0 rounded-xl bg-orange-500 px-4 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:bg-orange-200"
          disabled={pending || !text.trim()}
        >
          {pending ? "등록 중…" : "+ 추가"}
        </button>
      </div>
      <p className="px-1 text-xs text-slate-400">쉼표나 줄바꿈(Shift+Enter)으로 여러 개를 한 번에 등록</p>
      <ResultText result={result} />
    </form>
  );
}

export function CopyItemsButton({ fromDate, toDate }: { fromDate: string; toDate: string }) {
  const { pending, result, run } = useAction();
  return (
    <div className="space-y-1">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100 disabled:opacity-50"
        disabled={pending}
        onClick={() => run(() => copyItems(fromDate, toDate))}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10a6 6 0 1 0 1.8-4.3M4 3.5v3h3" />
        </svg>
        {pending ? "불러오는 중…" : `직전 행사일 ${formatDateKo(fromDate)} 상품 불러오기`}
      </button>
      <ResultText result={result} />
    </div>
  );
}

// 상태별 막대 색 (처리 현황 화면과 같은 계열: 미확인 주황, 끝난 건 초록)
const BAR: { status: Status; color: string }[] = [
  { status: "returned", color: "bg-emerald-600" },
  { status: "verified", color: "bg-emerald-400" },
  { status: "hold", color: "bg-amber-300" },
  { status: "pending", color: "bg-orange-400" },
];

const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-amber-50 hover:text-amber-900 disabled:pointer-events-none disabled:opacity-30";

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

// 상품 한 줄: 번호 · 이름(누르면 원장·환급) · 순서/수정/삭제 · 상태 막대
export function ItemCard({
  id,
  name,
  index,
  isFirst,
  isLast,
  counts,
  storeCount,
  ledger,
}: {
  id: number;
  name: string;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  counts: Record<Status, number>;
  storeCount: number;
  ledger: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const { pending, result, run } = useAction();
  const total = STATUSES.reduce((sum, s) => sum + counts[s], 0);
  const base = Math.max(storeCount, total, 1); // 막대 전체 = 전체 매장

  function cancelEdit() {
    setValue(name);
    setEditing(false);
  }

  return (
    <li className="card space-y-3 p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-sm font-extrabold tabular-nums text-amber-900">
          {index + 1}
        </span>

        {editing ? (
          <form
            className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => renameItem(id, value), () => setEditing(false));
            }}
          >
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && cancelEdit()}
              className="input min-w-0 flex-1 py-1.5"
              autoFocus
            />
            <button className="btn-primary px-3 py-1.5" disabled={pending}>
              저장
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5" onClick={cancelEdit}>
              취소
            </button>
          </form>
        ) : (
          <>
            <Link href={`/admin/items/${id}`} className="group min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="break-keep text-[17px] font-bold leading-snug text-amber-950 group-hover:text-orange-600">
                  {name}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    ledger ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {ledger ? "원장 ✓" : "원장 전"}
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-slate-500">
                제출 <b className="font-semibold tabular-nums text-slate-700">{total}</b>
                <span className="tabular-nums"> / {storeCount}</span>곳 · 원장·환급 보기 →
              </span>
            </Link>
            <div className="-mr-1 flex shrink-0 items-center">
              <button type="button" className={iconBtn} disabled={pending || isFirst} onClick={() => run(() => moveItem(id, -1))} aria-label="위로">
                <Icon d="M10 15V5M5.5 9.5 10 5l4.5 4.5" />
              </button>
              <button type="button" className={iconBtn} disabled={pending || isLast} onClick={() => run(() => moveItem(id, 1))} aria-label="아래로">
                <Icon d="M10 5v10M5.5 10.5 10 15l4.5-4.5" />
              </button>
              <button type="button" className={iconBtn} onClick={() => setEditing(true)} aria-label="이름 수정">
                <Icon d="M12.5 4.5l3 3L7 16H4v-3Z" />
              </button>
              <button
                type="button"
                className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                disabled={pending}
                onClick={() =>
                  confirm(
                    total > 0
                      ? `'${name}' 상품을 삭제할까요?\n이 상품으로 인증한 ${total}곳의 인증 내역도 함께 삭제되고 되돌릴 수 없습니다.`
                      : `'${name}' 상품을 삭제할까요?`,
                  ) && run(() => deleteItem(id))
                }
                aria-label="삭제"
              >
                <Icon d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* 상태 막대: 전체 매장 중 각 상태 비율, 남은 칸 = 미제출 */}
      <div className="space-y-1.5 sm:pl-10">
        <div className="flex h-2 overflow-hidden rounded-full bg-amber-100/70">
          {BAR.map(({ status, color }) =>
            counts[status] > 0 ? (
              <span key={status} className={color} style={{ width: `${(counts[status] / base) * 100}%` }} />
            ) : null,
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
          {total === 0 ? (
            <span className="text-slate-400">아직 제출한 매장이 없어요</span>
          ) : (
            BAR.map(({ status, color }) =>
              counts[status] > 0 ? (
                <span key={status} className="inline-flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${color}`} />
                  {STATUS_LABEL[status]} <b className="font-semibold tabular-nums text-slate-700">{counts[status]}</b>
                </span>
              ) : null,
            )
          )}
          {counts.pending > 0 && (
            <Link
              href={`/admin/items/${id}?filter=pending`}
              className="ml-auto rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white shadow-[0_2px_0_rgb(194,65,12)] transition hover:bg-orange-600"
            >
              미확인 {counts.pending}건 처리 →
            </Link>
          )}
        </div>
      </div>
      <ResultText result={result} />
    </li>
  );
}

const FREE_LIMIT_BYTES = 1024 * 1024 * 1024; // Supabase 무료 1GB

export function StorageCleanup({ usageBytes, today }: { usageBytes: number; today: string }) {
  const [days, setDays] = useState(60);
  const { pending, result, run } = useAction();
  const percent = Math.min(100, (usageBytes / FREE_LIMIT_BYTES) * 100);
  const beforeDate = addDays(today, -days);
  return (
    <section className="card space-y-3">
      <h2 className="font-bold">사진 저장공간</h2>
      <div>
        <div className="mb-1 flex justify-between text-sm text-slate-600">
          <span>{(usageBytes / 1024 / 1024).toFixed(1)} MB 사용</span>
          <span>무료 한도 1,024 MB</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full ${percent > 80 ? "bg-rose-500" : "bg-orange-500"}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input
          type="number"
          min={1}
          value={days}
          onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
          className="input w-20"
        />
        <span>일 지난 사진({beforeDate} 이전)</span>
        <button
          type="button"
          className="btn-danger"
          disabled={pending}
          onClick={() => {
            if (
              confirm(
                `${beforeDate} 이전 행사일의 사진을 모두 삭제할까요?\n인증 기록과 상태는 남고 사진만 삭제됩니다. 되돌릴 수 없습니다.`,
              )
            ) {
              run(() => cleanupPhotos(beforeDate));
            }
          }}
        >
          {pending ? "삭제 중…" : "삭제"}
        </button>
      </div>
      <ResultText result={result} />
    </section>
  );
}
