import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-bold">할인차감 인증</h1>
        <p className="mb-6 text-center text-sm text-slate-500">
          매장코드(거래처코드)와 비밀번호로 로그인하세요
        </p>
        <LoginForm />
        <p className="mt-6 text-center text-xs text-slate-400">
          비밀번호를 잊으셨으면 관리자에게 초기화를 요청해 주세요.
        </p>
      </div>
    </main>
  );
}
