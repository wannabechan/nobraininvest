CREATE TABLE "action_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"execution_session_id" uuid NOT NULL,
	"signal_id" uuid,
	"balance_revision" integer NOT NULL,
	"quote_snapshot" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" text,
	"action" text NOT NULL,
	"resource_id" text,
	"result" text NOT NULL,
	"summary" jsonb,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_rate_limits" (
	"bucket_key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "auth_rate_limits_bucket_key_window_start_pk" PRIMARY KEY("bucket_key","window_start")
);
--> statement-breakpoint
CREATE TABLE "cash_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"signed_amount" numeric(28, 10) NOT NULL,
	"type" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"settlement_state" text NOT NULL,
	"reference" text,
	"note" text,
	"actor_user_id" uuid,
	"reverses_id" uuid,
	CONSTRAINT "cash_ledger_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "corporate_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"effective_date" date NOT NULL,
	"type" text NOT NULL,
	"ratio" numeric(28, 10) NOT NULL,
	"provider_id" text NOT NULL,
	"applied_at" timestamp with time zone,
	CONSTRAINT "corporate_actions_provider_id_unique" UNIQUE("provider_id")
);
--> statement-breakpoint
CREATE TABLE "daily_bars" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"session_date" date NOT NULL,
	"open" numeric(28, 10) NOT NULL,
	"high" numeric(28, 10) NOT NULL,
	"low" numeric(28, 10) NOT NULL,
	"close" numeric(28, 10) NOT NULL,
	"adjustment_type" text NOT NULL,
	"finalized" boolean NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"quality_status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"report_date_kst" date NOT NULL,
	"snapshot_version" integer NOT NULL,
	"content_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exchange_sessions" (
	"exchange" text NOT NULL,
	"session_date" date NOT NULL,
	"open_at" timestamp with time zone,
	"close_at" timestamp with time zone,
	"is_trading_day" boolean NOT NULL,
	"early_close" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "exchange_sessions_exchange_session_date_pk" PRIMARY KEY("exchange","session_date")
);
--> statement-breakpoint
CREATE TABLE "execution_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"market_week" text NOT NULL,
	"window_start" timestamp with time zone,
	"window_end" timestamp with time zone,
	"status" text NOT NULL,
	"discretionary_cap" numeric(28, 10) DEFAULT '0' NOT NULL,
	"discretionary_reserved" numeric(28, 10) DEFAULT '0' NOT NULL,
	"discretionary_spent" numeric(28, 10) DEFAULT '0' NOT NULL,
	"discretionary_cap_frozen" boolean DEFAULT false NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"order_id" uuid,
	"symbol" text NOT NULL,
	"side" text NOT NULL,
	"quantity" numeric(28, 10) NOT NULL,
	"price" numeric(28, 10) NOT NULL,
	"fee" numeric(28, 10) NOT NULL,
	"executed_at" timestamp with time zone NOT NULL,
	"broker_trade_id" text,
	"idempotency_key" text NOT NULL,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pair" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"rate" numeric(28, 10) NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"symbol" text PRIMARY KEY NOT NULL,
	"exchange" text NOT NULL,
	"quote_currency" text NOT NULL,
	"quantity_step" numeric(28, 10) DEFAULT '1' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_key" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"attempt" integer DEFAULT 1 NOT NULL,
	"error_code" text,
	"detail" text,
	CONSTRAINT "job_runs_job_key_unique" UNIQUE("job_key")
);
--> statement-breakpoint
CREATE TABLE "lot_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lot_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"qty_delta" numeric(28, 10) NOT NULL,
	"payload" jsonb NOT NULL,
	"source_event_id" text NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lot_events_source_event_id_unique" UNIQUE("source_event_id")
);
--> statement-breakpoint
CREATE TABLE "lots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"origin" text NOT NULL,
	"anchor" numeric(28, 10),
	"average_cost" numeric(28, 10),
	"anchor_pending" boolean DEFAULT false NOT NULL,
	"qty" numeric(28, 10) NOT NULL,
	"state_json" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"parent_order_id" uuid,
	"needs_strategy_setup" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "market_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"price" numeric(28, 10) NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delay_seconds" integer,
	"source" text NOT NULL,
	"entered_by" uuid
);
--> statement-breakpoint
CREATE TABLE "planned_order_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"lot_id" uuid,
	"quantity" numeric(28, 10) NOT NULL,
	"step" text NOT NULL,
	"priority" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planned_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"side" text NOT NULL,
	"target_qty" numeric(28, 10) NOT NULL,
	"filled_qty" numeric(28, 10) DEFAULT '0' NOT NULL,
	"reserved_cash" numeric(28, 10) DEFAULT '0' NOT NULL,
	"reference_price" numeric(28, 10),
	"price_observed_at" timestamp with time zone,
	"status" text NOT NULL,
	"reason_codes" jsonb NOT NULL,
	"reason" text NOT NULL,
	"step" text NOT NULL,
	"lot_id" uuid,
	"idempotency_key" text NOT NULL,
	"sort_priority" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planned_orders_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "portfolio_members" (
	"portfolio_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'admin' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_members_portfolio_id_user_id_pk" PRIMARY KEY("portfolio_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"mode" text NOT NULL,
	"base_currency" text DEFAULT 'USD' NOT NULL,
	"initialized_at" timestamp with time zone,
	"row_version" integer DEFAULT 1 NOT NULL,
	"fractional_shares" boolean DEFAULT false NOT NULL,
	"quantity_step" numeric(28, 10) DEFAULT '1' NOT NULL,
	"min_order_notional" numeric(28, 10) DEFAULT '1' NOT NULL,
	"fee_bps" numeric(28, 10) DEFAULT '0' NOT NULL,
	"unsettled_proceeds_spendable" boolean DEFAULT false NOT NULL,
	"strategy_state_ready" boolean DEFAULT false NOT NULL,
	"initial_deployment_pending" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid,
	"broker_snapshot" jsonb NOT NULL,
	"ledger_snapshot" jsonb NOT NULL,
	"matched" boolean NOT NULL,
	"differences" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "recovery_codes_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"credential_version" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "strategy_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"config_json" jsonb NOT NULL,
	"config_hash" text NOT NULL,
	"effective_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategy_versions_config_hash_unique" UNIQUE("config_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"normalized_email" text NOT NULL,
	"password_hash" text,
	"password_changed_at" timestamp with time zone,
	"credential_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_normalized_email_unique" UNIQUE("normalized_email")
);
--> statement-breakpoint
CREATE TABLE "valuation_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"as_of" timestamp with time zone NOT NULL,
	"equity_usd" numeric(28, 10),
	"cash_usd" numeric(28, 10) NOT NULL,
	"total_usd" numeric(28, 10),
	"pnl_json" jsonb NOT NULL,
	"returns_json" jsonb NOT NULL,
	"data_quality" text NOT NULL,
	"fx_rate" numeric(28, 10),
	"fx_observed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "weekly_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"market_week" text NOT NULL,
	"config_hash" text NOT NULL,
	"snapshot_hash" text NOT NULL,
	"signal_payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"superseded_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_execution_session_id_execution_sessions_id_fk" FOREIGN KEY ("execution_session_id") REFERENCES "public"."execution_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_ledger" ADD CONSTRAINT "cash_ledger_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "execution_sessions" ADD CONSTRAINT "execution_sessions_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot_events" ADD CONSTRAINT "lot_events_lot_id_lots_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."lots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_order_allocations" ADD CONSTRAINT "planned_order_allocations_order_id_planned_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."planned_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_members" ADD CONSTRAINT "portfolio_members_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolio_members" ADD CONSTRAINT "portfolio_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliations" ADD CONSTRAINT "reconciliations_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuation_snapshots" ADD CONSTRAINT "valuation_snapshots_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_signals" ADD CONSTRAINT "weekly_signals_portfolio_id_portfolios_id_fk" FOREIGN KEY ("portfolio_id") REFERENCES "public"."portfolios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_created" ON "audit_events" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_bars_identity" ON "daily_bars" USING btree ("symbol","session_date","adjustment_type","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_reports_version" ON "daily_reports" USING btree ("portfolio_id","report_date_kst","snapshot_version");--> statement-breakpoint
CREATE UNIQUE INDEX "execution_sessions_week" ON "execution_sessions" USING btree ("portfolio_id","market_week");--> statement-breakpoint
CREATE UNIQUE INDEX "fills_idempotency" ON "fills" USING btree ("portfolio_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "fills_broker_trade" ON "fills" USING btree ("portfolio_id","broker_trade_id") WHERE "fills"."broker_trade_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_signals_active" ON "weekly_signals" USING btree ("portfolio_id","market_week") WHERE "weekly_signals"."superseded_at" is null;