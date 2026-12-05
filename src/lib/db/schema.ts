import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { LotState } from "@/lib/strategy/types";

const money = (name: string) => numeric(name, { precision: 28, scale: 10 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  normalizedEmail: text("normalized_email").notNull().unique(),
  passwordHash: text("password_hash"),
  passwordChangedAt: ts("password_changed_at"),
  credentialVersion: integer("credential_version").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const recoveryCodes = pgTable("recovery_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  codeHash: text("code_hash").notNull().unique(),
  createdAt: ts("created_at").notNull().defaultNow(),
  consumedAt: ts("consumed_at"),
  revokedAt: ts("revoked_at"),
});

export const authRateLimits = pgTable(
  "auth_rate_limits",
  {
    bucketKey: text("bucket_key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [primaryKey({ columns: [table.bucketKey, table.windowStart] })],
);

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  tokenHash: text("token_hash").notNull().unique(),
  credentialVersion: integer("credential_version").notNull(),
  expiresAt: ts("expires_at").notNull(),
  revokedAt: ts("revoked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const portfolios = pgTable("portfolios", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  mode: text("mode").notNull(),
  baseCurrency: text("base_currency").notNull().default("USD"),
  startedOn: date("started_on"),
  startingCashUsd: money("starting_cash_usd"),
  initializedAt: ts("initialized_at"),
  rowVersion: integer("row_version").notNull().default(1),
  fractionalShares: boolean("fractional_shares").notNull().default(false),
  quantityStep: money("quantity_step").notNull().default("1"),
  minOrderNotional: money("min_order_notional").notNull().default("1"),
  feeBps: money("fee_bps").notNull().default("0"),
  unsettledProceedsSpendable: boolean("unsettled_proceeds_spendable").notNull().default(false),
  strategyStateReady: boolean("strategy_state_ready").notNull().default(false),
  initialDeploymentPending: boolean("initial_deployment_pending").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const portfolioMembers = pgTable(
  "portfolio_members",
  {
    portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
    userId: uuid("user_id").notNull().references(() => users.id),
    role: text("role").notNull().default("admin"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.portfolioId, table.userId] })],
);

export const strategyVersions = pgTable("strategy_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  configJson: jsonb("config_json").notNull(),
  configHash: text("config_hash").notNull().unique(),
  effectiveAt: ts("effective_at").notNull().defaultNow(),
});

export const instruments = pgTable("instruments", {
  symbol: text("symbol").primaryKey(),
  exchange: text("exchange").notNull(),
  quoteCurrency: text("quote_currency").notNull(),
  quantityStep: money("quantity_step").notNull().default("1"),
});

export const exchangeSessions = pgTable(
  "exchange_sessions",
  {
    exchange: text("exchange").notNull(),
    sessionDate: date("session_date").notNull(),
    openAt: ts("open_at"),
    closeAt: ts("close_at"),
    isTradingDay: boolean("is_trading_day").notNull(),
    earlyClose: boolean("early_close").notNull().default(false),
    revision: integer("revision").notNull().default(1),
    source: text("source").notNull(),
  },
  (table) => [primaryKey({ columns: [table.exchange, table.sessionDate] })],
);

export const dailyBars = pgTable(
  "daily_bars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    symbol: text("symbol").notNull(),
    sessionDate: date("session_date").notNull(),
    open: money("open").notNull(),
    high: money("high").notNull(),
    low: money("low").notNull(),
    close: money("close").notNull(),
    adjustmentType: text("adjustment_type").notNull(),
    finalized: boolean("finalized").notNull(),
    revision: integer("revision").notNull().default(1),
    source: text("source").notNull(),
    fetchedAt: ts("fetched_at").notNull().defaultNow(),
    qualityStatus: text("quality_status").notNull(),
  },
  (table) => [
    uniqueIndex("daily_bars_identity").on(table.symbol, table.sessionDate, table.adjustmentType, table.revision),
  ],
);

export const marketQuotes = pgTable("market_quotes", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  price: money("price").notNull(),
  observedAt: ts("observed_at").notNull(),
  fetchedAt: ts("fetched_at").notNull().defaultNow(),
  delaySeconds: integer("delay_seconds"),
  source: text("source").notNull(),
  enteredBy: uuid("entered_by"),
});

export const fxRates = pgTable("fx_rates", {
  id: uuid("id").primaryKey().defaultRandom(),
  pair: text("pair").notNull(),
  observedAt: ts("observed_at").notNull(),
  rate: money("rate").notNull(),
  source: text("source").notNull(),
});

export const corporateActions = pgTable("corporate_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: text("symbol").notNull(),
  effectiveDate: date("effective_date").notNull(),
  type: text("type").notNull(),
  ratio: money("ratio").notNull(),
  providerId: text("provider_id").notNull().unique(),
  appliedAt: ts("applied_at"),
});

export const lots = pgTable("lots", {
  id: uuid("id").primaryKey().defaultRandom(),
  portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
  symbol: text("symbol").notNull(),
  origin: text("origin").notNull(),
  anchor: money("anchor"),
  averageCost: money("average_cost"),
  anchorPending: boolean("anchor_pending").notNull().default(false),
  qty: money("qty").notNull(),
  stateJson: jsonb("state_json").$type<LotState>().notNull(),
  revision: integer("revision").notNull().default(1),
  parentOrderId: uuid("parent_order_id"),
  needsStrategySetup: boolean("needs_strategy_setup").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  closedAt: ts("closed_at"),
});

export const cashLedger = pgTable("cash_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
  currency: text("currency").notNull(),
  signedAmount: money("signed_amount").notNull(),
  type: text("type").notNull(),
  occurredAt: ts("occurred_at").notNull(),
  settlementState: text("settlement_state").notNull(),
  reference: text("reference").unique(),
  note: text("note"),
  actorUserId: uuid("actor_user_id"),
  reversesId: uuid("reverses_id"),
});

export const plannedOrders = pgTable("planned_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").notNull(),
  symbol: text("symbol").notNull(),
  side: text("side").notNull(),
  targetQty: money("target_qty").notNull(),
  filledQty: money("filled_qty").notNull().default("0"),
  reservedCash: money("reserved_cash").notNull().default("0"),
  referencePrice: money("reference_price"),
  priceObservedAt: ts("price_observed_at"),
  status: text("status").notNull(),
  reasonCodes: jsonb("reason_codes").$type<string[]>().notNull(),
  reason: text("reason").notNull(),
  step: text("step").notNull(),
  lotId: uuid("lot_id"),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  sortPriority: integer("sort_priority").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const fills = pgTable(
  "fills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
    orderId: uuid("order_id"),
    symbol: text("symbol").notNull(),
    side: text("side").notNull(),
    quantity: money("quantity").notNull(),
    price: money("price").notNull(),
    fee: money("fee").notNull(),
    executedAt: ts("executed_at").notNull(),
    brokerTradeId: text("broker_trade_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    actorUserId: uuid("actor_user_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fills_idempotency").on(table.portfolioId, table.idempotencyKey),
    uniqueIndex("fills_broker_trade").on(table.portfolioId, table.brokerTradeId).where(sql`${table.brokerTradeId} is not null`),
  ],
);

export const lotEvents = pgTable("lot_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  lotId: uuid("lot_id").notNull().references(() => lots.id),
  eventType: text("event_type").notNull(),
  qtyDelta: money("qty_delta").notNull(),
  payload: jsonb("payload").notNull(),
  sourceEventId: text("source_event_id").notNull().unique(),
  version: integer("version").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const weeklySignals = pgTable(
  "weekly_signals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
    marketWeek: text("market_week").notNull(),
    configHash: text("config_hash").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    signalPayload: jsonb("signal_payload").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    supersededAt: ts("superseded_at"),
  },
  (table) => [
    uniqueIndex("weekly_signals_active").on(table.portfolioId, table.marketWeek).where(sql`${table.supersededAt} is null`),
  ],
);

export const executionSessions = pgTable(
  "execution_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
    marketWeek: text("market_week").notNull(),
    windowStart: ts("window_start"),
    windowEnd: ts("window_end"),
    status: text("status").notNull(),
    discretionaryCap: money("discretionary_cap").notNull().default("0"),
    discretionaryReserved: money("discretionary_reserved").notNull().default("0"),
    discretionarySpent: money("discretionary_spent").notNull().default("0"),
    discretionaryCapFrozen: boolean("discretionary_cap_frozen").notNull().default(false),
    rowVersion: integer("row_version").notNull().default(1),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("execution_sessions_week").on(table.portfolioId, table.marketWeek)],
);

export const actionPlans = pgTable("action_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  executionSessionId: uuid("execution_session_id").notNull().references(() => executionSessions.id),
  signalId: uuid("signal_id"),
  balanceRevision: integer("balance_revision").notNull(),
  quoteSnapshot: jsonb("quote_snapshot").notNull(),
  revision: integer("revision").notNull().default(1),
  status: text("status").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const plannedOrderAllocations = pgTable("planned_order_allocations", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => plannedOrders.id),
  lotId: uuid("lot_id"),
  quantity: money("quantity").notNull(),
  step: text("step").notNull(),
  priority: integer("priority").notNull(),
});

export const valuationSnapshots = pgTable("valuation_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
  asOf: ts("as_of").notNull(),
  equityUsd: money("equity_usd"),
  cashUsd: money("cash_usd").notNull(),
  totalUsd: money("total_usd"),
  pnlJson: jsonb("pnl_json").notNull(),
  returnsJson: jsonb("returns_json").notNull(),
  dataQuality: text("data_quality").notNull(),
  fxRate: money("fx_rate"),
  fxObservedAt: ts("fx_observed_at"),
});

export const dailyReports = pgTable(
  "daily_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
    reportDateKst: date("report_date_kst").notNull(),
    snapshotVersion: integer("snapshot_version").notNull(),
    contentJson: jsonb("content_json").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("daily_reports_version").on(table.portfolioId, table.reportDateKst, table.snapshotVersion)],
);

export const jobRuns = pgTable("job_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobKey: text("job_key").notNull().unique(),
  status: text("status").notNull(),
  startedAt: ts("started_at").notNull(),
  finishedAt: ts("finished_at"),
  attempt: integer("attempt").notNull().default(1),
  errorCode: text("error_code"),
  detail: text("detail"),
});

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  actor: text("actor"),
  action: text("action").notNull(),
  resourceId: text("resource_id"),
  result: text("result").notNull(),
  summary: jsonb("summary"),
  requestId: text("request_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (table) => [index("audit_events_created").on(table.createdAt)]);

export const reconciliations = pgTable("reconciliations", {
  id: uuid("id").primaryKey().defaultRandom(),
  portfolioId: uuid("portfolio_id").notNull().references(() => portfolios.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  actorUserId: uuid("actor_user_id"),
  brokerSnapshot: jsonb("broker_snapshot").notNull(),
  ledgerSnapshot: jsonb("ledger_snapshot").notNull(),
  matched: boolean("matched").notNull(),
  differences: jsonb("differences").notNull(),
});
