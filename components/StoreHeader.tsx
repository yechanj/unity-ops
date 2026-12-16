"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "./AccountMenu";
import { Awning } from "./Awning";

const TABS = [
  { href: "/store", label: "인증하기", icon: "M4 7.5h2.2l1.3-2h5l1.3 2H16a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z M10 13.6a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z" },
  { href: "/store/history", label: "내역", icon: "M7 5.5h9M7 10h9M7 14.5h9M3.8 5.5h.01M3.8 10h.01M3.8 14.5h.01" },
] as const;

// 점주 화면 머리: 매장 이름 + 계정 메뉴, 아래에 인증하기/내역 탭
export function StoreHeader({
  storeName,
  storeCode,
  unread = 0,
}: {
  storeName: string;
  storeCode: string;
  unread?: number;
}) {
  const pathname = usePathname();

  return (
    <header className="relative z-20 bg-[#fffdf6]/95 shadow-[0_2px_10px_-4px_rgba(146,64,14,0.25)] backdrop-blur sm:sticky sm:top-0">
      <Awning stripe={22} height="h-2.5" />
      <div className="mx-auto max-w-xl px-4 pb-2.5 pt-2">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xl ring-2 ring-white"
          >
            🍉
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[17px] font-extrabold leading-tight text-amber-950">{storeName}</div>
            <div className="text-xs font-medium tabular-nums text-amber-800/60">매장코드 {storeCode}</div>
          </div>
          <AccountMenu key={pathname} />
        </div>

        <nav className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl bg-amber-100/70 p-1">
          {TABS.map((t) => {
            const active = pathname === t.href;
            const badge = t.href === "/store" ? unread : 0;
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm transition ${
                  active
                    ? "bg-white font-bold text-amber-950 shadow-[0_1px_3px_rgba(146,64,14,0.2)]"
                    : "font-medium text-amber-900/60 hover:text-amber-950"
                }`}
              >
                <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d={t.icon} />
                </svg>
                {t.label}
                {badge > 0 && (
                  <span className="min-w-5 rounded-full bg-rose-500 px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums text-white">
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
