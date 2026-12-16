"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteComment, loadComments, markRead, postComment } from "@/app/comments/actions";
import { formatDateTimeKo } from "@/lib/date";
import type { Comment, Role } from "@/lib/comments";

// 매장 × 날짜 대화. initial 이 없으면 열릴 때 불러옴
export function CommentThread({
  storeId,
  date,
  role,
  initial,
  unread = false,
}: {
  storeId: string;
  date: string;
  role: Role;
  initial?: Comment[];
  unread?: boolean;
}) {
  const [comments, setComments] = useState<Comment[] | null>(initial ?? null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // 입력한 줄 수만큼 입력창 높이 늘리기 (max-h-32 까지)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  useEffect(() => {
    if (initial) return;
    loadComments(storeId, date)
      .then((r) => setComments(r.comments ?? []))
      .catch(() => setError("코멘트를 불러오지 못했습니다."));
  }, [storeId, date, initial]);

  useEffect(() => {
    if (unread) markRead(storeId, date).catch(() => {});
  }, [storeId, date, unread]);

  // 최신 메시지가 보이게 대화 칸 안에서만 스크롤 (페이지 전체는 움직이지 않음)
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments]);

  function run(fn: () => Promise<{ error?: string; comments?: Comment[] }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await fn();
        if (r.error) return setError(r.error);
        if (r.comments) setComments(r.comments);
        after?.();
      } catch (e) {
        setError(e instanceof Error ? e.message : "오류가 발생했습니다.");
      }
    });
  }

  function send() {
    if (!text.trim() || pending) return;
    run(() => postComment(storeId, date, text), () => setText(""));
  }

  return (
    <div className="space-y-2">
      {/* 테두리·그림자가 스크롤 영역에 잘리지 않도록 안쪽 여백 */}
      <div ref={listRef} className="-mx-1 max-h-80 space-y-2 overflow-y-auto px-1 py-1">
        {comments === null ? (
          <p className="py-4 text-center text-sm text-slate-400">불러오는 중…</p>
        ) : comments.length === 0 ? (
          role === "admin" && <p className="py-4 text-center text-sm text-slate-400">아직 코멘트가 없습니다.</p>
        ) : (
          comments.map((c) => {
            const mine = c.role === role;
            return (
              <div key={c.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                    mine
                      ? "rounded-br-md bg-orange-500 text-white"
                      : "rounded-bl-md border border-amber-200 bg-amber-50 text-amber-950"
                  }`}
                >
                  {c.body}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 px-1 text-[11px] text-slate-400">
                  {!mine && <span>{c.role === "admin" ? "관리자" : "점주"}</span>}
                  <span>{formatDateTimeKo(c.createdAt)}</span>
                  {role === "admin" && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => confirm("이 코멘트를 삭제할까요?") && run(() => deleteComment(storeId, date, c.id))}
                      className="hover:text-rose-500"
                      aria-label="코멘트 삭제"
                    >
                      삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 입력창과 보내기 버튼을 한 틀에 */}
      <div className="flex items-end gap-1.5 rounded-2xl border-2 border-amber-200 bg-white p-1.5 transition focus-within:border-orange-400 focus-within:ring-4 focus-within:ring-orange-100">
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 500))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder="메시지 입력"
          className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base leading-6 outline-none"
        />
        <button
          type="button"
          className="h-10 shrink-0 rounded-xl bg-orange-500 px-4 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:bg-orange-200"
          disabled={pending || !text.trim()}
          onClick={send}
        >
          보내기
        </button>
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}

/** 관리자 화면의 💬 버튼에서 여는 대화 창 */
export function CommentModal({
  storeId,
  date,
  title,
  unread,
  onClose,
}: {
  storeId: string;
  date: string;
  title: string;
  unread?: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose} role="dialog">
      <div className="card w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate font-bold">💬 {title}</h2>
          <button type="button" className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100" onClick={onClose}>
            ✕
          </button>
        </div>
        <CommentThread storeId={storeId} date={date} role="admin" unread={unread} />
      </div>
    </div>
  );
}

/** 💬 버튼 (코멘트 수 + 안 읽음 점) */
export function CommentButton({
  mark,
  onClick,
  label,
}: {
  mark?: { total: number; unread: boolean };
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label} 코멘트`}
      className={`relative inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-xs ring-1 ${
        mark ? "bg-amber-50 text-amber-900 ring-amber-300" : "bg-white text-slate-400 ring-slate-200 hover:text-slate-600"
      }`}
    >
      💬{mark ? <span className="tabular-nums">{mark.total}</span> : null}
      {mark?.unread && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />}
    </button>
  );
}
