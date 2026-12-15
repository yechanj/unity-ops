"use client";

import { useState, useTransition } from "react";
import { addDays } from "@/lib/date";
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
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addItems(date, text), () => setText(""));
      }}
    >
      <div className="flex gap-2">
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
          className="input min-h-11 flex-1 resize-y"
        />
        <button className="btn-primary shrink-0" disabled={pending || !text.trim()}>
          {pending ? "등록 중…" : "추가"}
        </button>
      </div>
      <p className="text-xs text-slate-500">
        쉼표(,)로 구분하면 여러 개를 한 번에 등록합니다. 여러 줄 붙여넣기는 Shift+Enter 로 줄을
        바꾸세요.
      </p>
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
        className="btn-secondary"
        disabled={pending}
        onClick={() => run(() => copyItems(fromDate, toDate))}
      >
        직전 행사일({fromDate}) 상품 불러오기
      </button>
      <ResultText result={result} />
    </div>
  );
}

export function ItemControls({
  id,
  name,
  isFirst,
  isLast,
}: {
  id: number;
  name: string;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const { pending, result, run } = useAction();

  if (editing) {
    return (
      <form
        className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => renameItem(id, value), () => setEditing(false));
        }}
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="input w-48 flex-1"
          autoFocus
        />
        <button className="btn-primary" disabled={pending}>
          저장
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setValue(name);
            setEditing(false);
          }}
        >
          취소
        </button>
        <ResultText result={result} />
      </form>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-secondary px-2.5"
          disabled={pending || isFirst}
          onClick={() => run(() => moveItem(id, -1))}
          aria-label="위로"
        >
          ↑
        </button>
        <button
          type="button"
          className="btn-secondary px-2.5"
          disabled={pending || isLast}
          onClick={() => run(() => moveItem(id, 1))}
          aria-label="아래로"
        >
          ↓
        </button>
        <button type="button" className="btn-secondary px-3" onClick={() => setEditing(true)}>
          수정
        </button>
        <button
          type="button"
          className="btn-danger px-3"
          disabled={pending}
          onClick={() => {
            if (confirm(`'${name}' 상품을 삭제할까요?`)) run(() => deleteItem(id));
          }}
        >
          삭제
        </button>
      </div>
      <ResultText result={result} />
    </div>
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
            className={`h-full ${percent > 80 ? "bg-rose-500" : "bg-indigo-500"}`}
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
