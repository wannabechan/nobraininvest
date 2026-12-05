import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  actionPlans,
  auditEvents,
  cashLedger,
  dailyBars,
  executionSessions,
  fills,
  instruments,
  lotEvents,
  lots,
  marketQuotes,
  plannedOrderAllocations,
  plannedOrders,
  portfolioMembers,
  portfolios,
  reconciliations,
  strategyVersions,
  weeklySignals,
  valuationSnapshots,
  dailyReports,
} from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { amountProfit, simpleTotalReturn, toCsv } from "@/lib/ledger/accounting";
import { Decimal, dec, formatKrw, formatPctRatio, formatQty, formatUsd } from "@/lib/money";
import { adminTokenStatus } from "@/lib/auth/admin-token";
import { calendarConnection, fxConnection, marketConnection } from "@/lib/market-data/status";
import { randomToken } from "@/lib/security";
import { configHash, strategyConfig, SYMBOLS } from "@/lib/strategy/config";
import { planInitialBuys, planWeek, strategyFor } from "@/lib/strategy/planner";
import { formatKst } from "@/lib/strategy/schedule";
import { emptyLotState } from "@/lib/strategy/types";

const symbolSchema = z.enum(SYMBOLS);

const initializeSchema = z.object({
  name: z.string().trim().min(1).max(80),
  mode: z.enum(["paper", "live"]),
  startedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startMode: z.enum(["NEW_CAPITAL", "EXISTING_HOLDINGS"]),
  cashUsd: z.string().regex(/^\d+(\.\d{1,8})?$/),
  cashKrw: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  fractionalShares: z.boolean().default(false),
  quantityStep: z.string().regex(/^\d+(\.\d{1,8})?$/).default("1"),
  feeBps: z.string().regex(/^\d+(\.\d{1,4})?$/).default("0"),
  unsettledProceedsSpendable: z.boolean().default(false),
  positions: z
    .array(
      z.object({
        symbol: symbolSchema,
        qty: z.string().regex(/^\d+(\.\d{1,8})?$/),
        averageCostUsd: z.string().regex(/^\d+(\.\d{1,8})?$/),
        strategy: z.object({ kind: z.literal("NEEDS_SETUP") }),
      }),
    )
    .optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  mode: z.enum(["paper", "live"]),
  startedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type InitializeInput = z.infer<typeof initializeSchema>;

async function ensureReference(tx: Pick<ReturnType<typeof getDb>, "insert">): Promise<void> {
  await tx
    .insert(strategyVersions)
    .values({ configJson: strategyConfig, configHash: configHash() })
    .onConflictDoNothing();
  await tx
    .insert(instruments)
    .values(SYMBOLS.map((symbol) => ({ symbol, exchange: "XNAS", quoteCurrency: "USD", quantityStep: "1" })))
    .onConflictDoNothing();
}

export async function portfolioFor(userId: string) {
  const rows = await listPortfolios(userId);
  return rows[0] ?? null;
}

export async function listPortfolios(userId: string) {
  const db = getDb();
  const rows = await db
    .select({ portfolio: portfolios })
    .from(portfolioMembers)
    .innerJoin(portfolios, eq(portfolios.id, portfolioMembers.portfolioId))
    .where(eq(portfolioMembers.userId, userId))
    .orderBy(desc(portfolios.createdAt));
  return rows.map((row) => row.portfolio);
}

async function requireMember(userId: string, portfolioId: string) {
  const db = getDb();
  const rows = await db
    .select({ portfolio: portfolios })
    .from(portfolioMembers)
    .innerJoin(portfolios, eq(portfolios.id, portfolioMembers.portfolioId))
    .where(and(eq(portfolioMembers.userId, userId), eq(portfolios.id, portfolioId)));
  const portfolio = rows[0]?.portfolio;
  if (!portfolio) throw new AppError("AUTH_REQUIRED", "이 계좌에 접근할 수 없습니다.", 403);
  return portfolio;
}

export async function initializePortfolio(userId: string, raw: unknown) {
  const parsed = initializeSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("CONFIG_ERROR", "포트폴리오 입력을 확인해 주세요.", 400);
  const input = parsed.data;
  if (dec(input.quantityStep).lte(0)) throw new AppError("CONFIG_ERROR", "수량 단위는 0보다 커야 합니다.", 400);
  const startedAt = new Date(`${input.startedOn}T00:00:00+09:00`);
  const db = getDb();
  return db.transaction(async (tx) => {
    await ensureReference(tx);
    const needsSetup = input.startMode === "EXISTING_HOLDINGS";
    const created = await tx
      .insert(portfolios)
      .values({
        name: input.name,
        mode: input.mode,
        baseCurrency: "USD",
        startedOn: input.startedOn,
        startingCashUsd: input.cashUsd,
        initializedAt: startedAt,
        fractionalShares: input.fractionalShares,
        quantityStep: input.quantityStep,
        feeBps: input.feeBps,
        unsettledProceedsSpendable: input.unsettledProceedsSpendable,
        strategyStateReady: input.startMode === "NEW_CAPITAL",
        initialDeploymentPending: input.startMode === "NEW_CAPITAL",
      })
      .returning();
    const portfolio = created[0];
    if (!portfolio) throw new AppError("CONFIG_ERROR", "포트폴리오를 만들지 못했습니다.", 500);
    await tx.insert(portfolioMembers).values({ portfolioId: portfolio.id, userId, role: "admin" });
    await tx.insert(cashLedger).values({
      portfolioId: portfolio.id,
      currency: "USD",
      signedAmount: input.cashUsd,
      type: "deposit",
      occurredAt: startedAt,
      settlementState: "settled",
      reference: `init-usd-${portfolio.id}`,
      note: "출발 예산",
      actorUserId: userId,
    });
    if (input.cashKrw && dec(input.cashKrw).gt(0)) {
      await tx.insert(cashLedger).values({
        portfolioId: portfolio.id,
        currency: "KRW",
        signedAmount: input.cashKrw,
        type: "deposit",
        occurredAt: startedAt,
        settlementState: "settled",
        reference: `init-krw-${portfolio.id}`,
        note: "초기 원화 현금",
        actorUserId: userId,
      });
    }
    if (needsSetup) {
      for (const position of input.positions ?? []) {
        await tx.insert(lots).values({
          portfolioId: portfolio.id,
          symbol: position.symbol,
          origin: "initial",
          anchor: null,
          averageCost: position.averageCostUsd,
          qty: position.qty,
          stateJson: emptyLotState(),
          needsStrategySetup: true,
          anchorPending: false,
        });
      }
    }
    await tx.insert(auditEvents).values({
      actor: userId,
      action: "portfolio.initialize",
      resourceId: portfolio.id,
      result: "success",
      summary: { mode: input.mode, startMode: input.startMode },
    });
    return { portfolioId: portfolio.id };
  });
}

export async function updatePortfolio(userId: string, portfolioId: string, raw: unknown) {
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("CONFIG_ERROR", "수정 내용을 확인해 주세요.", 400);
  await requireMember(userId, portfolioId);
  const db = getDb();
  await db
    .update(portfolios)
    .set({
      name: parsed.data.name,
      mode: parsed.data.mode,
      ...(parsed.data.startedOn ? { startedOn: parsed.data.startedOn } : {}),
    })
    .where(eq(portfolios.id, portfolioId));
  return { ok: true };
}

export async function deletePortfolio(userId: string, portfolioId: string) {
  await requireMember(userId, portfolioId);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from portfolios where id = ${portfolioId} for update`);
    const sessions = await tx.select({ id: executionSessions.id }).from(executionSessions).where(eq(executionSessions.portfolioId, portfolioId));
    const sessionIds = sessions.map((row) => row.id);
    if (sessionIds.length > 0) {
      const plans = await tx.select({ id: actionPlans.id }).from(actionPlans).where(inArray(actionPlans.executionSessionId, sessionIds));
      const planIds = plans.map((row) => row.id);
      if (planIds.length > 0) {
        const orderRows = await tx.select({ id: plannedOrders.id }).from(plannedOrders).where(inArray(plannedOrders.planId, planIds));
        const orderIds = orderRows.map((row) => row.id);
        if (orderIds.length > 0) {
          await tx.delete(plannedOrderAllocations).where(inArray(plannedOrderAllocations.orderId, orderIds));
        }
        await tx.delete(plannedOrders).where(inArray(plannedOrders.planId, planIds));
        await tx.delete(actionPlans).where(inArray(actionPlans.id, planIds));
      }
      await tx.delete(executionSessions).where(eq(executionSessions.portfolioId, portfolioId));
    }
    await tx.delete(fills).where(eq(fills.portfolioId, portfolioId));
    const lotRows = await tx.select({ id: lots.id }).from(lots).where(eq(lots.portfolioId, portfolioId));
    const lotIds = lotRows.map((row) => row.id);
    if (lotIds.length > 0) {
      await tx.delete(lotEvents).where(inArray(lotEvents.lotId, lotIds));
    }
    await tx.delete(lots).where(eq(lots.portfolioId, portfolioId));
    await tx.delete(cashLedger).where(eq(cashLedger.portfolioId, portfolioId));
    await tx.delete(weeklySignals).where(eq(weeklySignals.portfolioId, portfolioId));
    await tx.delete(valuationSnapshots).where(eq(valuationSnapshots.portfolioId, portfolioId));
    await tx.delete(dailyReports).where(eq(dailyReports.portfolioId, portfolioId));
    await tx.delete(reconciliations).where(eq(reconciliations.portfolioId, portfolioId));
    await tx.delete(portfolioMembers).where(eq(portfolioMembers.portfolioId, portfolioId));
    await tx.delete(portfolios).where(eq(portfolios.id, portfolioId));
    await tx.insert(auditEvents).values({
      actor: userId,
      action: "portfolio.delete",
      resourceId: portfolioId,
      result: "success",
      summary: null,
    });
  });
  return { ok: true };
}

async function cashTotals(portfolioId: string) {
  const db = getDb();
  const rows = await db.select().from(cashLedger).where(eq(cashLedger.portfolioId, portfolioId));
  let settledUsd = dec(0);
  let unsettledUsd = dec(0);
  let krw = dec(0);
  let deposits = dec(0);
  let withdrawals = dec(0);
  for (const row of rows) {
    const amount = dec(row.signedAmount);
    if (row.currency === "KRW") {
      krw = krw.plus(amount);
      continue;
    }
    if (row.settlementState === "settled") settledUsd = settledUsd.plus(amount);
    else if (row.settlementState === "pending") unsettledUsd = unsettledUsd.plus(amount);
    if (row.type === "deposit") deposits = deposits.plus(amount);
    if (row.type === "withdrawal") withdrawals = withdrawals.plus(amount.abs());
  }
  const openOrders = await db
    .select()
    .from(plannedOrders)
    .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
    .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
    .where(and(eq(executionSessions.portfolioId, portfolioId), inArray(plannedOrders.status, ["ready", "submitted", "partial"])));
  const reserved = openOrders.reduce((sum, row) => sum.plus(row.planned_orders.reservedCash), dec(0));
  return { settledUsd, unsettledUsd, krw, deposits, withdrawals, reserved, availableUsd: settledUsd.minus(reserved) };
}

export async function loadDashboard(userId: string, email: string, portfolioId?: string) {
  const portfolio = portfolioId ? await requireMember(userId, portfolioId) : null;
  const now = new Date().toISOString();
  const base = {
    email,
    nowKst: formatKst(now),
    market: marketConnection(),
    fx: fxConnection(),
    calendar: calendarConnection(),
    adminTokenConfigured: adminTokenStatus() === "configured",
    portfolio: null as null | Record<string, unknown>,
  };
  if (!portfolio) return base;
  const db = getDb();
  const [lotRows, quoteRows, orderRows, latestReconcile] = await Promise.all([
    db.select().from(lots).where(eq(lots.portfolioId, portfolio.id)),
    db.select().from(marketQuotes).orderBy(desc(marketQuotes.observedAt)),
    db
      .select()
      .from(plannedOrders)
      .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
      .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
      .where(eq(executionSessions.portfolioId, portfolio.id)),
    db.select().from(reconciliations).where(eq(reconciliations.portfolioId, portfolio.id)).orderBy(desc(reconciliations.createdAt)).limit(1),
  ]);
  const latestQuote = new Map<string, (typeof quoteRows)[number]>();
  for (const quote of quoteRows) {
    if (!latestQuote.has(quote.symbol)) latestQuote.set(quote.symbol, quote);
  }
  const cash = await cashTotals(portfolio.id);
  let equity = dec(0);
  let equityComplete = true;
  const positions = lotRows
    .filter((lot) => dec(lot.qty).gt(0))
    .map((lot) => {
      const quote = latestQuote.get(lot.symbol);
      const marketValue = quote ? dec(lot.qty).mul(quote.price) : null;
      if (!marketValue) equityComplete = false;
      else equity = equity.plus(marketValue);
      const cost = lot.averageCost ? dec(lot.qty).mul(lot.averageCost) : null;
      return {
        id: lot.id,
        symbol: lot.symbol,
        strategy: strategyFor(lot.symbol),
        origin: lot.origin,
        qty: lot.qty,
        anchor: lot.anchor,
        averageCost: lot.averageCost,
        needsStrategySetup: lot.needsStrategySetup,
        quote: quote
          ? { price: quote.price, observedAt: quote.observedAt.toISOString(), source: quote.source }
          : null,
        marketValue: marketValue?.toFixed() ?? null,
        pnl: marketValue && cost ? marketValue.minus(cost).toFixed() : null,
        state: lot.stateJson,
      };
    });
  const totalUsd = equityComplete ? equity.plus(cash.settledUsd).plus(cash.unsettledUsd) : null;
  const profit = totalUsd ? amountProfit({ currentTotal: totalUsd, externalDeposits: cash.deposits, externalWithdrawals: cash.withdrawals }) : null;
  const totalReturn = totalUsd && cash.deposits.gt(0) && cash.withdrawals.eq(0) ? simpleTotalReturn(cash.deposits, totalUsd) : null;
  const lines = [
    `${portfolio.mode === "live" ? "실계좌" : "모의운용"} 모드입니다.`,
    totalUsd ? `총자산 ${formatUsd(totalUsd)} (보유 평가와 달러 현금).` : "보유 평가에 필요한 가격이 없어 총자산과 수익률을 계산하지 않습니다.",
    cash.krw.gt(0) ? `원화 현금 ${formatKrw(cash.krw)}은 환율이 없으면 달러 총자산에 넣지 않습니다.` : "원화 현금 잔액은 없습니다.",
    `목표 현금 비중은 ${formatPctRatio(strategyConfig.targetCashRatio)}이며, 이 비율만으로 주식을 강제 매도하지 않습니다.`,
    base.market.message,
    latestReconcile[0] ? (latestReconcile[0].matched ? "최근 계좌 대조는 일치합니다." : "최근 계좌 대조가 일치하지 않습니다. 주문 준비를 막습니다.") : "아직 계좌 대조 기록이 없습니다.",
  ];
  return {
    ...base,
    portfolio: {
      id: portfolio.id,
      name: portfolio.name,
      mode: portfolio.mode,
      startedOn: portfolio.startedOn,
      startingCashUsd: portfolio.startingCashUsd,
      strategyStateReady: portfolio.strategyStateReady,
      initialDeploymentPending: portfolio.initialDeploymentPending,
      rowVersion: portfolio.rowVersion,
      feeBps: portfolio.feeBps,
      quantityStep: portfolio.quantityStep,
      fractionalShares: portfolio.fractionalShares,
      cash: {
        settledUsd: cash.settledUsd.toFixed(),
        unsettledUsd: cash.unsettledUsd.toFixed(),
        availableUsd: cash.availableUsd.toFixed(),
        reservedUsd: cash.reserved.toFixed(),
        krw: cash.krw.toFixed(),
      },
      equityUsd: equityComplete ? equity.toFixed() : null,
      totalUsd: totalUsd?.toFixed() ?? null,
      amountProfitUsd: profit?.toFixed() ?? null,
      totalReturn: totalReturn?.toFixed() ?? null,
      totalReturnLabel: cash.withdrawals.eq(0) && cash.deposits.gt(0) ? "외부 입출금이 없는 단순 수익률" : "입출금이 있으면 단순 수익률 대신 구간 평가가 필요합니다",
      positions,
      orders: orderRows.map((row) => ({
        id: row.planned_orders.id,
        symbol: row.planned_orders.symbol,
        side: row.planned_orders.side,
        targetQty: row.planned_orders.targetQty,
        filledQty: row.planned_orders.filledQty,
        status: row.planned_orders.status,
        reason: row.planned_orders.reason,
        step: row.planned_orders.step,
        reservedCash: row.planned_orders.reservedCash,
        referencePrice: row.planned_orders.referencePrice,
      })),
      report: lines,
      reconciled: latestReconcile[0]?.matched ?? null,
    },
  };
}

function latestPrice(quotes: { symbol: string; price: string; observedAt: Date; source: string }[], symbol: string) {
  return quotes.find((quote) => quote.symbol === symbol) ?? null;
}

async function latestFinalCloses(tx: Pick<ReturnType<typeof getDb>, "select">) {
  const rows = await tx.select().from(dailyBars).where(eq(dailyBars.finalized, true));
  const closes: Record<string, string | null> = {};
  for (const symbol of SYMBOLS) {
    const match = rows
      .filter((row) => row.symbol === symbol)
      .sort((left, right) => left.sessionDate.localeCompare(right.sessionDate))
      .at(-1);
    closes[symbol] = match?.close ?? null;
  }
  return closes;
}

export async function prepareOrders(userId: string, raw: unknown) {
  const body = z
    .object({
      portfolioId: z.string().uuid(),
      accountConfirmed: z.boolean(),
      confirmManualQuote: z.boolean(),
    })
    .safeParse(raw);
  if (!body.success || !body.data.accountConfirmed) {
    throw new AppError("BALANCE_MISMATCH", "증권사 잔고와 원장이 맞는지 확인한 뒤 다시 준비해 주세요.", 409);
  }
  const portfolio = await requireMember(userId, body.data.portfolioId);
  const db = getDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from portfolios where id = ${portfolio.id} for update`);
    const open = await tx
      .select({ status: plannedOrders.status })
      .from(plannedOrders)
      .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
      .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
      .where(and(eq(executionSessions.portfolioId, portfolio.id), inArray(plannedOrders.status, ["submitted", "partial"])));
    if (open.length > 0) {
      throw new AppError("PLAN_STALE", "제출되었거나 부분체결된 주문이 남아 있어 새 주문안을 만들지 않습니다.", 409);
    }
    const ready = await tx
      .select({ id: plannedOrders.id, reservedCash: plannedOrders.reservedCash })
      .from(plannedOrders)
      .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
      .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
      .where(and(eq(executionSessions.portfolioId, portfolio.id), eq(plannedOrders.status, "ready")));
    if (ready.length > 0) {
      await tx
        .update(plannedOrders)
        .set({ status: "cancelled", reservedCash: "0" })
        .where(inArray(plannedOrders.id, ready.map((order) => order.id)));
    }
    const quoteRows = await tx.select().from(marketQuotes).orderBy(desc(marketQuotes.observedAt));
    const referencePrice: Record<string, string | null> = {};
    let manual = false;
    for (const symbol of SYMBOLS) {
      const quote = latestPrice(quoteRows, symbol);
      referencePrice[symbol] = quote?.price ?? null;
      if (quote && (quote.source === "manual" || Date.now() - quote.observedAt.getTime() > 60_000)) manual = true;
    }
    if (manual && !body.data.confirmManualQuote) {
      throw new AppError("DATA_STALE", "참고가격이 직접 입력이거나 60초보다 오래되었습니다. 시각을 확인하고 확정해 주세요.", 409);
    }
    const cashRows = await tx.select().from(cashLedger).where(eq(cashLedger.portfolioId, portfolio.id));
    const settled = cashRows
      .filter((row) => row.currency === "USD" && row.settlementState === "settled")
      .reduce((sum, row) => sum.plus(row.signedAmount), dec(0));
    const lotRows = await tx.select().from(lots).where(eq(lots.portfolioId, portfolio.id));
    const weekKey = portfolio.initialDeploymentPending ? "initial-deployment" : `manual-${new Date().toISOString().slice(0, 10)}`;
    let session = (
      await tx
        .select()
        .from(executionSessions)
        .where(and(eq(executionSessions.portfolioId, portfolio.id), eq(executionSessions.marketWeek, weekKey)))
    )[0];
    if (!session) {
      const inserted = await tx
        .insert(executionSessions)
        .values({
          portfolioId: portfolio.id,
          marketWeek: weekKey,
          status: "ready",
          discretionaryCap: "0",
          discretionaryReserved: "0",
          discretionarySpent: "0",
        })
        .returning();
      session = inserted[0];
    }
    if (!session) throw new AppError("CONFIG_ERROR", "실행 회차를 만들지 못했습니다.", 500);
    const current = await tx.select().from(portfolios).where(eq(portfolios.id, portfolio.id));
    const planRows = await tx
      .insert(actionPlans)
      .values({
        executionSessionId: session.id,
        balanceRevision: current[0]?.rowVersion ?? portfolio.rowVersion,
        quoteSnapshot: referencePrice,
        status: "ready",
      })
      .returning();
    const plan = planRows[0];
    if (!plan) throw new AppError("CONFIG_ERROR", "주문안을 만들지 못했습니다.", 500);
    const built = portfolio.initialDeploymentPending
      ? planInitialBuys({
          totalCapital: settled.toFixed(),
          referencePrice,
          feeBps: portfolio.feeBps,
          quantityStep: portfolio.quantityStep,
          fractionalShares: portfolio.fractionalShares,
          minOrderNotional: portfolio.minOrderNotional,
          availableCash: settled.toFixed(),
        })
      : planWeek({
          lots: lotRows.map((lot) => ({
            id: lot.id,
            symbol: lot.symbol,
            origin: lot.origin as "initial" | "reentry" | "topup",
            anchor: lot.anchor,
            anchorPending: lot.anchorPending,
            quantity: lot.qty,
            createdAt: lot.createdAt.toISOString(),
            state: lot.stateJson,
          })),
          weeklyClose: await latestFinalCloses(tx),
          referencePrice,
          marketValue: Object.fromEntries(
            SYMBOLS.map((symbol) => {
              const quantity = lotRows.filter((lot) => lot.symbol === symbol).reduce((sum, lot) => sum.plus(lot.qty), dec(0));
              const price = referencePrice[symbol];
              return [symbol, price ? quantity.mul(price).toFixed() : "0"];
            }),
          ),
          totalAssets: settled
            .plus(
              SYMBOLS.reduce((sum, symbol) => {
                const quantity = lotRows.filter((lot) => lot.symbol === symbol).reduce((inner, lot) => inner.plus(lot.qty), dec(0));
                const price = referencePrice[symbol];
                return price ? sum.plus(quantity.mul(price)) : sum;
              }, dec(0)),
            )
            .toFixed(),
          cash: settled.toFixed(),
          availableCash: settled.toFixed(),
          feeBps: portfolio.feeBps,
          quantityStep: portfolio.quantityStep,
          fractionalShares: portfolio.fractionalShares,
          minOrderNotional: portfolio.minOrderNotional,
          trendPass: Object.fromEntries(SYMBOLS.map((symbol) => [symbol, false])),
          allowInitialEntry: false,
          originalDiscretionaryCap: session.discretionaryCapFrozen ? session.discretionaryCap : null,
          discretionarySpent: session.discretionarySpent,
          discretionaryReserved: "0",
          asOfIso: new Date().toISOString(),
          lastProfitSoldAt: {},
          strategies: strategyConfig.strategies,
        });
    const frozenCap = "discretionaryCap" in built ? String(built.discretionaryCap) : null;
    if (!portfolio.initialDeploymentPending && !session.discretionaryCapFrozen && frozenCap) {
      await tx
        .update(executionSessions)
        .set({ discretionaryCap: frozenCap, discretionaryCapFrozen: true })
        .where(eq(executionSessions.id, session.id));
    }
    for (const order of built.orders) {
      const inserted = await tx
        .insert(plannedOrders)
        .values({
          planId: plan.id,
          symbol: order.symbol,
          side: order.side,
          targetQty: order.quantity,
          reservedCash: order.cashRequired ?? "0",
          referencePrice: order.referencePrice,
          priceObservedAt: new Date(),
          status: "ready",
          reasonCodes: [order.reasonCode],
          reason: order.reason,
          step: order.step,
          lotId: order.lotId,
          idempotencyKey: randomToken(16),
          sortPriority: order.priority,
        })
        .returning();
      const createdOrder = inserted[0];
      if (createdOrder) {
        await tx.insert(plannedOrderAllocations).values({
          orderId: createdOrder.id,
          lotId: order.lotId,
          quantity: order.quantity,
          step: order.step,
          priority: order.priority,
        });
      }
    }
    return { planId: plan.id, orders: built.orders.length, blocked: built.blocked };
  });
}

export async function markOrderSubmitted(userId: string, orderId: string) {
  const db = getDb();
  const order = await ownedOrder(userId, orderId);
  if (order.status !== "ready") throw new AppError("PLAN_STALE", "준비된 주문만 제출 표시를 할 수 있습니다.", 409);
  await db.update(plannedOrders).set({ status: "submitted" }).where(eq(plannedOrders.id, orderId));
  return { status: "submitted" };
}

async function ownedOrder(userId: string, orderId: string) {
  const db = getDb();
  const rows = await db
    .select({ order: plannedOrders, portfolioId: executionSessions.portfolioId, balanceRevision: actionPlans.balanceRevision, planId: actionPlans.id, sessionId: executionSessions.id })
    .from(plannedOrders)
    .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
    .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
    .where(eq(plannedOrders.id, orderId));
  const row = rows[0];
  if (!row) throw new AppError("AUTH_REQUIRED", "주문을 찾을 수 없습니다.", 404);
  await requireMember(userId, row.portfolioId);
  return { ...row.order, portfolioId: row.portfolioId, balanceRevision: row.balanceRevision, planId: row.planId, sessionId: row.sessionId };
}

const fillSchema = z.object({
  quantity: z.string().regex(/^\d+(\.\d{1,8})?$/),
  price: z.string().regex(/^\d+(\.\d{1,8})?$/),
  fee: z.string().regex(/^\d+(\.\d{1,8})?$/),
  executedAt: z.string().datetime(),
  idempotencyKey: z.string().min(8).max(120),
  brokerTradeId: z.string().min(1).max(120).optional(),
});

export async function recordFill(userId: string, orderId: string, raw: unknown) {
  const parsed = fillSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("CONFIG_ERROR", "체결 입력을 확인해 주세요.", 400);
  const input = parsed.data;
  const db = getDb();
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(fills)
      .innerJoin(plannedOrders, eq(plannedOrders.id, fills.orderId))
      .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
      .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
      .where(and(eq(fills.idempotencyKey, input.idempotencyKey), eq(plannedOrders.id, orderId)));
    if (existing[0]) return { duplicate: true, fillId: existing[0].fills.id };

    const rows = await tx
      .select({ order: plannedOrders, portfolioId: executionSessions.portfolioId, balanceRevision: actionPlans.balanceRevision, planId: actionPlans.id, sessionId: executionSessions.id })
      .from(plannedOrders)
      .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
      .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
      .where(eq(plannedOrders.id, orderId));
    const row = rows[0];
    if (!row) throw new AppError("AUTH_REQUIRED", "주문을 찾을 수 없습니다.", 404);
    await tx.execute(sql`select id from portfolios where id = ${row.portfolioId} for update`);
    const member = await tx
      .select({ userId: portfolioMembers.userId })
      .from(portfolioMembers)
      .where(and(eq(portfolioMembers.portfolioId, row.portfolioId), eq(portfolioMembers.userId, userId)));
    if (!member[0]) throw new AppError("AUTH_REQUIRED", "이 계좌에 접근할 수 없습니다.", 403);
    const lockedPortfolio = (await tx.select().from(portfolios).where(eq(portfolios.id, row.portfolioId)))[0];
    if (!lockedPortfolio || lockedPortfolio.rowVersion !== row.balanceRevision) {
      throw new AppError("PLAN_STALE", "계좌가 바뀌었습니다. 주문안을 다시 준비한 뒤 체결을 입력해 주세요.", 409);
    }
    const order = row.order;
    if (!["submitted", "partial", "ready"].includes(order.status)) {
      throw new AppError("PLAN_STALE", "이 주문은 체결을 받을 수 없는 상태입니다.", 409);
    }
    const quantity = dec(input.quantity);
    const remaining = dec(order.targetQty).minus(order.filledQty);
    if (quantity.lte(0) || quantity.gt(remaining)) {
      throw new AppError("CONFIG_ERROR", "체결 수량은 남은 주문 수량을 넘을 수 없습니다.", 400);
    }
    const price = dec(input.price);
    const fee = dec(input.fee);
    if (price.lte(0) || fee.lt(0)) throw new AppError("CONFIG_ERROR", "가격과 수수료를 확인해 주세요.", 400);
    if (order.side === "buy") {
      const cashRows = await tx.select().from(cashLedger).where(eq(cashLedger.portfolioId, row.portfolioId));
      const settled = cashRows.filter((entry) => entry.currency === "USD" && entry.settlementState === "settled").reduce((sum, entry) => sum.plus(entry.signedAmount), dec(0));
      const reservedRows = await tx
        .select({ reservedCash: plannedOrders.reservedCash })
        .from(plannedOrders)
        .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
        .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
        .where(and(eq(executionSessions.portfolioId, row.portfolioId), inArray(plannedOrders.status, ["ready", "submitted", "partial"])));
      const otherReserved = reservedRows.reduce((sum, item) => sum.plus(item.reservedCash), dec(0)).minus(order.reservedCash);
      const spendable = settled.minus(Decimal.max(0, otherReserved));
      if (quantity.mul(price).plus(fee).gt(spendable)) {
        throw new AppError("INSUFFICIENT_CASH", "가용 달러 현금이 부족합니다.", 409);
      }
      await tx.insert(cashLedger).values({
        portfolioId: row.portfolioId,
        currency: "USD",
        signedAmount: quantity.mul(price).plus(fee).neg().toFixed(),
        type: "buy",
        occurredAt: new Date(input.executedAt),
        settlementState: "settled",
        reference: `fill-${input.idempotencyKey}`,
        actorUserId: userId,
      });
    } else {
      await tx.insert(cashLedger).values({
        portfolioId: row.portfolioId,
        currency: "USD",
        signedAmount: quantity.mul(price).minus(fee).toFixed(),
        type: "sell",
        occurredAt: new Date(input.executedAt),
        settlementState: lockedPortfolio.unsettledProceedsSpendable ? "settled" : "pending",
        reference: `fill-${input.idempotencyKey}`,
        actorUserId: userId,
      });
    }
    const insertedFill = await tx
      .insert(fills)
      .values({
        portfolioId: row.portfolioId,
        orderId,
        symbol: order.symbol,
        side: order.side,
        quantity: quantity.toFixed(),
        price: price.toFixed(),
        fee: fee.toFixed(),
        executedAt: new Date(input.executedAt),
        brokerTradeId: input.brokerTradeId,
        idempotencyKey: input.idempotencyKey,
        actorUserId: userId,
      })
      .returning();
    const filledQty = dec(order.filledQty).plus(quantity);
    const complete = filledQty.eq(order.targetQty);
    const reservedLeft = complete ? dec(0) : dec(order.reservedCash).mul(dec(order.targetQty).minus(filledQty)).div(dec(order.targetQty));
    await tx
      .update(plannedOrders)
      .set({ filledQty: filledQty.toFixed(), status: complete ? "filled" : "partial", reservedCash: reservedLeft.toFixed() })
      .where(eq(plannedOrders.id, orderId));
    await applyLotFill(tx, { portfolioId: row.portfolioId, order, quantity, price, complete, filledQty, userId, fillId: insertedFill[0]?.id ?? input.idempotencyKey });
    const nextVersion = lockedPortfolio.rowVersion + 1;
    await tx.update(portfolios).set({ rowVersion: nextVersion }).where(eq(portfolios.id, row.portfolioId));
    await tx.update(actionPlans).set({ balanceRevision: nextVersion }).where(eq(actionPlans.id, row.planId));
    if (order.step === "INITIAL") {
      const siblings = await tx.select().from(plannedOrders).where(eq(plannedOrders.planId, row.planId));
      const pendingInitial = siblings.some((item) => item.step === "INITIAL" && !["filled", "cancelled"].includes(item.id === orderId ? (complete ? "filled" : "partial") : item.status));
      if (!pendingInitial && complete) {
        await tx.update(portfolios).set({ initialDeploymentPending: false }).where(eq(portfolios.id, row.portfolioId));
      }
    }
    return { duplicate: false, fillId: insertedFill[0]?.id };
  });
}

async function applyLotFill(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  input: {
    portfolioId: string;
    order: typeof plannedOrders.$inferSelect;
    quantity: ReturnType<typeof dec>;
    price: ReturnType<typeof dec>;
    complete: boolean;
    filledQty: ReturnType<typeof dec>;
    userId: string;
    fillId: string;
  },
) {
  if (input.order.side === "sell") {
    if (!input.order.lotId) throw new AppError("CONFIG_ERROR", "매도 주문에 묶음이 없습니다.", 409);
    const lot = (await tx.select().from(lots).where(eq(lots.id, input.order.lotId)))[0];
    if (!lot || dec(lot.qty).lt(input.quantity)) throw new AppError("CONFIG_ERROR", "보유 수량보다 많은 매도는 기록할 수 없습니다.", 409);
    const nextQty = dec(lot.qty).minus(input.quantity);
    const state = { ...lot.stateJson };
    if (input.order.step === "STOP_HALF" && input.complete) {
      state.halfStopped = true;
      state.halfStopCompleted = true;
      state.subTargetQty = input.filledQty.toFixed();
      state.subStepsDone = 0;
      state.subCancelled = false;
    }
    if (input.order.step.startsWith("PARTIAL_") && input.complete) {
      const key = partialKey(input.order.step);
      if (key) state[key] = { status: "done", targetQty: input.order.targetQty, filledQty: input.filledQty.toFixed() };
      state.lastProfitSoldAt = new Date().toISOString();
      if (state.halfStopCompleted && state.subStepsDone < 3) state.subCancelled = true;
    }
    if ((input.order.step === "EXIT_ALL" || input.order.step === "STOP_ALL") && nextQty.eq(0)) {
      state.profitExit = "CLOSED";
      state.pendingExit = false;
      if (state.subStepsDone < 3) state.subCancelled = true;
    }
    await tx
      .update(lots)
      .set({ qty: nextQty.toFixed(), stateJson: state, closedAt: nextQty.eq(0) ? new Date() : null, revision: lot.revision + 1 })
      .where(eq(lots.id, lot.id));
    return;
  }
  if (input.order.lotId) {
    const lot = (await tx.select().from(lots).where(eq(lots.id, input.order.lotId)))[0];
    if (!lot) throw new AppError("CONFIG_ERROR", "매수 묶음을 찾지 못했습니다.", 409);
    const state = { ...lot.stateJson };
    const nextQty = dec(lot.qty).plus(input.quantity);
    const average = lot.averageCost
      ? dec(lot.qty).mul(lot.averageCost).plus(input.quantity.mul(input.price)).div(nextQty)
      : input.price;
    if (input.complete && (input.order.step === "MAIN_ADD_15" || input.order.step === "MAIN_ADD_25")) {
      const key = input.order.step === "MAIN_ADD_15" ? "mainAdd15" : "mainAdd25";
      state[key] = { status: "done", targetQty: input.order.targetQty, filledQty: input.filledQty.toFixed() };
    }
    if (input.complete && input.order.step.startsWith("SUB_")) {
      const step = Number(input.order.step.slice(4)) as 0 | 1 | 2 | 3;
      state.subStepsDone = step;
      if (step === 1) state.subFirstPrice = input.price.toFixed();
    }
    await tx.update(lots).set({ qty: nextQty.toFixed(), averageCost: average.toFixed(), stateJson: state, revision: lot.revision + 1 }).where(eq(lots.id, lot.id));
    return;
  }
  const origin = input.order.step === "TOPUP" ? "topup" : input.order.step === "REENTRY" ? "reentry" : "initial";
  const created = await tx
    .insert(lots)
    .values({
      portfolioId: input.portfolioId,
      symbol: input.order.symbol,
      origin,
      anchor: null,
      averageCost: input.price.toFixed(),
      anchorPending: true,
      qty: input.quantity.toFixed(),
      stateJson: emptyLotState(),
      parentOrderId: input.order.id,
    })
    .returning();
  const lot = created[0];
  if (!lot) return;
  await tx.update(plannedOrders).set({ lotId: lot.id }).where(and(eq(plannedOrders.id, input.order.id), isNull(plannedOrders.lotId)));
  if (input.complete) {
    const orderFills = await tx.select().from(fills).where(eq(fills.orderId, input.order.id));
    const notion = orderFills.reduce((sum, fill) => sum.plus(dec(fill.quantity).mul(fill.price)), dec(0));
    const shares = orderFills.reduce((sum, fill) => sum.plus(fill.quantity), dec(0));
    await tx.update(lots).set({ anchor: notion.div(shares).toFixed(), anchorPending: false, averageCost: notion.div(shares).toFixed() }).where(eq(lots.id, lot.id));
  }
}

function partialKey(step: string): "partial25" | "partial35" | "partial45" | "partial60" | null {
  if (step === "PARTIAL_25") return "partial25";
  if (step === "PARTIAL_35") return "partial35";
  if (step === "PARTIAL_45") return "partial45";
  if (step === "PARTIAL_60") return "partial60";
  return null;
}

export async function cancelOrder(userId: string, orderId: string) {
  const order = await ownedOrder(userId, orderId);
  if (!["ready", "submitted", "partial"].includes(order.status)) {
    throw new AppError("PLAN_STALE", "취소할 수 없는 주문입니다.", 409);
  }
  const db = getDb();
  await db.update(plannedOrders).set({ status: "cancelled", reservedCash: "0" }).where(eq(plannedOrders.id, orderId));
  return { status: "cancelled", filledQty: order.filledQty };
}

const cashSchema = z.object({
  portfolioId: z.string().uuid(),
  currency: z.enum(["USD", "KRW"]),
  type: z.enum(["deposit", "withdrawal", "fx", "dividend", "fee"]),
  amount: z.string().regex(/^\d+(\.\d{1,8})?$/),
  occurredAt: z.string().datetime(),
  note: z.string().max(200).optional(),
  reference: z.string().min(4).max(120),
});

export async function recordCashEvent(userId: string, raw: unknown) {
  const parsed = cashSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("CONFIG_ERROR", "현금 입력을 확인해 주세요.", 400);
  const input = parsed.data;
  await requireMember(userId, input.portfolioId);
  const signed = input.type === "withdrawal" || input.type === "fee" ? dec(input.amount).neg() : dec(input.amount);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from portfolios where id = ${input.portfolioId} for update`);
    await tx.insert(cashLedger).values({
      portfolioId: input.portfolioId,
      currency: input.currency,
      signedAmount: signed.toFixed(),
      type: input.type,
      occurredAt: new Date(input.occurredAt),
      settlementState: "settled",
      reference: input.reference,
      note: input.note,
      actorUserId: userId,
    });
    await tx.update(portfolios).set({ rowVersion: sql`${portfolios.rowVersion} + 1` }).where(eq(portfolios.id, input.portfolioId));
  });
  return { ok: true };
}

const quoteSchema = z.object({
  portfolioId: z.string().uuid(),
  symbol: symbolSchema,
  price: z.string().regex(/^\d+(\.\d{1,8})?$/),
  observedAt: z.string().datetime(),
});

export async function recordManualQuote(userId: string, raw: unknown) {
  const parsed = quoteSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("CONFIG_ERROR", "참고가격 입력을 확인해 주세요.", 400);
  await requireMember(userId, parsed.data.portfolioId);
  const db = getDb();
  await db.insert(marketQuotes).values({
    symbol: parsed.data.symbol,
    price: parsed.data.price,
    observedAt: new Date(parsed.data.observedAt),
    source: "manual",
    delaySeconds: null,
    enteredBy: userId,
  });
  return { ok: true, source: "manual" };
}

const reconcileSchema = z.object({
  portfolioId: z.string().uuid(),
  cashUsd: z.string().regex(/^-?\d+(\.\d{1,8})?$/),
  positions: z.array(z.object({ symbol: symbolSchema, qty: z.string().regex(/^\d+(\.\d{1,8})?$/) })),
});

export async function reconcileAccount(userId: string, raw: unknown) {
  const parsed = reconcileSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("CONFIG_ERROR", "계좌 대조 입력을 확인해 주세요.", 400);
  await requireMember(userId, parsed.data.portfolioId);
  const db = getDb();
  const cash = await cashTotals(parsed.data.portfolioId);
  const lotRows = await db.select().from(lots).where(eq(lots.portfolioId, parsed.data.portfolioId));
  const differences: string[] = [];
  if (!dec(parsed.data.cashUsd).eq(cash.settledUsd.plus(cash.unsettledUsd))) {
    differences.push(`달러 현금 원장 ${formatUsd(cash.settledUsd.plus(cash.unsettledUsd))} / 입력 ${formatUsd(parsed.data.cashUsd)}`);
  }
  for (const symbol of SYMBOLS) {
    const ledgerQty = lotRows.filter((lot) => lot.symbol === symbol).reduce((sum, lot) => sum.plus(lot.qty), dec(0));
    const broker = parsed.data.positions.find((position) => position.symbol === symbol);
    const brokerQty = broker ? dec(broker.qty) : dec(0);
    if (!ledgerQty.eq(brokerQty)) differences.push(`${symbol} 수량 원장 ${formatQty(ledgerQty)} / 입력 ${formatQty(brokerQty)}`);
  }
  await db.insert(reconciliations).values({
    portfolioId: parsed.data.portfolioId,
    actorUserId: userId,
    brokerSnapshot: parsed.data,
    ledgerSnapshot: { cashUsd: cash.settledUsd.plus(cash.unsettledUsd).toFixed() },
    matched: differences.length === 0,
    differences,
  });
  if (differences.length > 0) throw new AppError("BALANCE_MISMATCH", differences.join(" "), 409);
  return { matched: true };
}

export async function exportCsv(userId: string, portfolioId: string): Promise<string> {
  await requireMember(userId, portfolioId);
  const db = getDb();
  const [lotRows, cashRows, fillRows] = await Promise.all([
    db.select().from(lots).where(eq(lots.portfolioId, portfolioId)),
    db.select().from(cashLedger).where(eq(cashLedger.portfolioId, portfolioId)),
    db.select().from(fills).where(eq(fills.portfolioId, portfolioId)),
  ]);
  const lotCsv = toCsv(
    ["symbol", "origin", "qty", "anchor", "average_cost"],
    lotRows.map((lot) => [lot.symbol, lot.origin, lot.qty, lot.anchor, lot.averageCost]),
  );
  const cashCsv = toCsv(
    ["currency", "amount", "type", "occurred_at"],
    cashRows.map((row) => [row.currency, row.signedAmount, row.type, row.occurredAt.toISOString()]),
  );
  const fillCsv = toCsv(
    ["symbol", "side", "quantity", "price", "fee", "executed_at"],
    fillRows.map((row) => [row.symbol, row.side, row.quantity, row.price, row.fee, row.executedAt.toISOString()]),
  );
  return `# lots\n${lotCsv}\n# cash\n${cashCsv}\n# fills\n${fillCsv}\n`;
}

export async function listHistory(userId: string, portfolioId: string) {
  await requireMember(userId, portfolioId);
  const db = getDb();
  const [cash, fillRows, orderRows] = await Promise.all([
    db.select().from(cashLedger).where(eq(cashLedger.portfolioId, portfolioId)).orderBy(desc(cashLedger.occurredAt)),
    db.select().from(fills).where(eq(fills.portfolioId, portfolioId)).orderBy(desc(fills.executedAt)),
    db
      .select()
      .from(plannedOrders)
      .innerJoin(actionPlans, eq(actionPlans.id, plannedOrders.planId))
      .innerJoin(executionSessions, eq(executionSessions.id, actionPlans.executionSessionId))
      .where(eq(executionSessions.portfolioId, portfolioId)),
  ]);
  return {
    cash: cash.map((row) => ({ ...row, occurredAt: row.occurredAt.toISOString() })),
    fills: fillRows.map((row) => ({ ...row, executedAt: row.executedAt.toISOString() })),
    orders: orderRows.map((row) => row.planned_orders),
  };
}
