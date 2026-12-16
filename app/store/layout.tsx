import { StoreHeader } from "@/components/StoreHeader";
import { requireRole } from "@/lib/auth";
import { isUnread, loadThreads } from "@/lib/comments";

export default async function StoreLayout({ children }: LayoutProps<"/store">) {
  const profile = await requireRole("store");
  const unread = (await loadThreads()).filter((t) => isUnread(t, "store")).length;
  return (
    <>
      <StoreHeader storeName={profile.store_name} storeCode={profile.store_code} unread={unread} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">{children}</main>
    </>
  );
}
