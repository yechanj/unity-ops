const GREEN = "#2f9e44";
const CREAM = "#fffdf6";

/**
 * 과일가게 차양(초록·크림 줄무늬 + 물결 끝단).
 * stripe: 줄 하나의 너비(px), height: 줄무늬 부분 높이 클래스
 */
export function Awning({ stripe = 40, height = "h-14 sm:h-16" }: { stripe?: number; height?: string }) {
  const r = stripe / 2;
  return (
    <div aria-hidden className="relative z-10 w-full drop-shadow-md">
      <div
        className={height}
        style={{
          background: `repeating-linear-gradient(90deg, ${GREEN} 0 ${stripe}px, ${CREAM} ${stripe}px ${stripe * 2}px)`,
        }}
      />
      <div
        style={{
          height: r,
          background: `radial-gradient(circle at ${r}px 0, ${GREEN} ${r - 0.5}px, transparent ${r}px) 0 0 / ${stripe * 2}px ${r}px repeat-x,
             radial-gradient(circle at ${stripe + r}px 0, ${CREAM} ${r - 0.5}px, transparent ${r}px) 0 0 / ${stripe * 2}px ${r}px repeat-x`,
        }}
      />
    </div>
  );
}
