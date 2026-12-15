"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <form action={action} className="card space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">매장코드</span>
        <input
          name="code"
          className="input"
          autoComplete="username"
          autoCapitalize="none"
          inputMode="text"
          required
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">비밀번호</span>
        <input
          name="password"
          type="password"
          className="input"
          autoComplete="current-password"
          required
        />
      </label>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <button className="btn-primary w-full py-3 text-base" disabled={pending}>
        {pending ? "로그인 중…" : "로그인"}
      </button>
    </form>
  );
}
