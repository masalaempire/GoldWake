-- This D1 database is independent of the race adapter in drizzle/.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL,
  username_key TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0)
);

CREATE TABLE sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_account ON sessions(account_id);
CREATE INDEX sessions_by_expiry ON sessions(expires_at);

CREATE TABLE auth_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX limits_by_expiry ON auth_limits(expires_at);

-- One receipt per lethal hit. A retry with the same ID cannot pay twice.
-- Guest participants have no account ID. The receipt never contains tokens.
CREATE TABLE arena_kills (
  id TEXT PRIMARY KEY NOT NULL,
  mode TEXT NOT NULL,
  killer TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  victim TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  helper TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  headshot INTEGER NOT NULL,
  coins INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX kills_by_killer ON arena_kills(killer, created_at);

-- Keep the receipt, wallet and stats in the same SQLite statement.
CREATE TRIGGER credit_arena_kill AFTER INSERT ON arena_kills
BEGIN
  UPDATE accounts SET kills = kills + 1, headshots = headshots + NEW.headshot,
    coins = coins + NEW.coins WHERE id = NEW.killer;
  UPDATE accounts SET deaths = deaths + 1 WHERE id = NEW.victim;
  UPDATE accounts SET assists = assists + 1 WHERE id = NEW.helper;
END;
