import type { DayProgress } from "@/lib/status";

// 날짜 숫자 아래 작은 표시: ● 인증 필요 / ○ 진행 중 / ✓ 끝남. 선택된 날(색 배경)에서는 흰색.
export function DayMark({
  state,
  selected = false,
  className = "",
}: {
  state: DayProgress | null | undefined;
  selected?: boolean;
  className?: string;
}) {
  if (!state) return <span aria-hidden className={`h-1.5 w-1.5 ${className}`} />;
  if (state === "done") {
    return (
      <svg
        aria-hidden
        viewBox="0 0 10 10"
        className={`h-2 w-2 ${selected ? "text-white" : "text-emerald-600"} ${className}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M1.5 5.2 4 7.5 8.5 2.5" />
      </svg>
    );
  }
  const color = selected ? "border-white" : "border-orange-500";
  return (
    <span
      aria-hidden
      className={`h-1.5 w-1.5 rounded-full border-[1.5px] ${color} ${
        state === "todo" ? (selected ? "bg-white" : "bg-orange-500") : ""
      } ${className}`}
    />
  );
}
