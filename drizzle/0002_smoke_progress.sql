ALTER TABLE smoke_accounts ADD COLUMN completed INTEGER NOT NULL DEFAULT 0
  CHECK (typeof(completed) = 'integer' AND completed >= 0);
--> statement-breakpoint
-- Older rounds did not retain their outcome. Credit the existing leaderboard count once.
UPDATE smoke_accounts SET completed = total WHERE total > 0;
