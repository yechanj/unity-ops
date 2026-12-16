"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "./AccountMenu";
import { Awning } from "./Awning";

// match: 이 경로들로 시작하면 활성 (없으면 href 와 정확히 같을 때만)
const TABS = [
  {
    href: "/admin",
    label: "처리 현황",
    icon: "M3.5 4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1Z M10.5 4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1Z M3.5 11.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1Z M10.5 11.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1Z",
  },
  {
    href: "/admin/day",
    label: "상품 관리",
    match: ["/admin/day", "/admin/items"],
    icon: "M3.5 10.2V4.5a1 1 0 0 1 1-1h5.7l6.3 6.3a1 1 0 0 1 0 1.4l-5.3 5.3a1 1 0 0 1-1.4 0Z M7.2 7.2h.01",
  },
  {
    href: "/admin/comments",
    label: "코멘트",
    match: ["/admin/comments"],
    icon: "M4 5a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 16 5v7a1.5 1.5 0 0 1-1.5 1.5H9.2l-3.7 3v-3A1.5 1.5 0 0 1 4 12Z",
  },
  {
    href: "/admin/stores",
    label: "매장 계정",
    match: ["/admin/stores"],
    icon: "M3.5 8 4.8 3.5h10.4L16.5 8 M3.5 8h13 M4.5 8v8.5h11V8 M8.2 16.5v-4h3.6v4",
  },
];

// 관리자 화면 머리: 넓은 화면은 한 줄(이름 · 탭 · 계정), 휴대폰은 탭이 아래 줄
export function AdminHeader({ name, unread = 0 }: { name: string; unread?: number }) {
  const pathname = usePathname();

  return (
    <header className="relative z-20 bg-[#fffdf6]/95 shadow-[0_2px_10px_-4px_rgba(146,64,14,0.25)] backdrop-blur sm:sticky sm:top-0">
      <Awning stripe={22} height="h-2.5" />
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2.5 px-4 pb-2.5 pt-2">
        <Link href="/admin" className="flex min-w-0 flex-1 items-center gap-3 sm:flex-none">
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xl ring-2 ring-white"
          >
            🍉
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-extrabold leading-tight text-amber-950">행사 상품 인증</span>
            <span className="block truncate text-xs font-medium text-amber-800/60">관리자 · {name}</span>
          </span>
        </Link>

        <span className="sm:order-last">
          <AccountMenu key={pathname} />
        </span>

        <nav className="grid w-full grid-cols-4 gap-1 rounded-xl bg-amber-100/70 p-1 sm:ml-auto sm:flex sm:w-auto">
          {TABS.map((t) => {
            const active = t.match ? t.match.some((m) => pathname.startsWith(m)) : pathname === t.href;
            const badge = t.href === "/admin/comments" ? unread : 0;
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] transition sm:h-9 sm:flex-row sm:gap-1.5 sm:px-3.5 sm:py-0 sm:text-sm ${
                  active
                    ? "bg-white font-bold text-amber-950 shadow-[0_1px_3px_rgba(146,64,14,0.2)]"
                    : "font-medium text-amber-900/60 hover:text-amber-950"
                }`}
              >
                <svg aria-hidden viewBox="0 0 20 20" className="h-[18px] w-[18px] sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d={t.icon} />
                </svg>
                <span className="whitespace-nowrap">{t.label}</span>
                {badge > 0 && (
                  <span className="absolute right-1 top-0.5 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 tabular-nums text-white sm:static sm:min-w-5 sm:px-1.5 sm:text-[11px] sm:leading-5">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
