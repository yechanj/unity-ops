"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addDays, formatDateKo, todayKST } from "@/lib/date";
import { buildDayStates, DAY_PROGRESS_LABEL, type DayProgress, type SubmissionStatuses } from "@/lib/status";
import { createClient } from "@/lib/supabase/client";
import { DayMark } from "./DayMark";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM" 에 n개월을 더한다 */
function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** 해당 달을 일요일부터 6주(42칸)로 채운 날짜 목록 (앞뒤 달 포함) */
function monthGrid(month: string): string[] {
  const start = addDays(`${month}-01`, -new Date(`${month}-01T00:00:00Z`).getUTCDay());
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function CalendarIcon({ className = "h-5 w-5 text-slate-500" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="3" y="4" width="14" height="13" rx="2" />
      <path d="M3 8h14M7 2.5v3M13 2.5v3" strokeLinecap="round" />
      <path d="M6.5 11h1M9.5 11h1M12.5 11h1M6.5 14h1M9.5 14h1" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

// ?date=YYYY-MM-DD 로 이동하는 날짜 선택기
// maxDate: 이 날짜 이후는 고를 수 없음 (예: 매장은 오늘까지)
// markEvents: 행사 상품이 등록된 날에 점 표시
export function DateNav({
  date,
  basePath,
  maxDate,
  markEvents = false,
}: {
  date: string;
  basePath: string;
  maxDate?: string;
  markEvents?: boolean;
}) {
  const router = useRouter();
  const go = (d: string) => router.push(`${basePath}?date=${d}`);
  const today = todayKST();

  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const tooLate = (d: string) => maxDate !== undefined && d > maxDate;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-secondary px-3" onClick={() => go(addDays(date, -1))} aria-label="전날">
        ◀
      </button>

      <div ref={boxRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`btn-secondary min-w-44 justify-between gap-3 px-3 text-base ${open ? "ring-2 ring-orange-400" : ""}`}
        >
          <span>{formatDateKo(date)}</span>
          <CalendarIcon />
        </button>

        {open && (
          <CalendarPanel
            date={date}
            maxDate={maxDate}
            markEvents={markEvents}
            boxRef={boxRef}
            className="left-0"
            onClose={() => setOpen(false)}
            onPick={(d) => {
              setOpen(false);
              if (d !== date) go(d);
            }}
          />
        )}
      </div>

      <button
        type="button"
        className="btn-secondary px-3"
        onClick={() => go(addDays(date, 1))}
        disabled={tooLate(addDays(date, 1))}
        aria-label="다음날"
      >
        ▶
      </button>
      {date !== today && (
        <button type="button" className="btn-secondary px-3" onClick={() => go(today)}>
          오늘
        </button>
      )}
    </div>
  );
}

// 달력 팝업. boxRef 바깥을 누르거나 Esc 를 누르면 닫힌다.
export function CalendarPanel({
  date,
  maxDate,
  markEvents = false,
  storeId,
  boxRef,
  className = "",
  onPick,
  onClose,
}: {
  date: string;
  maxDate?: string;
  markEvents?: boolean;
  /** 주면 이 매장의 진행 상태(●○✓)로 표시, 없으면 행사일에 점만 */
  storeId?: string;
  boxRef: React.RefObject<HTMLElement | null>;
  className?: string;
  onPick: (d: string) => void;
  onClose: () => void;
}) {
  const today = todayKST();
  const [mode, setMode] = useState<"day" | "month">("day");
  const [view, setView] = useState(date.slice(0, 7)); // 보이는 달 "YYYY-MM"
  const [dayStates, setDayStates] = useState<Record<string, Record<string, DayProgress>>>({}); // 달별 날짜 표시
  const tooLate = (d: string) => maxDate !== undefined && d > maxDate;
  const monthTooLate = (month: string) => maxDate !== undefined && month > maxDate.slice(0, 7);

  // 보이는 달(앞뒤 달 칸 포함)의 행사일(+매장 제출 상태) 불러오기 — 달마다 한 번
  useEffect(() => {
    if (!markEvents || dayStates[view]) return;
    let cancelled = false;
    const grid = monthGrid(view);
    const supabase = createClient();
    Promise.all([
      supabase.from("event_items").select("event_date").gte("event_date", grid[0]).lte("event_date", grid[grid.length - 1]),
      storeId
        ? supabase
            .from("submissions")
            .select("event_date, items:submission_items(status)")
            .eq("store_id", storeId)
            .gte("event_date", grid[0])
            .lte("event_date", grid[grid.length - 1])
        : Promise.resolve({ data: [] }),
    ]).then(([events, subs]) => {
      if (cancelled) return;
      const states = buildDayStates(
        (events.data ?? []).map((r) => r.event_date as string),
        (subs.data ?? []) as unknown as SubmissionStatuses[],
      );
      setDayStates((prev) => ({ ...prev, [view]: states }));
    });
    return () => {
      cancelled = true;
    };
  }, [markEvents, storeId, view, dayStates]);

  // 바깥 클릭 / Esc 로 닫기
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [boxRef, onClose]);

  function pick(d: string) {
    if (!tooLate(d)) onPick(d);
  }

  const [vy, vm] = view.split("-").map(Number);
  const arrowBtn =
    "flex h-8 w-8 items-center justify-center rounded-full text-slate-800 hover:bg-slate-100 disabled:opacity-25 disabled:hover:bg-transparent";
  const marks = dayStates[view];

  return (
    <div
      role="dialog"
      aria-label="날짜 선택"
      className={`absolute top-full z-30 mt-1.5 w-[17.5rem] rounded-lg bg-white px-3 pb-2 pt-3 shadow-[0_4px_16px_rgba(0,0,0,0.18)] ring-1 ring-black/5 ${className}`}
    >
      {/* 머리: 연월 + 위/아래 화살표 */}
      <div className="mb-1 flex items-center justify-between pl-1">
        <button
          type="button"
          onClick={() => setMode((m) => (m === "day" ? "month" : "day"))}
          className="flex items-center gap-1 rounded px-1 py-0.5 text-[15px] font-bold text-slate-900 hover:bg-slate-100"
        >
          {mode === "day" ? `${vy}년 ${vm}월` : `${vy}년`}
          <span className={`text-[10px] transition ${mode === "month" ? "rotate-180" : ""}`}>▼</span>
        </button>
        <div className="flex gap-1">
          <button
            type="button"
            className={arrowBtn}
            onClick={() => setView((v) => shiftMonth(v, mode === "day" ? -1 : -12))}
            aria-label={mode === "day" ? "이전 달" : "이전 해"}
          >
            <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 16V4M5 9l5-5 5 5" />
            </svg>
          </button>
          <button
            type="button"
            className={arrowBtn}
            onClick={() => setView((v) => shiftMonth(v, mode === "day" ? 1 : 12))}
            disabled={monthTooLate(mode === "day" ? shiftMonth(view, 1) : `${vy + 1}-01`)}
            aria-label={mode === "day" ? "다음 달" : "다음 해"}
          >
            <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 4v12M5 11l5 5 5-5" />
            </svg>
          </button>
        </div>
      </div>

      {mode === "day" ? (
        <div className="grid grid-cols-7 text-center text-[15px]">
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1.5 text-slate-900">
              {w}
            </span>
          ))}
          {monthGrid(view).map((d) => {
            const inMonth = d.startsWith(view);
            const selected = d === date;
            const isToday = d === today;
            const blocked = tooLate(d);
            const state = marks?.[d];
            return (
              <button
                key={d}
                type="button"
                onClick={() => pick(d)}
                disabled={blocked}
                aria-label={`${formatDateKo(d)}${state ? (storeId ? ` (${DAY_PROGRESS_LABEL[state]})` : " (행사 있음)") : ""}`}
                aria-current={selected ? "date" : undefined}
                className={`relative mx-auto my-0.5 flex h-8 w-8 items-center justify-center rounded-[3px] tabular-nums ${
                  selected
                    ? "border-2 border-slate-900 bg-slate-500 font-bold text-white"
                    : blocked
                      ? "cursor-not-allowed text-slate-300"
                      : `hover:bg-slate-200 ${inMonth ? "text-slate-900" : "text-slate-400"} ${
                          isToday ? "font-bold ring-1 ring-slate-400" : ""
                        }`
                }`}
              >
                {Number(d.slice(8))}
                {state && <DayMark state={state} selected={selected} className="absolute bottom-0" />}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1 py-2 text-center text-[15px]">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setView(`${vy}-${pad(m)}`);
                setMode("day");
              }}
              disabled={monthTooLate(`${vy}-${pad(m)}`)}
              className={`rounded-[3px] py-2.5 ${
                m === vm
                  ? "border-2 border-slate-900 bg-slate-500 font-bold text-white"
                  : "text-slate-900 hover:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
              }`}
            >
              {m}월
            </button>
          ))}
        </div>
      )}

      {/* 아래: 닫기 / 오늘 */}
      {markEvents && mode === "day" &&
        (storeId ? (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-slate-500">
            {(["todo", "progress", "done"] as const).map((s) => (
              <span key={s} className="flex items-center gap-1">
                <DayMark state={s} /> {DAY_PROGRESS_LABEL[s]}
              </span>
            ))}
          </p>
        ) : (
          <p className="mt-1 flex items-center gap-1.5 px-1 text-xs text-slate-500">
            <DayMark state="todo" /> 행사 상품이 있는 날
          </p>
        ))}
      <div className="mt-1 flex justify-between text-sm">
        <button type="button" onClick={onClose} className="rounded px-2 py-1.5 text-blue-600 hover:bg-blue-50">
          닫기
        </button>
        <button type="button" onClick={() => pick(today)} className="rounded px-2 py-1.5 text-blue-600 hover:bg-blue-50">
          오늘
        </button>
      </div>
    </div>
  );
}
