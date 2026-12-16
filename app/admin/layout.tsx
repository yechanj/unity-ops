import { AdminHeader } from "@/components/AdminHeader";
import { OwnerModeShortcut } from "@/components/OwnerMode";
import { requireRole } from "@/lib/auth";
import { isUnread, loadThreads } from "@/lib/comments";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const profile = await requireRole("admin");
  const unread = (await loadThreads()).filter((t) => isUnread(t, "admin")).length;
  return (
    <>
      <AdminHeader name={profile.store_name} unread={unread} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">{children}</main>
      <OwnerModeShortcut />
    </>
  );
}
