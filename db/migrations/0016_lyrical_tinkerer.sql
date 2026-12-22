CREATE TABLE "user_item_states" (
	"user_id" text NOT NULL,
	"item_id" uuid NOT NULL,
	"saved_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	CONSTRAINT "user_item_states_user_id_item_id_pk" PRIMARY KEY("user_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "user_item_states" ADD CONSTRAINT "user_item_states_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_item_states" ADD CONSTRAINT "user_item_states_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_item_states_user_saved_idx" ON "user_item_states" USING btree ("user_id","saved_at");