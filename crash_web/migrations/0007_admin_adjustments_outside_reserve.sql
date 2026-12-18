-- Admin credit adjustments no longer touch the virtual reserve (same as welcome credits).
-- Only game results (losses in, net wins out) change the reserve.
DROP TRIGGER IF EXISTS apply_admin_adjustment;
CREATE TRIGGER apply_admin_adjustment
AFTER INSERT ON admin_adjustments
BEGIN
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.admin_id) != 'admin'
    THEN RAISE(ABORT, 'Admin access required') END;
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.target_user_id) != 'player'
    THEN RAISE(ABORT, 'Player not found') END;
  SELECT CASE WHEN (SELECT credits_milli FROM users WHERE id = NEW.target_user_id) + NEW.amount_milli < 0
    THEN RAISE(ABORT, 'Adjustment would make balance negative') END;
  UPDATE users SET credits_milli = credits_milli + NEW.amount_milli WHERE id = NEW.target_user_id;
  -- Like welcome credits: minted/burned OUTSIDE the reserve. Only game results move the reserve.
  UPDATE game_settings SET value = value + NEW.amount_milli WHERE key = 'total_issued_milli';
  INSERT INTO credit_ledger(user_id, amount_milli, reason)
    VALUES (NEW.target_user_id, NEW.amount_milli, 'ADMIN: ' || NEW.reason);
  INSERT INTO admin_audit(admin_id, target_user_id, action, details)
    VALUES (NEW.admin_id, NEW.target_user_id, 'CREDIT_ADJUSTMENT', (NEW.amount_milli / 1000.0) || ': ' || NEW.reason);
END;
