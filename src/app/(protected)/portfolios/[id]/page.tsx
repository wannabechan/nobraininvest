import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { PortfolioHub } from "@/components/portfolio-hub";
import { listHistory, loadDashboard } from "@/lib/portfolio/service";

type Props = { params: Promise<{ id: string }> };

export default async function PortfolioPage({ params }: Props) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  let data: Awaited<ReturnType<typeof loadDashboard>>;
  try {
    data = await loadDashboard(user.id, user.email, id);
  } catch {
    notFound();
  }
  const portfolio = data.portfolio as null | {
    id: string;
    name: string;
    mode: string;
    startedOn: string | null;
    startingCashUsd: string | null;
    cash: { settledUsd: string; availableUsd: string; reservedUsd: string; krw: string };
    equityUsd: string | null;
    totalUsd: string | null;
    amountProfitUsd: string | null;
    totalReturn: string | null;
    totalReturnLabel: string;
    positions: Array<{
      symbol: string;
      strategy: string;
      qty: string;
      anchor: string | null;
      averageCost: string | null;
      marketValue: string | null;
      pnl: string | null;
      quote: { price: string; observedAt: string; source: string } | null;
      needsStrategySetup: boolean;
    }>;
    orders: Array<{
      id: string;
      symbol: string;
      side: string;
      targetQty: string;
      filledQty: string;
      status: string;
      reason: string;
      step: string;
      referencePrice: string | null;
    }>;
    report: string[];
    initialDeploymentPending: boolean;
    reconciled: boolean | null;
  };
  if (!portfolio) notFound();
  const history = await listHistory(user.id, id);

  return (
    <PortfolioHub
      portfolio={portfolio}
      history={history}
      marketMessage={data.market.message}
      calendarMessage={data.calendar.message}
    />
  );
}
