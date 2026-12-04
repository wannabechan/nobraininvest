import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { loadDashboard } from "@/lib/portfolio/service";

export default async function PortfolioPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const data = await loadDashboard(user.id, user.email);
  const positions = (data.portfolio?.positions ?? []) as Array<{ id: string; symbol: string; strategy: string; qty: string; anchor: string | null; origin: string; needsStrategySetup: boolean; state: { profitExit: string; pendingExit: boolean } }>;
  return (
    <div>
      <h1 className="text-2xl font-semibold text-navy">묶음</h1>
      <div className="mt-4 space-y-3">
        {positions.length === 0 ? <p className="text-sm text-muted">보유 묶음이 없습니다.</p> : null}
        {positions.map((position) => (
          <article key={position.id} className="rounded-3xl border border-line bg-card p-4">
            <h2 className="text-lg font-semibold">{position.symbol} · {position.strategy}</h2>
            <p className="mt-1 text-sm">수량 {position.qty} · 출처 {position.origin} · 기준가 {position.anchor ?? "미확정"}</p>
            <p className="mt-1 text-sm text-muted">익절 상태 {position.state.profitExit}{position.state.pendingExit ? " · 전량 매도 대기" : ""}{position.needsStrategySetup ? " · 전략 상태 설정 필요" : ""}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
