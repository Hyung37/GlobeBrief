import { ArticleDetailClient } from "@/components/news/ArticleDetailClient";

export default async function ArticlePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const { view } = await searchParams;
  const initialView = view === "ko" || view === "en" || view === "original" ? view : undefined;
  return <ArticleDetailClient id={decodeURIComponent(id)} initialView={initialView} />;
}
