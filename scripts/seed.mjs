// 테스트 계정과 오늘 날짜 샘플 상품을 만든다. 여러 번 실행해도 안전.
// 실행: npm run seed
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error(".env.local 에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY 를 설정하세요.");
  process.exit(1);
}
const supabase = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const EMAIL_DOMAIN = "stores.example.com"; // lib/account.ts 와 같아야 함
const PASSWORD_PREFIX = "dv-"; // lib/account.ts 의 AUTH_PASSWORD_PREFIX 와 같아야 함
const ACCOUNTS = [
  // 관리자 비밀번호는 저장소에 남기지 않음: 새 DB 에 처음 만들 때만 SEED_ADMIN_PASSWORD 로 지정
  { code: "admin", name: "관리자", role: "admin", password: process.env.SEED_ADMIN_PASSWORD },
  { code: "test01", name: "테스트매장1", role: "store", password: "test1234" },
  { code: "test02", name: "테스트매장2", role: "store", password: "test1234" },
  { code: "test03", name: "테스트매장3", role: "store", password: "test1234" },
];
const SAMPLE_ITEMS = ["딸기", "바나나15입", "귤1kg"];

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

let adminId = null;
for (const acc of ACCOUNTS) {
  const { data: existing } = await supabase
    .from("profiles")
    .select("id")
    .eq("store_code", acc.code)
    .maybeSingle();
  if (existing) {
    console.log(`- ${acc.code}: 이미 있음`);
    if (acc.role === "admin") adminId = existing.id;
    continue;
  }
  if (!acc.password) {
    console.error(`! ${acc.code}: 비밀번호가 없습니다 (관리자는 SEED_ADMIN_PASSWORD 환경변수 필요)`);
    continue;
  }
  const { data, error } = await supabase.auth.admin.createUser({
    email: `${acc.code}@${EMAIL_DOMAIN}`,
    password: PASSWORD_PREFIX + acc.password,
    email_confirm: true,
  });
  if (error) {
    console.error(`! ${acc.code}: ${error.message}`);
    continue;
  }
  const { error: pErr } = await supabase.from("profiles").insert({
    id: data.user.id,
    store_code: acc.code,
    store_name: acc.name,
    role: acc.role,
  });
  if (pErr) {
    console.error(`! ${acc.code} profile: ${pErr.message}`);
    await supabase.auth.admin.deleteUser(data.user.id);
    continue;
  }
  if (acc.role === "admin") adminId = data.user.id;
  console.log(`+ ${acc.code} / ${acc.password}`);
}

const { error: itemErr } = await supabase.from("event_items").upsert(
  SAMPLE_ITEMS.map((name, i) => ({ event_date: today, name, sort_order: i, created_by: adminId })),
  { onConflict: "event_date,name", ignoreDuplicates: true },
);
console.log(itemErr ? `! 상품: ${itemErr.message}` : `+ ${today} 상품: ${SAMPLE_ITEMS.join(", ")}`);
