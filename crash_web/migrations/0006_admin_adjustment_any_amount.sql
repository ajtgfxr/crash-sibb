-- Allow the administrator to add or deduct any amount (up to 1 trillion credits).
-- The balance can still never become negative and the reserve is still checked.
DROP TRIGGER IF EXISTS validate_admin_adjustment;
CREATE TRIGGER validate_admin_adjustment
BEFORE INSERT ON admin_adjustments
BEGIN
  SELECT CASE WHEN ABS(NEW.amount_milli) > 1000000000000000
    THEN RAISE(ABORT, 'Adjustment exceeds the allowed limit') END;
  SELECT CASE WHEN length(trim(NEW.reason)) < 4 OR length(NEW.reason) > 120
    THEN RAISE(ABORT, 'A valid adjustment reason is required') END;
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.admin_id) != 'admin'
    THEN RAISE(ABORT, 'Admin access required') END;
  SELECT CASE WHEN (SELECT role FROM users WHERE id = NEW.target_user_id) != 'player'
    THEN RAISE(ABORT, 'Player not found') END;
END;
