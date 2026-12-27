-- A run ID comes from the arena host. Retrying a completed write must not
-- credit that run again or affect any combat counters.
CREATE TABLE parkour_finishes (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  coins INTEGER NOT NULL CHECK (coins > 0),
  created_at INTEGER NOT NULL
);
CREATE INDEX finishes_by_runner ON parkour_finishes(account_id, created_at);

CREATE TRIGGER credit_parkour_finish AFTER INSERT ON parkour_finishes
BEGIN
  UPDATE accounts SET coins = coins + NEW.coins WHERE id = NEW.account_id;
END;
