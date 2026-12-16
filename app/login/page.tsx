import { Awning } from "@/components/Awning";
import { LoginForm } from "./LoginForm";

const FRUITS: { emoji: string; className: string }[] = [
  { emoji: "🍎", className: "left-[6%] top-[22%] text-5xl -rotate-12" },
  { emoji: "🍊", className: "right-[8%] top-[18%] text-6xl rotate-12" },
  { emoji: "🍇", className: "left-[10%] bottom-[14%] text-6xl rotate-6" },
  { emoji: "🍋", className: "right-[12%] bottom-[20%] text-5xl -rotate-6" },
  { emoji: "🍓", className: "left-[22%] top-[48%] text-4xl rotate-12 hidden md:block" },
  { emoji: "🍑", className: "right-[24%] top-[52%] text-4xl -rotate-12 hidden md:block" },
  { emoji: "🍌", className: "right-[4%] top-[42%] text-5xl rotate-45 hidden sm:block" },
  { emoji: "🍐", className: "left-[3%] top-[62%] text-4xl -rotate-6 hidden sm:block" },
];

export default function LoginPage() {
  return (
    <main
      className="relative flex flex-1 flex-col overflow-hidden"
      style={{
        backgroundColor: "#fff6e5",
        backgroundImage: "radial-gradient(#f5dcb0 1.2px, transparent 1.2px)",
        backgroundSize: "22px 22px",
      }}
    >
      <Awning />

      {/* 흩어진 과일 장식 */}
      <div aria-hidden className="pointer-events-none absolute inset-0 select-none">
        {FRUITS.map((f) => (
          <span key={f.emoji} className={`absolute opacity-80 drop-shadow ${f.className}`}>
            {f.emoji}
          </span>
        ))}
      </div>

      <div className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          {/* 나무 간판 */}
          <div className="relative mx-auto mb-6 w-fit">
            <div aria-hidden className="absolute -top-6 left-6 h-6 w-0.5 bg-amber-900/60" />
            <div aria-hidden className="absolute -top-6 right-6 h-6 w-0.5 bg-amber-900/60" />
            <div className="rounded-2xl border-4 border-amber-800 bg-gradient-to-b from-amber-600 to-amber-700 px-7 py-3 text-center shadow-lg">
              <p className="text-xs font-semibold tracking-[0.3em] text-amber-100/90">
                FRESH · 오늘도 신선하게
              </p>
              <h1 className="mt-0.5 whitespace-nowrap text-2xl font-extrabold text-white [text-shadow:0_2px_0_rgb(120_53_15)]">
                🍉 행사 상품 인증<span className="hidden sm:inline"> 페이지</span>
              </h1>
            </div>
          </div>

          <p className="mb-5 text-center text-sm font-medium text-amber-900/70">
            매장코드(거래처코드)와 비밀번호로 로그인하세요
          </p>

          <LoginForm />

          <p className="mt-6 text-center text-xs text-amber-900/50">
            비밀번호를 잊으셨으면 관리자에게 초기화를 요청해 주세요.
          </p>
        </div>
      </div>
    </main>
  );
}
