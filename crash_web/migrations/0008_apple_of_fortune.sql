-- Apple of Fortune: independent training balance and server-authoritative rounds.
CREATE TABLE IF NOT EXISTS apple_wallet (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_milli INTEGER NOT NULL DEFAULT 10000000 CHECK (balance_milli >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS apple_games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stake_milli INTEGER NOT NULL CHECK (stake_milli > 0),
  bombs INTEGER NOT NULL CHECK (bombs IN (2,3,4)),
  row INTEGER NOT NULL DEFAULT 0 CHECK (row BETWEEN 0 AND 5),
  layout TEXT NOT NULL,
  picks TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOST','CASHED')),
  payout_milli INTEGER NOT NULL DEFAULT 0,
  credited INTEGER NOT NULL DEFAULT 0 CHECK (credited IN (0,1)),
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_apple_one_active ON apple_games(user_id) WHERE status='ACTIVE';
CREATE INDEX IF NOT EXISTS idx_apple_user ON apple_games(user_id,id DESC);
