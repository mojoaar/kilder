CREATE INDEX "scrape_runs_started_at_idx" ON "scrape_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "subscriptions_source_idx" ON "subscriptions" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "user_item_states_item_idx" ON "user_item_states" USING btree ("item_id");