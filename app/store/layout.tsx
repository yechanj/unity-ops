import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { requireRole } from "@/lib/auth";

export default async function StoreLayout({ children }: LayoutProps<"/store">) {
  const profile = await requireRole("store");
  return (
    <>
      <AppHeader
        title={profile.store_name}
        subtitle={`매장코드 ${profile.store_code}`}
        links={[
          { href: "/store", label: "인증하기" },
          { href: "/store/history", label: "내역" },
          { href: "/account", label: "비밀번호" },
        ]}
      />
      {profile.password_changed === false && (
        <div className="border-b border-amber-200 bg-amber-50">
          <p className="mx-auto max-w-xl px-4 py-2 text-sm text-amber-900">
            초기 비밀번호(사업자번호 뒷자리)를 사용 중입니다. 다른 사람이 로그인할 수 있으니 비밀번호를
            바꿔 주세요.{" "}
            <Link href="/account" className="font-semibold underline">
              비밀번호 변경
            </Link>
          </p>
        </div>
      )}
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">{children}</main>
    </>
  );
}
