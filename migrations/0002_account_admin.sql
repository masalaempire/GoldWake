-- A deployment operator pins one existing account separately from this
-- schema. No signup, username, display name or in-game host can claim it.
CREATE TABLE account_owner (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE
);

-- A password check unlocks one signed-in session for a short time. Deleting
-- a session or removing the owner invalidates access immediately.
CREATE TABLE admin_grants (
  session_digest TEXT PRIMARY KEY NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES account_owner(account_id) ON DELETE CASCADE,
  proof_digest TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE account_edits (
  id INTEGER PRIMARY KEY,
  actor_id TEXT NOT NULL,
  target_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  previous TEXT NOT NULL,
  updated TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX edits_by_target ON account_edits(target_id, id DESC);

-- Only a successful, authorized receipt can change the balance or counters.
-- Applying a correction does not create or alter any gameplay receipts.
CREATE TRIGGER apply_account_edit AFTER INSERT ON account_edits
BEGIN
  UPDATE accounts SET
    coins = json_extract(NEW.updated, '$.coins'),
    kills = json_extract(NEW.updated, '$.kills'),
    deaths = json_extract(NEW.updated, '$.deaths'),
    assists = json_extract(NEW.updated, '$.assists'),
    headshots = json_extract(NEW.updated, '$.headshots')
  WHERE id = NEW.target_id;
END;
