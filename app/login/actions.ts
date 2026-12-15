"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { codeToEmail, toAuthPassword } from "@/lib/account";

export type LoginState = { error?: string };

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const code = String(formData.get("code") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!code || !password) return { error: "매장코드와 비밀번호를 입력해 주세요." };

  const supabase = await createClient();
  const email = codeToEmail(code);
  let { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: toAuthPassword(password),
  });
  // 접두어 규칙 도입 전에 만든 계정 (원래 값 그대로 저장됨)
  if (error && password.length >= 6) {
    ({ data, error } = await supabase.auth.signInWithPassword({ email, password }));
  }
  if (error || !data.user) {
    return { error: "매장코드 또는 비밀번호가 올바르지 않거나, 사용이 중지된 계정입니다." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, active")
    .eq("id", data.user.id)
    .single();
  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    return { error: "사용할 수 없는 계정입니다. 관리자에게 문의해 주세요." };
  }

  redirect(profile.role === "admin" ? "/admin" : "/store");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
