"use client";

import { useState, useTransition } from "react";
import {
  createStores,
  renameStore,
  resetPassword,
  setStoreActive,
  type Credential,
  type StoreActionResult,
} from "./actions";

export type StoreRow = {
  id: string;
  store_code: string;
  store_name: string;
  role: "admin" | "store";
  active: boolean;
  created_at: string;
};

export function StoreManager({ stores }: { stores: StoreRow[] }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<StoreActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<StoreActionResult>, after?: (r: StoreActionResult) => void) {
    startTransition(async () => {
      try {
        const r = await fn();
        setResult(r);
        if (!r.error) after?.(r);
      } catch (e) {
        setResult({ error: e instanceof Error ? e.message : "오류가 발생했습니다." });
      }
    });
  }

  const q = query.trim().toLowerCase();
  const visible = stores.filter(
    (s) => !q || s.store_name.toLowerCase().includes(q) || s.store_code.includes(q),
  );
  const storeCount = stores.filter((s) => s.role === "store" && s.active).length;

  return (
    <div className="space-y-5">
      <section className="card space-y-3">
        <h2 className="font-bold">매장 계정 추가</h2>
        <p className="text-sm text-slate-600">
          한 줄에 한 매장씩 <code className="rounded bg-slate-100 px-1">거래처코드,상호</code> 형식으로
          입력하세요. 비밀번호를 정하려면 <code className="rounded bg-slate-100 px-1">,비밀번호</code>를
          덧붙이고, 비워두면 자동으로 만들어집니다. 엑셀에서 두 열을 복사해 붙여넣어도 됩니다.
        </p>
        <p className="text-sm text-amber-700">
          상호는 전산(거래처등록)의 상호와 똑같이 입력하세요. 결제 원장의 주문거래처명과 상호로 매장을 연결합니다.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder={"100001,우리마트 본점\n100005,우리마트 서대문점"}
          className="input font-mono text-sm"
        />
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !text.trim()}
          onClick={() => run(() => createStores(text), () => setText(""))}
        >
          {pending ? "처리 중…" : "등록"}
        </button>
      </section>

      {result && <ResultPanel result={result} onClose={() => setResult(null)} />}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">매장 목록 ({storeCount}곳 사용 중)</h2>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="상호 / 코드 검색"
            className="input max-w-60"
          />
        </div>
        <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">매장코드</th>
                <th className="px-3 py-2">상호</th>
                <th className="px-3 py-2">구분</th>
                <th className="px-3 py-2 text-right">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((s) => (
                <StoreRowView
                  key={s.id}
                  store={s}
                  pending={pending}
                  onRename={(name) => run(() => renameStore(s.id, name))}
                  onReset={() => {
                    if (confirm(`${s.store_name}(${s.store_code})의 비밀번호를 초기화할까요?`)) {
                      run(() => resetPassword(s.id));
                    }
                  }}
                  onToggle={() => {
                    const msg = s.active
                      ? `${s.store_name} 계정을 사용 중지할까요? (로그인 불가)`
                      : `${s.store_name} 계정을 다시 사용하게 할까요?`;
                    if (confirm(msg)) run(() => setStoreActive(s.id, !s.active));
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function StoreRowView({
  store,
  pending,
  onRename,
  onReset,
  onToggle,
}: {
  store: StoreRow;
  pending: boolean;
  onRename: (name: string) => void;
  onReset: () => void;
  onToggle: () => void;
}) {
  const [name, setName] = useState(store.store_name);
  return (
    <tr className={store.active ? "" : "bg-slate-50 text-slate-400"}>
      <td className="px-3 py-2 font-mono">{store.store_code}</td>
      <td className="px-3 py-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== store.store_name && onRename(name)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
          }}
          className="w-full rounded border border-transparent px-2 py-1 hover:border-slate-200 focus:border-indigo-400 focus:outline-none"
        />
      </td>
      <td className="px-3 py-2">
        {store.role === "admin" ? "관리자" : "매장"}
        {!store.active && " (중지)"}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right">
        <button type="button" className="btn-secondary px-3 py-1" disabled={pending} onClick={onReset}>
          비번 초기화
        </button>{" "}
        {store.role === "store" && (
          <button
            type="button"
            className={`${store.active ? "btn-danger" : "btn-secondary"} px-3 py-1`}
            disabled={pending}
            onClick={onToggle}
          >
            {store.active ? "사용 중지" : "다시 사용"}
          </button>
        )}
      </td>
    </tr>
  );
}

function ResultPanel({ result, onClose }: { result: StoreActionResult; onClose: () => void }) {
  const creds = result.credentials ?? [];
  const failures = result.failures ?? [];
  if (!result.error && !result.message && creds.length === 0 && failures.length === 0) return null;

  const copyText = creds
    .map((c: Credential) => `${c.name}\n매장코드: ${c.code}\n비밀번호: ${c.password}`)
    .join("\n\n");

  return (
    <section className="card space-y-2 ring-2 ring-indigo-200">
      <div className="flex items-start justify-between">
        <div>
          {result.error && <p className="text-sm text-rose-600">{result.error}</p>}
          {result.message && <p className="text-sm font-semibold">{result.message}</p>}
        </div>
        <button type="button" className="text-slate-400 hover:text-slate-700" onClick={onClose}>
          ✕
        </button>
      </div>
      {creds.length > 0 && (
        <>
          <p className="text-sm text-amber-700">
            아래 비밀번호는 지금만 볼 수 있습니다. 복사해서 점주에게 전달하세요.
          </p>
          <pre className="max-h-64 overflow-auto rounded bg-slate-50 p-3 text-sm">{copyText}</pre>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigator.clipboard?.writeText(copyText)}
          >
            복사
          </button>
        </>
      )}
      {failures.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-rose-600">
          {failures.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
