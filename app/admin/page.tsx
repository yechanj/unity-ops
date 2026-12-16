import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { daysBetween, formatDateKo, timeAgoKo, todayKST } from "@/lib/date";
import { loadDayGroups, type DayGroup, type TaskKind } from "@/lib/pending";
import { StorageCleanup } from "./ItemTools";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_MS = 86_400_000;

type View = "all" | TaskKind;
type Sort = "date" | "recent";
type DayRow = { date: string; pending?: DayGroup; ready?: DayGroup };

// 종류별 색과 문구
const KIND = {
  pending: {
    label: "미확인",
    desc: "사진을 보고 인증을 처리할 건",
    dot: "bg-orange-500",
    text: "text-orange-600",
    badge: "bg-orange-500",
    chip: "bg-orange-50/70 ring-orange-200 hover:bg-orange-50 hover:ring-orange-400",
  },
  ready: {
    label: "반품 대기",
    desc: "인증완료 후 아직 반품하지 않은 건",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
    badge: "bg-emerald-600",
    chip: "bg-emerald-50/70 ring-emerald-200 hover:bg-emerald-50 hover:ring-emerald-400",
  },
} as const;

async function loadDashboard() {
  const supabase = await createClient();
  const today = todayKST();
  const [pending, ready, todayItems, todaySubs, stores, usage] = await Promise.all([
    loadDayGroups(supabase, "pending"),
    loadDayGroups(supabase, "ready"),
    supabase.from("event_items").select("id", { count: "exact", head: true }).eq("event_date", today),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("event_date", today),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "store")
      .eq("active", true),
    supabase.rpc("photo_storage_usage"),
  ]);
  return {
    today,
    now: Date.now(),
    pending,
    ready,
    todayItemCount: todayItems.count ?? 0,
    todaySubCount: todaySubs.count ?? 0,
    storeCount: stores.count ?? 0,
    usageBytes: Number(usage.data ?? 0),
  };
}

function href(view: View, sort: Sort) {
  const p = new URLSearchParams();
  if (view !== "all") p.set("view", view);
  if (sort !== "date") p.set("sort", sort);
  const s = p.toString();
  return s ? `/admin?${s}` : "/admin";
}

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const { view: viewParam, sort: sortParam } = await searchParams;
  const view: View = viewParam === "pending" || viewParam === "ready" ? viewParam : "all";
  const sort: Sort = sortParam === "recent" ? "recent" : "date";
  const d = await loadDashboard();

  // 날짜별로 합치기
  const byDate = new Map<string, DayRow>();
  for (const kind of ["pending", "ready"] as const) {
    if (view !== "all" && view !== kind) continue;
    for (const g of d[kind]) {
      const row = byDate.get(g.date) ?? { date: g.date };
      row[kind] = g;
      byDate.set(g.date, row);
    }
  }
  const latest = (r: DayRow) =>
    [r.pending?.latestAt, r.ready?.latestAt].filter(Boolean).sort().at(-1) ?? "";
  const rows = [...byDate.values()].sort((a, b) =>
    sort === "recent" ? latest(b).localeCompare(latest(a)) : b.date.localeCompare(a.date),
  );

  const sum = (groups: DayGroup[]) => groups.reduce((s, g) => s + g.count, 0);
  const itemCount = (groups: DayGroup[]) => groups.reduce((s, g) => s + g.items.length, 0);

  return (
    <div className="space-y-6">
      {/* 제목 */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-amber-950">처리 현황</h1>
          <p className="mt-0.5 text-sm text-amber-900/60">
            날짜별 · 상품별로 남은 미확인과 반품 대기를 한눈에 봅니다.
          </p>
        </div>
        <Link href={`/admin/day?date=${d.today}`} className="btn-secondary">
          상품 관리
        </Link>
      </div>

      {/* 요약 (누르면 그 종류만 보기) */}
      <section className="grid gap-3 sm:grid-cols-2">
        {(["pending", "ready"] as const).map((kind) => (
          <SummaryTile
            key={kind}
            kind={kind}
            count={sum(d[kind])}
            days={d[kind].length}
            items={itemCount(d[kind])}
            active={view === kind}
            href={href(view === kind ? "all" : kind, sort)}
          />
        ))}
      </section>

      {/* 오늘 */}
      <section className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/70 px-4 py-2.5 text-sm ring-1 ring-amber-100">
        <span className="rounded-full bg-amber-900 px-2 py-0.5 text-[11px] font-bold text-white">오늘</span>
        <span className="font-semibold text-amber-950">{formatDateKo(d.today)}</span>
        <span className="text-slate-600">
          행사 상품 <b className="text-slate-900">{d.todayItemCount}</b>개 · 제출 매장{" "}
          <b className="text-slate-900">{d.todaySubCount}</b> / {d.storeCount}
        </span>
        <Link
          href={`/admin/day?date=${d.today}`}
          className="ml-auto font-semibold text-orange-600 hover:text-orange-700"
        >
          {d.todayItemCount === 0 ? "오늘 상품 등록 →" : "오늘 상품 보기 →"}
        </Link>
      </section>

      {/* 날짜별 */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-amber-950">
            날짜별
            {view !== "all" && (
              <Link
                href={href("all", sort)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white ${KIND[view].badge}`}
              >
                {KIND[view].label}만 보는 중 <span aria-hidden>✕</span>
              </Link>
            )}
          </h2>
          {rows.length > 1 && (
            <div className="flex rounded-full bg-white p-0.5 text-sm ring-1 ring-amber-200">
              <Segment active={sort === "date"} href={href(view, "date")} label="행사일순" />
              <Segment active={sort === "recent"} href={href(view, "recent")} label="최근 변동순" />
            </div>
          )}
        </div>

        {rows.length === 0 ? (
          <div className="card flex flex-col items-center gap-2 py-14 text-center">
            <span className="text-5xl">🎉</span>
            <p className="text-lg font-bold text-amber-950">
              {view === "all" ? "처리할 건이 없어요" : `${KIND[view].label} 건이 없어요`}
            </p>
            <p className="text-sm text-slate-500">새 인증이 올라오거나 인증완료한 건이 생기면 여기에 나타납니다.</p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {rows.map((row, i) => {
              const month = row.date.slice(0, 7);
              const showMonth = sort === "date" && (i === 0 || rows[i - 1].date.slice(0, 7) !== month);
              return (
                <li key={row.date} className="space-y-2.5">
                  {showMonth && (
                    <div className="flex items-center gap-2 pt-1 text-xs font-bold text-amber-900/50">
                      {Number(month.slice(0, 4))}년 {Number(month.slice(5))}월
                      <span className="h-px flex-1 bg-amber-200/70" />
                    </div>
                  )}
                  <DayCard row={row} today={d.today} now={d.now} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <StorageCleanup usageBytes={d.usageBytes} today={d.today} />
    </div>
  );
}

function SummaryTile({
  kind,
  count,
  days,
  items,
  active,
  href,
}: {
  kind: TaskKind;
  count: number;
  days: number;
  items: number;
  active: boolean;
  href: string;
}) {
  const k = KIND[kind];
  const surface =
    kind === "pending"
      ? "from-orange-400 to-orange-500 shadow-[0_12px_28px_-14px_rgba(234,88,12,0.9)]"
      : "from-emerald-500 to-emerald-600 shadow-[0_12px_28px_-14px_rgba(5,150,105,0.9)]";
  return (
    <Link
      href={href}
      aria-pressed={active}
      className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white transition hover:-translate-y-0.5 ${surface} ${
        active ? "ring-4 ring-amber-950/80 ring-offset-2 ring-offset-[#fff6e5]" : ""
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-white/90">{k.label}</span>
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">
          {active ? "보는 중 ✕" : "이것만 보기"}
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="text-4xl font-extrabold tabular-nums">{count.toLocaleString("ko-KR")}</span>
        <span className="text-lg font-bold">건</span>
      </div>
      <div className="mt-1 text-xs text-white/85">
        {count > 0 ? `${days}일 · 상품 ${items}개 — ${k.desc}` : k.desc}
      </div>
      {/* 장식 원 */}
      <span aria-hidden className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
      <span aria-hidden className="absolute -bottom-10 right-10 h-20 w-20 rounded-full bg-white/10" />
    </Link>
  );
}

function Segment({ active, href, label }: { active: boolean; href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-full px-3 py-1 font-semibold transition ${
        active ? "bg-amber-900 text-white" : "text-amber-900/70 hover:bg-amber-50"
      }`}
    >
      {label}
    </Link>
  );
}

function ageLabel(date: string, today: string) {
  const n = daysBetween(date, today);
  if (n === 0) return "오늘";
  if (n === 1) return "어제";
  if (n > 1) return `${n}일 전`;
  return `${-n}일 후`;
}

function DayCard({ row, today, now }: { row: DayRow; today: string; now: number }) {
  const weekday = new Date(`${row.date}T00:00:00Z`).getUTCDay();
  const weekdayTone = weekday === 0 ? "text-rose-500" : weekday === 6 ? "text-sky-600" : "text-slate-500";
  const fresh = !!row.pending && now - new Date(row.pending.latestAt).getTime() < DAY_MS;

  return (
    <div className="flex items-stretch gap-4 rounded-2xl bg-white p-3 shadow-[0_6px_20px_-12px_rgba(146,64,14,0.35)] ring-1 ring-amber-100 sm:p-4">
      {/* 달력 한 장 */}
      <div className="flex w-16 shrink-0 flex-col self-start overflow-hidden rounded-xl text-center ring-1 ring-amber-200 sm:w-[4.5rem]">
        <div className="bg-gradient-to-b from-amber-800 to-amber-900 py-0.5 text-[11px] font-bold text-white">
          {Number(row.date.slice(5, 7))}월
        </div>
        <div className="flex flex-col justify-center bg-[#fffdf6] py-1.5">
          <span className="text-2xl font-extrabold leading-none text-amber-950 tabular-nums">
            {Number(row.date.slice(8))}
          </span>
          <span className={`mt-0.5 text-xs font-bold ${weekdayTone}`}>{WEEKDAYS[weekday]}</span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href={`/admin/day?date=${row.date}`}
            className="font-bold text-amber-950 hover:text-orange-600"
          >
            {formatDateKo(row.date)}
          </Link>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {ageLabel(row.date, today)}
          </span>
          {row.pending && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              {fresh && (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-orange-500" />
                </span>
              )}
              최근 제출 {timeAgoKo(row.pending.latestAt, now)}
            </span>
          )}
        </div>

        {row.pending && (
          <Lane
            kind="pending"
            group={row.pending}
            chipHref={(id) => `/admin/items/${id}?filter=pending`}
            action={{ href: `/admin/review?date=${row.date}`, label: "처리하기" }}
          />
        )}
        {row.ready && (
          <Lane kind="ready" group={row.ready} chipHref={(id) => `/admin/items/${id}?filter=ready`} />
        )}
      </div>
    </div>
  );
}

function Lane({
  kind,
  group,
  chipHref,
  action,
}: {
  kind: TaskKind;
  group: DayGroup;
  chipHref: (itemId: number) => string;
  action?: { href: string; label: string };
}) {
  const k = KIND[kind];
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-[#fffdf6] p-2 ring-1 ring-amber-100/80 sm:flex-row sm:items-center">
      {/* 종류 + 건수 */}
      <div className="flex shrink-0 items-center gap-2 sm:w-32">
        <span className={`h-2 w-2 rounded-full ${k.dot}`} />
        <span className="text-sm font-semibold text-amber-950">{k.label}</span>
        <span className={`text-lg font-extrabold tabular-nums ${k.text}`}>{group.count}</span>
      </div>

      {/* 상품별 */}
      <div className="flex flex-1 flex-wrap gap-1.5">
        {group.items.map((item) => (
          <Link
            key={item.itemId}
            href={chipHref(item.itemId)}
            title={`${item.name} ${k.label} ${item.count}건`}
            className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pl-2.5 pr-0.5 text-sm font-medium text-amber-950 ring-1 transition ${k.chip}`}
          >
            {item.name}
            {kind === "ready" && !item.ledger && (
              <span className="text-[10px] font-semibold text-slate-400">원장 전</span>
            )}
            <span
              className={`min-w-6 rounded-full px-1.5 text-center text-xs font-bold leading-5 text-white tabular-nums ${k.badge}`}
            >
              {item.count}
            </span>
          </Link>
        ))}
      </div>

      {action && (
        <Link
          href={action.href}
          className="shrink-0 self-end rounded-xl bg-orange-500 px-3 py-1.5 text-sm font-bold text-white shadow-[0_2px_0_rgb(194,65,12)] transition hover:bg-orange-600 sm:self-auto"
        >
          {action.label} →
        </Link>
      )}
    </div>
  );
}
