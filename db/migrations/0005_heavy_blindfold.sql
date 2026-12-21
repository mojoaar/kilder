CREATE TABLE "resource_samples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sampled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cpu_percent" double precision,
	"mem_used" bigint DEFAULT 0 NOT NULL,
	"mem_limit" bigint DEFAULT 0 NOT NULL,
	"disk_used" bigint DEFAULT 0 NOT NULL,
	"disk_total" bigint DEFAULT 0 NOT NULL,
	"heap_used" bigint DEFAULT 0 NOT NULL,
	"rss" bigint DEFAULT 0 NOT NULL
);
