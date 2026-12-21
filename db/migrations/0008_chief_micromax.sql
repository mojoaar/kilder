ALTER TABLE "items" ADD COLUMN "sort_at" timestamp with time zone GENERATED ALWAYS AS (coalesce(published_at, first_seen_at)) STORED NOT NULL;--> statement-breakpoint
CREATE INDEX "items_source_sort_idx" ON "items" USING btree ("source_id","sort_at");--> statement-breakpoint
CREATE INDEX "items_sort_idx" ON "items" USING btree ("sort_at","id");--> statement-breakpoint
CREATE INDEX "resource_samples_sampled_idx" ON "resource_samples" USING btree ("sampled_at");