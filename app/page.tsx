import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";

export default async function Home() {
  const profile = await getProfile();
  if (!profile || !profile.active) redirect("/login");
  redirect(profile.role === "admin" ? "/admin" : "/store");
}
