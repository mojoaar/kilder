ALTER TABLE "user" ADD COLUMN "width" text DEFAULT 'current';
--> statement-breakpoint
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY source_id, substring(url from 'computerworld\.dk/art/([0-9]+)')
    ORDER BY first_seen_at DESC, id DESC
  ) AS rn
  FROM items
  WHERE url ~* 'computerworld\.dk/art/[0-9]+'
)
DELETE FROM items WHERE id IN (SELECT id FROM ranked WHERE rn > 1);
--> statement-breakpoint
UPDATE items
SET canonical_url = 'https://www.computerworld.dk/art/' || substring(url from 'computerworld\.dk/art/([0-9]+)')
WHERE url ~* 'computerworld\.dk/art/[0-9]+';
