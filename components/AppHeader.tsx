import Link from "next/link";
import { signOut } from "@/app/login/actions";

type NavLink = { href: string; label: string };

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
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <div className="mr-auto min-w-0">
          <div className="truncate text-base font-bold">{title}</div>
          {subtitle && <div className="truncate text-xs text-slate-500">{subtitle}</div>}
        </div>
        <nav className="flex items-center gap-1 text-sm">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              {l.label}
            </Link>
          ))}
          <form action={signOut}>
            <button className="rounded-md px-2 py-1.5 text-slate-500 hover:bg-slate-100">
              로그아웃
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
