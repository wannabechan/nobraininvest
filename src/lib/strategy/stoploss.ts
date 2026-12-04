import { Decimal, dec, floorToStep } from "@/lib/money";
import type { StrategyName } from "./config";

export type StopAction = "NONE" | "SELL_HALF" | "SELL_ALL";

export function stopLossAction(input: {
  strategy: StrategyName;
  returnRatio: Decimal;
  quantity: Decimal;
  lastMainAddCompleted: boolean;
  halfStopCompleted: boolean;
  quantityStep: Decimal;
  fractionalShares: boolean;
}): { action: StopAction; quantity: Decimal } {
  if (input.strategy !== "stoploss2") {
    return { action: "NONE", quantity: dec(0) };
  }
  if (!input.lastMainAddCompleted && !input.halfStopCompleted) {
    return { action: "NONE", quantity: dec(0) };
  }
  if (input.returnRatio.lte("-0.40")) {
    return { action: "SELL_ALL", quantity: input.quantity };
  }
  if (!input.halfStopCompleted && input.returnRatio.lte("-0.30")) {
    const raw = input.quantity.mul("0.50");
    const quantity = input.fractionalShares ? raw : floorToStep(raw, input.quantityStep);
    if (quantity.lte(0)) return { action: "NONE", quantity: dec(0) };
    return { action: "SELL_HALF", quantity };
  }
  return { action: "NONE", quantity: dec(0) };
}
