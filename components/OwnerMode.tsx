"use client";

import { useEffect, useSyncExternalStore } from "react";

// 원장 대조 · 일괄반품 · 반품 내역은 Ctrl+Shift+X 를 눌렀을 때만 보인다.
// 켜진 상태는 탭을 닫으면 사라지도록 sessionStorage 에 둔다.
const KEY = "owner-mode";
const listeners = new Set<() => void>();

function read() {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function write(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOwnerMode() {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function OwnerModeShortcut() {
  const on = useOwnerMode();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyX") {
        e.preventDefault();
        write(!read());
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return on ? (
    <span
      className="fixed bottom-2 right-2 z-50 h-2 w-2 rounded-full bg-emerald-500"
      aria-hidden
    />
  ) : null;
}
