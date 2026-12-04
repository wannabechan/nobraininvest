import { Decimal, dec } from "@/lib/money";

export function simpleTotalReturn(startEquity: Decimal, endEquity: Decimal): Decimal | null {
  if (startEquity.lte(0) || endEquity.lt(0)) return null;
  return endEquity.div(startEquity).minus(1);
}

export function amountProfit(input: { currentTotal: Decimal; externalDeposits: Decimal; externalWithdrawals: Decimal }): Decimal {
  return input.currentTotal.plus(input.externalWithdrawals).minus(input.externalDeposits);
}

export function modifiedDietz(input: {
  startValue: Decimal;
  endValue: Decimal;
  flows: { amount: Decimal; dayFraction: Decimal }[];
}): { value: Decimal; label: "Modified Dietz" } | null {
  const weighted = input.flows.reduce((sum, flow) => sum.plus(flow.amount.mul(dec(1).minus(flow.dayFraction))), dec(0));
  const netFlow = input.flows.reduce((sum, flow) => sum.plus(flow.amount), dec(0));
  const denominator = input.startValue.plus(weighted);
  if (denominator.eq(0)) return null;
  return { value: input.endValue.minus(input.startValue).minus(netFlow).div(denominator), label: "Modified Dietz" };
}

export function csvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const guarded = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n]/.test(guarded)) return `"${guarded.replaceAll('"', '""')}"`;
  return guarded;
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null>>): string {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) lines.push(row.map(csvCell).join(","));
  return lines.join("\n");
}

export function applySplitRatio(input: {
  quantity: Decimal;
  anchor: Decimal | null;
  subTargetQty: Decimal | null;
  subFirstPrice: Decimal | null;
  ratio: Decimal;
}): { quantity: Decimal; anchor: Decimal | null; subTargetQty: Decimal | null; subFirstPrice: Decimal | null } {
  if (input.ratio.lte(0)) throw new Error("split ratio must be positive");
  return {
    quantity: input.quantity.mul(input.ratio),
    anchor: input.anchor ? input.anchor.div(input.ratio) : null,
    subTargetQty: input.subTargetQty ? input.subTargetQty.mul(input.ratio) : null,
    subFirstPrice: input.subFirstPrice ? input.subFirstPrice.div(input.ratio) : null,
  };
}
