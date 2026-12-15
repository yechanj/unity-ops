// 거래처등록.xlsx 로 매장 계정을 한꺼번에 만든다.
//   ID = 코드(거래처코드, 발주고 아이디), 비밀번호 = 사업자번호 뒷 5자리, 지점명 = 상호
//
// 미리보기:  npm run import-stores -- sample-data/거래처등록.xlsx
// 실제 생성:  npm run import-stores -- sample-data/거래처등록.xlsx --apply
//
// 이미 있는 코드는 건너뛰므로 여러 번 실행해도 안전하다. (새 매장만 추가됨)
import ExcelJS from "exceljs";
import { createClient } from "@supabase/supabase-js";

// lib/account.ts 와 같아야 함
const EMAIL_DOMAIN = "stores.example.com";
const PASSWORD_PREFIX = "dv-";
const normCode = (code) => code.trim().toLowerCase();
const normName = (name) => name.replace(/\s+/g, "").toLowerCase();

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("사용법: npm run import-stores -- <거래처등록.xlsx> [--apply]");
  process.exit(1);
}

// ---------- 엑셀 읽기 ----------
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(file);
const ws = wb.worksheets[0];
const text = (cell) => {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("").trim();
  if (typeof v === "object" && "result" in v) return String(v.result ?? "").trim();
  return String(v).trim();
};

const header = [];
ws.getRow(1).eachCell({ includeEmpty: true }, (cell, c) => (header[c] = text(cell).replace(/\s+/g, "")));
const col = { code: header.indexOf("코드"), name: header.indexOf("상호"), biz: header.indexOf("사업자번호") };
if (Object.values(col).some((c) => c < 0)) {
  console.error("1행에서 '코드', '상호', '사업자번호' 열을 찾지 못했습니다.");
  process.exit(1);
}

const stores = [];
const invalid = [];
for (let r = 2; r <= ws.rowCount; r++) {
  const row = ws.getRow(r);
  const code = normCode(text(row.getCell(col.code)));
  const name = text(row.getCell(col.name));
  const bizDigits = text(row.getCell(col.biz)).replace(/\D/g, "");
  if (!code && !name) continue;
  if (!/^[a-z0-9_-]{2,30}$/.test(code)) invalid.push(`${r}행 ${code || "(코드 없음)"} ${name}: 코드 형식 오류`);
  else if (!name) invalid.push(`${r}행 ${code}: 상호 없음`);
  else if (bizDigits.length < 5) invalid.push(`${r}행 ${code} ${name}: 사업자번호 없음/짧음`);
  else stores.push({ code, name, password: bizDigits.slice(-5) });
}

// ---------- 기존 계정과 비교 ----------
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error(".env.local 에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY 를 설정하세요.");
  process.exit(1);
}
const supabase = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
const { data: existing, error: listError } = await supabase
  .from("profiles")
  .select("id, store_code, store_name, role, active");
if (listError) {
  console.error("기존 계정 조회 실패:", listError.message);
  process.exit(1);
}
const existingCodes = new Set(existing.map((p) => p.store_code));
const toCreate = stores.filter((s) => !existingCodes.has(s.code));
const skipped = stores.length - toCreate.length;

// 다른 코드인데 상호가 같은 기존 계정 (예: 테스트 계정) → 원장 매칭이 엉뚱한 계정으로 갈 수 있음
const importCodes = new Set(stores.map((s) => s.code));
const importNames = new Map(stores.map((s) => [normName(s.name), s]));
const nameConflicts = existing.filter(
  (p) => p.role === "store" && p.active && !importCodes.has(p.store_code) && importNames.has(normName(p.store_name)),
);

console.log(`엑셀: ${stores.length}개 매장 (오류 ${invalid.length}개)`);
console.log(`이미 있는 코드: ${skipped}개 → 건너뜀`);
console.log(`새로 만들 계정: ${toCreate.length}개`);
for (const s of toCreate.slice(0, 5)) console.log(`  예) ${s.code}  ${s.name}  (비밀번호 ${s.password.length}자리)`);
if (invalid.length) console.log("\n[오류 행]\n  " + invalid.join("\n  "));
if (nameConflicts.length) {
  console.log("\n[주의] 같은 상호를 쓰는 다른 계정이 있습니다. 원장 대조가 이 계정으로 연결될 수 있으니");
  console.log("       관리자 화면 > 매장 계정에서 사용 중지하거나 상호를 바꾸세요:");
  for (const p of nameConflicts) console.log(`  ${p.store_code}  ${p.store_name}`);
}

if (!apply) {
  console.log("\n미리보기만 했습니다. 실제로 만들려면 끝에 --apply 를 붙여 다시 실행하세요.");
  process.exit(0);
}

// ---------- 생성 ----------
let created = 0;
const failures = [];
for (const [i, s] of toCreate.entries()) {
  const { data, error } = await supabase.auth.admin.createUser({
    email: `${s.code}@${EMAIL_DOMAIN}`,
    password: PASSWORD_PREFIX + s.password,
    email_confirm: true,
  });
  if (error || !data.user) {
    failures.push(`${s.code} ${s.name}: ${error?.message ?? "생성 실패"}`);
    continue;
  }
  const { error: profileError } = await supabase
    .from("profiles")
    .insert({ id: data.user.id, store_code: s.code, store_name: s.name, role: "store" });
  if (profileError) {
    await supabase.auth.admin.deleteUser(data.user.id);
    failures.push(`${s.code} ${s.name}: ${profileError.message}`);
    continue;
  }
  created++;
  if ((i + 1) % 20 === 0) console.log(`  ... ${i + 1}/${toCreate.length}`);
}

console.log(`\n완료: 생성 ${created}개, 실패 ${failures.length}개, 건너뜀 ${skipped}개`);
if (failures.length) console.log("[실패]\n  " + failures.join("\n  "));
