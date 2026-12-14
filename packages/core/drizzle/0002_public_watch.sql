CREATE TABLE "price_outcomes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"alert_id" uuid,
	"pool_address" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"price_usd" double precision NOT NULL,
	"change_15_pct" double precision NOT NULL,
	"change_60_pct" double precision NOT NULL,
	"worst_60_pct" double precision NOT NULL,
	CONSTRAINT "price_outcomes_alert_id_unique" UNIQUE("alert_id")
);
--> statement-breakpoint
CREATE TABLE "public_pools" (
	"pool_address" text PRIMARY KEY NOT NULL,
	"mint" text NOT NULL,
	"side" text NOT NULL,
	"symbol" text,
	"token_name" text,
	"image_url" text,
	"name" text,
	"dex" text,
	"fdv_usd" double precision,
	"reserve_usd" double precision,
	"active" boolean DEFAULT true NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"baseline_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "alerts" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "alerts" ALTER COLUMN "wallet_address" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "price_outcomes" ADD CONSTRAINT "price_outcomes_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "outcome_baseline" ON "price_outcomes" USING btree ("pool_address","at") WHERE kind = 'baseline';--> statement-breakpoint
CREATE INDEX "outcome_at" ON "price_outcomes" USING btree ("at");