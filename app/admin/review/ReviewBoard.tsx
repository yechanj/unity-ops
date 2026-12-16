"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { CommentButton, CommentModal } from "@/components/CommentThread";
import { PhotoViewer } from "@/components/PhotoViewer";
import type { ThreadMark } from "@/lib/comments";
import { formatDateTimeKo } from "@/lib/date";
import { STATUS_LABEL, type Status } from "@/lib/status";
import { setNote, setStatus } from "../actions";

export type ReviewRow = {
  id: number; // submission_item id
  itemId: number;
  itemName: string;
  submissionId: number;
  storeId: string;
  storeCode: string;
  storeName: string;
  salePrice: number;
  note: string;
  submittedAt: string;
  late: boolean; // 행사일이 지난 뒤 제출
  photos: string[];
};

export type ReviewItem = { id: number; name: string; total: number; done: number };

type Decision = Extract<Status, "verified" | "hold">; // 미확인 처리 화면의 빠른 버튼
type Mode = "item" | "store";

const DECISIONS: Decision[] = ["verified", "hold"];
const DECISION_STYLE: Record<Decision, string> = {
  verified:
    "bg-emerald-600 text-white shadow-[0_2px_0_rgb(4,120,87)] hover:bg-emerald-500 active:translate-y-px active:shadow-none",
  hold: "bg-white text-amber-800 ring-1 ring-amber-300 hover:bg-amber-50",
};
const DECISION_ICON: Record<Decision, string> = { verified: "✓", hold: "⏸" };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function ReviewBoard({
  date,
  dateLabel,
  marks,
  items,
  rows,
  position,
  nextDate,
}: {
  date: string;
  dateLabel: string;
  marks: Record<string, ThreadMark>;
  items: ReviewItem[];
  rows: ReviewRow[];
  position: { index: number; of: number } | null;
  nextDate: { date: string; label: string; count: number } | null;
}) {
  const [mode, setMode] = useState<Mode>("item");
  const [itemFilter, setItemFilter] = useState<number | "all">("all");
  const [hidden, setHidden] = useState<Set<number>>(new Set()); // 처리 버튼을 눌러 바로 숨긴 건
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [viewer, setViewer] = useState<{ photos: string[]; title: string } | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: number[]; error?: boolean } | null>(null);
  const [chat, setChat] = useState<{ storeId: string; storeName: string } | null>(null);
  const [busy, startTransition] = useTransition();

  // 알림은 잠시 뒤 사라짐
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 6000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const remaining = rows.filter((r) => !hidden.has(r.id));
  const remainingByItem = new Map<number, number>();
  for (const r of remaining) remainingByItem.set(r.itemId, (remainingByItem.get(r.itemId) ?? 0) + 1);
  // 고른 상품을 다 처리하면 전체로 돌아감
  const filterItem = itemFilter !== "all" && remainingByItem.has(itemFilter) ? itemFilter : "all";
  const visible = remaining.filter((r) => filterItem === "all" || r.itemId === filterItem);
  const visibleIds = visible.map((r) => r.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const lateCount = remaining.filter((r) => r.late).length;


  // 전체 진행률 (서버 집계 + 방금 처리해서 숨긴 건)
  const optimistic = rows.length - remaining.length;
  const total = items.reduce((s, i) => s + i.total, 0);
  const done = Math.min(total, items.reduce((s, i) => s + i.done, 0) + optimistic);
  const percent = total ? Math.round((done / total) * 100) : 100;

  function decide(ids: number[], status: Decision) {
    if (ids.length === 0) return;
    setHidden((prev) => new Set([...prev, ...ids]));
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    startTransition(async () => {
      try {
        const r = await setStatus(ids, status);
        if (r.error) throw new Error(r.error);
        setToast({ text: `${ids.length}건을 ${STATUS_LABEL[status]}(으)로 처리했어요`, undo: ids });
      } catch (e) {
        setHidden((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
        setToast({ text: e instanceof Error ? e.message : "처리하지 못했습니다.", error: true });
      }
    });
  }

  function undo(ids: number[]) {
    setToast(null);
    startTransition(async () => {
      const r = await setStatus(ids, "pending");
      if (r.error) return setToast({ text: r.error, error: true });
      setHidden((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setToast({ text: `${ids.length}건을 미확인으로 되돌렸어요` });
    });
  }

  function saveNote(id: number, note: string) {
    startTransition(async () => {
      const r = await setNote(id, note);
      if (r.error) setToast({ text: r.error, error: true });
    });
  }

  function toggle(ids: number[], on?: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      const add = on ?? !ids.every((id) => next.has(id));
      ids.forEach((id) => (add ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  const openPhotos = (r: ReviewRow, title: string) => r.photos.length > 0 && setViewer({ photos: r.photos, title });

  // ---------- 그룹 ----------
  const itemGroups = items
    .filter((i) => filterItem === "all" || i.id === filterItem)
    .map((i) => ({ item: i, rows: visible.filter((r) => r.itemId === i.id) }))
    .filter((g) => g.rows.length > 0);

  const byStore = new Map<number, ReviewRow[]>();
  for (const r of visible) byStore.set(r.submissionId, [...(byStore.get(r.submissionId) ?? []), r]);
  const storeGroups = [...byStore.values()];

  return (
    <div className="space-y-4 pb-24">
      {/* 머리 */}
      <section className="card space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {position && (
              <div className="text-xs font-semibold text-amber-900/50">
                미확인이 있는 날 {position.index} / {position.of}
              </div>
            )}
            <h1 className="text-2xl font-extrabold text-amber-950">{dateLabel}</h1>
          </div>
          <div className="flex items-center gap-2">
            {lateCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-300">
                늦은 인증 {lateCount}
              </span>
            )}
            <div className="rounded-xl bg-orange-50 px-3 py-1.5 text-right ring-1 ring-orange-200">
              <div className="text-[11px] font-semibold text-orange-700/70">남은 미확인</div>
              <div className="text-2xl font-extrabold leading-none text-orange-600 tabular-nums">
                {remaining.length}
                <span className="ml-0.5 text-sm">건</span>
              </div>
            </div>
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>이 날 처리 진행률</span>
            <span className="tabular-nums">
              {done} / {total} ({percent}%)
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-amber-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-[width] duration-500"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      </section>

      {remaining.length === 0 ? (
        <section className="card flex flex-col items-center gap-3 py-14 text-center">
          <span className="text-5xl">🎉</span>
          <p className="text-lg font-bold text-amber-950">{dateLabel} 미확인을 모두 처리했어요</p>
          <div className="flex flex-wrap justify-center gap-2">
            {nextDate && (
              <Link href={`/admin/review?date=${nextDate.date}`} className="btn-primary">
                다음 날짜 {nextDate.label} · {nextDate.count}건 →
              </Link>
            )}
            <Link href="/admin" className="btn-secondary">
              미확인 현황으로
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* 도구 */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-full bg-white p-0.5 text-sm ring-1 ring-amber-200">
              {(["item", "store"] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-full px-3 py-1 font-semibold transition ${
                    mode === m ? "bg-amber-900 text-white" : "text-amber-900/70 hover:bg-amber-50"
                  }`}
                >
                  {m === "item" ? "상품별 보기" : "매장별 보기"}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <FilterChip active={filterItem === "all"} onClick={() => setItemFilter("all")}>
                전체 <b>{remaining.length}</b>
              </FilterChip>
              {items
                .filter((i) => remainingByItem.has(i.id))
                .map((i) => (
                  <FilterChip key={i.id} active={filterItem === i.id} onClick={() => setItemFilter(i.id)}>
                    {i.name} <b>{remainingByItem.get(i.id)}</b>
                  </FilterChip>
                ))}
            </div>
            <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                className="h-4 w-4 accent-orange-500"
                checked={allSelected}
                onChange={() => toggle(visibleIds, !allSelected)}
              />
              보이는 {visibleIds.length}건 전체 선택
            </label>
          </div>

          {mode === "item"
            ? itemGroups.map(({ item, rows: groupRows }) => {
                const ids = groupRows.map((r) => r.id);
                return (
                  <section key={item.id} className="space-y-2.5">
                    <GroupHeader
                      title={item.name}
                      sub={`미확인 ${groupRows.length} · 전체 인증 ${item.total}`}
                      checked={ids.every((id) => selected.has(id))}
                      onCheck={() => toggle(ids)}
                      right={
                        <Link
                          href={`/admin/items/${item.id}?filter=pending`}
                          className="text-xs font-semibold text-amber-900/60 hover:text-orange-600"
                        >
                          원장·반품 화면 →
                        </Link>
                      }
                    />
                    <div className="grid gap-2.5 md:grid-cols-2">
                      {groupRows.map((r) => (
                        <RowCard
                          key={r.id}
                          row={r}
                          title={r.storeName}
                          subtitle={r.storeCode}
                          selected={selected.has(r.id)}
                          busy={busy}
                          onSelect={() => toggle([r.id])}
                          onDecide={(s) => decide([r.id], s)}
                          onNote={(n) => saveNote(r.id, n)}
                          onPhotos={() => openPhotos(r, `${r.storeName} · ${r.itemName} ${won(r.salePrice)}`)}
                          showPhoto
                          comment={
                            <CommentButton
                              label={r.storeName}
                              mark={marks[r.storeId]}
                              onClick={() => setChat({ storeId: r.storeId, storeName: r.storeName })}
                            />
                          }
                        />
                      ))}
                    </div>
                  </section>
                );
              })
            : storeGroups.map((groupRows) => {
                const first = groupRows[0];
                const ids = groupRows.map((r) => r.id);
                return (
                  <section key={first.submissionId} className="card space-y-3">
                    <GroupHeader
                      title={first.storeName}
                      sub={`${first.storeCode} · ${formatDateTimeKo(first.submittedAt)} 제출`}
                      late={first.late}
                      checked={ids.every((id) => selected.has(id))}
                      onCheck={() => toggle(ids)}
                      right={
                        <span className="flex items-center gap-2">
                        <CommentButton
                          label={first.storeName}
                          mark={marks[first.storeId]}
                          onClick={() => setChat({ storeId: first.storeId, storeName: first.storeName })}
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => decide(ids, "verified")}
                          className="btn rounded-xl bg-emerald-50 px-3 py-1.5 text-emerald-700 ring-1 ring-emerald-300 hover:bg-emerald-100"
                        >
                          ✓ {ids.length}건 모두 인증완료
                        </button>
                        </span>
                      }
                    />
                    {first.photos.length > 0 ? (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {first.photos.map((src, i) => (
                          <button
                            key={src}
                            type="button"
                            onClick={() => setViewer({ photos: first.photos, title: first.storeName })}
                            className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl ring-1 ring-amber-200 transition hover:ring-2 hover:ring-orange-400"
                            aria-label={`${first.storeName} 사진 ${i + 1}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-400">사진 없음</p>
                    )}
                    <div className="divide-y divide-amber-100 rounded-xl ring-1 ring-amber-100">
                      {groupRows.map((r) => (
                        <RowLine
                          key={r.id}
                          row={r}
                          selected={selected.has(r.id)}
                          busy={busy}
                          onSelect={() => toggle([r.id])}
                          onDecide={(s) => decide([r.id], s)}
                          onNote={(n) => saveNote(r.id, n)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}

          <p className="text-xs text-slate-500">
            처리하면 해당 매장은 그 상품의 인증을 더 이상 수정할 수 없습니다. 잘못 눌렀다면 아래 알림의
            &lsquo;되돌리기&rsquo;를 누르세요.
          </p>
        </>
      )}

      {/* 선택한 건 일괄 처리 / 알림 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
        {selected.size > 0 ? (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-amber-950/95 px-3 py-2 text-sm text-white shadow-2xl backdrop-blur">
            <span className="px-1 font-semibold">
              <b className="text-orange-300 tabular-nums">{selected.size}</b>건 선택
            </span>
            {DECISIONS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={busy}
                onClick={() => decide([...selected], s)}
                className={`btn rounded-xl px-3 py-1.5 ${
                  s === "verified" ? "bg-emerald-500 text-white hover:bg-emerald-400" : "bg-white/10 hover:bg-white/20"
                }`}
              >
                {DECISION_ICON[s]} {STATUS_LABEL[s]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="rounded-lg px-2 py-1.5 text-white/60 hover:text-white"
              aria-label="선택 해제"
            >
              ✕
            </button>
          </div>
        ) : (
          toast && (
            <div
              role="status"
              className={`pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm shadow-2xl ${
                toast.error ? "bg-rose-600 text-white" : "bg-amber-950/95 text-white"
              }`}
            >
              <span>{toast.text}</span>
              {toast.undo && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => undo(toast.undo!)}
                  className="font-bold text-orange-300 hover:text-orange-200"
                >
                  되돌리기
                </button>
              )}
            </div>
          )
        )}
      </div>

      {viewer && <PhotoViewer photos={viewer.photos} title={viewer.title} onClose={() => setViewer(null)} />}
      {chat && (
        <CommentModal
          storeId={chat.storeId}
          date={date}
          title={`${chat.storeName} · ${dateLabel}`}
          unread={marks[chat.storeId]?.unread}
          onClose={() => setChat(null)}
        />
      )}
    </div>
  );
}

// ---------------- 조각들 ----------------

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-sm ring-1 transition [&>b]:ml-0.5 [&>b]:tabular-nums ${
        active
          ? "bg-orange-500 text-white ring-orange-500 [&>b]:text-white"
          : "bg-white text-amber-950 ring-amber-200 hover:ring-orange-300 [&>b]:text-orange-600"
      }`}
    >
      {children}
    </button>
  );
}

function GroupHeader({
  title,
  sub,
  late,
  checked,
  onCheck,
  right,
}: {
  title: string;
  sub: string;
  late?: boolean;
  checked: boolean;
  onCheck: () => void;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <input
        type="checkbox"
        className="h-4 w-4 accent-orange-500"
        checked={checked}
        onChange={onCheck}
        aria-label={`${title} 전체 선택`}
      />
      <h2 className="text-lg font-bold text-amber-950">{title}</h2>
      <span className="text-sm text-slate-500">{sub}</span>
      {late && <LateBadge />}
      <span className="ml-auto">{right}</span>
    </div>
  );
}

function LateBadge() {
  return (
    <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-300">
      늦은 인증
    </span>
  );
}

function DecisionButtons({
  busy,
  onDecide,
  compact = false,
}: {
  busy: boolean;
  onDecide: (s: Decision) => void;
  compact?: boolean;
}) {
  return (
    <div className={`flex gap-1.5 ${compact ? "" : "w-full"}`}>
      {DECISIONS.map((s) => (
        <button
          key={s}
          type="button"
          disabled={busy}
          onClick={() => onDecide(s)}
          className={`btn rounded-xl py-1.5 ${compact ? "px-2.5 text-xs" : `px-2 ${s === "verified" ? "flex-[1.6]" : "flex-1"}`} ${DECISION_STYLE[s]}`}
        >
          {compact ? STATUS_LABEL[s] : `${DECISION_ICON[s]} ${STATUS_LABEL[s]}`}
        </button>
      ))}
    </div>
  );
}

type RowProps = {
  row: ReviewRow;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onDecide: (s: Decision) => void;
  onNote: (note: string) => void;
};

function RowCard({
  row,
  title,
  subtitle,
  selected,
  busy,
  onSelect,
  onDecide,
  onNote,
  onPhotos,
  showPhoto,
  comment,
}: RowProps & { title: string; subtitle: string; onPhotos: () => void; showPhoto: boolean; comment?: ReactNode }) {
  return (
    <div
      className={`flex flex-col gap-3 rounded-2xl bg-white p-3 shadow-[0_6px_20px_-14px_rgba(146,64,14,0.4)] ring-1 transition ${
        selected ? "bg-orange-50/60 ring-2 ring-orange-400" : "ring-amber-100"
      }`}
    >
      <div className="flex gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 shrink-0 accent-orange-500"
          checked={selected}
          onChange={onSelect}
          aria-label={`${title} 선택`}
        />
        {showPhoto &&
          (row.photos.length > 0 ? (
            <button
              type="button"
              onClick={onPhotos}
              className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl ring-1 ring-amber-200 transition hover:ring-2 hover:ring-orange-400"
              aria-label={`${title} 사진 보기`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={row.photos[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
              {row.photos.length > 1 && (
                <span className="absolute bottom-0 right-0 rounded-tl-lg bg-black/60 px-1.5 text-[11px] font-semibold text-white">
                  +{row.photos.length - 1}
                </span>
              )}
            </button>
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400 ring-1 ring-slate-200">
              사진 없음
            </div>
          ))}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-bold text-amber-950">{title}</div>
              <div className="truncate text-xs text-slate-500">{subtitle}</div>
            </div>
            <span className="shrink-0 text-lg font-extrabold text-amber-950 tabular-nums">{won(row.salePrice)}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span>{formatDateTimeKo(row.submittedAt)} 제출</span>
            {row.late && <LateBadge />}
            {comment && <span className="ml-auto">{comment}</span>}
          </div>
        </div>
      </div>
      <NoteInput initial={row.note} onSave={onNote} />
      <DecisionButtons busy={busy} onDecide={onDecide} />
    </div>
  );
}

function RowLine({ row, selected, busy, onSelect, onDecide, onNote }: RowProps) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 ${selected ? "bg-orange-50/60" : ""}`}
    >
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-orange-500"
        checked={selected}
        onChange={onSelect}
        aria-label={`${row.itemName} 선택`}
      />
      <span className="min-w-24 font-semibold text-amber-950">{row.itemName}</span>
      <span className="font-bold tabular-nums">{won(row.salePrice)}</span>
      <div className="min-w-32 flex-1">
        <NoteInput initial={row.note} onSave={onNote} />
      </div>
      <DecisionButtons busy={busy} onDecide={onDecide} compact />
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
      placeholder="메모 (선택)"
      className="w-full rounded-lg border border-amber-100 bg-amber-50/40 px-2.5 py-1.5 text-sm placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:outline-none"
    />
  );
}
