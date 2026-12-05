import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { PortfolioCreateForm } from "@/components/portfolio-create-form";
import { formatUsd } from "@/lib/money";
import { listPortfolios } from "@/lib/portfolio/service";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const portfolios = await listPortfolios(user.id);

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-navy">포트폴리오</h1>
        <p className="mt-2 text-sm leading-6 text-muted">분석·행동·기록은 포트폴리오 단위로 관리합니다.</p>
      </header>

      <section className="divide-y divide-line border-y border-line">
        {portfolios.length === 0 ? (
          <p className="py-6 text-sm text-muted">아직 포트폴리오가 없습니다. 아래에서 만드세요.</p>
        ) : (
          portfolios.map((portfolio) => (
            <Link key={portfolio.id} href={`/portfolios/${portfolio.id}`} className="flex items-center justify-between gap-4 py-4 hover:bg-card/60">
              <div>
                <p className="font-medium text-navy">{portfolio.name}</p>
                <p className="mt-1 text-xs text-muted">
                  {portfolio.mode === "live" ? "실계좌" : "모의"}
                  {portfolio.startedOn ? ` · ${portfolio.startedOn}` : ""}
                  {portfolio.startingCashUsd ? ` · 출발 ${formatUsd(portfolio.startingCashUsd)}` : ""}
                </p>
              </div>
              <span className="text-sm text-teal">열기</span>
            </Link>
          ))
        )}
      </section>

      <PortfolioCreateForm />
    </div>
  );
}
