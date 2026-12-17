const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

let hasSqlite = true;
try { require.resolve('better-sqlite3'); } catch { hasSqlite = false; }
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

test('round lifecycle keeps player balance, bet ledger, payout, and reserve consistent', {
  skip: hasSqlite ? false : 'Install project dependencies with npm ci to run SQLite integration tests.'
}, async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-lab-integration-'));
  let db;
  let game;
  const originalRandomBytes = crypto.randomBytes;
  try {
    process.env.DB_FILE = path.join(tempDir, 'integration.sqlite');
    process.env.BETTING_SECONDS = '3';
    process.env.RESULT_SECONDS = '1';
    process.env.STARTING_CREDITS = '5000';

    db = require('../src/db');
    game = require('../src/game');

    // A deterministic 7x endpoint makes the cash-out integration test repeatable.
    crypto.randomBytes = size => {
      const bytes = Buffer.alloc(size, 0x2a);
      if (size === 4) bytes.writeUInt32BE(429496728, 0); // sample ~= 0.1 => 7.000x
      return bytes;
    };

    const seed = db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value;
    assert.equal(seed, 1000000000000000, 'new local databases should seed a 1-trillion-CR reserve');
    const issuedBeforeWelcome = db.prepare("SELECT value FROM game_settings WHERE key='total_issued_milli'").get().value;
    assert.ok(db.prepare('PRAGMA table_info(sessions)').all().some(column => column.name === 'sid_hash'));

    const insert = db.prepare(`INSERT INTO users(username,display_id,password_hash,role,credits_milli)
      VALUES(?,?,?,?,?)`).run('integration_player', '321••••654', 'test-hash', 'player', 5000000);
    const userId = Number(insert.lastInsertRowid);
    db.prepare("UPDATE game_settings SET value=value+5000000 WHERE key='total_issued_milli'").run();
    db.prepare("INSERT INTO credit_ledger(user_id,amount_milli,reason) VALUES(?,5000000,'WELCOME_DEMO_CREDITS')").run(userId);
    assert.equal(db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value, seed,
      'the welcome grant must not deduct anything from the program reserve');
    assert.equal(db.prepare("SELECT value FROM game_settings WHERE key='total_issued_milli'").get().value, issuedBeforeWelcome + 5000000);
    game.start();

    const initial = game.getState(userId);
    assert.equal(initial.state, 'BETTING');

    const placed = game.bet(userId, 100, 1.01);
    assert.equal(placed.user.credits, 4900);
    assert.equal(db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value, seed,
      'placing a bet must hold the stake as escrow without changing the reserve');
    assert.equal(placed.state.bets.find(bet => bet.isMe).status, 'ACTIVE');
    assert.throws(() => game.bet(userId, 100, null), /already placed a bet/i);

    const afterDuplicate = db.prepare('SELECT credits_milli FROM users WHERE id=?').get(userId).credits_milli;
    assert.equal(afterDuplicate, 4900000, 'a duplicate bet must not debit the player twice');

    await sleep(3100);
    let state = game.getState(userId);
    assert.equal(state.state, 'FLYING');

    // Auto cash-out at 1.01x should settle without a manual client request.
    await sleep(180);
    state = game.getState(userId);
    const settledBet = state.bets.find(bet => bet.isMe);
    assert.equal(settledBet.status, 'CASHED_OUT');
    assert.ok(settledBet.payout >= 101 && settledBet.payout < 102);

    const player = db.prepare('SELECT credits_milli FROM users WHERE id=?').get(userId);
    const ledger = db.prepare('SELECT amount_milli FROM credit_ledger WHERE user_id=? ORDER BY id').all(userId);
    const reserve = db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value;
    const issued = db.prepare("SELECT value FROM game_settings WHERE key='total_issued_milli'").get().value;
    const playerTotal = db.prepare('SELECT COALESCE(SUM(credits_milli),0) AS total FROM users').get().total;

    assert.ok(player.credits_milli > 5000000, 'a successful automatic exit should credit the gross payout');
    assert.equal(ledger.length, 3, 'welcome grant, debit, and payout must all be recorded');
    assert.equal(ledger[0].amount_milli, 5000000);
    assert.equal(ledger[1].amount_milli, -100000);
    assert.ok(ledger[2].amount_milli >= 101000 && ledger[2].amount_milli < 102000);
    const profit = ledger[2].amount_milli - 100000;
    assert.equal(reserve, seed - profit, "only the player's net win is deducted from the reserve");
    assert.equal(playerTotal + reserve, issued, 'player balances plus reserve must equal total issued credits after settlement');
    assert.equal(game.overview().programProfit, -profit / 1000, 'the admin overview reports the program loss from this win');
  } finally {
    try { game?.stop(); } catch {}
    crypto.randomBytes = originalRandomBytes;
    try { db?.close(); } catch {}
    fs.rmSync(tempDir, {recursive:true, force:true});
  }
});
