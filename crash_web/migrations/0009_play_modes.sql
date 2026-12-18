-- Each game stores its mode at the time of play for accurate reporting.
ALTER TABLE users ADD COLUMN play_mode TEXT NOT NULL DEFAULT 'demo' CHECK (play_mode IN ('demo','real'));
ALTER TABLE bets ADD COLUMN mode TEXT NOT NULL DEFAULT 'demo' CHECK (mode IN ('demo','real'));
ALTER TABLE apple_games ADD COLUMN mode TEXT NOT NULL DEFAULT 'demo' CHECK (mode IN ('demo','real'));
CREATE INDEX IF NOT EXISTS idx_bets_mode_status ON bets(mode,status);
CREATE INDEX IF NOT EXISTS idx_apple_mode_status ON apple_games(mode,status);
