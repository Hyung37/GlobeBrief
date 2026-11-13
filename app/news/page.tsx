import { Suspense } from "react";
import { NewsPage } from "@/components/brief/NewsPage";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto h-96 max-w-5xl rounded-3xl" />}>
      <NewsPage />
    </Suspense>
  );
}
