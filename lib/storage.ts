// 사진 저장 로직은 이 파일에만 둔다. (나중에 Cloudflare R2 등으로 바꿀 때 교체 지점)
import type { SupabaseClient } from "@supabase/supabase-js";

export const PHOTO_BUCKET = "photos";
export const MAX_PHOTOS = 10;
export const SIGNED_URL_TTL = 60 * 60; // 1시간

export function buildPhotoPath(date: string, storeCode: string): string {
  return `${date}/${storeCode}/${randomId()}.jpg`;
}

export async function uploadPhoto(supabase: SupabaseClient, path: string, file: Blob) {
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, file, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(`사진 업로드 실패: ${error.message}`);
}

export async function removePhotos(supabase: SupabaseClient, paths: string[]) {
  if (paths.length === 0) return;
  // 100개씩 나눠 삭제
  for (let i = 0; i < paths.length; i += 100) {
    await supabase.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 100));
  }
}

export async function getSignedUrls(
  supabase: SupabaseClient,
  paths: string[],
): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL);
  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) map[row.path] = row.signedUrl;
  }
  return map;
}

// crypto.randomUUID 는 https/localhost 에서만 동작하므로 직접 생성
function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
