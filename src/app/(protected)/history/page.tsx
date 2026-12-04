import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/service";
import { listHistory } from "@/lib/portfolio/service";

export default async function HistoryPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const history = await listHistory(user.id);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-navy">기록</h1>
      <section>
        <h2 className="font-semibold">체결</h2>
        <ul className="mt-2 space-y-2 text-sm">{history.fills.length === 0 ? <li className="text-muted">체결이 없습니다.</li> : history.fills.map((fill) => <li key={fill.id}>{fill.executedAt} {fill.side} {fill.symbol} {fill.quantity} @ {fill.price}</li>)}</ul>
      </section>
      <section>
        <h2 className="font-semibold">현금</h2>
        <ul className="mt-2 space-y-2 text-sm">{history.cash.length === 0 ? <li className="text-muted">현금 기록이 없습니다.</li> : history.cash.map((row) => <li key={row.id}>{row.occurredAt} {row.type} {row.currency} {row.signedAmount}</li>)}</ul>
      </section>
      <section>
        <h2 className="font-semibold">주문안</h2>
        <ul className="mt-2 space-y-2 text-sm">{history.orders.length === 0 ? <li className="text-muted">주문안이 없습니다.</li> : history.orders.map((order) => <li key={order.id}>{order.status} {order.side} {order.symbol} {order.targetQty}</li>)}</ul>
      </section>
    </div>
  );
}
