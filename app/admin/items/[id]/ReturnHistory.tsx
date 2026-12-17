"use client";

import { useState, useTransition } from "react";
import { useOwnerMode } from "@/components/OwnerMode";
import { formatDateKo } from "@/lib/date";
import { downloadReturnExcel } from "@/lib/excel";
import { cancelReturnBatch, getReturnExport, type ActionResult } from "../../actions";

export type BatchSummary = {
  id: number;
  returnDate: string;
  unitPrice: number;
  reason: string;
  count: number;
  totalQuantity: number;
};

export function ReturnHistory({ batches }: { batches: BatchSummary[] }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const owner = useOwnerMode();

  if (!owner || batches.length === 0) return null;

  function redownload(id: number) {
    startTransition(async () => {
      try {
        const r = await getReturnExport(id);
        if (r.error || !r.export) return setResult({ error: r.error ?? "불러오지 못했습니다." });
        await downloadReturnExcel(r.export);
        setResult(null);
      } catch (e) {
        setResult({ error: e instanceof Error ? e.message : "다운로드에 실패했습니다." });
      }
    });
  }

  function cancel(b: BatchSummary) {
    if (
      !confirm(
        `${formatDateKo(b.returnDate)} 환급(${b.count}곳)을 취소할까요?\n전산에 환급 등록을 하지 않았거나 실패했을 때만 취소하세요.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      try {
        setResult(await cancelReturnBatch(b.id));
      } catch (e) {
        setResult({ error: e instanceof Error ? e.message : "오류가 발생했습니다." });
      }
    });
  }

  return (
    <section className="card space-y-2">
      <h2 className="font-bold">환급 내역</h2>
      <ul className="divide-y divide-slate-100">
        {batches.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 text-sm">
            <span className="font-semibold">{formatDateKo(b.returnDate)}</span>
            <span>
              {b.count}곳 · 수량 {b.totalQuantity.toLocaleString("ko-KR")} · 단가{" "}
              {b.unitPrice.toLocaleString("ko-KR")}원
            </span>
            <span className="text-slate-500">{b.reason}</span>
            <span className="ml-auto flex gap-2">
              <button
                type="button"
                className="btn-secondary px-3 py-1"
                disabled={pending}
                onClick={() => redownload(b.id)}
              >
                엑셀 다시 받기
              </button>
              <button
                type="button"
                className="btn-danger px-3 py-1"
                disabled={pending}
                onClick={() => cancel(b)}
              >
                환급 취소
              </button>
            </span>
          </li>
        ))}
      </ul>
      {result?.error && <p className="text-sm text-rose-600">{result.error}</p>}
      {result?.message && <p className="text-sm text-emerald-700">{result.message}</p>}
    </section>
  );
}
