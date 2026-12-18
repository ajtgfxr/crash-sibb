-- Mode-aware accounting for the crash game.
-- Demo bets use the existing reserve model; unified simulation-wallet bets never touch it.
DROP TRIGGER IF EXISTS settle_new_bet;
DROP TRIGGER IF EXISTS settle_cashout;
DROP TRIGGER IF EXISTS settle_lost_bet;
DROP TRIGGER IF EXISTS immutable_settlement_fields;
DROP TRIGGER IF EXISTS immutable_bet_mode;
DROP TRIGGER IF EXISTS immutable_apple_game_terms;

CREATE TRIGGER settle_new_bet
AFTER INSERT ON bets
BEGIN
  SELECT CASE WHEN NEW.stake_milli < 5000 OR NEW.stake_milli > 5000000
    THEN RAISE(ABORT,'Bet amount is outside the allowed range') END;
  SELECT CASE WHEN NEW.auto_cashout IS NOT NULL AND (NEW.auto_cashout < 1.01 OR NEW.auto_cashout > 25)
    THEN RAISE(ABORT,'Auto cash-out value is outside the allowed range') END;
  SELECT CASE WHEN (SELECT status FROM rounds WHERE id=NEW.round_id)!='BETTING'
    THEN RAISE(ABORT,'Betting is closed') END;
  SELECT CASE WHEN NEW.mode='demo' AND
    (SELECT value FROM game_settings WHERE key='reserve_milli') <
    COALESCE((SELECT SUM(stake_milli*29) FROM bets WHERE status='ACTIVE' AND mode='demo'),0)
    THEN RAISE(ABORT,'The demo reserve cannot cover maximum demo payouts') END;

  UPDATE users SET credits_milli=credits_milli-NEW.stake_milli
    WHERE id=NEW.user_id AND is_active=1 AND credits_milli>=NEW.stake_milli AND NEW.mode='demo';
  SELECT CASE WHEN NEW.mode='demo' AND changes()!=1
    THEN RAISE(ABORT,'Not enough demo credits or account unavailable') END;

  UPDATE real_wallet SET balance_milli=balance_milli-NEW.stake_milli, updated_at=CURRENT_TIMESTAMP
    WHERE user_id=NEW.user_id AND balance_milli>=NEW.stake_milli AND NEW.mode='real';
  SELECT CASE WHEN NEW.mode='real' AND changes()!=1
    THEN RAISE(ABORT,'Not enough unified simulation credits') END;

  UPDATE rounds SET total_bets_milli=total_bets_milli+NEW.stake_milli WHERE id=NEW.round_id;
  INSERT INTO credit_ledger(user_id,amount_milli,reason,reference_id)
    SELECT NEW.user_id,-NEW.stake_milli,'ROUND_BET',NEW.id WHERE NEW.mode='demo';
  INSERT INTO real_ledger(user_id,amount_milli,reason,ref)
    SELECT NEW.user_id,-NEW.stake_milli,'CRASH_BET','crash:'||NEW.id WHERE NEW.mode='real';
END;

CREATE TRIGGER settle_cashout
AFTER UPDATE OF status ON bets
WHEN OLD.status='ACTIVE' AND NEW.status='CASHED_OUT'
BEGIN
  SELECT CASE WHEN (SELECT status FROM rounds WHERE id=NEW.round_id)!='FLYING'
    THEN RAISE(ABORT,'The round is not flying') END;
  SELECT CASE WHEN NEW.cashout_multiplier IS NULL OR NEW.cashout_multiplier<1.0 OR NEW.cashout_multiplier>25
    THEN RAISE(ABORT,'Cash-out multiplier is outside the allowed range') END;
  SELECT CASE WHEN NEW.cashout_multiplier >= (SELECT crash_point FROM rounds WHERE id=NEW.round_id)
    THEN RAISE(ABORT,'Cash-out is not valid after the crash point') END;
  SELECT CASE WHEN NEW.payout_milli !=
    CASE WHEN NEW.mode='demo'
      THEN CAST((CAST((NEW.stake_milli*CAST(ROUND(NEW.cashout_multiplier*1000) AS INTEGER))/1000 AS INTEGER)*115)/100 AS INTEGER)
      ELSE CAST((NEW.stake_milli*CAST(ROUND(NEW.cashout_multiplier*1000) AS INTEGER))/1000 AS INTEGER)
    END
    OR NEW.payout_milli<NEW.stake_milli OR NEW.payout_milli>NEW.stake_milli*29
    THEN RAISE(ABORT,'Payout calculation is invalid') END;

  UPDATE game_settings SET value=value-(NEW.payout_milli-NEW.stake_milli)
    WHERE key='reserve_milli' AND value >= (NEW.payout_milli-NEW.stake_milli) AND NEW.mode='demo';
  SELECT CASE WHEN NEW.mode='demo' AND changes()!=1
    THEN RAISE(ABORT,'Virtual reserve integrity check failed') END;

  UPDATE users SET credits_milli=credits_milli+NEW.payout_milli
    WHERE id=NEW.user_id AND NEW.mode='demo';
  UPDATE real_wallet SET balance_milli=balance_milli+NEW.payout_milli, updated_at=CURRENT_TIMESTAMP
    WHERE user_id=NEW.user_id AND NEW.mode='real';
  UPDATE rounds SET total_payouts_milli=total_payouts_milli+NEW.payout_milli WHERE id=NEW.round_id;

  INSERT INTO credit_ledger(user_id,amount_milli,reason,reference_id)
    SELECT NEW.user_id,NEW.payout_milli,'ROUND_PAYOUT',NEW.id WHERE NEW.mode='demo';
  INSERT INTO real_ledger(user_id,amount_milli,reason,ref)
    SELECT NEW.user_id,NEW.payout_milli,'CRASH_WIN','crash:'||NEW.id WHERE NEW.mode='real';
END;

CREATE TRIGGER settle_lost_bet
AFTER UPDATE OF status ON bets
WHEN OLD.status='ACTIVE' AND NEW.status='LOST'
BEGIN
  SELECT CASE WHEN (SELECT status FROM rounds WHERE id=NEW.round_id)!='CRASHED'
    THEN RAISE(ABORT,'A bet can only be lost after the round crashes') END;
  UPDATE game_settings SET value=value+NEW.stake_milli
    WHERE key='reserve_milli' AND NEW.mode='demo';
END;

CREATE TRIGGER immutable_settlement_fields
BEFORE UPDATE OF payout_milli,cashout_multiplier ON bets
WHEN OLD.status!='ACTIVE' OR NEW.status!='CASHED_OUT'
BEGIN SELECT RAISE(ABORT,'Settlement fields can only be set during cash-out'); END;

CREATE TRIGGER immutable_bet_mode
BEFORE UPDATE OF mode ON bets
BEGIN SELECT RAISE(ABORT,'Bet mode is immutable'); END;

CREATE TRIGGER immutable_apple_game_terms
BEFORE UPDATE OF user_id,stake_milli,bombs,layout,mode,created_at ON apple_games
BEGIN SELECT RAISE(ABORT,'Apple game terms are immutable'); END;
