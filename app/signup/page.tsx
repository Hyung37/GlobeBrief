import { Suspense } from "react";
import { AuthForm } from "@/components/brief/AuthForms";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto mt-4 h-96 max-w-md rounded-3xl" />}>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
