ALTER TABLE "subscriptions" ADD COLUMN "push_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "push_quiet_start" integer;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "push_quiet_end" integer;