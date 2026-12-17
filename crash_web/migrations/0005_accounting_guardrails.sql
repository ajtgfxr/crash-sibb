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
