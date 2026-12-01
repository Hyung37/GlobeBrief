import { Suspense } from "react";
import { AccountHelpGuide } from "@/components/brief/AuthForms";

// 아이디·비밀번호 찾기 안내 (로그인 없이 열림 — lib/auth/member.ts PUBLIC_PATHS). 관리자에게 연락하는 방법만 안내
export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto mt-4 h-96 max-w-md rounded-3xl" />}>
      <AccountHelpGuide />
    </Suspense>
  );
}
