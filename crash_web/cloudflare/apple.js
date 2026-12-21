// Apple of Fortune — server-authoritative and uses the same demo-credit balance
// as Crash. The old apple_wallet table is only read once to migrate any legacy
// balance into users.credits_milli; it is never used for new gameplay.
const SCALE = 1000;
const COLS = 5, ROWS = 5;
export const APPLE_RTP = 0.70;               // Legacy RTP kept for old database rows only
export const APPLE_DEMO_RTP = 0.82;
const MIN_STAKE = 5, MAX_STAKE = 1000;
const BOMB_OPTIONS = [2, 3, 4];

export function ladder(bombs, rtp = APPLE_RTP) {
  const p = (COLS - bombs) / COLS;
  return Array.from({ length: ROWS }, (_, i) => Math.floor(rtp / Math.pow(p, i + 1) * SCALE + 1e-6) / SCALE);
}
const payoutOf = (stakeMilli, mult) => Math.floor(stakeMilli * Math.round(mult * SCALE) / SCALE);

function randInt(max) {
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

async function mergeLegacyAppleBalance(db, userId, statement) {
  // Legacy Apple balances lived outside the shared treasury. Transfer the
  // remaining balance once and include any already-open Apple stake in the
  // issued-credit accounting so old games can finish without breaking it.
  const legacy = await db.prepare(`SELECT balance_milli FROM apple_wallet
    WHERE user_id=? AND NOT EXISTS (
      SELECT 1 FROM credit_ledger WHERE user_id=? AND reason='APPLE_WALLET_MERGED'
    )`).bind(userId, userId).first();
  if (!legacy) return;
  await db.batch([
    statement(db, `INSERT INTO credit_ledger(user_id,amount_milli,reason)
      SELECT ?,COALESCE((SELECT balance_milli FROM apple_wallet WHERE user_id=?),0),'APPLE_WALLET_MERGED'
      WHERE EXISTS(SELECT 1 FROM apple_wallet WHERE user_id=?)
        AND NOT EXISTS(SELECT 1 FROM credit_ledger WHERE user_id=? AND reason='APPLE_WALLET_MERGED')`, [userId, userId, userId, userId]),
    statement(db, `UPDATE users SET credits_milli=credits_milli+COALESCE(
      (SELECT balance_milli FROM apple_wallet WHERE user_id=?),0)
      WHERE id=? AND changes()=1`, [userId, userId]),
    statement(db, `UPDATE game_settings SET value=value+
      COALESCE((SELECT balance_milli FROM apple_wallet WHERE user_id=?),0)+
      COALESCE((SELECT SUM(stake_milli) FROM apple_games WHERE user_id=? AND status='ACTIVE' AND mode='demo'),0)
      WHERE key='total_issued_milli' AND changes()=1`, [userId, userId]),
    statement(db, `INSERT INTO credit_ledger(user_id,amount_milli,reason)
      SELECT ?,COALESCE((SELECT SUM(stake_milli) FROM apple_games WHERE user_id=? AND status='ACTIVE' AND mode='demo'),0),
      'APPLE_ACTIVE_ESCROW_MERGED' WHERE changes()=1`, [userId, userId]),
    statement(db, `UPDATE apple_wallet SET balance_milli=0,updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND changes()=1`, [userId])
  ]);
}

export async function handleApple(c) {
  const { path, method, env, user, request, json, fail, parseBody, rateLimit, first, statement } = c;
  const db = env.DB;
  if (path === '/api/apple/config' && method === 'GET') {
    return json({ rtp: APPLE_DEMO_RTP, cols: COLS, rows: ROWS, minStake: MIN_STAKE, maxStake: MAX_STAKE,
      levels: BOMB_OPTIONS.map(b => ({ bombs: b, ladder: ladder(b, APPLE_DEMO_RTP) })) });
  }
  if (!user) fail('سجّل الدخول أولاً', 401);
  if (user.play_mode === 'real') fail('هذه المحفظة غير متاحة للعب. انتقل إلى الوضع التجريبي.', 403);
  await rateLimit(request, env, 'apple', 90, 60 * 1000, String(user.id));
  await mergeLegacyAppleBalance(db, user.id, statement);

  const wallet = async () => Number((await first(db, 'SELECT credits_milli FROM users WHERE id=? AND is_active=1', [user.id]))?.credits_milli || 0);
  const activeGame = () => first(db, "SELECT * FROM apple_games WHERE user_id = ? AND status = 'ACTIVE'", [user.id]);
  const view = (g, reveal = false) => g && ({
    id: Number(g.id), stake: Number(g.stake_milli) / SCALE, bombs: Number(g.bombs), row: Number(g.row),
    picks: JSON.parse(g.picks), status: g.status, payout: Number(g.payout_milli) / SCALE,
    ladder: ladder(Number(g.bombs), APPLE_DEMO_RTP), layout: reveal || g.status !== 'ACTIVE' ? JSON.parse(g.layout) : null
  });
  const settleCash = async (g, row) => {
    const mult = ladder(Number(g.bombs), APPLE_DEMO_RTP)[row - 1];
    const payout = payoutOf(Number(g.stake_milli), mult);
    const netProfit = payout - Number(g.stake_milli);
    if (netProfit < 0) fail('قيمة العائد غير صحيحة.', 500);
    // The active stake is escrow. The treasury funds only net profit, matching
    // the Crash accounting model; the whole settlement is atomic and idempotent.
    await db.batch([
      statement(db, `UPDATE game_settings SET value=value-?
        WHERE key='reserve_milli' AND value>=?
          AND EXISTS(SELECT 1 FROM apple_games WHERE id=? AND user_id=? AND status='ACTIVE' AND credited=0)`,
        [netProfit, netProfit, g.id, user.id]),
      statement(db, `UPDATE apple_games SET status='CASHED',payout_milli=?,finished_at=?
        WHERE id=? AND user_id=? AND status='ACTIVE' AND credited=0 AND changes()=1`,
        [payout, Date.now(), g.id, user.id]),
      statement(db, `UPDATE users SET credits_milli=credits_milli+? WHERE id=? AND changes()=1
        AND EXISTS(SELECT 1 FROM apple_games WHERE id=? AND status='CASHED' AND credited=0)`,
        [payout, user.id, g.id]),
      statement(db, "UPDATE apple_games SET credited=1 WHERE id=? AND status='CASHED' AND credited=0 AND changes()=1", [g.id]),
      statement(db, `INSERT INTO credit_ledger(user_id,amount_milli,reason,reference_id)
        SELECT ?,?,'APPLE_PAYOUT',? WHERE changes()=1`, [user.id, payout, g.id])
    ]);
    const settled = await first(db, 'SELECT * FROM apple_games WHERE id=? AND user_id=?', [g.id, user.id]);
    if (!settled || settled.status !== 'CASHED' || Number(settled.credited) !== 1) {
      fail('تعذر تسوية الجولة؛ قد تكون الخزنة التجريبية غير كافية. حاول مرة أخرى.', 409);
    }
    return { payout: payout / SCALE, multiplier: mult };
  };

  if (path === '/api/apple/state' && method === 'GET') {
    const g = await activeGame();
    return json({ balance: (await wallet()) / SCALE, game: view(g) });
  }

  if (path === '/api/apple/start' && method === 'POST') {
    const body = await parseBody(request);
    const stake = Number(body?.stake), bombs = Number(body?.bombs);
    const stakeMilli = Math.round(stake * SCALE);
    if (!Number.isFinite(stake) || stake < MIN_STAKE || stake > MAX_STAKE || Math.abs(stake * SCALE - stakeMilli) > 1e-6) fail(`قيمة اللعب من ${MIN_STAKE} إلى ${MAX_STAKE}`);
    if (!BOMB_OPTIONS.includes(bombs)) fail('مستوى الصعوبة غير صحيح');
    if (await activeGame()) fail('عندك لعبة شغالة بالفعل');
    const layout = JSON.stringify(makeLayout(bombs));
    const maxMultiplier = ladder(bombs, APPLE_DEMO_RTP)[ROWS - 1];
    const maxPayoutMilli = payoutOf(stakeMilli, maxMultiplier);
    let results;
    try {
      // The first statement atomically checks the combined Crash + Apple
      // maximum liability. changes() gates the debit and insert in this batch.
      results = await db.batch([
        statement(db, `UPDATE game_settings SET value=value WHERE key='reserve_milli' AND value >=
          COALESCE((SELECT SUM(stake_milli*29) FROM bets WHERE status='ACTIVE' AND mode='demo'),0) +
          COALESCE((SELECT SUM(CAST(stake_milli*CASE bombs WHEN 2 THEN 10545 WHEN 3 THEN 80078 WHEN 4 THEN 2562500 ELSE 0 END/1000 AS INTEGER))
            FROM apple_games WHERE status='ACTIVE' AND mode='demo'),0) + ?`, [maxPayoutMilli]),
        statement(db, `UPDATE users SET credits_milli=credits_milli-?
          WHERE id=? AND is_active=1 AND play_mode='demo' AND credits_milli>=? AND changes()=1 RETURNING credits_milli`, [stakeMilli, user.id, stakeMilli]),
        statement(db, `INSERT INTO apple_games(user_id,stake_milli,bombs,layout,created_at,mode)
          SELECT ?,?,?,?,?, 'demo' WHERE changes()=1 RETURNING id`, [user.id, stakeMilli, bombs, layout, Date.now()]),
        statement(db, `INSERT INTO credit_ledger(user_id,amount_milli,reason,reference_id)
          SELECT ?,-?,'APPLE_BET',last_insert_rowid() WHERE changes()=1`, [user.id, stakeMilli])
      ]);
    } catch (error) {
      if (/unique|idx_apple_one_active/i.test(String(error?.message || error))) fail('عندك لعبة شغالة بالفعل', 409);
      throw error;
    }
    const created = results?.[2]?.results?.[0];
    if (!created?.id) {
      const current = await wallet();
      if (current < stakeMilli) fail('رصيدك التجريبي غير كافٍ');
      fail('الخزنة التجريبية لا تغطي الحد الأقصى لعائد هذه الجولة.', 503);
    }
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
      const settled = await db.batch([
        statement(db, "UPDATE apple_games SET status='LOST',picks=?,finished_at=? WHERE id=? AND user_id=? AND status='ACTIVE' AND row=? RETURNING id", [JSON.stringify(picks), Date.now(), g.id, user.id, row]),
        statement(db, "UPDATE game_settings SET value=value+? WHERE key='reserve_milli' AND changes()=1", [Number(g.stake_milli)])
      ]);
      if (!settled?.[0]?.results?.[0]?.id) fail('تم تحديث اللعبة، حاول مرة أخرى', 409);
      return json({ result: 'lost', balance: (await wallet()) / SCALE, game: view(await first(db, 'SELECT * FROM apple_games WHERE id=?', [g.id])) });
    }
    const moved = await statement(db, "UPDATE apple_games SET row=?,picks=? WHERE id=? AND user_id=? AND status='ACTIVE' AND row=? RETURNING id", [row + 1, JSON.stringify(picks), g.id, user.id, row]).first();
    if (!moved) fail('تم تحديث اللعبة، حاول مرة أخرى', 409);
    if (row + 1 === ROWS) {
      const fresh = await first(db, 'SELECT * FROM apple_games WHERE id=? AND user_id=?', [g.id, user.id]);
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

  return json({ error: 'API endpoint not found' }, 404);
}
