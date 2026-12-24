CREATE TABLE IF NOT EXISTS races (
  sea TEXT PRIMARY KEY NOT NULL,
  updated INTEGER NOT NULL,
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orders (
  sea TEXT NOT NULL,
  seat TEXT NOT NULL,
  updated INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  message TEXT NOT NULL,
  PRIMARY KEY (sea,seat)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS last_seen ON orders (updated);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS last_tick ON races (updated);
