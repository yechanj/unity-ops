import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Profile = {
  id: string;
  store_code: string;
  store_name: string;
  role: "admin" | "store";
  active: boolean;
  password_changed: boolean;
};

// 요청 1회 안에서는 한 번만 조회
export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  return (data as Profile | null) ?? null;
});

export async function requireRole(role: Profile["role"]): Promise<Profile> {
  const profile = await getProfile();
  if (!profile || !profile.active) redirect("/login");
  if (profile.role !== role) redirect(profile.role === "admin" ? "/admin" : "/store");
  return profile;
}
