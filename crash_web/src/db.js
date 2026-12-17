const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

function columns(table) {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name));
}
function addColumn(table, name, definition) {
  if (!columns(table).has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
}

// Migrate databases created by the first Starter without losing balances or history.
addColumn('users', 'display_id', 'TEXT');
addColumn('users', 'credits_milli', 'INTEGER NOT NULL DEFAULT 0');
addColumn('rounds', 'total_bets_milli', 'INTEGER NOT NULL DEFAULT 0');
addColumn('rounds', 'total_payouts_milli', 'INTEGER NOT NULL DEFAULT 0');
addColumn('bets', 'stake_milli', 'INTEGER NOT NULL DEFAULT 1');
addColumn('bets', 'payout_milli', 'INTEGER NOT NULL DEFAULT 0');
addColumn('credit_ledger', 'amount_milli', 'INTEGER NOT NULL DEFAULT 0');
addColumn('sessions', 'sid_hash', 'TEXT');

db.exec(`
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
  CREATE TRIGGER IF NOT EXISTS immutable_settlement_fields
  BEFORE UPDATE OF payout_milli, cashout_multiplier ON bets
  WHEN OLD.status != 'ACTIVE' OR NEW.status != 'CASHED_OUT'
  BEGIN SELECT RAISE(ABORT, 'Settlement fields can only be set during cash-out'); END;
`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_sid_hash ON sessions(sid_hash) WHERE sid_hash IS NOT NULL');

const userCols = columns('users');
if (userCols.has('credits')) db.exec('UPDATE users SET credits_milli = credits * 1000 WHERE credits_milli = 0 AND credits > 0');
const roundCols = columns('rounds');
if (roundCols.has('total_bets')) db.exec('UPDATE rounds SET total_bets_milli = total_bets * 1000 WHERE total_bets_milli = 0 AND total_bets > 0');
if (roundCols.has('total_payouts')) db.exec('UPDATE rounds SET total_payouts_milli = total_payouts * 1000 WHERE total_payouts_milli = 0 AND total_payouts > 0');
const betCols = columns('bets');
if (betCols.has('stake')) db.exec('UPDATE bets SET stake_milli = stake * 1000 WHERE stake_milli = 1 AND stake > 0');
if (betCols.has('payout')) db.exec('UPDATE bets SET payout_milli = payout * 1000 WHERE payout_milli = 0 AND payout > 0');
const ledgerCols = columns('credit_ledger');
if (ledgerCols.has('amount')) db.exec('UPDATE credit_ledger SET amount_milli = amount * 1000 WHERE amount_milli = 0 AND amount != 0');

function newDisplayId() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const id = `CL-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    if (!db.prepare('SELECT 1 FROM users WHERE display_id=?').get(id)) return id;
  }
  throw new Error('Could not allocate a unique account ID');
}
for (const user of db.prepare('SELECT id FROM users WHERE display_id IS NULL OR display_id = \'\'').all()) {
  db.prepare('UPDATE users SET display_id=? WHERE id=?').run(newDisplayId(), user.id);
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_display_id ON users(display_id)');

const seedSettings = db.transaction(() => {
  const total = db.prepare('SELECT COALESCE(SUM(credits_milli),0) AS total FROM users').get().total;
  const reserve = Math.max(0, config.reserveSeedMilli - total);
  db.prepare("INSERT OR IGNORE INTO game_settings(key,value) VALUES('reserve_milli',?)").run(reserve);
  const actualReserve = db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value;
  db.prepare("INSERT OR IGNORE INTO game_settings(key,value) VALUES('total_issued_milli',?)").run(total + actualReserve);
});
seedSettings();

// Upgrade the previous 1-billion-CR seed to 1-trillion CR without touching
// player balances or historical results. Old active bets had their stake
// temporarily added to reserve; move those stakes into explicit escrow accounting.
const migrateTreasuryModel = db.transaction(() => {
  const versionRow = db.prepare("SELECT value FROM game_settings WHERE key='treasury_model_version'").get();
  if (versionRow && Number(versionRow.value) >= 2) return;

  const legacyIssued = 1000000000 * config.creditsScale;
  const trillionIssued = 1000000000000 * config.creditsScale;
  const issued = Number(db.prepare("SELECT value FROM game_settings WHERE key='total_issued_milli'").get().value);
  if (issued === legacyIssued) {
    const welcomeIssued = Number(db.prepare("SELECT COALESCE(SUM(amount_milli),0) AS total FROM credit_ledger WHERE reason='WELCOME_DEMO_CREDITS' AND amount_milli>0").get().total);
    const increase = trillionIssued - legacyIssued + welcomeIssued;
    db.prepare("UPDATE game_settings SET value=value+? WHERE key='reserve_milli'").run(increase);
    db.prepare("UPDATE game_settings SET value=? WHERE key='total_issued_milli'").run(trillionIssued + welcomeIssued);
  }

  const activeStake = Number(db.prepare("SELECT COALESCE(SUM(stake_milli),0) AS total FROM bets WHERE status='ACTIVE'").get().total);
  if (activeStake > 0) {
    db.prepare("UPDATE game_settings SET value=value-? WHERE key='reserve_milli'").run(activeStake);
  }
  db.prepare("INSERT INTO game_settings(key,value) VALUES('treasury_model_version',2)").run();
});
migrateTreasuryModel();

module.exports = db;
