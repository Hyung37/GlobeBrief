import { Suspense } from "react";
import { HomeClient } from "@/components/globe/HomeClient";

export default function HomePage() {
  return (
    <Suspense fallback={<div className="skeleton h-[60vh] rounded-xl" />}>
      <HomeClient />
    </Suspense>
  );
}
