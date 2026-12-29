-- Older receipts contain only a reward tier, so their times are unknown.
ALTER TABLE parkour_finishes ADD COLUMN elapsed_ms REAL CHECK (elapsed_ms > 0);

ALTER TABLE parkour_finishes ADD COLUMN course TEXT NOT NULL DEFAULT 'highwater'
  CHECK (course IN ('highwater', 'redwash', 'mossfall'));

CREATE TABLE parkour_bests (
  course TEXT NOT NULL CHECK (course IN ('highwater', 'redwash', 'mossfall')),
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  best_ms INTEGER NOT NULL CHECK (best_ms >= 0),
  PRIMARY KEY (course, account_id)
);
CREATE INDEX parkour_by_time ON parkour_bests(course, best_ms, account_id);

-- Rank at the hundredth shown on the HUD. Only a new receipt can improve
-- a best, so a retry with a different duration cannot change the board.
CREATE TRIGGER rank_parkour_finish AFTER INSERT ON parkour_finishes
WHEN NEW.elapsed_ms IS NOT NULL
BEGIN
  INSERT INTO parkour_bests (course, account_id, best_ms)
  VALUES (NEW.course, NEW.account_id, CAST(NEW.elapsed_ms / 10 AS INTEGER) * 10)
  ON CONFLICT(course, account_id) DO UPDATE SET best_ms = excluded.best_ms
  WHERE excluded.best_ms < parkour_bests.best_ms;
END;
