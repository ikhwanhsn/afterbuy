CREATE TABLE "alert_evidence" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"alert_id" uuid NOT NULL,
	"ref_id" text NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"wallet_address" text NOT NULL,
	"mint" text NOT NULL,
	"symbol" text,
	"pool_address" text NOT NULL,
	"pool_name" text,
	"severity" text NOT NULL,
	"bundle" jsonb NOT NULL,
	"message_en" text NOT NULL,
	"message_id" text NOT NULL,
	"narrator" text NOT NULL,
	"detected_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"exit_signature" text,
	"telegram_sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "holdings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet_id" uuid NOT NULL,
	"mint" text NOT NULL,
	"symbol" text,
	"name" text,
	"image_url" text,
	"decimals" integer NOT NULL,
	"amount" double precision NOT NULL,
	"raw_amount" text NOT NULL,
	"token_program" text NOT NULL,
	"price_usd" double precision,
	"value_usd" double precision,
	"market_cap_usd" double precision,
	"skipped_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pool_snapshots" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"pool_address" text NOT NULL,
	"source" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"m5" jsonb,
	"price_usd" double precision,
	"reserve_usd" double precision
);
--> statement-breakpoint
CREATE TABLE "pool_state" (
	"pool_address" text PRIMARY KEY NOT NULL,
	"mint" text NOT NULL,
	"stream_state" text DEFAULT 'connecting' NOT NULL,
	"status" text DEFAULT 'ok' NOT NULL,
	"m5" jsonb,
	"h1" jsonb,
	"stats_at" timestamp with time zone,
	"price_usd" double precision,
	"reserve_usd" double precision,
	"rest_at" timestamp with time zone,
	"last_message_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code" text,
	"code_expires_at" timestamp with time zone,
	"chat_id" text,
	"mutes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"linked_at" timestamp with time zone,
	CONSTRAINT "telegram_links_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "telegram_links_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lang" text DEFAULT 'en' NOT NULL,
	"thresholds" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"include_large_caps" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"address" text NOT NULL,
	"last_sign_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallets_address_unique" UNIQUE("address")
);
--> statement-breakpoint
CREATE TABLE "watched_pools" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"wallet_id" uuid NOT NULL,
	"pool_address" text NOT NULL,
	"mint" text NOT NULL,
	"side" text NOT NULL,
	"name" text,
	"dex" text,
	"reserve_usd" double precision,
	"rank" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "worker_heartbeat" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"info" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert_evidence" ADD CONSTRAINT "alert_evidence_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watched_pools" ADD CONSTRAINT "watched_pools_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watched_pools" ADD CONSTRAINT "watched_pools_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evidence_alert" ON "alert_evidence" USING btree ("alert_id");--> statement-breakpoint
CREATE INDEX "alerts_user_time" ON "alerts" USING btree ("user_id","detected_at");--> statement-breakpoint
CREATE INDEX "alerts_pool_time" ON "alerts" USING btree ("pool_address","detected_at");--> statement-breakpoint
CREATE UNIQUE INDEX "holdings_wallet_mint" ON "holdings" USING btree ("wallet_id","mint");--> statement-breakpoint
CREATE INDEX "snap_pool_at" ON "pool_snapshots" USING btree ("pool_address","at");--> statement-breakpoint
CREATE UNIQUE INDEX "watched_user_pool" ON "watched_pools" USING btree ("user_id","pool_address");--> statement-breakpoint
CREATE INDEX "watched_pool" ON "watched_pools" USING btree ("pool_address");