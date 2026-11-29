import { Suspense } from "react";
import { AccountHelpForm } from "@/components/brief/AuthForms";

// 아이디·비밀번호 찾기 (로그인 없이 열림 — lib/auth/member.ts PUBLIC_PATHS)
export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto mt-4 h-96 max-w-md rounded-3xl" />}>
      <AccountHelpForm />
    </Suspense>
  );
}
