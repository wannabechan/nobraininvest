import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export function dec(value: Decimal.Value): Decimal {
  return new Decimal(value);
}

export function floorToStep(quantity: Decimal, step: Decimal): Decimal {
  if (step.lte(0)) {
    throw new Error("quantity step must be positive");
  }
  return quantity.div(step).floor().mul(step);
}

export function feeAmount(notional: Decimal, feeBps: Decimal): Decimal {
  if (feeBps.lt(0)) {
    throw new Error("fee bps cannot be negative");
  }
  return notional.mul(feeBps).div(10_000);
}

export function formatUsd(value: Decimal.Value | null | undefined): string {
  if (value == null || value === "") return "—";
  const amount = dec(value);
  if (!amount.isFinite()) return "—";
  const negative = amount.isNeg();
  const [whole, fraction] = amount.abs().toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${grouped}.${fraction}`;
}

export function formatQty(value: Decimal.Value | null | undefined): string {
  if (value == null || value === "") return "—";
  const amount = dec(value);
  if (amount.isZero()) return "0";
  return amount.toFixed(8).replace(/\.?0+$/, "");
}

export function formatPctRatio(value: Decimal.Value | null | undefined): string {
  if (value == null || value === "") return "—";
  const points = dec(value).mul(100);
  const sign = points.gt(0) ? "+" : "";
  return `${sign}${points.toFixed(2)}%`;
}

export function formatKrw(value: Decimal.Value | null | undefined): string {
  if (value == null || value === "") return "—";
  const amount = dec(value);
  const negative = amount.isNeg();
  const whole = amount.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${whole}원`;
}
