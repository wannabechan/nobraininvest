import { Decimal, dec } from "@/lib/money";

export function simpleMovingAverage(
  closes: Decimal[],
  endIndex: number,
  period: number,
): Decimal | null {
  const start = endIndex - period + 1;
  if (start < 0 || endIndex >= closes.length) return null;
  let sum = dec(0);
  for (let index = start; index <= endIndex; index += 1) {
    sum = sum.plus(closes[index] ?? 0);
  }
  return sum.div(period);
}

export type TrendResult = {
  pass: boolean;
  reason: "추세 통과" | "추세 조건 미통과" | "이력 부족";
};

/**
 * Last three completed closes must each satisfy
 * close > SMA50 > SMA200 and SMA200(t) > SMA200(t-20).
 * 222 completed bars is the minimum that makes those windows exist.
 * Missing sessions are not forward-filled; the caller passes only real closes.
 */
export function evaluateTrend(closes: string[]): TrendResult {
  if (closes.length < 222) {
    return { pass: false, reason: "이력 부족" };
  }
  const series = closes.map((close) => dec(close));
  const start = series.length - 3;
  for (let index = start; index < series.length; index += 1) {
    const sma50 = simpleMovingAverage(series, index, 50);
    const sma200 = simpleMovingAverage(series, index, 200);
    const sma200Prior = simpleMovingAverage(series, index - 20, 200);
    const close = series[index];
    if (!sma50 || !sma200 || !sma200Prior || !close) {
      return { pass: false, reason: "이력 부족" };
    }
    const pass = close.gt(sma50) && sma50.gt(sma200) && sma200.gt(sma200Prior);
    if (!pass) return { pass: false, reason: "추세 조건 미통과" };
  }
  return { pass: true, reason: "추세 통과" };
}

export function returnRatio(close: Decimal, anchor: Decimal): Decimal {
  if (anchor.lte(0)) {
    throw new Error("anchor must be positive");
  }
  return close.div(anchor).minus(1);
}
