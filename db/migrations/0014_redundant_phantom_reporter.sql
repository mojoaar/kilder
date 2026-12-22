CREATE TABLE "source_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"home_url" text,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"admin_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text
);
--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "width" DROP DEFAULT;--> statement-breakpoint
CREATE INDEX "source_suggestions_user_idx" ON "source_suggestions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "source_suggestions_status_idx" ON "source_suggestions" USING btree ("status");
--> statement-breakpoint
UPDATE "user" SET "width" = NULL WHERE "width" = 'current';
