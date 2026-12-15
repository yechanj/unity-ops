import "server-only";
import { createClient } from "@supabase/supabase-js";

// 비밀 키 사용: RLS 를 우회하므로 관리자 확인 후에만 호출할 것
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
