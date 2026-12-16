ALTER TABLE smoke_daily ADD COLUMN has_completion INTEGER NOT NULL DEFAULT 0
  CHECK (has_completion IN (0, 1));
--> statement-breakpoint
-- Before completion tracking, a row represented a day with at least one counted round.
UPDATE smoke_daily SET has_completion = 1 WHERE count > 0;
--> statement-breakpoint
CREATE INDEX smoke_active_days ON smoke_daily(user_id, day) WHERE has_completion = 1;
