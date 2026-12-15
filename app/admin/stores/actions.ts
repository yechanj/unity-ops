"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  codeToEmail,
  generatePassword,
  isValidStoreCode,
  MIN_PASSWORD_LENGTH,
  normalizeStoreCode,
  toAuthPassword,
} from "@/lib/account";

export type Credential = { code: string; name: string; password: string };
export type StoreActionResult = {
  error?: string;
  message?: string;
  credentials?: Credential[];
  failures?: string[];
};

async function requireAdmin() {
  const profile = await getProfile();
  if (!profile || profile.role !== "admin" || !profile.active) {
    throw new Error("관리자만 사용할 수 있습니다.");
  }
  return profile;
}

// 한 줄에 "거래처코드,상호[,비밀번호]" (쉼표 또는 탭 구분 — 엑셀에서 복사해 붙여넣기 가능)
export async function createStores(text: string): Promise<StoreActionResult> {
  await requireAdmin();
  const admin = createAdminClient();
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "등록할 매장을 입력해 주세요." };
  if (lines.length > 300) return { error: "한 번에 300개까지 등록할 수 있습니다." };

  const credentials: Credential[] = [];
  const failures: string[] = [];

  for (const line of lines) {
    const [rawCode = "", rawName = "", rawPassword = ""] = line.split(/[,\t]/).map((s) => s.trim());
    const code = normalizeStoreCode(rawCode);
    const name = rawName || code;
    if (!isValidStoreCode(code)) {
      failures.push(`${line} → 코드는 영문/숫자 2~30자`);
      continue;
    }
    const password = rawPassword || generatePassword();
    if (password.length < MIN_PASSWORD_LENGTH) {
      failures.push(`${code} → 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상`);
      continue;
    }
    const { data, error } = await admin.auth.admin.createUser({
      email: codeToEmail(code),
      password: toAuthPassword(password),
      email_confirm: true,
    });
    if (error || !data.user) {
      failures.push(
        `${code} → ${error?.message.includes("already") ? "이미 있는 코드" : (error?.message ?? "생성 실패")}`,
      );
      continue;
    }
    const { error: profileError } = await admin
      .from("profiles")
      .insert({ id: data.user.id, store_code: code, store_name: name, role: "store" });
    if (profileError) {
      await admin.auth.admin.deleteUser(data.user.id);
      failures.push(`${code} → ${profileError.message}`);
      continue;
    }
    credentials.push({ code, name, password });
  }

  revalidatePath("/admin", "layout");
  return {
    credentials,
    failures,
    message: `${credentials.length}개 등록${failures.length ? `, ${failures.length}개 실패` : ""}`,
  };
}

export async function resetPassword(storeId: string): Promise<StoreActionResult> {
  await requireAdmin();
  const admin = createAdminClient();
  const { data: store } = await admin
    .from("profiles")
    .select("store_code, store_name")
    .eq("id", storeId)
    .single();
  if (!store) return { error: "매장을 찾을 수 없습니다." };
  const password = generatePassword();
  const { error } = await admin.auth.admin.updateUserById(storeId, {
    password: toAuthPassword(password),
  });
  if (error) return { error: error.message };
  await admin.from("profiles").update({ password_changed: false }).eq("id", storeId);
  return { credentials: [{ code: store.store_code, name: store.store_name, password }] };
}

export async function setStoreActive(storeId: string, active: boolean): Promise<StoreActionResult> {
  const me = await requireAdmin();
  if (me.id === storeId) return { error: "본인 계정은 중지할 수 없습니다." };
  const admin = createAdminClient();
  // 중지 시 로그인 자체를 차단 (ban), 재사용 시 해제
  const { error: banError } = await admin.auth.admin.updateUserById(storeId, {
    ban_duration: active ? "none" : "876000h",
  });
  if (banError) return { error: banError.message };
  const { error } = await admin.from("profiles").update({ active }).eq("id", storeId);
  if (error) return { error: error.message };
  revalidatePath("/admin", "layout");
  return {};
}

export async function renameStore(storeId: string, name: string): Promise<StoreActionResult> {
  await requireAdmin();
  const trimmed = name.trim();
  if (!trimmed) return { error: "상호를 입력해 주세요." };
  const admin = createAdminClient();
  const { error } = await admin.from("profiles").update({ store_name: trimmed }).eq("id", storeId);
  if (error) return { error: error.message };
  revalidatePath("/admin", "layout");
  return {};
}
