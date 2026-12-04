import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { formatKrw, formatPctRatio, formatQty, formatUsd } from "@/lib/money";
import { strategyConfig } from "@/lib/strategy/config";
import { loadDashboard } from "@/lib/portfolio/service";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const data = await loadDashboard(user.id, user.email);
  const portfolio = data.portfolio as null | {
    name: string;
    mode: string;
    cash: { settledUsd: string; availableUsd: string; reservedUsd: string; krw: string };
    equityUsd: string | null;
    totalUsd: string | null;
    amountProfitUsd: string | null;
    totalReturn: string | null;
    totalReturnLabel: string;
    positions: Array<{ symbol: string; strategy: string; qty: string; anchor: string | null; averageCost: string | null; marketValue: string | null; pnl: string | null; quote: { price: string; observedAt: string; source: string } | null; needsStrategySetup: boolean }>;
    orders: Array<{ status: string }>;
    report: string[];
    initialDeploymentPending: boolean;
    reconciled: boolean | null;
  };
  return (
    <div className="space-y-5">
      <section className="rounded-3xl bg-navy px-5 py-4 text-white">
        <p className="text-sm text-white/80">{portfolio ? (portfolio.mode === "live" ? "실계좌" : "모의운용") : "계좌 없음"} · 한국시간 {data.nowKst}</p>
        <h1 className="mt-1 text-2xl font-semibold">오늘 확인할 일</h1>
        <p className="mt-2 text-sm text-white/80">{data.market.message}</p>
        <p className="mt-1 text-sm text-white/80">{data.calendar.message}</p>
      </section>
      {!portfolio ? (
        <section className="rounded-3xl border border-line bg-card p-5">
          <h2 className="text-xl font-semibold text-navy">포트폴리오가 없습니다</h2>
          <p className="mt-2 text-sm leading-6 text-muted">설정에서 실제 현금과 보유를 입력하면 원장이 시작됩니다. 예시 금액은 자동으로 넣지 않습니다.</p>
          <a href="/settings" className="mt-4 inline-block rounded-xl bg-teal px-4 py-3 text-white">계좌 입력</a>
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <Card title="총자산" value={portfolio.totalUsd ? formatUsd(portfolio.totalUsd) : "가격 없음"} note={portfolio.totalReturn ? `${portfolio.totalReturnLabel} ${formatPctRatio(portfolio.totalReturn)}` : portfolio.totalReturnLabel} />
            <Card title="주식 평가" value={portfolio.equityUsd ? formatUsd(portfolio.equityUsd) : "가격 없음"} note={`손익 ${portfolio.amountProfitUsd ? formatUsd(portfolio.amountProfitUsd) : "—"}`} />
            <Card title="달러 현금" value={formatUsd(portfolio.cash.settledUsd)} note={`주문 가능 ${formatUsd(portfolio.cash.availableUsd)} · 예약 ${formatUsd(portfolio.cash.reservedUsd)} · 목표 ${formatPctRatio(strategyConfig.targetCashRatio)}`} />
          </section>
          <section className="rounded-3xl border border-line bg-card p-5">
            <h2 className="text-xl font-semibold text-navy">오늘의 행동 지시</h2>
            <p className="mt-2 text-sm leading-6">
              {portfolio.initialDeploymentPending
                ? "초기 50% 배분 초안을 만들 차례입니다. 참고가격을 직접 입력한 뒤 행동 화면에서 주문안을 준비하세요. 체결 전에는 수량이 바뀌지 않습니다."
                : portfolio.orders.some((order) => order.status === "ready" || order.status === "submitted" || order.status === "partial")
                  ? "진행 중인 주문안이 있습니다. 증권사 체결과 사이트 입력을 구분해 주세요."
                  : "아직 이번 회차의 확정 주문안이 없습니다. 거래가 없으면 주문하지 않습니다."}
            </p>
            <a href="/actions" className="mt-4 inline-block rounded-xl bg-navy px-4 py-3 text-white">행동 지시 열기</a>
          </section>
          <section className="rounded-3xl border border-line bg-card p-5">
            <h2 className="text-xl font-semibold text-navy">현재 포트폴리오</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-[760px] w-full text-sm">
                <thead className="text-left text-muted">
                  <tr>
                    {["ETF", "전략", "수량", "평균단가", "기준가", "참고가격", "평가액", "손익"].map((heading) => (
                      <th key={heading} className="px-2 py-2 font-medium">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {portfolio.positions.length === 0 ? (
                    <tr><td colSpan={8} className="px-2 py-4 text-muted">보유 수량이 없습니다.</td></tr>
                  ) : portfolio.positions.map((position) => (
                    <tr key={position.symbol} className="border-t border-line">
                      <td className="px-2 py-2 font-medium">{position.symbol}{position.needsStrategySetup ? " · 설정 필요" : ""}</td>
                      <td className="px-2 py-2">{position.strategy}</td>
                      <td className="px-2 py-2 text-right">{formatQty(position.qty)}</td>
                      <td className="px-2 py-2 text-right">{position.averageCost ? formatUsd(position.averageCost) : "—"}</td>
                      <td className="px-2 py-2 text-right">{position.anchor ? formatUsd(position.anchor) : "미확정"}</td>
                      <td className="px-2 py-2 text-right">{position.quote ? `${formatUsd(position.quote.price)} · ${position.quote.source === "manual" ? "직접 입력" : position.quote.source}` : "없음"}</td>
                      <td className="px-2 py-2 text-right">{position.marketValue ? formatUsd(position.marketValue) : "—"}</td>
                      <td className={`px-2 py-2 text-right ${position.pnl && Number(position.pnl) >= 0 ? "text-up" : "text-down"}`}>{position.pnl ? formatUsd(position.pnl) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {portfolio.cash.krw !== "0" && decSafe(portfolio.cash.krw) ? <p className="mt-3 text-sm text-muted">원화 현금 {formatKrw(portfolio.cash.krw)}은 환율 연결 전이라 달러 총자산에 합산하지 않습니다.</p> : null}
          </section>
          <section className="rounded-3xl border border-line bg-card p-5">
            <h2 className="text-xl font-semibold text-navy">오늘의 리포트</h2>
            <ul className="mt-3 space-y-2 text-sm leading-6">
              {portfolio.report.map((line) => <li key={line}>{line}</li>)}
            </ul>
            <p className="mt-3 text-sm text-muted">계좌 대조: {portfolio.reconciled == null ? "기록 없음" : portfolio.reconciled ? "일치" : "불일치"}</p>
          </section>
        </>
      )}
    </div>
  );
}

function Card({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <article className="rounded-3xl border border-line bg-card p-4">
      <p className="text-sm text-muted">{title}</p>
      <p className="mt-2 text-2xl font-semibold text-navy">{value}</p>
      <p className="mt-2 text-xs leading-5 text-muted">{note}</p>
    </article>
  );
}

function decSafe(value: string) {
  return value !== "0" && value !== "0.0000000000";
}
