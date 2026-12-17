const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const db = require('../src/db');

function askHidden(prompt) {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    throw new Error('Run this command from an interactive terminal so the password can be entered safely.');
  }
  process.stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let value = '';
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    const finish = result => {
      stdin.off('data', onData);
      stdin.setRawMode(wasRaw || false);
      stdin.pause();
      process.stdout.write('\n');
      resolve(result);
    };
    const onData = chunk => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') {
          stdin.off('data', onData);
          stdin.setRawMode(wasRaw || false);
          stdin.pause();
          process.stdout.write('\n');
          reject(new Error('Cancelled'));
          return;
        }
        if (char === '\r' || char === '\n') { finish(value); return; }
        if (char === '\u007f' || char === '\b') { value = value.slice(0, -1); continue; }
        if (char >= ' ' && char !== '\u007f') value += char;
      }
    };
    stdin.on('data', onData);
  });
}

(async () => {
  const username = process.argv[2];
  if (!username || !/^[A-Za-z0-9_]{3,20}$/.test(username) || process.argv.length > 3) {
    console.error('Usage: npm run create-admin -- <username>');
    process.exitCode = 1;
    db.close();
    return;
  }
  try {
    const password = await askHidden('Admin password (12–72 characters; hidden): ');
    if (password.length < 12 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72) throw new Error('Password must be 12–72 characters.');
    const hash = await bcrypt.hash(password, 12);
    const create = db.transaction(() => {
      const displayId = `ADMIN-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
      db.prepare("INSERT INTO users(username,display_id,password_hash,role,credits_milli) VALUES(?,?,?,'admin',0)")
        .run(username, displayId, hash);
    });
    create();
    console.log(`Admin "${username}" created. Store the password securely.`);
  } catch (e) {
    console.error('Could not create admin:', e.message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
})();
