import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { Awning } from "./Awning";

type NavLink = { href: string; label: string; badge?: number };

export function AppHeader({
  title,
  subtitle,
  links,
}: {
  title: string;
  subtitle?: string;
  links: NavLink[];
}) {
  return (
    <header className="relative z-20 bg-[#fffdf6]/95 sm:sticky sm:top-0 shadow-[0_2px_10px_-4px_rgba(146,64,14,0.25)] backdrop-blur">
      <Awning stripe={22} height="h-2.5" />
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span aria-hidden className="text-2xl">🍉</span>
          <div className="min-w-0">
            <div className="truncate text-base font-extrabold text-amber-900">{title}</div>
            {subtitle && <div className="truncate text-xs text-amber-800/60">{subtitle}</div>}
          </div>
        </div>
        <nav className="flex items-center gap-1 text-sm">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-full px-3 py-1.5 font-medium text-amber-900/80 hover:bg-amber-100 hover:text-amber-950"
            >
              {l.label}
              {!!l.badge && (
                <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-xs font-bold leading-5 text-white tabular-nums">
                  {l.badge}
                </span>
              )}
            </Link>
          ))}
          <form action={signOut}>
            <button className="rounded-full px-3 py-1.5 text-amber-800/60 hover:bg-amber-100">
              로그아웃
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
