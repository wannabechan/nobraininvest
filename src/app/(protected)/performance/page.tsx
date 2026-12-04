import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { formatPctRatio, formatUsd } from "@/lib/money";
import { loadDashboard } from "@/lib/portfolio/service";

export default async function PerformancePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const data = await loadDashboard(user.id, user.email);
  const portfolio = data.portfolio as { totalUsd: string | null; totalReturn: string | null; totalReturnLabel: string; amountProfitUsd: string | null } | null;
  return (
    <div>
      <h1 className="text-2xl font-semibold text-navy">성과</h1>
      {!portfolio || !portfolio.totalUsd ? (
        <p className="mt-3 text-sm leading-6 text-muted">평가 가격이 없으면 수익률을 계산하지 않습니다. 백테스트 숫자나 임의 수익률은 이 화면에 넣지 않습니다.</p>
      ) : (
        <div className="mt-4 rounded-3xl border border-line bg-card p-5">
          <p className="text-sm text-muted">{portfolio.totalReturnLabel}</p>
          <p className="mt-2 text-3xl font-semibold text-navy">{portfolio.totalReturn ? formatPctRatio(portfolio.totalReturn) : "구간 평가 필요"}</p>
          <p className="mt-2 text-sm">금액 손익 {portfolio.amountProfitUsd ? formatUsd(portfolio.amountProfitUsd) : "—"} · 총자산 {formatUsd(portfolio.totalUsd)}</p>
        </div>
      )}
    </div>
  );
}
