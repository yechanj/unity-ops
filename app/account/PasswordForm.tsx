"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MIN_PASSWORD_LENGTH, toAuthPassword } from "@/lib/account";

export function PasswordForm() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password"));
    const confirm = String(data.get("confirm"));
    if (password.length < MIN_PASSWORD_LENGTH) {
      setMessage({ ok: false, text: `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.` });
      return;
    }
    if (password !== confirm) {
      setMessage({ ok: false, text: "비밀번호 확인이 일치하지 않습니다." });
      return;
    }
    setPending(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: toAuthPassword(password) });
    setPending(false);
    if (error) {
      setMessage({ ok: false, text: `변경 실패: ${error.message}` });
    } else {
      await supabase.rpc("mark_password_changed");
      router.refresh();
      form.reset();
      setMessage({ ok: true, text: "비밀번호가 변경되었습니다." });
    }
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">새 비밀번호</span>
        <input name="password" type="password" className="input" autoComplete="new-password" required />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">새 비밀번호 확인</span>
        <input name="confirm" type="password" className="input" autoComplete="new-password" required />
      </label>
      {message && (
        <p className={`text-sm ${message.ok ? "text-emerald-600" : "text-rose-600"}`}>{message.text}</p>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "변경 중…" : "변경하기"}
      </button>
    </form>
  );
}
