-- Only collectible finishes have rows. The default for each weapon is free.
CREATE TABLE skin_inventory (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  skin TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 0 AND 2147483647),
  PRIMARY KEY (account_id, skin)
);

-- Removing the last copy restores the default in the same transaction.
CREATE TABLE skin_equipment (
  account_id TEXT NOT NULL,
  weapon TEXT NOT NULL,
  skin TEXT NOT NULL,
  PRIMARY KEY (account_id, weapon),
  FOREIGN KEY (account_id, skin) REFERENCES skin_inventory(account_id, skin) ON DELETE CASCADE
);

-- One leg per account. Both legs of a trade share an operation ID and
-- commit in one D1 batch. Only the server creates the JSON transfer terms.
CREATE TABLE skin_receipts (
  seq INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  operation TEXT NOT NULL,
  settlement TEXT UNIQUE, -- Set only on the first leg. Unique across all traders.
  request TEXT NOT NULL,
  result TEXT NOT NULL,
  UNIQUE (account_id, operation)
);
CREATE INDEX skin_history ON skin_receipts(account_id, seq DESC);

-- Reject unfulfillable offers BEFORE netting the incoming items or coins.
-- ABORT also rolls back a previously executed leg in the same D1 batch.
CREATE TRIGGER apply_skin_receipt AFTER INSERT ON skin_receipts
BEGIN
  SELECT RAISE(ABORT, 'insufficient coins')
    WHERE (SELECT coins FROM accounts WHERE id = NEW.account_id) < json_extract(NEW.result, '$.give.coins');

  SELECT RAISE(ABORT, 'missing skin')
    WHERE EXISTS (
      SELECT 1 FROM json_each(NEW.result, '$.give.items') outgoing
      LEFT JOIN skin_inventory i ON i.account_id = NEW.account_id AND i.skin = outgoing.key
      WHERE outgoing.value > COALESCE(i.quantity, 0)
    );

  SELECT RAISE(ABORT, 'missing skin')
    WHERE json_extract(NEW.result, '$.kind') = 'equip' AND json_extract(NEW.result, '$.skin') IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM skin_inventory
        WHERE account_id = NEW.account_id AND skin = json_extract(NEW.result, '$.skin'));

  UPDATE accounts SET coins = coins - json_extract(NEW.result, '$.give.coins') + json_extract(NEW.result, '$.receive.coins')
    WHERE id = NEW.account_id AND json_extract(NEW.result, '$.give.coins') <> json_extract(NEW.result, '$.receive.coins');
  SELECT RAISE(ABORT, 'wallet full') WHERE
    (SELECT coins FROM accounts WHERE id = NEW.account_id) > 2147483647 AND
    json_extract(NEW.result, '$.receive.coins') > json_extract(NEW.result, '$.give.coins');

  UPDATE skin_inventory SET quantity = quantity -
    (SELECT value FROM json_each(NEW.result, '$.give.items') WHERE key = skin_inventory.skin)
    WHERE account_id = NEW.account_id AND skin IN (SELECT key FROM json_each(NEW.result, '$.give.items'));

  INSERT INTO skin_inventory(account_id, skin, quantity)
    SELECT NEW.account_id, key, value FROM json_each(NEW.result, '$.receive.items') WHERE true
    ON CONFLICT(account_id, skin) DO UPDATE SET quantity = quantity + excluded.quantity;

  DELETE FROM skin_inventory WHERE account_id = NEW.account_id AND quantity = 0;

  DELETE FROM skin_equipment WHERE account_id = NEW.account_id AND weapon = json_extract(NEW.result, '$.weapon');
  INSERT INTO skin_equipment(account_id, weapon, skin)
    SELECT NEW.account_id, json_extract(NEW.result, '$.weapon'), json_extract(NEW.result, '$.skin')
    WHERE json_extract(NEW.result, '$.kind') = 'equip' AND json_extract(NEW.result, '$.skin') IS NOT NULL;
END;
