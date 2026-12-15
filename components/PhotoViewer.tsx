"use client";

import { useEffect, useState } from "react";

// 전체 화면 사진 보기 (← → 키, 스와이프 대신 버튼)
export function PhotoViewer({
  photos,
  title,
  onClose,
}: {
  photos: string[];
  title?: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const count = photos.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + count) % count);
      if (e.key === "ArrowRight") setIndex((i) => (i + 1) % count);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [count, onClose]);

  if (count === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white"
      onClick={onClose}
      role="dialog"
    >
      <div className="flex items-center justify-between px-4 py-3 text-sm">
        <span className="truncate">
          {title} · {index + 1} / {count}
        </span>
        <button className="rounded px-3 py-1 text-lg hover:bg-white/10" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photos[index]}
          alt={`사진 ${index + 1}`}
          className="max-h-full max-w-full object-contain"
          onClick={(e) => e.stopPropagation()}
        />
        {count > 1 && (
          <>
            <button
              className="absolute left-2 rounded-full bg-white/15 px-4 py-3 text-xl hover:bg-white/25"
              onClick={(e) => {
                e.stopPropagation();
                setIndex((i) => (i - 1 + count) % count);
              }}
              aria-label="이전"
            >
              ‹
            </button>
            <button
              className="absolute right-2 rounded-full bg-white/15 px-4 py-3 text-xl hover:bg-white/25"
              onClick={(e) => {
                e.stopPropagation();
                setIndex((i) => (i + 1) % count);
              }}
              aria-label="다음"
            >
              ›
            </button>
          </>
        )}
      </div>
      <div className="flex justify-center gap-1.5 overflow-x-auto px-4 py-3">
        {photos.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt=""
            loading="lazy"
            onClick={(e) => {
              e.stopPropagation();
              setIndex(i);
            }}
            className={`h-12 w-12 shrink-0 cursor-pointer rounded object-cover ${
              i === index ? "ring-2 ring-white" : "opacity-50"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
