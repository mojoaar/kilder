DELETE FROM "api_tokens" WHERE "user_id" NOT IN (SELECT "id" FROM "user");--> statement-breakpoint
DELETE FROM "feed_tokens" WHERE "user_id" NOT IN (SELECT "id" FROM "user");--> statement-breakpoint
DELETE FROM "push_subscriptions" WHERE "user_id" NOT IN (SELECT "id" FROM "user");--> statement-breakpoint
DELETE FROM "source_suggestions" WHERE "user_id" NOT IN (SELECT "id" FROM "user");--> statement-breakpoint
UPDATE "source_suggestions" SET "reviewed_by" = NULL WHERE "reviewed_by" IS NOT NULL AND "reviewed_by" NOT IN (SELECT "id" FROM "user");--> statement-breakpoint
DELETE FROM "subscriptions" WHERE "user_id" NOT IN (SELECT "id" FROM "user");--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_tokens" ADD CONSTRAINT "feed_tokens_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_suggestions" ADD CONSTRAINT "source_suggestions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_suggestions" ADD CONSTRAINT "source_suggestions_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;