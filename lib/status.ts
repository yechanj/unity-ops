// 상태 이름/색을 바꾸려면 이 파일만 수정 (DB enum 값은 pending/verified/returned/hold/na 고정)
export const STATUSES = ["pending", "verified", "returned", "hold", "na"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  pending: "미확인",
  verified: "인증완료",
  returned: "반품완료",
  hold: "보류",
  na: "해당없음",
};

export const STATUS_STYLE: Record<Status, string> = {
  pending: "bg-slate-100 text-slate-700 ring-slate-300",
  verified: "bg-emerald-50 text-emerald-700 ring-emerald-300",
  returned: "bg-emerald-600 text-white ring-emerald-600",
  hold: "bg-amber-50 text-amber-800 ring-amber-300",
  na: "bg-rose-50 text-rose-700 ring-rose-300",
};

export function isStatus(value: unknown): value is Status {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}
