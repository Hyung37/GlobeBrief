import { StockDetail } from "@/components/brief/StockDetail";

/** 종목·지수·환율 상세: /stock/KOSPI%3A005930, /stock/US%3AAAPL, /stock/KOSPI, /stock/FX%3AUSDKRW */
export default async function StockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StockDetail id={decodeURIComponent(id)} />;
}
