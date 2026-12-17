"use client";

import { useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addDays, daysBetween, formatDateKo } from "@/lib/date";
import { DAY_PROGRESS_LABEL, type DayProgress } from "@/lib/status";
import { CalendarIcon, CalendarPanel } from "./Calendar";
import { DayMark } from "./DayMark";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

// 좌우로 밀어서 고르는 날짜 띠 + 달력 버튼. ?date=YYYY-MM-DD 로 이동한다.
// start~end: 띠에 보이는 날짜 범위, dayStates: 날짜별 진행 상태(●○✓), unreadDates: 안 읽은 답장(빨간 점)
// storeId 가 없으면(관리자) 행사가 있는 날에 점만 찍는다 — dayStates 는 모두 "todo" 로 넘김
export function DateStrip({
  date,
  today,
  start,
  end,
  basePath,
  dayStates,
  unreadDates = [],
  storeId,
  wide = false,
}: {
  date: string;
  today: string;
  start: string;
  end: string;
  basePath: string;
  dayStates: Record<string, DayProgress>;
  unreadDates?: string[];
  /** 달력 팝업에서도 진행 상태를 보이려면 */
  storeId?: string;
  /** 넓은 화면에서 2주(14칸)씩 보이기 (관리자) */
  wide?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useOptimistic(date); // 누른 즉시 선택 표시
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const days = Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => addDays(start, i));
  const unread = new Set(unreadDates);
  const [y, m] = target.split("-").map(Number);

  function go(d: string) {
    setOpen(false);
    if (d === date) return;
    startTransition(() => {
      setTarget(d);
      router.push(`${basePath}?date=${d}`);
    });
  }

  // 선택한 날짜가 띠 가운데 오도록
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const cell = scroller?.querySelector<HTMLElement>(`[data-date="${target}"]`);
    if (!scroller || !cell) return;
    // offsetLeft 는 띠가 아니라 바깥 요소 기준이라 화면이 넓을수록 왼쪽으로 치우침 → 띠 기준 위치로 계산
    const cellLeft = cell.getBoundingClientRect().left - scroller.getBoundingClientRect().left + scroller.scrollLeft;
    const left = cellLeft - (scroller.clientWidth - cell.offsetWidth) / 2;
    scroller.scrollTo({ left, behavior: scroller.dataset.ready ? "smooth" : "instant" });
    scroller.dataset.ready = "1";
  }, [target, start]);

  function scrollByWeek(dir: -1 | 1) {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollBy({ left: dir * scroller.clientWidth * 0.8, behavior: "smooth" });
  }

  const arrowBtn =
    "hidden h-full w-7 shrink-0 items-center justify-center rounded-lg text-amber-800/60 hover:bg-amber-50 hover:text-amber-900 sm:flex";

  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex items-baseline gap-2">
          <span className="text-lg font-extrabold tabular-nums text-amber-950">
            {y}년 {m}월
          </span>
          {pending && <span className="h-3 w-3 animate-spin rounded-full border-2 border-orange-300 border-t-transparent" />}
        </div>
        <div className="flex items-center gap-1.5">
          {target !== today && (
            <button
              type="button"
              onClick={() => go(today)}
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-orange-600 ring-1 ring-orange-200 hover:bg-orange-50"
            >
              오늘
            </button>
          )}
          <div ref={boxRef} className="relative">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label="달력에서 날짜 선택"
              className={`flex h-9 w-9 items-center justify-center rounded-full ring-1 transition ${
                open ? "bg-orange-500 text-white ring-orange-500" : "text-amber-900 ring-amber-200 hover:bg-amber-50"
              }`}
            >
              <CalendarIcon className="h-5 w-5" />
            </button>
            {open && (
              <CalendarPanel
                date={target}
                markEvents
                storeId={storeId}
                boxRef={boxRef}
                className="right-0"
                onClose={() => setOpen(false)}
                onPick={go}
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex items-stretch gap-1">
        <button type="button" className={arrowBtn} onClick={() => scrollByWeek(-1)} aria-label="이전 날짜 보기">
          ‹
        </button>
        <div
          ref={scrollerRef}
          className="flex flex-1 snap-x snap-mandatory gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {days.map((d) => {
            const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
            const selected = d === target;
            const isToday = d === today;
            const state = dayStates[d];
            return (
              <button
                key={d}
                type="button"
                data-date={d}
                onClick={() => go(d)}
                aria-label={`${formatDateKo(d)}${state ? `, ${storeId ? DAY_PROGRESS_LABEL[state] : "행사 상품 있음"}` : ""}${unread.has(d) ? ", 새 답장" : ""}`}
                aria-current={selected ? "date" : undefined}
                className={`relative flex w-[calc((100%-1.5rem)/7)] min-w-11 ${wide ? "md:w-[calc((100%-3.25rem)/14)]" : ""} shrink-0 snap-center flex-col items-center gap-0.5 rounded-xl py-2 transition ${
                  selected
                    ? "bg-gradient-to-b from-orange-400 to-orange-500 text-white shadow-[0_3px_0_rgb(194,65,12)]"
                    : "hover:bg-amber-50 active:bg-amber-100"
                }`}
              >
                <span
                  className={`text-[11px] font-medium ${
                    selected
                      ? "text-white/90"
                      : isToday
                        ? "font-bold text-orange-600"
                        : dow === 0
                          ? "text-rose-500"
                          : dow === 6
                            ? "text-sky-600"
                            : "text-slate-500"
                  }`}
                >
                  {isToday ? "오늘" : WEEKDAYS[dow]}
                </span>
                <span
                  className={`text-lg font-bold leading-6 tabular-nums ${
                    selected ? "" : state ? "text-amber-950" : "text-slate-400"
                  }`}
                >
                  {Number(d.slice(8))}
                </span>
                <span className="flex h-2 items-center">
                  <DayMark state={state} selected={selected} />
                </span>
                {unread.has(d) && (
                  <span
                    aria-hidden
                    className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white"
                  />
                )}
              </button>
            );
          })}
        </div>
        <button type="button" className={arrowBtn} onClick={() => scrollByWeek(1)} aria-label="다음 날짜 보기">
          ›
        </button>
      </div>
    </div>
  );
}
