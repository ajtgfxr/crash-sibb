-- One shared, simulated-only balance across games; no payment provider or real-money rail.
CREATE TABLE IF NOT EXISTS real_wallet (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_milli INTEGER NOT NULL DEFAULT 0 CHECK (balance_milli >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS real_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount_milli INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_real_ledger_user ON real_ledger(user_id,id DESC);
CREATE TRIGGER IF NOT EXISTS simulated_ledger_no_update BEFORE UPDATE ON real_ledger
BEGIN SELECT RAISE(ABORT,'Simulation ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS simulated_ledger_no_delete BEFORE DELETE ON real_ledger
BEGIN SELECT RAISE(ABORT,'Simulation ledger is append-only'); END;
