"use client";

import Link from "next/link";
import { useState } from "react";
import { CommentThread } from "@/components/CommentThread";
import { formatDateKo, formatDateTimeKo } from "@/lib/date";

export type InboxRow = {
  key: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  date: string;
  total: number;
  lastAt: string;
  lastBody: string;
  lastRole: "admin" | "store";
  unread: boolean;
};

export function CommentInbox({ rows, onlyUnread }: { rows: InboxRow[]; onlyUnread: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  // 안 읽음 목록에서 연 대화는 읽음 처리돼도 이 화면에서는 계속 보이게
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const visible = onlyUnread ? rows.filter((r) => r.unread || seen.has(r.key)) : rows;

  function toggle(key: string) {
    setOpen(open === key ? null : key);
    setSeen((prev) => new Set(prev).add(key));
  }

  if (visible.length === 0) {
    return <p className="card py-10 text-center text-sm text-slate-400">안 읽은 코멘트가 없습니다.</p>;
  }

  return (
    <ul className="space-y-2">
      {visible.map((r) => (
        <li key={r.key} className={`card p-0 ${r.unread ? "ring-2 ring-rose-300" : ""}`}>
          <button
            type="button"
            onClick={() => toggle(r.key)}
            className="flex w-full items-start gap-3 px-4 py-3 text-left"
            aria-expanded={open === r.key}
          >
            {r.unread ? (
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" aria-label="안 읽음" />
            ) : (
              <span className="w-2.5 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-bold">{r.storeName}</span>
                <span className="text-xs text-slate-500">{r.storeCode}</span>
                <span className="text-sm font-semibold text-amber-900">{formatDateKo(r.date)}</span>
                <span className="ml-auto text-xs text-slate-400">
                  {formatDateTimeKo(r.lastAt)} · {r.total}개
                </span>
              </div>
              <p className="mt-0.5 truncate text-sm text-slate-600">
                <span className="text-slate-400">{r.lastRole === "admin" ? "나: " : "점주: "}</span>
                {r.lastBody}
              </p>
            </div>
          </button>
          {open === r.key && (
            <div className="space-y-2 border-t border-amber-100 px-4 py-3">
              <CommentThread storeId={r.storeId} date={r.date} role="admin" unread={r.unread} />
              <Link
                href={`/admin/day?date=${r.date}`}
                className="inline-block text-xs text-slate-500 hover:text-orange-600"
              >
                이 날 상품 관리 →
              </Link>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
