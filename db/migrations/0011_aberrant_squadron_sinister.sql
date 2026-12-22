ALTER TABLE "sources" ADD COLUMN "kind" text DEFAULT 'builtin' NOT NULL;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "home_url" text;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "retention_days" integer;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "retention_max_items" integer;