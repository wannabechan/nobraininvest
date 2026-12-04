import { currentUser } from "@/lib/auth/service";
import { ActionBoard } from "@/components/action-board";
import { loadDashboard } from "@/lib/portfolio/service";
import { redirect } from "next/navigation";

export default async function ActionsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const data = await loadDashboard(user.id, user.email);
  const portfolio = data.portfolio as { id: string; orders: Array<{ id: string; symbol: string; side: string; targetQty: string; filledQty: string; status: string; reason: string; step: string; referencePrice: string | null }> } | null;
  return (
    <div>
      <h1 className="text-2xl font-semibold text-navy">오늘의 행동</h1>
      <p className="mt-2 mb-5 text-sm leading-6 text-muted">주문 제출 표시는 원장 수량을 바꾸지 않습니다. 증권사 체결 수량·가격·비용을 입력해야 현금과 보유가 바뀝니다.</p>
      <ActionBoard portfolioId={portfolio?.id ?? null} orders={portfolio?.orders ?? []} />
    </div>
  );
}
