import type { Metadata } from "next";
import { CreditsContent } from "./CreditsContent";

export const metadata: Metadata = { title: "자료 출처·오픈소스 · GlobeBrief" };

/** 본문은 표시 언어를 따라야 해서 클라이언트 컴포넌트(CreditsContent)에서 그린다 */
export default function CreditsPage() {
  return <CreditsContent />;
}
