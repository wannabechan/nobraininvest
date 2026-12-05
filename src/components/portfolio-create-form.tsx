"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const symbols = ["VOO", "QQQ", "MOAT", "SMH", "AIQ", "PKB", "XLV"] as const;

function todayKst() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function PortfolioCreateForm() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"paper" | "live">("paper");
  const [startMode, setStartMode] = useState<"NEW_CAPITAL" | "EXISTING_HOLDINGS">("NEW_CAPITAL");

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMessage("");
    const body = {
      name: String(formData.get("name") || "").trim(),
      mode,
      startedOn: String(formData.get("startedOn")),
      startMode,
      cashUsd: String(formData.get("cashUsd") || "0"),
      cashKrw: String(formData.get("cashKrw") || "0"),
      fractionalShares: false,
      quantityStep: "1",
      feeBps: "0",
      unsettledProceedsSpendable: false,
      positions:
        startMode === "EXISTING_HOLDINGS"
          ? symbols.flatMap((symbol) => {
              const qty = String(formData.get(`qty-${symbol}`) || "");
              if (!qty || qty === "0") return [];
              return [{ symbol, qty, averageCostUsd: String(formData.get(`cost-${symbol}`) || "0"), strategy: { kind: "NEEDS_SETUP" as const } }];
            })
          : undefined,
    };
    const response = await fetch("/api/portfolio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok) {
      setMessage(payload?.error?.message ?? "만들지 못했습니다.");
      return;
    }
    router.push(`/portfolios/${payload.portfolioId}`);
    router.refresh();
  }

  return (
    <form action={onSubmit} className="space-y-4 border-t border-line pt-6">
      <h2 className="text-lg font-semibold text-navy">포트폴리오 추가</h2>
      <label className="block text-sm">
        이름
        <input name="name" required placeholder="예: 주간 ETF" className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
      </label>
      <label className="block text-sm">
        시작일
        <input name="startedOn" type="date" required defaultValue={todayKst()} className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
      </label>
      <label className="block text-sm">
        출발 예산 (USD)
        <input name="cashUsd" inputMode="decimal" required placeholder="0" className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
      </label>
      <label className="block text-sm">
        원화 현금 (선택)
        <input name="cashKrw" inputMode="decimal" defaultValue="0" className="mt-1 w-full border-b border-line bg-transparent px-0 py-2 outline-none" />
      </label>
      <div className="flex flex-wrap gap-2 text-sm">
        <button type="button" className={`px-3 py-1 ${mode === "paper" ? "bg-navy text-white" : "bg-paper"}`} onClick={() => setMode("paper")}>모의</button>
        <button type="button" className={`px-3 py-1 ${mode === "live" ? "bg-navy text-white" : "bg-paper"}`} onClick={() => setMode("live")}>실계좌</button>
        <button type="button" className={`px-3 py-1 ${startMode === "NEW_CAPITAL" ? "bg-teal text-white" : "bg-paper"}`} onClick={() => setStartMode("NEW_CAPITAL")}>새 자금</button>
        <button type="button" className={`px-3 py-1 ${startMode === "EXISTING_HOLDINGS" ? "bg-teal text-white" : "bg-paper"}`} onClick={() => setStartMode("EXISTING_HOLDINGS")}>기존 보유</button>
      </div>
      {startMode === "EXISTING_HOLDINGS" ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">수량만 넣으면 전략 상태는 나중에 설정합니다.</p>
          {symbols.map((symbol) => (
            <div key={symbol} className="grid grid-cols-[56px_1fr_1fr] gap-2 text-sm">
              <span className="self-center font-medium">{symbol}</span>
              <input name={`qty-${symbol}`} placeholder="수량" className="border-b border-line bg-transparent px-0 py-2 outline-none" />
              <input name={`cost-${symbol}`} placeholder="평균단가" className="border-b border-line bg-transparent px-0 py-2 outline-none" />
            </div>
          ))}
        </div>
      ) : null}
      {message ? <p className="text-sm text-navy" role="status">{message}</p> : null}
      <button disabled={busy} className="bg-navy px-4 py-3 text-sm font-medium text-white disabled:opacity-40" type="submit">
        만들기
      </button>
    </form>
  );
}
