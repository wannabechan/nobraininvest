import { createHash } from "node:crypto";
import rawConfig from "./strategy-config.json";
import { Decimal, dec } from "@/lib/money";

export const SYMBOLS = ["VOO", "QQQ", "MOAT", "SMH", "AIQ", "PKB", "XLV"] as const;
export type Symbol = (typeof SYMBOLS)[number];
export type StrategyName = "nostoploss2" | "stoploss2";

export type StrategyConfig = {
  scheduleVersion: "investtime0";
  strategySetVersion: string;
  timezone: "Asia/Seoul";
  executionStart: "23:30";
  executionDurationMinutes: number;
  executionWeekday: "MONDAY";
  initialEquityRatio: string;
  targetCashRatio: string;
  weeklyDiscretionaryCap: string;
  topupCooldownCalendarDays: number;
  weights: Record<Symbol, string>;
  strategies: Record<Symbol, StrategyName>;
};

export const strategyConfig = rawConfig as StrategyConfig;

export function configCanonicalJson(): string {
  return JSON.stringify(strategyConfig);
}

export function configHash(): string {
  return createHash("sha256").update(configCanonicalJson()).digest("hex");
}

export function weightOf(symbol: Symbol): Decimal {
  return dec(strategyConfig.weights[symbol]);
}

export function weightsSum(): Decimal {
  return SYMBOLS.reduce((sum, symbol) => sum.plus(weightOf(symbol)), dec(0));
}

export function targetEquityValue(totalAssets: Decimal, symbol: Symbol): Decimal {
  return totalAssets.mul("0.70").mul(weightOf(symbol));
}

export function initialBuyNotional(totalCapital: Decimal, symbol: Symbol): Decimal {
  return totalCapital.mul(strategyConfig.initialEquityRatio).mul(weightOf(symbol));
}

export function isSymbol(value: string): value is Symbol {
  return (SYMBOLS as readonly string[]).includes(value);
}
