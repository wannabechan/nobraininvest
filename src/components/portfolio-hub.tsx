"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBoard } from "@/components/action-board";
import { formatKrw, formatPctRatio, formatQty, formatUsd } from "@/lib/money";

type Tab = "summary" | "actions" | "records" | "manage";

type Position = {
  symbol: string;
  strategy: string;
  qty: string;
  anchor: string | null;
  averageCost: string | null;
  marketValue: string | null;
  pnl: string | null;
  quote: { price: string; observedAt: string; source: string } | null;
  needsStrategySetup: boolean;
};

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

type History = {
  cash: Array<{ id: string; currency: string; signedAmount: string; type: string; occurredAt: string; note: string | null }>;
  fills: Array<{ id: string; symbol: string; side: string; quantity: string; price: string; fee: string; executedAt: string }>;
};

type Portfolio = {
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
  positions: Position[];
  orders: Order[];
  report: string[];
  initialDeploymentPending: boolean;
  reconciled: boolean | null;
};

const tabs: Array<[Tab, string]> = [
  ["summary", "요약"],
  ["actions", "행동"],
  ["records", "기록"],
  ["manage", "관리"],
];

const symbols = ["VOO", "QQQ", "MOAT", "SMH", "AIQ", "PKB", "XLV"] as const;

export function PortfolioHub({
  portfolio,
  history,
  marketMessage,
  calendarMessage,
}: {
  portfolio: Portfolio;
  history: History;
  marketMessage: string;
  calendarMessage: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("summary");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveMeta(formData: FormData) {
    setBusy(true);
    const response = await fetch(`/api/portfolio/${portfolio.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: String(formData.get("name")),
        mode: String(formData.get("mode")),
        startedOn: String(formData.get("startedOn") || "") || undefined,
      }),
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    setMessage(response.ok ? "저장했습니다." : payload?.error?.message ?? "저장하지 못했습니다.");
    if (response.ok) router.refresh();
  }

  async function removePortfolio() {
    if (!window.confirm(`「${portfolio.name}」을(를) 삭제할까요? 매매·현금 기록이 함께 삭제됩니다.`)) return;
    setBusy(true);
    const response = await fetch(`/api/portfolio/${portfolio.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok) {
      setMessage(payload?.error?.message ?? "삭제하지 못했습니다.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  async function saveQuote(formData: FormData) {
    const response = await fetch("/api/quotes/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        portfolioId: portfolio.id,
        symbol: String(formData.get("symbol")),
        price: String(formData.get("price")),
        observedAt: new Date(String(formData.get("observedAt"))).toISOString(),
      }),
    });
    const payload = await response.json().catch(() => null);
    setMessage(response.ok ? "참고가격을 저장했습니다." : payload?.error?.message ?? "저장하지 못했습니다.");
    if (response.ok) router.refresh();
  }

  async function saveCash(formData: FormData) {
    const response = await fetch("/api/ledger/cash-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        portfolioId: portfolio.id,
        currency: String(formData.get("currency")),
        type: String(formData.get("type")),
        amount: String(formData.get("amount")),
        occurredAt: new Date().toISOString(),
        reference: `cash-${crypto.randomUUID()}`,
        note: String(formData.get("note") || ""),
      }),
    });
    const payload = await response.json().catch(() => null);
    setMessage(response.ok ? "현금 기록을 저장했습니다." : payload?.error?.message ?? "저장하지 못했습니다.");
    if (response.ok) router.refresh();
  }

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-sm text-muted">
          {portfolio.mode === "live" ? "실계좌" : "모의"} · 시작 {portfolio.startedOn ?? "—"}
          {portfolio.startingCashUsd ? ` · 출발 ${formatUsd(portfolio.startingCashUsd)}` : ""}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-navy">{portfolio.name}</h1>
        <p className="text-sm leading-6 text-muted">{marketMessage}</p>
        <p className="text-sm leading-6 text-muted">{calendarMessage}</p>
      </header>

      <nav className="flex gap-1 border-b border-line">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === id ? "border-navy font-medium text-navy" : "border-transparent text-muted"}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {message ? <p className="text-sm text-navy" role="status">{message}</p> : null}

      {tab === "summary" ? (
        <section className="space-y-8">
          <div className="grid gap-6 sm:grid-cols-3">
            <Metric label="총자산" value={portfolio.totalUsd ? formatUsd(portfolio.totalUsd) : "가격 없음"} note={portfolio.totalReturn ? `${formatPctRatio(portfolio.totalReturn)}` : portfolio.totalReturnLabel} />
            <Metric label="주식" value={portfolio.equityUsd ? formatUsd(portfolio.equityUsd) : "가격 없음"} note={`손익 ${portfolio.amountProfitUsd ? formatUsd(portfolio.amountProfitUsd) : "—"}`} />
            <Metric label="현금" value={formatUsd(portfolio.cash.settledUsd)} note={`주문가능 ${formatUsd(portfolio.cash.availableUsd)}`} />
          </div>

          <div>
            <h2 className="text-lg font-semibold text-navy">종목 구성</h2>
            <div className="mt-3 divide-y divide-line border-y border-line">
              {portfolio.positions.length === 0 ? (
                <p className="py-4 text-sm text-muted">보유가 없습니다.</p>
              ) : (
                portfolio.positions.map((position) => (
                  <div key={position.symbol} className="grid grid-cols-2 gap-2 py-3 text-sm sm:grid-cols-4">
                    <div>
                      <p className="font-medium text-navy">{position.symbol}</p>
                      <p className="text-xs text-muted">{position.strategy}{position.needsStrategySetup ? " · 설정 필요" : ""}</p>
                    </div>
                    <div>
                      <p>{formatQty(position.qty)}주</p>
                      <p className="text-xs text-muted">기준 {position.anchor ? formatUsd(position.anchor) : "—"}</p>
                    </div>
                    <div>
                      <p>{position.quote ? formatUsd(position.quote.price) : "가격 없음"}</p>
                      <p className="text-xs text-muted">{position.quote?.source === "manual" ? "직접 입력" : position.quote?.source ?? ""}</p>
                    </div>
                    <div className="text-right">
                      <p>{position.marketValue ? formatUsd(position.marketValue) : "—"}</p>
                      <p className={`text-xs ${position.pnl && Number(position.pnl) >= 0 ? "text-up" : "text-down"}`}>{position.pnl ? formatUsd(position.pnl) : "—"}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            {portfolio.cash.krw !== "0" && portfolio.cash.krw !== "0.0000000000" ? (
              <p className="mt-3 text-sm text-muted">원화 현금 {formatKrw(portfolio.cash.krw)}은 환율 연결 전이라 달러 총자산에 넣지 않습니다.</p>
            ) : null}
          </div>

          <div>
            <h2 className="text-lg font-semibold text-navy">투자 메모</h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-muted">
              {portfolio.report.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {tab === "actions" ? (
        <section className="space-y-4">
          <p className="text-sm leading-6 text-muted">
            {portfolio.initialDeploymentPending
              ? "초기 배분 주문안을 준비한 뒤 증권사에서 직접 주문하고, 체결만 여기에 적습니다."
              : "지시가 없으면 거래하지 않습니다. 주문안과 체결은 분리됩니다."}
          </p>
          <ActionBoard portfolioId={portfolio.id} orders={portfolio.orders} />
        </section>
      ) : null}

      {tab === "records" ? (
        <section className="space-y-8">
          <div>
            <h2 className="text-lg font-semibold text-navy">체결</h2>
            <div className="mt-3 divide-y divide-line border-y border-line">
              {history.fills.length === 0 ? <p className="py-4 text-sm text-muted">체결 기록이 없습니다.</p> : null}
              {history.fills.map((fill) => (
                <div key={fill.id} className="flex justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{fill.side === "buy" ? "매수" : "매도"} {fill.symbol}</p>
                    <p className="text-xs text-muted">{new Date(fill.executedAt).toLocaleString("ko-KR")}</p>
                  </div>
                  <div className="text-right">
                    <p>{formatQty(fill.quantity)} × {formatUsd(fill.price)}</p>
                    <p className="text-xs text-muted">수수료 {formatUsd(fill.fee)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-navy">현금</h2>
            <div className="mt-3 divide-y divide-line border-y border-line">
              {history.cash.length === 0 ? <p className="py-4 text-sm text-muted">현금 기록이 없습니다.</p> : null}
              {history.cash.map((row) => (
                <div key={row.id} className="flex justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{row.type} · {row.currency}</p>
                    <p className="text-xs text-muted">{row.note || new Date(row.occurredAt).toLocaleString("ko-KR")}</p>
                  </div>
                  <p>{row.currency === "KRW" ? formatKrw(row.signedAmount) : formatUsd(row.signedAmount)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {tab === "manage" ? (
        <section className="space-y-10">
          <form action={saveMeta} className="space-y-3">
            <h2 className="text-lg font-semibold text-navy">기본 정보</h2>
            <label className="block text-sm">이름<input name="name" defaultValue={portfolio.name} className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none" /></label>
            <label className="block text-sm">시작일<input name="startedOn" type="date" defaultValue={portfolio.startedOn ?? ""} className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none" /></label>
            <label className="block text-sm">
              모드
              <select name="mode" defaultValue={portfolio.mode} className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none">
                <option value="paper">모의</option>
                <option value="live">실계좌</option>
              </select>
            </label>
            <button disabled={busy} type="submit" className="bg-navy px-4 py-2 text-sm text-white disabled:opacity-40">저장</button>
          </form>

          <form action={saveQuote} className="space-y-3">
            <h2 className="text-lg font-semibold text-navy">참고가격</h2>
            <p className="text-sm text-muted">증권사 화면 가격을 시각과 함께 넣습니다.</p>
            <select name="symbol" className="w-full border-b border-line bg-transparent px-0 py-2 outline-none">{symbols.map((symbol) => <option key={symbol}>{symbol}</option>)}</select>
            <input name="price" placeholder="가격 USD" required className="w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
            <input name="observedAt" type="datetime-local" required className="w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
            <button type="submit" className="bg-navy px-4 py-2 text-sm text-white">가격 저장</button>
          </form>

          <form action={saveCash} className="space-y-3">
            <h2 className="text-lg font-semibold text-navy">입출금·배당</h2>
            <select name="type" className="w-full border-b border-line bg-transparent px-0 py-2 outline-none">
              <option value="deposit">입금</option>
              <option value="withdrawal">출금</option>
              <option value="dividend">배당</option>
              <option value="fee">비용</option>
              <option value="fx">환전</option>
            </select>
            <select name="currency" className="w-full border-b border-line bg-transparent px-0 py-2 outline-none"><option>USD</option><option>KRW</option></select>
            <input name="amount" required placeholder="금액" className="w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
            <input name="note" placeholder="메모" className="w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
            <button type="submit" className="bg-navy px-4 py-2 text-sm text-white">기록</button>
          </form>

          <div className="space-y-3 border-t border-line pt-6">
            <h2 className="text-lg font-semibold text-navy">삭제</h2>
            <p className="text-sm text-muted">이 포트폴리오의 주문·체결·현금 기록이 모두 삭제됩니다.</p>
            <button type="button" disabled={busy} onClick={removePortfolio} className="border border-line px-4 py-2 text-sm text-down disabled:opacity-40">
              포트폴리오 삭제
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-navy">{value}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{note}</p>
    </div>
  );
}
