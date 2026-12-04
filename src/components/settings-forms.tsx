"use client";

import { useState } from "react";

const symbols = ["VOO", "QQQ", "MOAT", "SMH", "AIQ", "PKB", "XLV"] as const;

async function post(url: string, body: unknown) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => null);
  return { ok: response.ok, payload };
}

export function SettingsForms({ portfolioId }: { portfolioId: string | null }) {
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<"paper" | "live">("paper");
  const [startMode, setStartMode] = useState<"NEW_CAPITAL" | "EXISTING_HOLDINGS">("NEW_CAPITAL");

  async function initialize(formData: FormData) {
    const result = await post("/api/portfolio/initialize", {
      name: String(formData.get("name") || "개인 계좌"),
      mode,
      startMode,
      cashUsd: String(formData.get("cashUsd") || "0"),
      cashKrw: String(formData.get("cashKrw") || "0"),
      fractionalShares: formData.get("fractional") === "on",
      quantityStep: formData.get("fractional") === "on" ? "0.0001" : "1",
      feeBps: String(formData.get("feeBps") || "0"),
      unsettledProceedsSpendable: false,
      positions: startMode === "EXISTING_HOLDINGS" ? symbols.flatMap((symbol) => {
        const qty = String(formData.get(`qty-${symbol}`) || "");
        if (!qty || qty === "0") return [];
        return [{ symbol, qty, averageCostUsd: String(formData.get(`cost-${symbol}`) || "0"), strategy: { kind: "NEEDS_SETUP" as const } }];
      }) : undefined,
    });
    setMessage(result.ok ? "계좌 원장을 만들었습니다." : result.payload?.error?.message ?? "저장하지 못했습니다.");
    if (result.ok) window.location.reload();
  }

  async function quote(formData: FormData) {
    if (!portfolioId) return;
    const result = await post("/api/quotes/manual", {
      portfolioId,
      symbol: String(formData.get("symbol")),
      price: String(formData.get("price")),
      observedAt: new Date(String(formData.get("observedAt"))).toISOString(),
    });
    setMessage(result.ok ? "직접 입력한 참고가격을 저장했습니다. 실시간 시세가 아닙니다." : result.payload?.error?.message ?? "저장하지 못했습니다.");
  }

  async function cash(formData: FormData) {
    if (!portfolioId) return;
    const result = await post("/api/ledger/cash-event", {
      portfolioId,
      currency: String(formData.get("currency")),
      type: String(formData.get("type")),
      amount: String(formData.get("amount")),
      occurredAt: new Date().toISOString(),
      reference: `cash-${crypto.randomUUID()}`,
      note: String(formData.get("note") || ""),
    });
    setMessage(result.ok ? "현금 원장에 기록했습니다." : result.payload?.error?.message ?? "기록하지 못했습니다.");
  }

  return (
    <div className="space-y-6">
      {message ? <p className="rounded-2xl bg-card px-4 py-3 text-sm" role="status">{message}</p> : null}
      {!portfolioId ? (
        <form action={initialize} className="space-y-3 rounded-3xl border border-line bg-card p-5">
          <h2 className="text-xl font-semibold text-navy">계좌 시작</h2>
          <p className="text-sm leading-6 text-muted">실제 현금만 입력합니다. 예시 2,000만 원은 자동으로 들어가지 않습니다.</p>
          <label className="block text-sm">이름<input name="name" defaultValue="개인 계좌" className="mt-1 w-full rounded-xl border border-line px-3 py-2" /></label>
          <div className="flex gap-2 text-sm">
            <button type="button" className={`rounded-full px-3 py-1 ${mode === "paper" ? "bg-navy text-white" : "bg-paper"}`} onClick={() => setMode("paper")}>모의운용</button>
            <button type="button" className={`rounded-full px-3 py-1 ${mode === "live" ? "bg-navy text-white" : "bg-paper"}`} onClick={() => setMode("live")}>실계좌</button>
          </div>
          <div className="flex gap-2 text-sm">
            <button type="button" className={`rounded-full px-3 py-1 ${startMode === "NEW_CAPITAL" ? "bg-teal text-white" : "bg-paper"}`} onClick={() => setStartMode("NEW_CAPITAL")}>새 자금</button>
            <button type="button" className={`rounded-full px-3 py-1 ${startMode === "EXISTING_HOLDINGS" ? "bg-teal text-white" : "bg-paper"}`} onClick={() => setStartMode("EXISTING_HOLDINGS")}>기존 보유</button>
          </div>
          <label className="block text-sm">달러 현금<input name="cashUsd" inputMode="decimal" className="mt-1 w-full rounded-xl border border-line px-3 py-2" required /></label>
          <label className="block text-sm">원화 현금<input name="cashKrw" inputMode="decimal" defaultValue="0" className="mt-1 w-full rounded-xl border border-line px-3 py-2" /></label>
          <label className="block text-sm">수수료 bps<input name="feeBps" defaultValue="0" className="mt-1 w-full rounded-xl border border-line px-3 py-2" /></label>
          <label className="flex items-center gap-2 text-sm"><input name="fractional" type="checkbox" />소수점 수량 허용</label>
          {startMode === "EXISTING_HOLDINGS" ? (
            <div className="space-y-2">
              <p className="text-sm text-muted">전략 기준가와 실행 단계를 모르면 수량만 넣고 ‘전략 상태 설정 필요’로 남깁니다. 추정하지 않습니다.</p>
              {symbols.map((symbol) => (
                <div key={symbol} className="grid grid-cols-[72px_1fr_1fr] gap-2 text-sm">
                  <span className="self-center font-medium">{symbol}</span>
                  <input name={`qty-${symbol}`} placeholder="수량" className="rounded-xl border border-line px-2 py-2" />
                  <input name={`cost-${symbol}`} placeholder="평균단가 USD" className="rounded-xl border border-line px-2 py-2" />
                </div>
              ))}
            </div>
          ) : null}
          <button className="rounded-xl bg-teal px-4 py-3 text-white" type="submit">원장 만들기</button>
        </form>
      ) : (
        <>
          <form action={quote} className="space-y-3 rounded-3xl border border-line bg-card p-5">
            <h2 className="text-xl font-semibold text-navy">증권사 참고가격</h2>
            <p className="text-sm text-muted">데이터 공급자 키가 없을 때 직접 입력합니다. 화면에는 직접 입력으로 표시합니다.</p>
            <select name="symbol" className="w-full rounded-xl border border-line px-3 py-2">{symbols.map((symbol) => <option key={symbol}>{symbol}</option>)}</select>
            <input name="price" placeholder="가격 USD" required className="w-full rounded-xl border border-line px-3 py-2" />
            <input name="observedAt" type="datetime-local" required className="w-full rounded-xl border border-line px-3 py-2" />
            <button className="rounded-xl bg-navy px-4 py-3 text-white" type="submit">참고가격 저장</button>
          </form>
          <form action={cash} className="space-y-3 rounded-3xl border border-line bg-card p-5">
            <h2 className="text-xl font-semibold text-navy">입출금·배당·비용</h2>
            <select name="type" className="w-full rounded-xl border border-line px-3 py-2">
              <option value="deposit">입금</option>
              <option value="withdrawal">출금</option>
              <option value="dividend">배당</option>
              <option value="fee">비용</option>
              <option value="fx">환전</option>
            </select>
            <select name="currency" className="w-full rounded-xl border border-line px-3 py-2"><option>USD</option><option>KRW</option></select>
            <input name="amount" required placeholder="금액" className="w-full rounded-xl border border-line px-3 py-2" />
            <input name="note" placeholder="메모" className="w-full rounded-xl border border-line px-3 py-2" />
            <button className="rounded-xl bg-navy px-4 py-3 text-white" type="submit">원장에 기록</button>
          </form>
        </>
      )}
    </div>
  );
}
