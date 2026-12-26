-- Which version of the terms each account accepted, and when. Accounts made
-- before this migration have no record and are asked on their next visit.
ALTER TABLE accounts ADD COLUMN terms_version TEXT;
ALTER TABLE accounts ADD COLUMN terms_at INTEGER;
