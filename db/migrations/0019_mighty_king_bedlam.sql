ALTER TABLE "items" ADD COLUMN "enrichment_attempted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "enrichment_attempt_count" integer DEFAULT 0 NOT NULL;