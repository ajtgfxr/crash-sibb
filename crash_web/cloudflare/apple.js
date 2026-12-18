// Apple of Fortune — server-authoritative. The rotten-apple layout is drawn by the server
// with crypto randomness at game start and is never sent to the client until the game ends.
const SCALE = 1000;
const COLS = 5, ROWS = 5;
export const APPLE_RTP = 0.70;               // unified simulation wallet: 70% RTP
export const APPLE_DEMO_RTP = 0.82;           // demo learning mode: modestly more forgiving
const MIN_STAKE = 5, MAX_STAKE = 1000;
const DEMO_START_MILLI = 10000 * SCALE;
const BOMB_OPTIONS = [2, 3, 4];
// Demo balance is per game (apple_wallet). Real balance is ONE wallet shared by every game (real_wallet).
const walletTable = m => (m === 'real' ? 'real_wallet' : 'apple_wallet');

// Cumulative multiplier after k safe picks = RTP / P(survive k rows).
// So EV of cashing out after ANY row is exactly 0.70 x stake.
export function ladder(bombs, rtp = APPLE_RTP) {
  const p = (COLS - bombs) / COLS;
  return Array.from({ length: ROWS }, (_, i) => Math.floor(rtp / Math.pow(p, i + 1) * SCALE + 1e-6) / SCALE);
}
const payoutOf = (stakeMilli, mult) => Math.floor(stakeMilli * Math.round(mult * SCALE) / SCALE);

function randInt(max) {            // unbiased
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % max;
}
function makeLayout(bombs) {
  return Array.from({ length: ROWS }, () => {
    const cols = [0, 1, 2, 3, 4];
    for (let i = cols.length - 1; i > 0; i--) { const j = randInt(i + 1); [cols[i], cols[j]] = [cols[j], cols[i]]; }
    return cols.slice(0, bombs).sort();
  });
}

export async function handleApple(c) {
  const { path, method, env, user, request, json, fail, parseBody, rateLimit, first, all, statement } = c;
  const db = env.DB;
  if (path === '/api/apple/config' && method === 'GET') {
    return json({ rtp: APPLE_DEMO_RTP, demoRtp: APPLE_DEMO_RTP, unifiedRtp: APPLE_RTP, cols: COLS, rows: ROWS, minStake: MIN_STAKE, maxStake: MAX_STAKE,
      levels: BOMB_OPTIONS.map(b => ({ bombs: b, ladder: ladder(b, APPLE_DEMO_RTP) })),
      unifiedLevels: BOMB_OPTIONS.map(b => ({ bombs: b, ladder: ladder(b, APPLE_RTP) })) });
  }
  if (!user) fail('سجّل الدخول أولاً', 401);
  const mode = user.play_mode === 'real' ? 'real' : 'demo';
  await rateLimit(request, env, 'apple', 90, 60 * 1000, String(user.id));
  await db.batch([
    statement(db, 'INSERT OR IGNORE INTO apple_wallet(user_id, balance_milli) VALUES(?, ?)', [user.id, DEMO_START_MILLI]),
    statement(db, 'INSERT OR IGNORE INTO real_wallet(user_id, balance_milli) VALUES(?, 0)', [user.id])
  ]);

  const wallet = async () => Number((await first(db, `SELECT balance_milli FROM ${walletTable(mode)} WHERE user_id = ?`, [user.id])).balance_milli);
  const activeGame = () => first(db, "SELECT * FROM apple_games WHERE user_id = ? AND status = 'ACTIVE'", [user.id]);
  const view = (g, reveal = false) => g && ({
    id: Number(g.id), stake: Number(g.stake_milli) / SCALE, bombs: Number(g.bombs), row: Number(g.row),
    picks: JSON.parse(g.picks), status: g.status, payout: Number(g.payout_milli) / SCALE,
    ladder: ladder(Number(g.bombs), g.mode === 'demo' ? APPLE_DEMO_RTP : APPLE_RTP), layout: reveal || g.status !== 'ACTIVE' ? JSON.parse(g.layout) : null
  });
  const settleCash = async (g, row) => {
    const mult = ladder(Number(g.bombs), g.mode === 'demo' ? APPLE_DEMO_RTP : APPLE_RTP)[row - 1];
    const payout = payoutOf(Number(g.stake_milli), mult);
    const table = walletTable(g.mode);
    const ledger = g.mode === 'real'
      ? [statement(db, "INSERT INTO real_ledger(user_id, amount_milli, reason, ref) SELECT ?, ?, 'APPLE_WIN', ? WHERE EXISTS (SELECT 1 FROM apple_games WHERE id=? AND status='CASHED' AND credited=0)", [user.id, payout, `apple:${g.id}`, g.id])]
      : [];
    await db.batch([
      statement(db, "UPDATE apple_games SET status='CASHED', payout_milli=?, finished_at=? WHERE id=? AND user_id=? AND status='ACTIVE'", [payout, Date.now(), g.id, user.id]),
      ...ledger,
      statement(db, `UPDATE ${table} SET balance_milli = balance_milli + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id=? AND EXISTS (SELECT 1 FROM apple_games WHERE id=? AND status='CASHED' AND credited=0)`, [payout, user.id, g.id]),
      statement(db, "UPDATE apple_games SET credited=1 WHERE id=? AND status='CASHED' AND credited=0", [g.id])
    ]);
    return { payout: payout / SCALE, multiplier: mult };
  };

  if (path === '/api/apple/state' && method === 'GET') {
    const g = await activeGame();
    const rows = await all(db, "SELECT stake_milli, payout_milli, status, bombs, row FROM apple_games WHERE user_id=? AND mode=? AND status!='ACTIVE' ORDER BY id DESC LIMIT 10", [user.id, mode]);
    return json({ balance: (await wallet()) / SCALE, game: view(g),
      history: rows.map(r => ({ stake: Number(r.stake_milli) / SCALE, payout: Number(r.payout_milli) / SCALE, status: r.status, bombs: Number(r.bombs), rows: Number(r.row) })) });
  }

  if (path === '/api/apple/start' && method === 'POST') {
    const body = await parseBody(request);
    const stake = Number(body?.stake), bombs = Number(body?.bombs);
    const stakeMilli = Math.round(stake * SCALE);
    if (!Number.isFinite(stake) || stake < MIN_STAKE || stake > MAX_STAKE || Math.abs(stake * SCALE - stakeMilli) > 1e-6) fail(`قيمة الرهان من ${MIN_STAKE} إلى ${MAX_STAKE}`);
    if (!BOMB_OPTIONS.includes(bombs)) fail('مستوى الصعوبة غير صحيح');
    if (await activeGame()) fail('عندك لعبة شغالة بالفعل');
    const table = walletTable(mode);
    const debit = await statement(db, `UPDATE ${table} SET balance_milli = balance_milli - ?, updated_at = CURRENT_TIMESTAMP WHERE user_id=? AND balance_milli >= ? RETURNING balance_milli`, [stakeMilli, user.id, stakeMilli]).first();
    if (!debit) fail(mode === 'real' ? 'رصيد المحاكاة الموحد غير كافٍ. لا توجد مدفوعات فعلية مفعّلة.' : 'الرصيد غير كافٍ');
    try {
      await statement(db, 'INSERT INTO apple_games(user_id, stake_milli, bombs, layout, created_at, mode) VALUES(?,?,?,?,?,?)', [user.id, stakeMilli, bombs, JSON.stringify(makeLayout(bombs)), Date.now(), mode]).run();
    } catch (e) {
      await statement(db, `UPDATE ${table} SET balance_milli = balance_milli + ? WHERE user_id=?`, [stakeMilli, user.id]).run();
      fail('عندك لعبة شغالة بالفعل');
    }
    if (mode === 'real') await statement(db, "INSERT INTO real_ledger(user_id, amount_milli, reason, ref) VALUES(?, ?, 'APPLE_BET', ?)", [user.id, -stakeMilli, 'apple-start']).run();
    return json({ balance: (await wallet()) / SCALE, game: view(await activeGame()) });
  }

  if (path === '/api/apple/pick' && method === 'POST') {
    const body = await parseBody(request);
    const col = Number(body?.col);
    if (!Number.isInteger(col) || col < 0 || col >= COLS) fail('اختيار غير صحيح');
    const g = await activeGame();
    if (!g) fail('مفيش لعبة شغالة');
    const layout = JSON.parse(g.layout), row = Number(g.row), picks = JSON.parse(g.picks);
    picks.push(col);
    if (layout[row].includes(col)) {
      const done = await statement(db, "UPDATE apple_games SET status='LOST', picks=?, finished_at=? WHERE id=? AND status='ACTIVE' AND row=? RETURNING id", [JSON.stringify(picks), Date.now(), g.id, row]).first();
      if (!done) fail('تم تحديث اللعبة، حاول مرة أخرى', 409);
      return json({ result: 'lost', balance: (await wallet()) / SCALE, game: view(await first(db, 'SELECT * FROM apple_games WHERE id=?', [g.id])) });
    }
    const moved = await statement(db, "UPDATE apple_games SET row=?, picks=? WHERE id=? AND status='ACTIVE' AND row=? RETURNING id", [row + 1, JSON.stringify(picks), g.id, row]).first();
    if (!moved) fail('تم تحديث اللعبة، حاول مرة أخرى', 409);
    if (row + 1 === ROWS) {
      const fresh = await first(db, 'SELECT * FROM apple_games WHERE id=?', [g.id]);
      const res = await settleCash(fresh, ROWS);
      return json({ result: 'completed', ...res, balance: (await wallet()) / SCALE, game: view(await first(db, 'SELECT * FROM apple_games WHERE id=?', [g.id])) });
    }
    return json({ result: 'safe', balance: (await wallet()) / SCALE, game: view(await first(db, 'SELECT * FROM apple_games WHERE id=?', [g.id])) });
  }

  if (path === '/api/apple/cashout' && method === 'POST') {
    const g = await activeGame();
    if (!g) fail('مفيش لعبة شغالة');
    if (Number(g.row) < 1) fail('اختار تفاحة واحدة على الأقل قبل السحب');
    const res = await settleCash(g, Number(g.row));
    return json({ result: 'cashed', ...res, balance: (await wallet()) / SCALE, game: view(await first(db, 'SELECT * FROM apple_games WHERE id=?', [g.id])) });
  }

  if (path === '/api/apple/refill' && method === 'POST') {
    if (mode === 'real') fail('إعادة الشحن متاحة لرصيد التدريب فقط', 403);
    if (await activeGame()) fail('أنهِ اللعبة الحالية أولاً');
    const row = await statement(db, 'UPDATE apple_wallet SET balance_milli = ? WHERE user_id=? AND balance_milli < ? RETURNING balance_milli', [DEMO_START_MILLI, user.id, MIN_STAKE * SCALE]).first();
    if (!row) fail('رصيدك لسه كافي للعب');
    return json({ balance: DEMO_START_MILLI / SCALE });
  }
  return json({ error: 'API endpoint not found' }, 404);
}
