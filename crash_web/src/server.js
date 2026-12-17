const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const path = require('node:path');
const db = require('./db');
const game = require('./game');
const config = require('./config');

const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: {
  directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], fontSrc: ["'self'"], mediaSrc: ["'self'"], objectSrc: ["'none'"],
    upgradeInsecureRequests: null
  }
}}));
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '8kb' }));

const CREDITS_SCALE = config.creditsScale;
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// Upgrade existing sessions in place: old cookies remain valid, while the database
// stores only SHA-256 digests for all sessions created after this migration.
const migrateSessionHashes = db.prepare('UPDATE sessions SET sid_hash=? WHERE sid=? AND sid_hash IS NULL');
for (const session of db.prepare('SELECT sid FROM sessions WHERE sid_hash IS NULL').all()) {
  const digest = crypto.createHash('sha256').update(String(session.sid)).digest('hex');
  migrateSessionHashes.run(digest, session.sid);
}
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
const actionLimiter = rateLimit({ windowMs: 60 * 1000, limit: 50, standardHeaders: 'draft-7', legacyHeaders: false });

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf('=');
    try { return [x.slice(0, i), decodeURIComponent(x.slice(i + 1))]; }
    catch { return [x.slice(0, i), '']; }
  }));
}
function sessionMiddleware(req, res, next) {
  const sid = parseCookies(req.headers.cookie).crash_sid;
  req.user = null;
  req.sessionId = null;
  if (sid) {
    const digest = crypto.createHash('sha256').update(String(sid)).digest('hex');
    const row = db.prepare(`SELECT s.sid_hash,u.id,u.username,u.display_id,u.role,u.credits_milli,u.is_active
      FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.sid_hash=? AND s.expires_at>?`).get(digest, Date.now());
    if (row && row.is_active) { req.user = row; req.sessionId = digest; }
    else if (row) db.prepare('DELETE FROM sessions WHERE sid_hash=?').run(digest);
  }
  req.login = user => {
    const token = crypto.randomBytes(32).toString('hex');
    const digest = crypto.createHash('sha256').update(token).digest('hex');
    db.prepare('INSERT INTO sessions(sid,sid_hash,user_id,expires_at) VALUES(?,?,?,?)').run(digest, digest, user.id, Date.now() + SESSION_MS);
    res.cookie('crash_sid', token, {
      httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
      path: '/', maxAge: SESSION_MS
    });
  };
  next();
}
app.use(sessionMiddleware);
app.use('/api/admin', actionLimiter);

// Reject cross-origin state-changing requests when browser origin metadata is present.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return res.status(403).json({ error: 'Origin header required' });
  const expectedHost = String(req.get('host') || '').toLowerCase();
  try {
    const parsed = new URL(origin);
    if (parsed.host.toLowerCase() !== expectedHost || !['http:', 'https:'].includes(parsed.protocol)) {
      return res.status(403).json({ error: 'Cross-origin request blocked' });
    }
  } catch { return res.status(403).json({ error: 'Invalid request origin' }); }
  next();
});

const requireAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in' });
const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Admin access required' });
const usernameOk = s => typeof s === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(s);
const publicUser = u => ({
  username: u.username, displayId: u.display_id, role: u.role,
  credits: Number(u.credits_milli || 0) / CREDITS_SCALE,
  mustChangePassword: !!u.must_change_pw
});
function displayId() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const id = `CL-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    if (!db.prepare('SELECT 1 FROM users WHERE display_id=?').get(id)) return id;
  }
  throw new Error('Could not allocate a unique account ID');
}
function signedMilli(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 100000) return 0;
  const milli = Math.round(n * CREDITS_SCALE);
  if (!Number.isSafeInteger(milli) || Math.abs(n - milli / CREDITS_SCALE) > 1e-8) return 0;
  return milli;
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'crash-simulator', mode: 'virtual-credits-only' }));
app.get('/api/config', (_req, res) => res.json({
  minBet: config.minBet, maxBet: config.maxBet, maxMultiplier: config.maxMultiplier,
  growthRate: config.growthRate, bettingSeconds: config.bettingSeconds
}));
app.post('/api/auth/register', authLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (!usernameOk(username) || typeof password !== 'string' || password.length < 10 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Username must be 3–20 letters, numbers or _. Password must be 10–72 characters.' });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const create = db.transaction(() => {
      const result = db.prepare('INSERT INTO users(username,display_id,password_hash,credits_milli) VALUES(?,?,?,?)')
        .run(username, displayId(), hash, config.startingCreditsMilli);
      db.prepare("UPDATE game_settings SET value=value+? WHERE key='total_issued_milli'").run(config.startingCreditsMilli);
      db.prepare('INSERT INTO credit_ledger(user_id,amount_milli,reason) VALUES(?,?,?)')
        .run(result.lastInsertRowid, config.startingCreditsMilli, 'WELCOME_DEMO_CREDITS');
      return db.prepare('SELECT id,username,display_id,role,credits_milli FROM users WHERE id=?').get(result.lastInsertRowid);
    });
    const user = create();
    req.login(user);
    res.status(201).json({ user: publicUser(user) });
  } catch (e) {
    if (e.message.startsWith('The virtual reserve')) return res.status(400).json({ error: e.message });
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That username is already in use' });
    console.error('Registration failed:', e);
    res.status(500).json({ error: 'Could not create this account' });
  }
});
app.post('/api/auth/quick-preview', authLimiter, (_req, res) => {
  // Generate credentials securely; the account is created only after confirmation.
  res.json({
    credentials: {
      username: `P${crypto.randomBytes(9).toString('hex').toUpperCase()}`,
      password: crypto.randomBytes(16).toString('hex').toUpperCase()
    }
  });
});
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || username.length > 20 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Enter your username and password' });
  }
  const user = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
  const valid = user && await bcrypt.compare(password, user.password_hash);
  if (!valid || !user.is_active) return res.status(401).json({ error: 'Incorrect login details or account unavailable' });
  req.login(user);
  res.json({ user: publicUser(user) });
});
app.post('/api/auth/logout', (req, res) => {
  if (req.sessionId) db.prepare('DELETE FROM sessions WHERE sid_hash=?').run(req.sessionId);
  res.clearCookie('crash_sid', { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' });
  res.json({ ok: true });
});
app.get('/api/auth/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));

app.get('/api/game/state', (req, res) => res.json(game.getState(req.user?.id ?? null)));
app.get('/api/game/history', (_req, res) => res.json({ rounds: game.history(12) }));
app.post('/api/game/bet', requireAuth, actionLimiter, (req, res) => {
  try {
    const result = game.bet(req.user.id, req.body?.stake, req.body?.autoCashout ?? null);
    res.json({ user: publicUser(result.user), state: result.state });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/game/cashout', requireAuth, actionLimiter, (req, res) => {
  try { res.json(game.cashout(req.user.id)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.get('/api/account/summary', requireAuth, (req, res) => {
  const row = db.prepare('SELECT id,username,display_id,credits_milli,created_at FROM users WHERE id=?').get(req.user.id);
  const bets = db.prepare(`SELECT COUNT(*) AS rounds,
    SUM(CASE WHEN status='CASHED_OUT' THEN 1 ELSE 0 END) AS wins,
    COALESCE(SUM(payout_milli-stake_milli),0) AS net_milli FROM bets WHERE user_id=?`).get(req.user.id);
  const ledger = db.prepare('SELECT amount_milli,reason,created_at FROM credit_ledger WHERE user_id=? ORDER BY id DESC LIMIT 20').all(req.user.id)
    .map(x => ({ amount: x.amount_milli / CREDITS_SCALE, reason: x.reason, created_at: x.created_at }));
  res.json({
    user: { username: row.username, displayId: row.display_id, credits: row.credits_milli / CREDITS_SCALE, created_at: row.created_at },
    stats: { rounds: bets.rounds || 0, wins: bets.wins || 0, net: bets.net_milli / CREDITS_SCALE },
    ledger
  });
});

app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => res.json(game.overview()));
app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  const q = String(req.query.q || '').slice(0, 30);
  const users = db.prepare(`SELECT id,username,role,credits_milli / ? AS credits,is_active,created_at
    FROM users WHERE role='player' AND username LIKE ? ORDER BY id DESC LIMIT 100`).all(CREDITS_SCALE, `%${q}%`);
  res.json({ users });
});
app.post('/api/admin/users/:id/credits', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const amountMilli = signedMilli(req.body?.amount);
  const reason = String(req.body?.reason || '').trim().slice(0, 120);
  const requestId = String(req.body?.requestId || '');
  if (!Number.isSafeInteger(id) || !amountMilli || reason.length < 4 ||
      !/^(?:[a-f0-9-]{36}|[a-f0-9]{32})$/i.test(requestId)) {
    return res.status(400).json({ error: 'Provide a valid adjustment, reason, and request ID' });
  }
  const tx = db.transaction(() => {
    const previous = db.prepare('SELECT admin_id,target_user_id,amount_milli,reason FROM admin_adjustments WHERE request_id=?').get(requestId);
    if (previous) {
      if (previous.admin_id !== req.user.id || previous.target_user_id !== id ||
          previous.amount_milli !== amountMilli || previous.reason !== reason) {
        throw new Error('This adjustment request ID has already been used');
      }
      const existingUser = db.prepare('SELECT id,username,credits_milli FROM users WHERE id=?').get(id);
      return { id: existingUser.id, username: existingUser.username, credits: existingUser.credits_milli / CREDITS_SCALE };
    }
    const target = db.prepare('SELECT id,role,credits_milli FROM users WHERE id=?').get(id);
    if (!target || target.role !== 'player') throw new Error('Player not found');
    const newBalance = target.credits_milli + amountMilli;
    if (newBalance < 0) throw new Error('Adjustment would make balance negative');
    const reserve = db.prepare("SELECT value FROM game_settings WHERE key='reserve_milli'").get().value;
    if (amountMilli > 0 && reserve - amountMilli < game.reservedProfitMilli()) throw new Error('The uncommitted virtual reserve does not have enough demo credits');
    db.prepare('INSERT INTO admin_adjustments(request_id,admin_id,target_user_id,amount_milli,reason) VALUES(?,?,?,?,?)')
      .run(requestId, req.user.id, id, amountMilli, reason);
    db.prepare('UPDATE users SET credits_milli=? WHERE id=?').run(newBalance, id);
    db.prepare("UPDATE game_settings SET value=value-? WHERE key='reserve_milli'").run(amountMilli);
    db.prepare('INSERT INTO credit_ledger(user_id,amount_milli,reason) VALUES(?,?,?)').run(id, amountMilli, `ADMIN: ${reason}`);
    db.prepare('INSERT INTO admin_audit(admin_id,target_user_id,action,details) VALUES(?,?,?,?)')
      .run(req.user.id, id, 'CREDIT_ADJUSTMENT', `${amountMilli / CREDITS_SCALE}: ${reason}`);
    const updated = db.prepare('SELECT id,username,credits_milli FROM users WHERE id=?').get(id);
    return { id: updated.id, username: updated.username, credits: updated.credits_milli / CREDITS_SCALE };
  });
  try { res.json({ user: tx() }); }
  catch (e) {
    const status = /already been used/i.test(e.message) ? 409 : 400;
    res.status(status).json({ error: e.message });
  }
});
app.post('/api/admin/users/:id/status', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const active = req.body?.active;
  if (!Number.isSafeInteger(id) || typeof active !== 'boolean') return res.status(400).json({ error: 'Invalid request' });
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot suspend your own admin account' });
  const target = db.prepare('SELECT id,role FROM users WHERE id=?').get(id);
  if (!target || target.role === 'admin') return res.status(404).json({ error: 'Player not found' });
  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET is_active=? WHERE id=?').run(active ? 1 : 0, id);
    if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    db.prepare('INSERT INTO admin_audit(admin_id,target_user_id,action,details) VALUES(?,?,?,?)')
      .run(req.user.id, id, active ? 'PLAYER_ACTIVATED' : 'PLAYER_SUSPENDED', '');
  });
  tx();
  res.json({ ok: true });
});
app.get('/api/admin/audit', requireAuth, requireAdmin, (_req, res) => {
  res.json({ entries: db.prepare(`SELECT a.action,a.details,a.created_at,ad.username AS admin,u.username AS target
    FROM admin_audit a JOIN users ad ON ad.id=a.admin_id LEFT JOIN users u ON u.id=a.target_user_id
    ORDER BY a.id DESC LIMIT 100`).all() });
});
app.get('/api/admin/report', requireAuth, requireAdmin, (req, res) => {
  const from = String(req.query.from || '').match(/^\d{4}-\d{2}-\d{2}$/)?.[0] || null;
  const to = String(req.query.to || '').match(/^\d{4}-\d{2}-\d{2}$/)?.[0] || null;
  const where = ["r.status = 'CRASHED'"], params = [];
  if (from) { where.push("datetime(r.crashed_at/1000,'unixepoch') >= datetime(?)"); params.push(`${from} 00:00:00`); }
  if (to) { where.push("datetime(r.crashed_at/1000,'unixepoch') < datetime(?, '+1 day')"); params.push(`${to} 00:00:00`); }
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const summary = db.prepare(`SELECT COUNT(DISTINCT r.id) AS rounds, COUNT(b.id) AS bets,
    COALESCE(SUM(b.stake_milli),0) AS staked, COALESCE(SUM(b.payout_milli),0) AS paid,
    COALESCE(AVG(r.crash_point),0) AS average_crash, COALESCE(MAX(r.crash_point),0) AS highest_crash
    FROM rounds r LEFT JOIN bets b ON b.round_id=r.id ${filter}`).get(...params);
  const players = db.prepare(`SELECT u.username, COUNT(b.id) AS bets, COALESCE(SUM(b.stake_milli),0) AS staked,
    COALESCE(SUM(b.payout_milli-b.stake_milli),0) AS net
    FROM bets b JOIN rounds r ON r.id=b.round_id JOIN users u ON u.id=b.user_id ${filter}
    GROUP BY u.id ORDER BY net DESC LIMIT 20`).all(...params);
  const daily = db.prepare(`SELECT substr(datetime(r.crashed_at/1000,'unixepoch'),1,10) AS day,
    COUNT(DISTINCT r.id) AS rounds, COUNT(b.id) AS bets, COALESCE(SUM(b.stake_milli),0) AS staked,
    COALESCE(SUM(b.payout_milli),0) AS paid FROM rounds r LEFT JOIN bets b ON b.round_id=r.id ${filter}
    GROUP BY day ORDER BY day DESC LIMIT 31`).all(...params);
  res.json({ range: { from, to }, summary: {
    rounds: Number(summary.rounds), bets: Number(summary.bets), staked: summary.staked / CREDITS_SCALE,
    paid: summary.paid / CREDITS_SCALE, net: (summary.paid - summary.staked) / CREDITS_SCALE,
    averageCrash: Number(summary.average_crash || 0), highestCrash: Number(summary.highest_crash || 0)
  }, players: players.map(x => ({ username: x.username, bets: Number(x.bets), staked: x.staked / CREDITS_SCALE, net: x.net / CREDITS_SCALE })),
  daily: daily.map(x => ({ day: x.day, rounds: Number(x.rounds), bets: Number(x.bets), staked: x.staked / CREDITS_SCALE, paid: x.paid / CREDITS_SCALE })) });
});
app.get('/api/admin/rounds', requireAuth, requireAdmin, (req, res) => {
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
  const rounds = db.prepare(`SELECT r.id,r.round_code AS code,r.status,r.crash_point AS crashPoint,
    r.started_at,r.crashed_at,r.total_bets_milli/ ? AS totalBets,r.total_payouts_milli/ ? AS totalPayouts,
    COUNT(b.id) AS betCount FROM rounds r LEFT JOIN bets b ON b.round_id=r.id
    GROUP BY r.id ORDER BY r.id DESC LIMIT ?`).all(CREDITS_SCALE, CREDITS_SCALE, limit);
  res.json({ rounds });
});
app.get('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const user = db.prepare('SELECT id,username,display_id,role,credits_milli,is_active,created_at FROM users WHERE id=? AND role=\'player\'').get(id);
  if (!user) return res.status(404).json({ error: 'Player not found' });
  const stats = db.prepare(`SELECT COUNT(*) AS bets, SUM(CASE WHEN status='CASHED_OUT' THEN 1 ELSE 0 END) AS wins,
    COALESCE(SUM(stake_milli),0) AS staked, COALESCE(SUM(payout_milli-stake_milli),0) AS net FROM bets WHERE user_id=?`).get(id);
  const ledger = db.prepare('SELECT amount_milli/ ? AS amount,reason,created_at FROM credit_ledger WHERE user_id=? ORDER BY id DESC LIMIT 50').all(CREDITS_SCALE, id);
  res.json({ user: { ...user, credits: user.credits_milli / CREDITS_SCALE }, stats: {
    bets: Number(stats.bets || 0), wins: Number(stats.wins || 0), staked: stats.staked / CREDITS_SCALE, net: stats.net / CREDITS_SCALE
  }, ledger });
});
app.post('/api/admin/game/pause', requireAuth, requireAdmin, (req, res) => {
  if (typeof req.body?.paused !== 'boolean') return res.status(400).json({ error: 'Invalid pause request' });
  res.json(game.setAdminPause(req.body.paused));
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Unexpected server error' }); });

game.start();
const server = app.listen(config.port, () => console.log(`Crash Simulator running on http://localhost:${config.port}`));
function shutdown() { game.stop(); server.close(() => { db.close(); process.exit(0); }); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
