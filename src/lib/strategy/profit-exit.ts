import { Decimal, dec } from "@/lib/money";
import type { ProfitExitState } from "./types";

export type ProfitSignal = "NONE" | "SELL_ALL";

type Stage = {
  level: 1 | 2 | 3 | 4;
  arm: Decimal;
  confirm: Decimal;
  floorArmed: Decimal;
  floorConfirmed: Decimal;
};

const STAGES: Stage[] = [
  { level: 1, arm: dec("1.00"), confirm: dec("1.05"), floorArmed: dec("0.95"), floorConfirmed: dec("1.00") },
  { level: 2, arm: dec("1.30"), confirm: dec("1.35"), floorArmed: dec("1.25"), floorConfirmed: dec("1.30") },
  { level: 3, arm: dec("1.50"), confirm: dec("1.55"), floorArmed: dec("1.45"), floorConfirmed: dec("1.50") },
  { level: 4, arm: dec("1.75"), confirm: dec("1.80"), floorArmed: dec("1.70"), floorConfirmed: dec("1.75") },
];

const FULL_EXIT = dec("2");

export function stageOf(state: ProfitExitState): Stage | null {
  const match = /^(ARMED|CONFIRMED)_([1-4])$/.exec(state);
  if (!match) return null;
  return STAGES[Number(match[2]) - 1] ?? null;
}

export function protectionFloor(state: ProfitExitState): Decimal | null {
  const stage = stageOf(state);
  if (!stage) return null;
  return state.startsWith("CONFIRMED") ? stage.floorConfirmed : stage.floorArmed;
}

/**
 * Weekly close only. Intraday highs are not an input and cannot confirm a stage.
 * A floor breach or +200% emits SELL_ALL and leaves EXIT_SIGNALLED until a fill closes the lot.
 */
export function stepProfitExit(
  state: ProfitExitState,
  returnRatio: Decimal,
): { state: ProfitExitState; signal: ProfitSignal } {
  if (state === "CLOSED") return { state, signal: "NONE" };
  if (state === "EXIT_SIGNALLED") return { state, signal: "SELL_ALL" };

  const floor = protectionFloor(state);
  if (floor && returnRatio.lte(floor)) {
    return { state: "EXIT_SIGNALLED", signal: "SELL_ALL" };
  }
  if (returnRatio.gte(FULL_EXIT)) {
    return { state: "EXIT_SIGNALLED", signal: "SELL_ALL" };
  }

  let highest = 0;
  for (const stage of STAGES) {
    if (returnRatio.gte(stage.arm)) highest = stage.level;
  }
  const current = stageOf(state)?.level ?? 0;
  const nextLevel = Math.max(current, highest);
  if (nextLevel === 0) return { state: "IDLE", signal: "NONE" };

  const next = STAGES[nextLevel - 1];
  if (!next) return { state, signal: "NONE" };
  const stayedConfirmed = state === `CONFIRMED_${nextLevel}`;
  const confirmed = stayedConfirmed || returnRatio.gte(next.confirm);
  const nextState = `${confirmed ? "CONFIRMED" : "ARMED"}_${nextLevel}` as ProfitExitState;
  return { state: nextState, signal: "NONE" };
}

export function replayProfitExit(
  anchor: Decimal,
  closes: string[],
  initial: ProfitExitState = "IDLE",
): { signals: ProfitSignal[]; state: ProfitExitState } {
  let state = initial;
  const signals: ProfitSignal[] = [];
  for (const close of closes) {
    const ratio = dec(close).div(anchor).minus(1);
    const stepped = stepProfitExit(state, ratio);
    state = stepped.state;
    signals.push(stepped.signal);
  }
  return { signals, state };
}
