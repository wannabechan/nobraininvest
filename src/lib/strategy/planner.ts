import { Decimal, dec, feeAmount, floorToStep } from "@/lib/money";
import { deficitOf, discretionaryBudget, remainingDiscretionaryCap, topupEligible } from "./allocation";
import { initialBuyNotional, strategyConfig, type StrategyName, type Symbol, isSymbol } from "./config";
import { returnRatio } from "./indicators";
import { stepProfitExit } from "./profit-exit";
import { calendarDaysBetween } from "./schedule";
import { stopLossAction } from "./stoploss";
import { nextSubBuy } from "./sub-buy";
import {
  emptyLotState,
  type LotState,
  type PlannedIntent,
  type StepProgress,
} from "./types";

export type PlannerLot = {
  id: string;
  symbol: string;
  origin: "initial" | "reentry" | "topup";
  anchor: string | null;
  anchorPending: boolean;
  quantity: string;
  createdAt: string;
  state: LotState;
};

export type PlannerInput = {
  lots: PlannerLot[];
  weeklyClose: Record<string, string | null>;
  referencePrice: Record<string, string | null>;
  marketValue: Record<string, string>;
  totalAssets: string;
  cash: string;
  availableCash: string;
  feeBps: string;
  quantityStep: string;
  fractionalShares: boolean;
  minOrderNotional: string;
  trendPass: Record<string, boolean>;
  allowInitialEntry: boolean;
  originalDiscretionaryCap: string | null;
  discretionarySpent: string;
  discretionaryReserved: string;
  asOfIso: string;
  lastProfitSoldAt: Record<string, string | null>;
  strategies: Record<string, StrategyName>;
};

export type MarketUpdate = {
  lotId: string;
  profitExit: LotState["profitExit"];
  pendingExit: boolean;
};

export type PlanResult = {
  orders: PlannedIntent[];
  blocked: string[];
  marketUpdates: MarketUpdate[];
  discretionaryCap: string;
  discretionaryBudget: string;
  sellSymbols: string[];
};

const PARTIALS: { key: keyof LotState; ratio: string; trigger: string; code: string }[] = [
  { key: "partial25", ratio: "0.10", trigger: "0.25", code: "PARTIAL_25" },
  { key: "partial35", ratio: "0.20", trigger: "0.35", code: "PARTIAL_35" },
  { key: "partial45", ratio: "0.30", trigger: "0.45", code: "PARTIAL_45" },
  { key: "partial60", ratio: "0.40", trigger: "0.60", code: "PARTIAL_60" },
];

function stepOf(state: LotState, key: keyof LotState): StepProgress {
  return state[key] as StepProgress;
}

function sized(raw: Decimal, step: Decimal, fractional: boolean): Decimal {
  return fractional ? raw : floorToStep(raw, step);
}

function sortLots(lots: PlannerLot[]): PlannerLot[] {
  return [...lots].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.symbol.localeCompare(b.symbol) || a.id.localeCompare(b.id));
}

export function planWeek(input: PlannerInput): PlanResult {
  const step = dec(input.quantityStep);
  const feeBps = dec(input.feeBps);
  const minNotional = dec(input.minOrderNotional);
  const blocked: string[] = [];
  const orders: PlannedIntent[] = [];
  const marketUpdates: MarketUpdate[] = [];
  const sellSymbols = new Set<string>();
  let priority = 0;
  let available = dec(input.availableCash);

  const push = (order: Omit<PlannedIntent, "priority"> & { priority?: number }) => {
    orders.push({ ...order, priority: order.priority ?? priority });
    priority += 1;
  };

  for (const lot of sortLots(input.lots)) {
    if (lot.anchorPending || !lot.anchor) {
      blocked.push(`${lot.symbol} 묶음 ${lot.id}: 진입 주문이 끝나기 전에는 다음 전략을 계산하지 않습니다.`);
      continue;
    }
    const closeRaw = input.weeklyClose[lot.symbol];
    if (!closeRaw) {
      blocked.push(`${lot.symbol}: 완료된 주간 종가가 없어 신호를 만들지 않습니다.`);
      continue;
    }
    const close = dec(closeRaw);
    const anchor = dec(lot.anchor);
    const ratio = returnRatio(close, anchor);
    const advanced = stepProfitExit(lot.state.profitExit, ratio);
    marketUpdates.push({
      lotId: lot.id,
      profitExit: advanced.state,
      pendingExit: advanced.signal === "SELL_ALL" || lot.state.pendingExit,
    });

    const strategy = input.strategies[lot.symbol] ?? "nostoploss2";
    const qty = dec(lot.quantity);
    if (qty.lte(0)) continue;

    const fullExit = advanced.signal === "SELL_ALL" || lot.state.pendingExit;
    if (fullExit) {
      sellSymbols.add(lot.symbol);
      push({
        symbol: lot.symbol,
        side: "sell",
        quantity: qty.toFixed(),
        lotId: lot.id,
        reason: "잔여 전량 익절 또는 미실행 전량 매도 신호",
        reasonCode: "EXIT_ALL",
        phase: 1,
        step: "exit_all",
        cashRequired: null,
        referencePrice: closeRaw,
      });
      continue;
    }

    const stop = stopLossAction({
      strategy,
      returnRatio: ratio,
      quantity: qty,
      lastMainAddCompleted: lot.state.mainAdd25.status === "done",
      halfStopCompleted: lot.state.halfStopCompleted,
      quantityStep: step,
      fractionalShares: input.fractionalShares,
    });
    if (stop.action === "SELL_ALL") {
      sellSymbols.add(lot.symbol);
      push({
        symbol: lot.symbol,
        side: "sell",
        quantity: qty.toFixed(),
        lotId: lot.id,
        reason: "stoploss2 기준가 대비 -40% 전량 손절",
        reasonCode: "STOP_ALL",
        phase: 1,
        step: "stop_all",
        cashRequired: null,
        referencePrice: closeRaw,
      });
      continue;
    }
    if (stop.action === "SELL_HALF") {
      sellSymbols.add(lot.symbol);
      push({
        symbol: lot.symbol,
        side: "sell",
        quantity: stop.quantity.toFixed(),
        lotId: lot.id,
        reason: "stoploss2 기준가 대비 -30% 절반 손절",
        reasonCode: "STOP_HALF",
        phase: 1,
        step: "stop_half",
        cashRequired: null,
        referencePrice: closeRaw,
      });
    }

    if (stop.action === "NONE" && ratio.gt(0)) {
      let running = qty;
      for (const partial of PARTIALS) {
        const progress = stepOf(lot.state, partial.key);
        if (progress.status !== "idle") continue;
        if (ratio.lt(partial.trigger)) continue;
        const raw = running.mul(partial.ratio);
        const quantity = sized(raw, step, input.fractionalShares);
        if (quantity.lte(0) || quantity.gt(running)) {
          blocked.push(`${lot.symbol} ${partial.code}: 최소 주문 수량에 못 미쳐 이월합니다.`);
          continue;
        }
        sellSymbols.add(lot.symbol);
        push({
          symbol: lot.symbol,
          side: "sell",
          quantity: quantity.toFixed(),
          lotId: lot.id,
          reason: `부분 익절 ${dec(partial.trigger).mul(100).toFixed(0)}%`,
          reasonCode: partial.code,
          phase: 1,
          step: partial.code,
          cashRequired: null,
          referencePrice: closeRaw,
        });
        running = running.minus(quantity);
      }
    }

    const mainBlocked = lot.state.mainAdd25.status === "done" || lot.state.halfStopped || lot.state.halfStopCompleted;
    if (!mainBlocked && ratio.lte("-0.15")) {
      let running = qty;
      const adds: { key: "mainAdd15" | "mainAdd25"; ratio: string; trigger: string; code: string }[] = [
        { key: "mainAdd15", ratio: "0.10", trigger: "-0.15", code: "MAIN_ADD_15" },
        { key: "mainAdd25", ratio: "0.25", trigger: "-0.25", code: "MAIN_ADD_25" },
      ];
      for (const add of adds) {
        const progress = lot.state[add.key];
        if (progress.status !== "idle") continue;
        if (ratio.gt(add.trigger)) continue;
        const quantity = sized(running.mul(add.ratio), step, input.fractionalShares);
        const price = input.referencePrice[lot.symbol];
        if (!price) {
          blocked.push(`${lot.symbol} ${add.code}: 참고가격이 없어 수량을 확정하지 않습니다.`);
          continue;
        }
        if (quantity.lte(0)) {
          blocked.push(`${lot.symbol} ${add.code}: 최소 주문 수량에 못 미쳐 이월합니다.`);
          continue;
        }
        const notional = quantity.mul(price);
        if (notional.lt(minNotional)) {
          blocked.push(`${lot.symbol} ${add.code}: 최소 주문금액에 못 미쳐 이월합니다.`);
          continue;
        }
        const cost = notional.plus(feeAmount(notional, feeBps));
        if (cost.gt(available)) {
          blocked.push(`${lot.symbol} ${add.code}: 가용 현금이 부족해 주문 전체를 보류합니다.`);
          continue;
        }
        available = available.minus(cost);
        push({
          symbol: lot.symbol,
          side: "buy",
          quantity: quantity.toFixed(),
          lotId: lot.id,
          reason: add.code === "MAIN_ADD_15" ? "기준가 대비 -15% 추가 매수" : "기준가 대비 -25% 추가 매수",
          reasonCode: add.code,
          phase: 2,
          step: add.code,
          cashRequired: cost.toFixed(),
          referencePrice: price,
        });
        running = running.plus(quantity);
      }
    }

    if (!lot.state.subCancelled && lot.state.halfStopCompleted && lot.state.subTargetQty) {
      const sub = nextSubBuy({
        subCancelled: lot.state.subCancelled,
        subStepsDone: lot.state.subStepsDone,
        subTargetQty: dec(lot.state.subTargetQty),
        subFirstPrice: lot.state.subFirstPrice ? dec(lot.state.subFirstPrice) : null,
        weeklyClose: close,
        trendPass: input.trendPass[lot.symbol] === true,
        quantityStep: step,
        fractionalShares: input.fractionalShares,
      });
      if (sub) {
        const price = input.referencePrice[lot.symbol];
        if (!price) {
          blocked.push(`${lot.symbol} SUB_${sub.step}: 참고가격이 없어 수량을 확정하지 않습니다.`);
        } else {
          const notional = sub.quantity.mul(price);
          const cost = notional.plus(feeAmount(notional, feeBps));
          if (cost.gt(available)) {
            blocked.push(`${lot.symbol} SUB_${sub.step}: 가용 현금이 부족해 주문 전체를 보류합니다.`);
          } else {
            available = available.minus(cost);
            push({
              symbol: lot.symbol,
              side: "buy",
              quantity: sub.quantity.toFixed(),
              lotId: lot.id,
              reason: `절반 손절 복원 ${sub.step}단계`,
              reasonCode: `SUB_${sub.step}`,
              phase: 2,
              step: `SUB_${sub.step}`,
              cashRequired: cost.toFixed(),
              referencePrice: price,
            });
          }
        }
      }
    }
  }

  const totalAssets = dec(input.totalAssets);
  const freshBudget = discretionaryBudget({
    totalAssets,
    cash: dec(input.cash),
    availableCash: available,
  });
  const cap = input.originalDiscretionaryCap
    ? remainingDiscretionaryCap({
        originalCap: dec(input.originalDiscretionaryCap),
        spent: dec(input.discretionarySpent),
        reserved: dec(input.discretionaryReserved),
        recalculatedBudget: freshBudget,
      })
    : freshBudget;

  const deficits: { symbol: Symbol; deficit: Decimal }[] = [];
  for (const symbol of Object.keys(strategyConfig.weights) as Symbol[]) {
    const hasShares = input.lots.some((lot) => lot.symbol === symbol && dec(lot.quantity).gt(0));
    const sellSignal = sellSymbols.has(symbol);
    const trend = input.allowInitialEntry || input.trendPass[symbol] === true;
    const value = dec(input.marketValue[symbol] ?? "0");
    const deficit = deficitOf(totalAssets, value, symbol);
    const lastProfit = input.lastProfitSoldAt[symbol] ?? null;
    const days = lastProfit ? calendarDaysBetween(lastProfit, input.asOfIso) : null;
    const eligible = topupEligible({
      hasShares,
      daysSinceLastProfit: days,
      trendPass: trend,
      positiveDeficit: deficit.gt(0),
      sellSignalThisSession: sellSignal,
    });
    if (!eligible) continue;
    deficits.push({ symbol, deficit });
  }

  const sumDeficit = deficits.reduce((total, item) => total.plus(item.deficit), dec(0));
  const deploy = Decimal.min(cap, sumDeficit);
  let budgetLeft = cap;
  if (deploy.gt(0) && sumDeficit.gt(0)) {
    for (const item of deficits) {
      const notional = deploy.mul(item.deficit).div(sumDeficit);
      const priceRaw = input.referencePrice[item.symbol];
      if (!priceRaw) {
        blocked.push(`${item.symbol} 보충/재진입: 참고가격이 없어 수량을 확정하지 않습니다.`);
        continue;
      }
      const price = dec(priceRaw);
      const quantity = sized(notional.div(price), step, input.fractionalShares);
      if (quantity.lte(0) || quantity.mul(price).lt(minNotional)) {
        blocked.push(`${item.symbol} 보충/재진입: 최소 주문에 못 미쳐 현금을 유지합니다.`);
        continue;
      }
      const spent = quantity.mul(price);
      const cost = spent.plus(feeAmount(spent, feeBps));
      if (cost.gt(available) || cost.gt(budgetLeft)) {
        blocked.push(`${item.symbol} 보충/재진입: 이번 회차 한도 또는 가용 현금 안에서 주문 전체를 살 수 없습니다.`);
        continue;
      }
      available = available.minus(cost);
      budgetLeft = budgetLeft.minus(cost);
      const hasShares = input.lots.some((lot) => lot.symbol === item.symbol && dec(lot.quantity).gt(0));
      push({
        symbol: item.symbol,
        side: "buy",
        quantity: quantity.toFixed(),
        lotId: null,
        reason: hasShares ? "현금 목표를 넘는 범위의 비중 보충" : "보유 수량이 없는 재진입",
        reasonCode: hasShares ? "TOPUP" : "REENTRY",
        phase: 3,
        step: hasShares ? "TOPUP" : "REENTRY",
        cashRequired: cost.toFixed(),
        referencePrice: priceRaw,
      });
    }
  }

  return {
    orders,
    blocked,
    marketUpdates,
    discretionaryCap: (input.originalDiscretionaryCap ? dec(input.originalDiscretionaryCap) : freshBudget).toFixed(),
    discretionaryBudget: cap.toFixed(),
    sellSymbols: [...sellSymbols],
  };
}

export function initialDeploymentNotionals(totalCapital: string): { symbol: Symbol; notional: string }[] {
  const capital = dec(totalCapital);
  return (Object.keys(strategyConfig.weights) as Symbol[]).map((symbol) => ({
    symbol,
    notional: capital.mul(strategyConfig.initialEquityRatio).mul(strategyConfig.weights[symbol]).toFixed(),
  }));
}

export function planInitialBuys(input: {
  totalCapital: string;
  referencePrice: Record<string, string | null>;
  feeBps: string;
  quantityStep: string;
  fractionalShares: boolean;
  minOrderNotional: string;
  availableCash: string;
}): { orders: PlannedIntent[]; blocked: string[] } {
  const step = dec(input.quantityStep);
  const feeBps = dec(input.feeBps);
  const minNotional = dec(input.minOrderNotional);
  let available = dec(input.availableCash);
  const orders: PlannedIntent[] = [];
  const blocked: string[] = [];
  let priority = 0;
  for (const symbol of Object.keys(strategyConfig.weights) as Symbol[]) {
    const budget = initialBuyNotional(dec(input.totalCapital), symbol);
    const priceRaw = input.referencePrice[symbol];
    if (!priceRaw) {
      blocked.push(`${symbol}: 최초 배분 수량을 계산할 참고가격이 없습니다.`);
      continue;
    }
    const price = dec(priceRaw);
    const grossFactor = dec(1).plus(feeBps.div(10_000));
    const notional = budget.div(grossFactor);
    const quantity = sized(notional.div(price), step, input.fractionalShares);
    if (quantity.lte(0) || quantity.mul(price).lt(minNotional)) {
      blocked.push(`${symbol}: 최소 주문에 못 미쳐 최초 매수를 이월합니다.`);
      continue;
    }
    const spent = quantity.mul(price);
    const cost = spent.plus(feeAmount(spent, feeBps));
    if (cost.gt(available) || cost.gt(budget)) {
      blocked.push(`${symbol}: 가용 현금이 부족해 최초 매수 전체를 보류합니다.`);
      continue;
    }
    available = available.minus(cost);
    orders.push({
      symbol,
      side: "buy",
      quantity: quantity.toFixed(),
      lotId: null,
      reason: "초기 자금의 50% 주식 배분",
      reasonCode: "INITIAL",
      phase: 3,
      step: "INITIAL",
      priority,
      cashRequired: cost.toFixed(),
      referencePrice: priceRaw,
    });
    priority += 1;
  }
  return { orders, blocked };
}

export function strategyFor(symbol: string): StrategyName {
  if (!isSymbol(symbol)) return "nostoploss2";
  return strategyConfig.strategies[symbol];
}

export { emptyLotState };
