import { Decimal, dec, floorToStep } from "@/lib/money";

export function subRestoreQuantities(actualHalfStopSoldQty: Decimal): [Decimal, Decimal, Decimal] {
  if (actualHalfStopSoldQty.lt(0)) {
    throw new Error("sold quantity cannot be negative");
  }
  const first = actualHalfStopSoldQty.mul("0.30");
  const second = actualHalfStopSoldQty.mul("0.30");
  const third = actualHalfStopSoldQty.minus(first).minus(second);
  return [first, second, third];
}

export type SubStep = 0 | 1 | 2 | 3;

export function nextSubBuy(input: {
  subCancelled: boolean;
  subStepsDone: SubStep;
  subTargetQty: Decimal | null;
  subFirstPrice: Decimal | null;
  weeklyClose: Decimal;
  trendPass: boolean;
  quantityStep: Decimal;
  fractionalShares: boolean;
}): { step: 1 | 2 | 3; quantity: Decimal } | null {
  if (input.subCancelled || !input.subTargetQty || input.subStepsDone >= 3) return null;
  if (!input.trendPass) return null;
  const [first, second, third] = subRestoreQuantities(input.subTargetQty);
  const quantities = [first, second, third];
  const step = (input.subStepsDone + 1) as 1 | 2 | 3;
  if (step === 2) {
    if (!input.subFirstPrice || input.weeklyClose.lt(input.subFirstPrice.mul("1.05"))) return null;
  }
  if (step === 3) {
    if (!input.subFirstPrice || input.weeklyClose.lt(input.subFirstPrice.mul("1.10"))) return null;
  }
  const raw = quantities[step - 1] ?? dec(0);
  const quantity = input.fractionalShares ? raw : floorToStep(raw, input.quantityStep);
  if (quantity.lte(0)) return null;
  return { step, quantity };
}
