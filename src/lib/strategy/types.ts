export type ProfitExitState =
  | "IDLE"
  | "ARMED_1"
  | "ARMED_2"
  | "ARMED_3"
  | "ARMED_4"
  | "CONFIRMED_1"
  | "CONFIRMED_2"
  | "CONFIRMED_3"
  | "CONFIRMED_4"
  | "EXIT_SIGNALLED"
  | "CLOSED";

export type StepStatus = "idle" | "open" | "done";

export type StepProgress = {
  status: StepStatus;
  targetQty: string | null;
  filledQty: string;
};

export type LotOrigin = "initial" | "reentry" | "topup";

export type LotState = {
  mainAdd15: StepProgress;
  mainAdd25: StepProgress;
  partial25: StepProgress;
  partial35: StepProgress;
  partial45: StepProgress;
  partial60: StepProgress;
  profitExit: ProfitExitState;
  pendingExit: boolean;
  halfStopped: boolean;
  halfStopCompleted: boolean;
  subTargetQty: string | null;
  subFirstPrice: string | null;
  subStepsDone: 0 | 1 | 2 | 3;
  subCancelled: boolean;
  lastProfitSoldAt: string | null;
};

export function idleStep(): StepProgress {
  return { status: "idle", targetQty: null, filledQty: "0" };
}

export function emptyLotState(): LotState {
  return {
    mainAdd15: idleStep(),
    mainAdd25: idleStep(),
    partial25: idleStep(),
    partial35: idleStep(),
    partial45: idleStep(),
    partial60: idleStep(),
    profitExit: "IDLE",
    pendingExit: false,
    halfStopped: false,
    halfStopCompleted: false,
    subTargetQty: null,
    subFirstPrice: null,
    subStepsDone: 0,
    subCancelled: false,
    lastProfitSoldAt: null,
  };
}

export type OrderSide = "buy" | "sell";

export type PlannedIntent = {
  symbol: string;
  side: OrderSide;
  quantity: string;
  lotId: string | null;
  reason: string;
  reasonCode: string;
  phase: 1 | 2 | 3;
  step: string;
  priority: number;
  cashRequired: string | null;
  referencePrice: string | null;
};
