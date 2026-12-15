import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { getProfile } from "@/lib/auth";
import { PasswordForm } from "./PasswordForm";

export default async function AccountPage() {
  const profile = await getProfile();
  if (!profile || !profile.active) redirect("/login");
  const links =
    profile.role === "admin"
      ? [
          { href: "/admin", label: "상품 관리" },
          { href: "/admin/stores", label: "매장 계정" },
        ]
      : [
          { href: "/store", label: "인증하기" },
          { href: "/store/history", label: "내역" },
        ];
  return (
    <>
      <AppHeader title={profile.store_name} subtitle={profile.store_code} links={links} />
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <h1 className="mb-4 text-lg font-bold">비밀번호 변경</h1>
        <PasswordForm />
      </main>
    </>
  );
}
