-- Treasury accounting v2:
--   * The seed reserve is 1,000,000,000,000 CR.
--   * Welcome credits are minted outside the reserve.
--   * An open bet is held in escrow (player balance decreases, reserve unchanged).
--   * Loss adds the stake to reserve; win subtracts only net profit.
-- Values are stored in milli-credits (x1000).

-- Upgrade the previous 1,000,000,000 CR baseline to 1 trillion CR once,
-- preserving accumulated game profit/loss and all player balances.
UPDATE game_settings
SET value = value + 999000000000000 + COALESCE((
  SELECT SUM(amount_milli) FROM credit_ledger
  WHERE reason = 'WELCOME_DEMO_CREDITS' AND amount_milli > 0
), 0)
WHERE key = 'reserve_milli'
  AND (SELECT value FROM game_settings WHERE key = 'total_issued_milli') = 1000000000000;

UPDATE game_settings
SET value = 1000000000000000 + COALESCE((
  SELECT SUM(amount_milli) FROM credit_ledger
  WHERE reason = 'WELCOME_DEMO_CREDITS' AND amount_milli > 0
), 0)
WHERE key = 'total_issued_milli' AND value = 1000000000000;

-- Under the previous model, active stakes had already been added to reserve.
-- Move them to the escrow side of the integrity equation before replacing triggers.
UPDATE game_settings
SET value = value - COALESCE((SELECT SUM(stake_milli) FROM bets WHERE status = 'ACTIVE'), 0)
WHERE key = 'reserve_milli'
  AND NOT EXISTS (SELECT 1 FROM game_settings WHERE key = 'treasury_model_version' AND value >= 2);

DROP TRIGGER IF EXISTS grant_welcome_credits;
DROP TRIGGER IF EXISTS settle_new_bet;
DROP TRIGGER IF EXISTS settle_cashout;
DROP TRIGGER IF EXISTS settle_lost_bet;
DROP TRIGGER IF EXISTS apply_admin_adjustment;

CREATE TRIGGER grant_welcome_credits
AFTER INSERT ON users
WHEN NEW.role = 'player'
BEGIN
  UPDATE users SET credits_milli = 5000000 WHERE id = NEW.id;
  UPDATE game_settings SET value = value + 5000000 WHERE key = 'total_issued_milli';
  INSERT INTO credit_ledger(user_id, amount_milli, reason)
    VALUES (NEW.id, 5000000, 'WELCOME_DEMO_CREDITS');
END;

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

CREATE TRIGGER settle_lost_bet
AFTER UPDATE OF status ON bets
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'LOST'
BEGIN
  UPDATE game_settings SET value = value + NEW.stake_milli WHERE key = 'reserve_milli';
END;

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

INSERT OR REPLACE INTO game_settings(key, value) VALUES ('treasury_model_version', 2);
