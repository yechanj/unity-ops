// 상태 이름/색을 바꾸려면 이 파일만 수정 (DB enum 값은 pending/verified/returned/hold 고정)
// DB enum 에 na(해당없음)가 남아 있지만 0008 에서 보류로 옮겨 더 이상 쓰지 않음
export const STATUSES = ["pending", "verified", "returned", "hold"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  pending: "미확인",
  verified: "인증완료",
  returned: "환급완료",
  hold: "보류",
};

export const STATUS_STYLE: Record<Status, string> = {
  pending: "bg-slate-100 text-slate-700 ring-slate-300",
  verified: "bg-emerald-50 text-emerald-700 ring-emerald-300",
  returned: "bg-emerald-600 text-white ring-emerald-600",
  hold: "bg-amber-50 text-amber-800 ring-amber-300",
};

// 점주 날짜 표시: 인증 필요(todo) / 진행 중(progress) / 끝남(done)
export type DayProgress = "todo" | "progress" | "done";

export const DAY_PROGRESS_LABEL: Record<DayProgress, string> = {
  todo: "인증 필요",
  progress: "진행 중",
  done: "환급완료",
};

/** statuses: 그날 제출한 상품 상태들 (제출 없으면 undefined). 환급완료·보류만 남으면 끝난 것으로 본다. */
export function dayProgress(hasEvent: boolean, statuses: Status[] | undefined): DayProgress | null {
  if (!statuses) return hasEvent ? "todo" : null;
  return statuses.length > 0 && statuses.every((s) => s === "returned" || s === "hold") ? "done" : "progress";
}

export type SubmissionStatuses = { event_date: string; items: { status: Status }[] };

/** 행사일 목록 + 매장 제출(상품 상태 포함) → 날짜별 표시. 제출 목록을 비우면 행사일은 모두 todo. */
export function buildDayStates(
  eventDates: string[],
  submissions: SubmissionStatuses[],
): Record<string, DayProgress> {
  const statuses = new Map(submissions.map((s) => [s.event_date, s.items.map((i) => i.status)]));
  const events = new Set(eventDates);
  const result: Record<string, DayProgress> = {};
  for (const d of new Set([...events, ...statuses.keys()])) {
    const p = dayProgress(events.has(d), statuses.get(d));
    if (p) result[d] = p;
  }
  return result;
}

export function isStatus(value: unknown): value is Status {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}
