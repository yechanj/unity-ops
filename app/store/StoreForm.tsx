"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PhotoViewer } from "@/components/PhotoViewer";
import { StatusBadge } from "@/components/StatusBadge";
import { compressPhoto } from "@/lib/compress";
import { formatDateTimeKo } from "@/lib/date";
import { createClient } from "@/lib/supabase/client";
import { buildPhotoPath, MAX_PHOTOS, removePhotos, uploadPhoto } from "@/lib/storage";
import type { Status } from "@/lib/status";

export type ExistingSubmission = {
  updatedAt: string;
  items: { event_item_id: number; sale_price: number; status: Status }[];
  photos: { id: number; url: string }[];
  /** 관리자 검토가 시작됨: 검토된 상품·기존 사진은 고정, 다른 상품은 추가 가능 */
  locked: boolean;
};

type NewPhoto = { key: string; file: File; preview: string };

// 저장 후 새로고침되면 폼이 다시 만들어지므로, 완료 메시지를 잠시 여기에 보관
let flashMessage: string | null = null;

const formatPrice = (digits: string) =>
  digits ? Number(digits).toLocaleString("ko-KR") : "";

export function StoreForm({
  date,
  storeCode,
  items,
  existing,
}: {
  date: string;
  storeCode: string;
  items: { id: number; name: string }[];
  existing: ExistingSubmission | null;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const locked = existing?.locked ?? false;

  const [checked, setChecked] = useState<Set<number>>(
    () => new Set(existing?.items.map((i) => i.event_item_id)),
  );
  const [prices, setPrices] = useState<Record<number, string>>(() =>
    Object.fromEntries(existing?.items.map((i) => [i.event_item_id, String(i.sale_price)]) ?? []),
  );
  const [keptPhotos, setKeptPhotos] = useState(existing?.photos ?? []);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [viewer, setViewer] = useState<string[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(() => flashMessage);
  useEffect(() => {
    flashMessage = null;
  }, []);

  const statusById = new Map(existing?.items.map((i) => [i.event_item_id, i.status]));
  // 관리자가 상태를 바꾼 상품만 잠금
  const isItemLocked = (id: number) => {
    const s = statusById.get(id);
    return s !== undefined && s !== "pending";
  };
  const canEdit = items.some((i) => !isItemLocked(i.id));
  const photoCount = keptPhotos.length + newPhotos.length;
  const busy = progress !== null;

  function toggleItem(id: number) {
    if (isItemLocked(id)) return;
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addFiles(files: FileList | null) {
    if (!files) return;
    const room = MAX_PHOTOS - photoCount;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/") || f.type === "");
    if (list.length > room) {
      setError(`사진은 최대 ${MAX_PHOTOS}장까지 올릴 수 있습니다. (${room}장 더 추가 가능)`);
    } else {
      setError(null);
    }
    const added = list.slice(0, Math.max(0, room)).map((file) => ({
      key: `${file.name}-${file.size}-${Math.random()}`,
      file,
      preview: URL.createObjectURL(file),
    }));
    setNewPhotos((prev) => [...prev, ...added]);
    if (fileInput.current) fileInput.current.value = "";
  }

  function removeNew(key: string) {
    setNewPhotos((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((p) => p.key !== key);
    });
  }

  async function submit() {
    setError(null);
    setSuccess(null);
    const selected = items.filter((i) => checked.has(i.id));
    if (selected.length === 0) return setError("판매한 상품을 1개 이상 체크해 주세요.");
    const missing = selected.filter((i) => !isItemLocked(i.id) && !prices[i.id]);
    if (missing.length > 0) {
      return setError(`판매가를 입력해 주세요: ${missing.map((i) => i.name).join(", ")}`);
    }
    if (photoCount === 0) return setError("인증 사진을 1장 이상 올려 주세요.");

    const supabase = createClient();
    const uploaded: string[] = [];
    try {
      for (let i = 0; i < newPhotos.length; i++) {
        setProgress(`사진 업로드 중 (${i + 1}/${newPhotos.length})`);
        let blob: Blob;
        try {
          blob = await compressPhoto(newPhotos[i].file);
        } catch {
          throw new Error(
            `${newPhotos[i].file.name} 사진을 읽을 수 없습니다. JPG/PNG 사진으로 다시 선택해 주세요.`,
          );
        }
        const path = buildPhotoPath(date, storeCode);
        await uploadPhoto(supabase, path, blob);
        uploaded.push(path);
      }

      setProgress("저장 중…");
      const keptIds = new Set(keptPhotos.map((p) => p.id));
      const removeIds = (existing?.photos ?? []).filter((p) => !keptIds.has(p.id)).map((p) => p.id);
      const { data: removedPaths, error: rpcError } = await supabase.rpc("save_submission", {
        p_date: date,
        p_items: selected.map((i) => ({ event_item_id: i.id, sale_price: Number(prices[i.id]) })),
        p_add_paths: uploaded,
        p_remove_photo_ids: removeIds,
      });
      if (rpcError) throw new Error(rpcError.message);
      await removePhotos(supabase, (removedPaths as string[] | null) ?? []);

      newPhotos.forEach((p) => URL.revokeObjectURL(p.preview));
      flashMessage = locked ? "추가 등록되었습니다." : existing ? "수정되었습니다." : "제출되었습니다. 감사합니다!";
      setSuccess(flashMessage);
      router.refresh();
    } catch (e) {
      // 실패 시 방금 올린 사진 정리
      await removePhotos(supabase, uploaded).catch(() => {});
      setError(e instanceof Error ? e.message : "저장 중 오류가 발생했습니다.");
    } finally {
      setProgress(null);
    }
  }

  async function cancelSubmission() {
    if (!confirm("이 날짜의 인증을 삭제할까요? 사진도 함께 삭제됩니다.")) return;
    setError(null);
    setProgress("삭제 중…");
    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc("delete_submission", { p_date: date });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      await removePhotos(supabase, (data as string[] | null) ?? []);
      router.refresh();
    }
    setProgress(null);
  }

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold">
            행사 상품
            <span className="ml-1.5 text-sm font-medium tabular-nums text-slate-400">
              {checked.size}/{items.length}
            </span>
          </h2>
          {existing && !locked && (
            <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              ✓ 제출 {formatDateTimeKo(existing.updatedAt)}
            </span>
          )}
        </div>
        <ul className="space-y-2">
          {items.map((item) => {
            const isChecked = checked.has(item.id);
            const status = statusById.get(item.id);
            const itemLocked = isItemLocked(item.id);
            return (
              <li
                key={item.id}
                className={`flex items-center gap-3 rounded-xl border-2 py-2.5 pl-3 pr-2.5 transition ${
                  itemLocked
                    ? "border-slate-100 bg-slate-50/70"
                    : isChecked
                      ? "border-orange-300 bg-orange-50/70"
                      : "border-slate-100 bg-white hover:border-amber-200"
                }`}
              >
                <label
                  className={`flex min-w-0 flex-1 items-center gap-3 ${itemLocked ? "" : "cursor-pointer"}`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={itemLocked || busy}
                    onChange={() => toggleItem(item.id)}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition peer-focus-visible:ring-4 peer-focus-visible:ring-orange-100 ${
                      isChecked
                        ? itemLocked
                          ? "border-slate-300 bg-slate-300 text-white"
                          : "border-orange-500 bg-orange-500 text-white"
                        : "border-slate-300 bg-white text-transparent"
                    }`}
                  >
                    <svg viewBox="0 0 12 12" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 6.2 5 8.5l4.5-5" />
                    </svg>
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`line-clamp-2 break-keep text-[15px] font-semibold leading-snug ${
                        isChecked || itemLocked ? "text-amber-950" : "text-slate-600"
                      }`}
                    >
                      {item.name}
                    </span>
                    {status && (
                      <span className="mt-1 block">
                        <StatusBadge status={status} />
                      </span>
                    )}
                  </span>
                </label>

                {itemLocked ? (
                  <span className="shrink-0 pr-1 text-base font-bold tabular-nums text-slate-700">
                    {formatPrice(prices[item.id] ?? "")}
                    <span className="ml-0.5 text-sm font-medium text-slate-400">원</span>
                  </span>
                ) : (
                  <div className="relative w-28 shrink-0 sm:w-32">
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="판매가"
                      value={formatPrice(prices[item.id] ?? "")}
                      disabled={!isChecked || busy}
                      onChange={(e) =>
                        setPrices((p) => ({ ...p, [item.id]: e.target.value.replace(/\D/g, "").slice(0, 9) }))
                      }
                      className={`h-11 w-full rounded-lg border-2 bg-white pl-2 pr-7 text-right text-base font-semibold tabular-nums outline-none transition placeholder:font-normal placeholder:text-slate-300 focus:border-orange-400 focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-slate-100/70 ${
                        isChecked && !prices[item.id] ? "border-orange-300" : "border-slate-200"
                      }`}
                      aria-label={`${item.name} 판매가`}
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      원
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">인증 사진</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {keptPhotos.map((p) => (
            <Thumb
              key={p.id}
              src={p.url}
              onOpen={() => setViewer([...keptPhotos.map((k) => k.url), ...newPhotos.map((n) => n.preview)])}
              onRemove={locked || busy ? undefined : () => setKeptPhotos((prev) => prev.filter((k) => k.id !== p.id))}
            />
          ))}
          {newPhotos.map((p) => (
            <Thumb
              key={p.key}
              src={p.preview}
              isNew
              onOpen={() => setViewer([...keptPhotos.map((k) => k.url), ...newPhotos.map((n) => n.preview)])}
              onRemove={busy ? undefined : () => removeNew(p.key)}
            />
          ))}
          {canEdit && photoCount < MAX_PHOTOS && (
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
              className="flex aspect-square flex-col items-center justify-center rounded-lg border-2 border-dashed border-amber-300 bg-amber-50/50 text-amber-700 hover:border-orange-400 hover:text-orange-600"
            >
              <span className="text-3xl leading-none">+</span>
              <span className="mt-1 text-xs">사진 추가</span>
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => addFiles(e.target.files)}
        />
      </section>

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {success && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>
      )}

      {canEdit && (
        <div className="space-y-2">
          <button type="button" className="btn-primary w-full py-3.5 text-base" disabled={busy} onClick={submit}>
            {progress ?? (locked ? "추가 등록" : existing ? "수정 저장" : "인증 제출")}
          </button>
          {existing && !locked && (
            <button
              type="button"
              className="w-full py-2 text-sm text-slate-500 underline-offset-2 hover:text-rose-600 hover:underline"
              disabled={busy}
              onClick={cancelSubmission}
            >
              이 날짜 인증 삭제
            </button>
          )}
        </div>
      )}

      {viewer && <PhotoViewer photos={viewer} title="인증 사진" onClose={() => setViewer(null)} />}
    </div>
  );
}

function Thumb({
  src,
  isNew,
  onOpen,
  onRemove,
}: {
  src: string;
  isNew?: boolean;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-full w-full cursor-pointer object-cover" onClick={onOpen} />
      {isNew && (
        <span className="absolute left-1 top-1 rounded bg-orange-500 px-1.5 text-[10px] font-semibold text-white">
          새 사진
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-sm text-white"
          aria-label="사진 삭제"
        >
          ✕
        </button>
      )}
    </div>
  );
}
