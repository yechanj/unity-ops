"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

const inputClass =
  "w-full rounded-xl border-2 border-amber-200 bg-amber-50/40 px-3.5 py-2.5 text-base outline-none transition placeholder:text-amber-900/30 focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <form
      action={action}
      className="relative space-y-4 rounded-3xl bg-white p-6 shadow-[0_10px_30px_-10px_rgba(146,64,14,0.35)] ring-1 ring-amber-100"
    >
      {/* 가격표 태그 */}
      <span className="absolute -top-3 right-5 rotate-3 rounded-full bg-rose-500 px-3 py-1 text-xs font-bold text-white shadow">
        🏷️ 매장 전용
      </span>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-amber-900">🧺 매장코드</span>
        <input
          name="code"
          className={inputClass}
          autoComplete="username"
          autoCapitalize="none"
          inputMode="text"
          required
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-amber-900">🔑 비밀번호</span>
        <input
          name="password"
          type="password"
          className={inputClass}
          autoComplete="current-password"
          required
        />
      </label>
      {state.error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-600">
          {state.error}
        </p>
      )}
      <button
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-orange-400 to-orange-500 py-3 text-base font-bold text-white shadow-[0_4px_0_rgb(194,65,12)] transition hover:brightness-105 active:translate-y-0.5 active:shadow-[0_2px_0_rgb(194,65,12)] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={pending}
      >
        {pending ? "🍊 로그인 중…" : "🍊 로그인"}
      </button>
    </form>
  );
}
