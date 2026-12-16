import { redirect } from "next/navigation";
import { AdminHeader } from "@/components/AdminHeader";
import { StoreHeader } from "@/components/StoreHeader";
import { getProfile } from "@/lib/auth";
import { isUnread, loadThreads } from "@/lib/comments";
import { PasswordForm } from "./PasswordForm";

export default async function AccountPage() {
  const profile = await getProfile();
  if (!profile || !profile.active) redirect("/login");
  const header =
    profile.role === "admin" ? (
      <AdminHeader
        name={profile.store_name}
        unread={(await loadThreads()).filter((t) => isUnread(t, "admin")).length}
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
