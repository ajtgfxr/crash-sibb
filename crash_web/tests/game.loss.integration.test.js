const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

let hasSqlite = true;
try { require.resolve('better-sqlite3'); } catch { hasSqlite = false; }
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

test('a losing bet adds the stake to the program reserve exactly once', {
  skip: hasSqlite ? false : 'Install project dependencies with npm ci to run SQLite integration tests.'
}, async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-lab-loss-'));
  let db;
  let game;
  const originalRandomBytes = crypto.randomBytes;
  try {
    process.env.DB_FILE = path.join(tempDir, 'loss.sqlite');
    process.env.BETTING_SECONDS = '3';
    process.env.RESULT_SECONDS = '1';

    db = require('../src/db');
    game = require('../src/game');
    crypto.randomBytes = size => {
      const bytes = Buffer.alloc(size, 0x33);
      if (size === 4) bytes.writeUInt32BE(3865470565, 0); // sample ~= 0.9 => crash at 1.000x
      return bytes;
    };

    const reserveBefore = db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value;
    const insert = db.prepare(`INSERT INTO users(username,display_id,password_hash,role,credits_milli)
      VALUES(?,?,?,?,?)`).run('losing_player', '987••••123', 'test-hash', 'player', 5000000);
    const userId = Number(insert.lastInsertRowid);
    db.prepare("UPDATE game_settings SET value=value+5000000 WHERE key='total_issued_milli'").run();
    game.start();

    game.bet(userId, 100, null);
    assert.equal(db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value, reserveBefore,
      'the reserve stays unchanged while the wager is open');

    await sleep(3150);
    const state = game.getState(userId);
    assert.equal(state.state, 'CRASHED');
    assert.equal(state.bets.find(bet => bet.isMe).status, 'LOST');

    const reserveAfter = db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value;
    assert.equal(reserveAfter, reserveBefore + 100000, 'the full losing stake is added to the reserve');
    assert.equal(game.overview().programProfit, 100, 'the admin overview reports the program profit');
    const balance = db.prepare('SELECT credits_milli FROM users WHERE id=?').get(userId).credits_milli;
    const issued = db.prepare("SELECT value FROM game_settings WHERE key='total_issued_milli'").get().value;
    const playerTotal = db.prepare('SELECT COALESCE(SUM(credits_milli),0) AS total FROM users').get().total;
    const escrow = db.prepare("SELECT COALESCE(SUM(stake_milli),0) AS total FROM bets WHERE status='ACTIVE'").get().total;
    assert.equal(balance, 4900000);
    assert.equal(playerTotal + reserveAfter + escrow, issued, 'credits, reserve, and open escrow remain balanced');
  } finally {
    try { game?.stop(); } catch {}
    crypto.randomBytes = originalRandomBytes;
    try { db?.close(); } catch {}
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
