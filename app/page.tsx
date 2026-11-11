import { Suspense } from "react";
import { HomeDashboard } from "@/components/brief/HomeDashboard";

export default function HomePage() {
  return (
    <Suspense fallback={<div className="skeleton h-[70vh] rounded-3xl" />}>
      <HomeDashboard />
    </Suspense>
  );
}
