import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { StoreHeader } from "@/components/StoreHeader";
import { getProfile } from "@/lib/auth";
import { isUnread, loadThreads } from "@/lib/comments";
import { PasswordForm } from "./PasswordForm";

export default async function AccountPage() {
  const profile = await getProfile();
  if (!profile || !profile.active) redirect("/login");
  const header =
    profile.role === "admin" ? (
      <AppHeader
        title={profile.store_name}
        subtitle={profile.store_code}
        links={[
          { href: "/admin", label: "상품 관리" },
          { href: "/admin/stores", label: "매장 계정" },
        ]}
      />
    ) : (
      <StoreHeader
        storeName={profile.store_name}
        storeCode={profile.store_code}
        unread={(await loadThreads()).filter((t) => isUnread(t, "store")).length}
      />
    );
  return (
    <>
      {header}
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <h1 className="mb-4 text-lg font-bold">비밀번호 변경</h1>
        <PasswordForm />
      </main>
    </>
  );
}
