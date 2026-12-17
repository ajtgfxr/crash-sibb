-- Crash Lab: clean D1 setup for Cloudflare Dashboard > D1 > Console
-- WARNING: This script deletes the existing Crash Lab tables and their data.
-- Run ONLY on the intended empty/test database.

DROP TRIGGER IF EXISTS grant_welcome_credits;
DROP TRIGGER IF EXISTS settle_new_bet;
DROP TRIGGER IF EXISTS settle_cashout;
DROP TRIGGER IF EXISTS apply_admin_adjustment;

DROP TABLE IF EXISTS api_rate_limits;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS admin_adjustments;
DROP TABLE IF EXISTS admin_audit;
DROP TABLE IF EXISTS credit_ledger;
DROP TABLE IF EXISTS bets;
DROP TABLE IF EXISTS rounds;
DROP TABLE IF EXISTS game_settings;
DROP TABLE IF EXISTS users;

-- Create the complete schema, indexes, settings, and accounting triggers:
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_id TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  credits_milli INTEGER NOT NULL DEFAULT 0 CHECK (credits_milli >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE rounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('BETTING', 'FLYING', 'CRASHED')),
  crash_point REAL NOT NULL,
  started_at INTEGER NOT NULL,
  betting_ends_at INTEGER NOT NULL,
  crashed_at INTEGER,
  total_bets_milli INTEGER NOT NULL DEFAULT 0,
  total_payouts_milli INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX one_live_round ON rounds ((1)) WHERE status IN ('BETTING', 'FLYING');
CREATE INDEX idx_rounds_history ON rounds(status, id DESC);

CREATE TABLE bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id INTEGER NOT NULL REFERENCES rounds(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  stake_milli INTEGER NOT NULL CHECK (stake_milli > 0),
  auto_cashout REAL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CASHED_OUT', 'LOST')),
  cashout_multiplier REAL,
  payout_milli INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(round_id, user_id)
);
CREATE INDEX idx_bets_round ON bets(round_id);
CREATE INDEX idx_bets_active ON bets(status, round_id);
CREATE INDEX idx_bets_user ON bets(user_id, id DESC);

CREATE TABLE credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount_milli INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_ledger_user ON credit_ledger(user_id, id DESC);

CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL REFERENCES users(id),
  target_user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE admin_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL REFERENCES users(id),
  target_user_id INTEGER NOT NULL REFERENCES users(id),
  amount_milli INTEGER NOT NULL CHECK (amount_milli != 0),
  reason TEXT NOT NULL,
  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX idx_admin_adjustments_request_id
  ON admin_adjustments(request_id) WHERE request_id IS NOT NULL;

CREATE TABLE sessions (
  sid_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE game_settings (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT INTO game_settings(key, value) VALUES
  ('reserve_milli', 1000000000000000),
  ('total_issued_milli', 1000000000000000),
  ('treasury_model_version', 2),
  ('paused', 0),
  ('pause_requested', 0);

CREATE TABLE api_rate_limits (
  bucket_hash TEXT NOT NULL,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_hash, window_started_at)
);

-- Welcome credits are minted outside the treasury. Total issuance records the grant; the reserve is untouched.
CREATE TRIGGER grant_welcome_credits
AFTER INSERT ON users
WHEN NEW.role = 'player'
BEGIN
  UPDATE users SET credits_milli = 5000000 WHERE id = NEW.id;
  UPDATE game_settings SET value = value + 5000000 WHERE key = 'total_issued_milli';
  INSERT INTO credit_ledger(user_id, amount_milli, reason) VALUES (NEW.id, 5000000, 'WELCOME_DEMO_CREDITS');
END;

-- Bets debit the player and hold the stake as escrow; the reserve is unchanged until settlement.
CREATE TRIGGER settle_new_bet
AFTER INSERT ON bets
BEGIN
  SELECT CASE WHEN
    (SELECT value FROM game_settings WHERE key = 'reserve_milli') <
    COALESCE((SELECT SUM(stake_milli * 24) FROM bets WHERE status = 'ACTIVE'), 0)
  THEN RAISE(ABORT, 'The virtual reserve cannot cover all maximum demo profits right now') END;
  UPDATE users SET credits_milli = credits_milli - NEW.stake_milli
    WHERE id = NEW.user_id AND is_active = 1 AND credits_milli >= NEW.stake_milli;
  SELECT CASE WHEN changes() != 1 THEN RAISE(ABORT, 'Not enough demo credits or account unavailable') END;
  UPDATE rounds SET total_bets_milli = total_bets_milli + NEW.stake_milli WHERE id = NEW.round_id;
  INSERT INTO credit_ledger(user_id, amount_milli, reason, reference_id)
    VALUES (NEW.user_id, -NEW.stake_milli, 'ROUND_BET', NEW.id);
END;

-- A winning bet transition updates the user, reserve, round totals, and ledger atomically.
CREATE TRIGGER settle_cashout
AFTER UPDATE OF status ON bets
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'CASHED_OUT'
BEGIN
  UPDATE game_settings SET value = value - (NEW.payout_milli - NEW.stake_milli)
    WHERE key = 'reserve_milli' AND value >= (NEW.payout_milli - NEW.stake_milli);
  SELECT CASE WHEN changes() != 1 THEN RAISE(ABORT, 'Virtual reserve integrity check failed') END;
  UPDATE users SET credits_milli = credits_milli + NEW.payout_milli WHERE id = NEW.user_id;
  UPDATE rounds SET total_payouts_milli = total_payouts_milli + NEW.payout_milli WHERE id = NEW.round_id;
  INSERT INTO credit_ledger(user_id, amount_milli, reason, reference_id)
    VALUES (NEW.user_id, NEW.payout_milli, 'ROUND_PAYOUT', NEW.id);
END;

-- A losing bet transfers the staked amount to the program reserve exactly once.
CREATE TRIGGER settle_lost_bet
AFTER UPDATE OF status ON bets
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'LOST'
BEGIN
  UPDATE game_settings SET value = value + NEW.stake_milli WHERE key = 'reserve_milli';
END;

-- Admin adjustments are journaled as a single row; this trigger applies all accounting side effects.
CREATE TRIGGER apply_admin_adjustment
AFTER INSERT ON admin_adjustments
BEGIN
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.admin_id) != 'admin'
    THEN RAISE(ABORT, 'Admin access required') END;
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.target_user_id) != 'player'
    THEN RAISE(ABORT, 'Player not found') END;
  SELECT CASE WHEN (SELECT credits_milli FROM users WHERE id = NEW.target_user_id) + NEW.amount_milli < 0
    THEN RAISE(ABORT, 'Adjustment would make balance negative') END;
  SELECT CASE WHEN NEW.amount_milli > 0 AND
    (SELECT value FROM game_settings WHERE key = 'reserve_milli') - NEW.amount_milli <
    COALESCE((SELECT SUM(stake_milli * 24) FROM bets WHERE status = 'ACTIVE'), 0)
    THEN RAISE(ABORT, 'The available virtual reserve does not have enough demo credits') END;
  UPDATE users SET credits_milli = credits_milli + NEW.amount_milli WHERE id = NEW.target_user_id;
  UPDATE game_settings SET value = value - NEW.amount_milli WHERE key = 'reserve_milli';
  INSERT INTO credit_ledger(user_id, amount_milli, reason)
    VALUES (NEW.target_user_id, NEW.amount_milli, 'ADMIN: ' || NEW.reason);
  INSERT INTO admin_audit(admin_id, target_user_id, action, details)
    VALUES (NEW.admin_id, NEW.target_user_id, 'CREDIT_ADJUSTMENT', (NEW.amount_milli / 1000.0) || ': ' || NEW.reason);
END;


-- Apply the same settlement and append-only ledger guardrails as migrations/0005.
-- Harden the D1 ledger and game settlement invariants at the database layer.
-- All amounts are milli-credits; valid wagers are 5..5,000 demo credits.

DROP TRIGGER IF EXISTS settle_new_bet;
CREATE TRIGGER settle_new_bet
AFTER INSERT ON bets
BEGIN
  SELECT CASE WHEN NEW.stake_milli < 5000 OR NEW.stake_milli > 5000000
    THEN RAISE(ABORT, 'Bet amount is outside the allowed range') END;
  SELECT CASE WHEN NEW.auto_cashout IS NOT NULL AND
    (NEW.auto_cashout < 1.01 OR NEW.auto_cashout > 25)
    THEN RAISE(ABORT, 'Auto cash-out value is outside the allowed range') END;
  SELECT CASE WHEN (SELECT status FROM rounds WHERE id = NEW.round_id) != 'BETTING'
    THEN RAISE(ABORT, 'Betting is closed') END;
  UPDATE users SET credits_milli = credits_milli - NEW.stake_milli
    WHERE id = NEW.user_id AND is_active = 1 AND credits_milli >= NEW.stake_milli;
  SELECT CASE WHEN changes() != 1
    THEN RAISE(ABORT, 'Not enough demo credits or account unavailable') END;
  SELECT CASE WHEN (SELECT value FROM game_settings WHERE key = 'reserve_milli') <
    COALESCE((SELECT SUM(stake_milli * 24) FROM bets WHERE status = 'ACTIVE'), 0)
    THEN RAISE(ABORT, 'The virtual reserve cannot cover all maximum demo profits right now') END;
  UPDATE rounds SET total_bets_milli = total_bets_milli + NEW.stake_milli WHERE id = NEW.round_id;
  INSERT INTO credit_ledger(user_id, amount_milli, reason, reference_id)
    VALUES (NEW.user_id, -NEW.stake_milli, 'ROUND_BET', NEW.id);
END;

DROP TRIGGER IF EXISTS settle_cashout;
CREATE TRIGGER settle_cashout
AFTER UPDATE OF status ON bets
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'CASHED_OUT'
BEGIN
  SELECT CASE WHEN (SELECT status FROM rounds WHERE id = NEW.round_id) != 'FLYING'
    THEN RAISE(ABORT, 'The round is not flying') END;
  SELECT CASE WHEN NEW.cashout_multiplier IS NULL OR
    NEW.cashout_multiplier < 1.0 OR NEW.cashout_multiplier > 25
    THEN RAISE(ABORT, 'Cash-out multiplier is outside the allowed range') END;
  SELECT CASE WHEN NEW.cashout_multiplier >=
    (SELECT crash_point FROM rounds WHERE id = NEW.round_id)
    THEN RAISE(ABORT, 'Cash-out is not valid after the crash point') END;
  SELECT CASE WHEN NEW.payout_milli !=
    CAST((NEW.stake_milli * CAST(ROUND(NEW.cashout_multiplier * 1000) AS INTEGER)) / 1000 AS INTEGER)
    OR NEW.payout_milli < NEW.stake_milli
    OR NEW.payout_milli > NEW.stake_milli * 25
    THEN RAISE(ABORT, 'Payout calculation is invalid') END;
  UPDATE game_settings SET value = value - (NEW.payout_milli - NEW.stake_milli)
    WHERE key = 'reserve_milli' AND value >= (NEW.payout_milli - NEW.stake_milli);
  SELECT CASE WHEN changes() != 1
    THEN RAISE(ABORT, 'Virtual reserve integrity check failed') END;
  UPDATE users SET credits_milli = credits_milli + NEW.payout_milli WHERE id = NEW.user_id;
  UPDATE rounds SET total_payouts_milli = total_payouts_milli + NEW.payout_milli WHERE id = NEW.round_id;
  INSERT INTO credit_ledger(user_id, amount_milli, reason, reference_id)
    VALUES (NEW.user_id, NEW.payout_milli, 'ROUND_PAYOUT', NEW.id);
END;

DROP TRIGGER IF EXISTS settle_lost_bet;
CREATE TRIGGER settle_lost_bet
AFTER UPDATE OF status ON bets
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'LOST'
BEGIN
  SELECT CASE WHEN (SELECT status FROM rounds WHERE id = NEW.round_id) != 'CRASHED'
    THEN RAISE(ABORT, 'A bet can only be lost after the round crashes') END;
  UPDATE game_settings SET value = value + NEW.stake_milli WHERE key = 'reserve_milli';
END;

CREATE TRIGGER IF NOT EXISTS immutable_credit_ledger_update
BEFORE UPDATE ON credit_ledger
BEGIN SELECT RAISE(ABORT, 'Credit ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_credit_ledger_delete
BEFORE DELETE ON credit_ledger
BEGIN SELECT RAISE(ABORT, 'Credit ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_admin_audit_update
BEFORE UPDATE ON admin_audit
BEGIN SELECT RAISE(ABORT, 'Administrative audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_admin_audit_delete
BEFORE DELETE ON admin_audit
BEGIN SELECT RAISE(ABORT, 'Administrative audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_admin_adjustments_update
BEFORE UPDATE ON admin_adjustments
BEGIN SELECT RAISE(ABORT, 'Administrative adjustments are append-only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_admin_adjustments_delete
BEFORE DELETE ON admin_adjustments
BEGIN SELECT RAISE(ABORT, 'Administrative adjustments are append-only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_bet_terms
BEFORE UPDATE OF round_id, user_id, stake_milli, auto_cashout ON bets
BEGIN SELECT RAISE(ABORT, 'Bet terms are immutable'); END;
CREATE TRIGGER IF NOT EXISTS valid_bet_transition
BEFORE UPDATE OF status ON bets
WHEN OLD.status != 'ACTIVE' OR NEW.status NOT IN ('CASHED_OUT', 'LOST')
BEGIN SELECT RAISE(ABORT, 'Invalid bet state transition'); END;

CREATE TRIGGER IF NOT EXISTS validate_admin_adjustment
BEFORE INSERT ON admin_adjustments
BEGIN
  SELECT CASE WHEN ABS(NEW.amount_milli) > 100000000
    THEN RAISE(ABORT, 'Adjustment exceeds the allowed limit') END;
  SELECT CASE WHEN length(trim(NEW.reason)) < 4 OR length(NEW.reason) > 120
    THEN RAISE(ABORT, 'A valid adjustment reason is required') END;
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.admin_id) != 'admin'
    THEN RAISE(ABORT, 'Admin access required') END;
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.target_user_id) != 'player'
    THEN RAISE(ABORT, 'Player not found') END;
END;

CREATE TRIGGER IF NOT EXISTS immutable_settlement_fields
BEFORE UPDATE OF payout_milli, cashout_multiplier ON bets
WHEN OLD.status != 'ACTIVE' OR NEW.status != 'CASHED_OUT'
BEGIN SELECT RAISE(ABORT, 'Settlement fields can only be set during cash-out'); END;
