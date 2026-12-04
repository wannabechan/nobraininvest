"use client";

import { useState } from "react";

type Order = {
  id: string;
  symbol: string;
  side: string;
  targetQty: string;
  filledQty: string;
  status: string;
  reason: string;
  step: string;
  referencePrice: string | null;
};

export function ActionBoard({ portfolioId, orders }: { portfolioId: string | null; orders: Order[] }) {
  const [message, setMessage] = useState("");
  if (!portfolioId) return <p className="text-sm text-muted">먼저 설정에서 계좌를 만드세요.</p>;

  async function prepare() {
    const response = await fetch("/api/execution-sessions/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ portfolioId, accountConfirmed: true, confirmManualQuote: true }),
    });
    const payload = await response.json();
    setMessage(response.ok ? `주문안 ${payload.orders}건. ${payload.blocked?.join(" ") ?? ""}` : payload.error?.message ?? "준비하지 못했습니다.");
    if (response.ok) window.location.reload();
  }

  async function submit(id: string) {
    const response = await fetch(`/api/orders/${id}/submitted`, { method: "POST" });
    const payload = await response.json();
    setMessage(response.ok ? "증권사 주문 표시만 저장했습니다. 체결은 아직 아닙니다." : payload.error?.message ?? "실패");
    if (response.ok) window.location.reload();
  }

  async function fill(formData: FormData) {
    const id = String(formData.get("id"));
    const response = await fetch(`/api/orders/${id}/fills`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quantity: String(formData.get("quantity")),
        price: String(formData.get("price")),
        fee: String(formData.get("fee") || "0"),
        executedAt: new Date().toISOString(),
        idempotencyKey: crypto.randomUUID(),
        ...(String(formData.get("brokerTradeId") || "") ? { brokerTradeId: String(formData.get("brokerTradeId")) } : {}),
      }),
    });
    const payload = await response.json();
    setMessage(response.ok ? "체결을 원장에 반영했습니다." : payload.error?.message ?? "체결을 기록하지 못했습니다.");
    if (response.ok) window.location.reload();
  }

  async function cancel(id: string) {
    const response = await fetch(`/api/orders/${id}/cancel`, { method: "POST" });
    const payload = await response.json();
    setMessage(response.ok ? "미체결 잔량을 취소했습니다. 이미 기록된 체결은 유지됩니다." : payload.error?.message ?? "취소하지 못했습니다.");
    if (response.ok) window.location.reload();
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={prepare} className="rounded-xl bg-teal px-4 py-3 text-white">이번 회차 주문안 준비</button>
      {message ? <p className="text-sm" role="status">{message}</p> : null}
      {orders.length === 0 ? <p className="text-sm text-muted">준비된 주문이 없습니다. 지시가 없으면 거래하지 않습니다.</p> : null}
      {orders.map((order) => (
        <article key={order.id} className="rounded-3xl border border-line bg-card p-4">
          <p className="text-sm text-muted">{order.side === "buy" ? "매수" : "매도"} · {order.status}</p>
          <h2 className="text-xl font-semibold text-navy">{order.symbol} {order.targetQty}주</h2>
          <p className="mt-1 text-sm">{order.reason}</p>
          <p className="mt-1 text-xs text-muted">참고가격 {order.referencePrice ?? "없음"} · 체결 {order.filledQty} / {order.targetQty}. 가격이 바뀌면 아직 제출하지 않은 주문만 다시 준비합니다.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-full border border-line px-3 py-1 text-sm" onClick={() => navigator.clipboard.writeText(order.targetQty)}>수량 복사</button>
            {order.status === "ready" ? <button type="button" className="rounded-full bg-navy px-3 py-1 text-sm text-white" onClick={() => submit(order.id)}>증권사에서 주문했음</button> : null}
            {["ready", "submitted", "partial"].includes(order.status) ? <button type="button" className="rounded-full border border-line px-3 py-1 text-sm" onClick={() => cancel(order.id)}>주문 취소</button> : null}
          </div>
          {["submitted", "partial", "ready"].includes(order.status) ? (
            <form action={fill} className="mt-3 grid gap-2 sm:grid-cols-4">
              <input type="hidden" name="id" value={order.id} />
              <input name="quantity" placeholder="체결 수량" className="rounded-xl border border-line px-2 py-2" required />
              <input name="price" placeholder="체결 가격" className="rounded-xl border border-line px-2 py-2" required />
              <input name="fee" placeholder="수수료" defaultValue="0" className="rounded-xl border border-line px-2 py-2" />
              <input name="brokerTradeId" placeholder="증권사 체결번호" className="rounded-xl border border-line px-2 py-2" />
              <button className="rounded-xl bg-navy px-3 py-2 text-white sm:col-span-4" type="submit">체결 입력</button>
            </form>
          ) : null}
        </article>
      ))}
    </div>
  );
}
