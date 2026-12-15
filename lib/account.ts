// Supabase 인증은 이메일 기반이라, 매장코드를 내부용 가상 이메일로 변환한다.
// (실제로 메일이 발송되지 않음. 점주는 매장코드만 입력)
const LOGIN_EMAIL_DOMAIN = "stores.example.com";

export function normalizeStoreCode(code: string): string {
  return code.trim().toLowerCase();
}

export function isValidStoreCode(code: string): boolean {
  return /^[a-z0-9_-]{2,30}$/.test(code);
}

export function codeToEmail(code: string): string {
  return `${normalizeStoreCode(code)}@${LOGIN_EMAIL_DOMAIN}`;
}

// 헷갈리는 문자(0/O, 1/l/I)를 뺀 임시 비밀번호
export function generatePassword(length = 8): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

// Supabase 는 비밀번호를 최소 6자로 강제한다. 사업자번호 뒷 5자리 같은 짧은 비밀번호를 쓰기 위해
// 저장/비교할 때만 접두어를 붙인다. (점주는 접두어 없이 입력. scripts/*.mjs 의 값과 같아야 함)
const AUTH_PASSWORD_PREFIX = "dv-";

export function toAuthPassword(password: string): string {
  return `${AUTH_PASSWORD_PREFIX}${password}`;
}

export const MIN_PASSWORD_LENGTH = 5;
