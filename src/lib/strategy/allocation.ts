import { Decimal, dec } from "@/lib/money";
import { strategyConfig, type Symbol, weightOf } from "./config";

export function discretionaryBudget(input: {
  totalAssets: Decimal;
  cash: Decimal;
  availableCash: Decimal;
}): Decimal {
  const cap = input.totalAssets.mul(strategyConfig.weeklyDiscretionaryCap);
  const surplusOverCashTarget = Decimal.max(
    0,
    input.cash.minus(input.totalAssets.mul(strategyConfig.targetCashRatio)),
  );
  return Decimal.min(cap, surplusOverCashTarget, Decimal.max(0, input.availableCash));
}

export function remainingDiscretionaryCap(input: {
  originalCap: Decimal;
  spent: Decimal;
  reserved: Decimal;
  recalculatedBudget: Decimal;
}): Decimal {
  const untouched = Decimal.max(0, input.originalCap.minus(input.spent).minus(input.reserved));
  return Decimal.min(untouched, Decimal.max(0, input.recalculatedBudget));
}

export function deficitOf(totalAssets: Decimal, marketValue: Decimal, symbol: Symbol): Decimal {
  return Decimal.max(0, totalAssets.mul("0.70").mul(weightOf(symbol)).minus(marketValue));
}

export type TopupInput = {
  hasShares: boolean;
  daysSinceLastProfit: number | null;
  trendPass: boolean;
  positiveDeficit: boolean;
  sellSignalThisSession: boolean;
};

export function topupEligible(input: TopupInput): boolean {
  if (!input.trendPass || !input.positiveDeficit || input.sellSignalThisSession) return false;
  if (!input.hasShares) return true;
  if (input.daysSinceLastProfit == null) return true;
  return input.daysSinceLastProfit >= strategyConfig.topupCooldownCalendarDays;
}

export function allocateDiscretionary(input: {
  budget: Decimal;
  deficits: { symbol: Symbol; deficit: Decimal }[];
}): { symbol: Symbol; notional: Decimal }[] {
  const eligible = input.deficits.filter((item) => item.deficit.gt(0));
  const sum = eligible.reduce((total, item) => total.plus(item.deficit), dec(0));
  if (sum.lte(0) || input.budget.lte(0)) return [];
  const deploy = Decimal.min(input.budget, sum);
  return eligible.map((item) => ({
    symbol: item.symbol,
    notional: deploy.mul(item.deficit).div(sum),
  }));
}

export function applyQuantityRatios(
  shares: Decimal,
  ratios: Decimal[],
  fractionalAllowed: boolean,
  step = dec(1),
): Decimal {
  let quantity = shares;
  for (const ratio of ratios) {
    const raw = quantity.mul(ratio);
    const delta = fractionalAllowed ? raw : raw.div(step).floor().mul(step);
    quantity = quantity.plus(delta);
  }
  return quantity;
}

export function applySellRatios(
  shares: Decimal,
  ratios: Decimal[],
  fractionalAllowed: boolean,
  step = dec(1),
): Decimal {
  let quantity = shares;
  for (const ratio of ratios) {
    const raw = quantity.mul(ratio);
    const delta = fractionalAllowed ? raw : raw.div(step).floor().mul(step);
    quantity = quantity.minus(delta);
  }
  return quantity;
}
