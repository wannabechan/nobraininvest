import { describe, expect, it } from "vitest";
import fixture from "../../Weekly_Portfolio_New_Project_Spec/tests/fixtures/strategy-cases.json";
import { discretionaryBudget, applyQuantityRatios, applySellRatios, remainingDiscretionaryCap, topupEligible } from "@/lib/strategy/allocation";
import { weightsSum, initialBuyNotional, SYMBOLS } from "@/lib/strategy/config";
import { evaluateTrend } from "@/lib/strategy/indicators";
import { replayProfitExit, stepProfitExit } from "@/lib/strategy/profit-exit";
import { kstWindowForDate, resolveInvestWindow, signalSessionDate } from "@/lib/strategy/schedule";
import { stopLossAction } from "@/lib/strategy/stoploss";
import { subRestoreQuantities } from "@/lib/strategy/sub-buy";
import { dec } from "@/lib/money";
import { csvCell, applySplitRatio, simpleTotalReturn, amountProfit } from "@/lib/ledger/accounting";
import { checkPasswordPolicy, codePointLength } from "@/lib/auth/password-policy";
import { parseAllowlist } from "@/lib/auth/allowlist";
import { adminTokenStatus, checkAdminToken } from "@/lib/auth/admin-token";

describe("strategy fixtures", () => {
  it("matches the synthetic budget, quantity, profit, sub, and topup cases", () => {
    for (const item of fixture.cases) {
      if (item.id === "cash_50_to_45" || item.id === "near_target" || item.id === "below_target") {
        const budget = discretionaryBudget({
          totalAssets: dec(item.input.totalAssets as string),
          cash: dec(item.input.cash as string),
          availableCash: dec(item.input.availableCash as string),
        });
        expect(budget.toFixed(), item.id).toBe(dec(item.expected.budgetIncludingFees as string).toFixed());
      }
      if (item.id === "sequential_adds") {
        const result = applyQuantityRatios(dec("100"), [dec("0.10"), dec("0.25")], true);
        expect(result.toFixed()).toBe("137.5");
      }
      if (item.id === "sequential_profits") {
        const result = applySellRatios(dec("100"), [dec("0.10"), dec("0.20"), dec("0.30"), dec("0.40")], true);
        expect(result.toFixed()).toBe("30.24");
      }
      if (item.id === "profit_unconfirmed_floor" || item.id === "profit_confirmed_floor" || item.id === "higher_stage") {
        const replay = replayProfitExit(dec(item.input.anchor as string), item.input.completedWeeklyCloses as string[]);
        expect(replay.signals).toEqual(item.expected.signals);
      }
      if (item.id === "sub_quantities") {
        const [first, second, third] = subRestoreQuantities(dec("50"));
        expect([first.toFixed(), second.toFixed(), third.toFixed()]).toEqual(["15", "15", "20"]);
      }
      if (item.id === "topup_wait" || item.id === "topup_wait_complete") {
        const input = item.input as { hasShares: boolean; daysSinceLastProfit: number; trendPass: boolean; positiveDeficit?: boolean; sellSignalThisSession?: boolean };
        expect(
          topupEligible({
            hasShares: input.hasShares,
            daysSinceLastProfit: input.daysSinceLastProfit,
            trendPass: input.trendPass,
            positiveDeficit: input.positiveDeficit ?? true,
            sellSignalThisSession: input.sellSignalThisSession ?? false,
          }),
        ).toBe(item.expected.topupEligible);
      }
    }
  });
});

describe("strategy boundaries", () => {
  it("splits 20,000,000 into half equity and weights that sum to 1", () => {
    expect(weightsSum().toFixed()).toBe("1");
    const notionals = SYMBOLS.map((symbol) => initialBuyNotional(dec("20000000"), symbol));
    const equity = notionals.reduce((sum, value) => sum.plus(value), dec(0));
    expect(equity.toFixed()).toBe("10000000");
  });

  it("does not raise a frozen weekly cap", () => {
    const next = remainingDiscretionaryCap({
      originalCap: dec("1000000"),
      spent: dec("200000"),
      reserved: dec("0"),
      recalculatedBudget: dec("1500000"),
    });
    expect(next.toFixed()).toBe("800000");
  });

  it("sells on the protective floor and ignores an intraday high", () => {
    expect(stepProfitExit("IDLE", dec("1.30")).state).toBe("ARMED_2");
    expect(stepProfitExit("ARMED_2", dec("1.25")).signal).toBe("SELL_ALL");
    expect(stepProfitExit("CONFIRMED_2", dec("1.30")).signal).toBe("SELL_ALL");
    expect(stepProfitExit("IDLE", dec("1.20")).state).toBe("CONFIRMED_1");
  });

  it("stops only stoploss2 after the final add", () => {
    const half = stopLossAction({
      strategy: "stoploss2",
      returnRatio: dec("-0.30"),
      quantity: dec("100"),
      lastMainAddCompleted: true,
      halfStopCompleted: false,
      quantityStep: dec("1"),
      fractionalShares: true,
    });
    expect(half.action).toBe("SELL_HALF");
    const full = stopLossAction({
      strategy: "stoploss2",
      returnRatio: dec("-0.40"),
      quantity: dec("50"),
      lastMainAddCompleted: true,
      halfStopCompleted: true,
      quantityStep: dec("1"),
      fractionalShares: true,
    });
    expect(full.action).toBe("SELL_ALL");
    const blocked = stopLossAction({
      strategy: "nostoploss2",
      returnRatio: dec("-0.50"),
      quantity: dec("100"),
      lastMainAddCompleted: true,
      halfStopCompleted: false,
      quantityStep: dec("1"),
      fractionalShares: true,
    });
    expect(blocked.action).toBe("NONE");
  });

  it("rejects a short price history instead of filling the moving average", () => {
    expect(evaluateTrend(Array.from({ length: 221 }, () => "100")).reason).toBe("이력 부족");
  });

  it("keeps the Korea 23:30 window across US daylight saving and rolls a Monday holiday", () => {
    const winter = kstWindowForDate("2026-03-02");
    const summer = kstWindowForDate("2026-03-09");
    expect(winter.startKst.endsWith("23:30")).toBe(true);
    expect(summer.startKst.endsWith("23:30")).toBe(true);
    expect(winter.startUtc.endsWith("14:30:00.000Z")).toBe(true);
    expect(summer.startUtc.endsWith("14:30:00.000Z")).toBe(true);
    const days = new Set(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    const rolled = resolveInvestWindow("2026-12-07", days);
    expect(rolled?.executionDate).toBe("2026-12-08");
    expect(rolled?.rolledBecause).toBe("미국 월요일 휴장");
    const trading = new Set(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-07"]);
    expect(signalSessionDate("2026-12-07", trading)).toBe("2026-12-03");
  });

  it("adjusts a split once in the pure function", () => {
    const split = applySplitRatio({ quantity: dec("10"), anchor: dec("100"), subTargetQty: dec("4"), subFirstPrice: dec("80"), ratio: dec("2") });
    expect(split.quantity.toFixed()).toBe("20");
    expect(split.anchor?.toFixed()).toBe("50");
    expect(split.subTargetQty?.toFixed()).toBe("8");
  });

  it("does not treat an external withdrawal as an investment loss", () => {
    const profit = amountProfit({ currentTotal: dec("90"), externalDeposits: dec("100"), externalWithdrawals: dec("20") });
    expect(profit.toFixed()).toBe("10");
    expect(simpleTotalReturn(dec("100"), dec("110"))?.toFixed()).toBe("0.1");
  });

  it("guards spreadsheet formulas in csv cells", () => {
    expect(csvCell("=1+1").startsWith("'")).toBe(true);
  });
});

describe("auth policy", () => {
  it("rejects short, oversized, and common passwords without trimming", () => {
    expect(checkPasswordPolicy("short-password").ok).toBe(false);
    expect(checkPasswordPolicy(`${"가".repeat(129)}`).ok).toBe(false);
    expect(codePointLength("한글 비밀번호 예시입니다")).toBe(13);
    expect(checkPasswordPolicy("  아주 긴 비밀번호 문장  ", "owner@example.com").ok).toBe(true);
    expect(checkPasswordPolicy("123456789012345").ok).toBe(false);
  });

  it("rejects a broken allowlist and accepts an exact email", () => {
    expect(parseAllowlist("").ok).toBe(false);
    expect(parseAllowlist("owner@example.com, bad").ok).toBe(false);
    const list = parseAllowlist("Owner@Example.com, partner@example.com");
    expect(list.ok && list.emails.has("owner@example.com")).toBe(true);
    expect(list.ok && list.emails.has("partner@example.com")).toBe(true);
  });

  it("reads comma-separated addresses from ADMIN_EMAIL", () => {
    const previous = process.env.ADMIN_EMAIL;
    process.env.ADMIN_EMAIL = "Owner@Example.com, partner@example.com";
    const list = parseAllowlist();
    expect(list.ok && list.emails.size).toBe(2);
    if (previous == null) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previous;
  });

  it("fails closed when the admin token is missing", () => {
    const previous = process.env.ADMIN_PWTOKEN;
    delete process.env.ADMIN_PWTOKEN;
    expect(checkAdminToken("anything")).toBe("not_configured");
    process.env.ADMIN_PWTOKEN = previous;
  });

  it("accepts a password-length admin token and rejects a shorter one", () => {
    const previous = process.env.ADMIN_PWTOKEN;
    process.env.ADMIN_PWTOKEN = "simplepw";
    expect(checkAdminToken("simplepw")).toBe("match");
    expect(checkAdminToken("simplepW")).toBe("mismatch");
    process.env.ADMIN_PWTOKEN = "short";
    expect(checkAdminToken("short")).toBe("not_configured");
    process.env.ADMIN_PWTOKEN = " simplepw";
    expect(adminTokenStatus()).toBe("missing");
    if (previous == null) delete process.env.ADMIN_PWTOKEN;
    else process.env.ADMIN_PWTOKEN = previous;
  });
});
