-- Prevent the same administrative balance adjustment from being applied twice
-- when a browser retries after a timeout or a lost response.
ALTER TABLE admin_adjustments ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_adjustments_request_id
  ON admin_adjustments(request_id) WHERE request_id IS NOT NULL;
