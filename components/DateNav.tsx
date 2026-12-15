"use client";

import { useRouter } from "next/navigation";
import { addDays, formatDateKo, todayKST } from "@/lib/date";

// ?date=YYYY-MM-DD 로 이동하는 날짜 선택기
export function DateNav({ date, basePath }: { date: string; basePath: string }) {
  const router = useRouter();
  const go = (d: string) => router.push(`${basePath}?date=${d}`);
  const today = todayKST();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-secondary px-3" onClick={() => go(addDays(date, -1))}>
        ◀
      </button>
      <label className="relative">
        <span className="btn-secondary min-w-40 px-3 text-base">{formatDateKo(date)}</span>
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && go(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="날짜 선택"
        />
      </label>
      <button type="button" className="btn-secondary px-3" onClick={() => go(addDays(date, 1))}>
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
