import { AppHeader } from "@/components/AppHeader";
import { OwnerModeShortcut } from "@/components/OwnerMode";
import { requireRole } from "@/lib/auth";
import { isUnread, loadThreads } from "@/lib/comments";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const profile = await requireRole("admin");
  const unread = (await loadThreads()).filter((t) => isUnread(t, "admin")).length;
  return (
    <>
      <AppHeader
        title="할인차감 인증 · 관리자"
        subtitle={profile.store_name}
        links={[
          { href: "/admin", label: "미확인 현황" },
          { href: "/admin/day", label: "상품 관리" },
          { href: "/admin/comments", label: "코멘트", badge: unread },
          { href: "/admin/stores", label: "매장 계정" },
          { href: "/account", label: "비밀번호" },
        ]}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">{children}</main>
      <OwnerModeShortcut />
    </>
  );
}
