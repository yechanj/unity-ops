"use client";

import { useRef, useState, useTransition } from "react";
import { useOwnerMode } from "@/components/OwnerMode";
import { formatDateKo, formatDateTimeKo } from "@/lib/date";
import { parseLedger, type ParsedLedger } from "@/lib/excel";
import { applyLedger, reapplyLedger, type ActionResult } from "../../actions";

type LedgerInfo = {
  uploadedAt: string;
  fileName: string;
  product: string;
  storeCount: number;
  totalQuantity: number;
  unmatchedNames: string[];
};

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

export function LedgerPanel({
  itemId,
  eventDate,
  storeNames,
  ledger,
  pendingCount,
  manualCount,
}: {
  itemId: number;
  eventDate: string;
  storeNames: string[];
  ledger: LedgerInfo | null;
  pendingCount: number;
  manualCount: number;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ fileName: string; parsed: ParsedLedger } | null>(null);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const owner = useOwnerMode();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setResult(null);
    setReading(true);
    try {
      const parsed = await parseLedger(await file.arrayBuffer());
      setPreview({ fileName: file.name, parsed });
    } catch (e) {
      setResult({ error: e instanceof Error ? e.message : "엑셀을 읽지 못했습니다." });
    } finally {
      setReading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function run(fn: () => Promise<ActionResult>, after?: () => void) {
    startTransition(async () => {
      try {
        const r = await fn();
        setResult(r);
        if (!r.error) after?.();
      } catch (e) {
        setResult({ error: e instanceof Error ? e.message : "오류가 발생했습니다." });
      }
    });
  }

  const known = new Set(storeNames.map(norm));
  const previewUnmatched = preview
    ? preview.parsed.rows.filter((r) => !known.has(norm(r.store_name))).map((r) => r.store_name)
    : [];
  const dateMismatch =
    preview && preview.parsed.orderDates.some((d) => d !== eventDate)
      ? preview.parsed.orderDates
      : null;

  if (!owner) return null;

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">결제 원장 대조</h2>
        <div className="flex flex-wrap gap-2">
          {ledger && pendingCount > 0 && (
            <button
              type="button"
              className="btn-secondary"
              disabled={pending}
              onClick={() => run(() => reapplyLedger(itemId))}
            >
              대조 다시 적용 (미확인 {pendingCount}건)
            </button>
          )}
          <button
            type="button"
            className={ledger ? "btn-secondary" : "btn-primary"}
            disabled={pending || reading}
            onClick={() => fileInput.current?.click()}
          >
            {reading ? "읽는 중…" : ledger ? "원장 다시 올리기" : "품목별거래원장 업로드"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {ledger ? (
        <div className="text-sm text-slate-600">
          <p>
            <b className="text-slate-900">{ledger.product || "원장"}</b> · {ledger.storeCount}개 거래처 ·
            수량 합 {ledger.totalQuantity.toLocaleString("ko-KR")}
          </p>
          <p className="text-xs text-slate-500">
            {ledger.fileName} · {formatDateTimeKo(ledger.uploadedAt)} 업로드
          </p>
          {ledger.unmatchedNames.length > 0 && (
            <details className="mt-1 text-xs text-amber-700">
              <summary className="cursor-pointer">
                앱에 계정이 없는(상호가 다른) 거래처 {ledger.unmatchedNames.length}곳
              </summary>
              <p className="mt-1 leading-relaxed">{ledger.unmatchedNames.join(", ")}</p>
              <p className="mt-1 text-slate-500">
                매장 계정의 상호를 전산 상호와 똑같이 맞춘 뒤 &lsquo;대조 다시 적용&rsquo;을 누르면 연결됩니다.
              </p>
            </details>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          오후 5시 이후 전산에서 이 상품의 품목별거래원장(.xlsx)을 받아 올리면, 인증한 지점 중 결제가 확인된
          곳은 <b>인증완료</b>, 결제가 없는 곳은 <b>보류</b>로 바뀝니다. (미확인 상태인 인증만 바뀝니다)
        </p>
      )}

      {preview && (
        <div className="space-y-2 rounded-lg bg-orange-50 p-3 text-sm ring-1 ring-orange-200">
          <p className="font-semibold">업로드 확인 — {preview.fileName}</p>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>품명: {preview.parsed.product ?? "-"}</li>
            <li>
              거래처 {preview.parsed.rows.length}곳 · 수량 합{" "}
              {preview.parsed.totalQuantity.toLocaleString("ko-KR")}
            </li>
            <li>앱 매장과 연결: {preview.parsed.rows.length - previewUnmatched.length}곳</li>
          </ul>
          {dateMismatch && (
            <p className="rounded bg-amber-100 px-2 py-1 text-amber-900">
              ⚠ 원장 주문일자({dateMismatch.join(", ")})가 이 상품의 행사일({formatDateKo(eventDate)})과
              다릅니다. 올바른 파일인지 확인해 주세요.
            </p>
          )}
          {previewUnmatched.length > 0 && (
            <p className="text-xs text-amber-800">
              앱에 없는 거래처 {previewUnmatched.length}곳: {previewUnmatched.slice(0, 20).join(", ")}
              {previewUnmatched.length > 20 && " …"}
            </p>
          )}
          {ledger && <p className="text-xs text-slate-600">기존 원장은 이 파일로 교체됩니다.</p>}
          {manualCount > 0 && (
            <p className="text-xs text-slate-600">
              직접 입력한 결제수량 {manualCount}곳도 원장 수량으로 바뀝니다. (이미 인증완료/보류로 바뀐 상태는
              그대로)
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    applyLedger(
                      itemId,
                      preview.parsed.rows,
                      preview.fileName,
                      preview.parsed.product,
                    ),
                  () => setPreview(null),
                )
              }
            >
              {pending ? "적용 중…" : "적용"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setPreview(null)}>
              취소
            </button>
          </div>
        </div>
      )}

      {result?.error && <p className="text-sm text-rose-600">{result.error}</p>}
      {result?.message && <p className="text-sm text-emerald-700">{result.message}</p>}
    </section>
  );
}
