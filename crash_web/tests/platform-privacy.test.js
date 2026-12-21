const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const worker = read('cloudflare/worker.js');
const apple = read('cloudflare/apple.js');
const site = read('public/site.js');
const wallet = read('public/wallet.html');
const crashPage = read('public/crash.html');
const applePage = read('public/apple.html');
const appScript = read('public/app.js');
const account = read('public/account.html') + read('public/pages.js');
const sw = read('public/sw.js');

test('player history and performance summary APIs stay disabled', () => {
  assert.match(worker, /\/api\/game\/history.*Round history is disabled/);
  assert.match(worker, /\/api\/account\/summary.*عرض الأداء وسجل النشاط للاعبين غير متاح/);
});

test('wallet preview always reports zero and is unavailable', () => {
  assert.match(worker, /balance:\s*0,\s*active:\s*false,\s*available:\s*false/);
  assert.match(wallet, /المحفظة غير متاحة حاليًا/);
  assert.match(wallet, /غير متوفر السحب والإيداع في هذا الإصدار/);
  assert.match(wallet, /اذهب للتجربة في الوضع التجريبي/);
  assert.doesNotMatch(wallet, /0\.00|الرصيد|لا توجد معاملات متاحة/);
});

test('preview mode is blocked by server-side game handlers', () => {
  assert.match(worker, /if \(user\.play_mode === 'real'\) fail\('اللعب متاح من الوضع التجريبي فقط\.'/);
  assert.match(worker, /if \(user\.play_mode === 'real'\) fail\('اللعب متاح من الوضع التجريبي فقط\.'/);
  assert.match(apple, /if \(user\.play_mode === 'real'\) fail\('هذه المحفظة غير متاحة للعب/);
});

test('registration mode selector routes preview users to the empty wallet', () => {
  assert.match(site, /<b>🎮 تجريبي<\/b>/);
  assert.match(site, /<b>💼 حقيقي<\/b>/);
  assert.match(site, /5,000 نقطة بداية، ومحفظة واحدة مشتركة/);
  assert.match(site, /if \(mode === 'real'\) location\.href = '\/wallet\.html'/);
  assert.match(account, /هذه الصفحة لا تعرض سجل اللعب أو النتائج السابقة أو إحصائيات الأداء/);
});

test('service worker never caches API responses', () => {
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
});


test('player pages do not contain historical result or performance panels', () => {
  for (const page of [crashPage, applePage]) {
    assert.doesNotMatch(page, /history-card|round-history|historyRows|آخر الألعاب|سجل الرهانات/);
  }
  assert.doesNotMatch(appScript, /renderHistory|renderInsights|loadHistory|renderBets|\/api\/account\/summary|\/api\/game\/history/);
  assert.doesNotMatch(crashPage, /aria-label=\"Live bets\"|id=\"manifest\"|id=\"liveCount\"|id=\"totalStaked\"/);
  assert.doesNotMatch(worker, /WHERE b\.round_id = \$\{ROUND_PICK\} ORDER BY b\.id/);
  assert.match(worker, /WHERE b\.round_id = \$\{ROUND_PICK\} AND b\.user_id = \? LIMIT 1/);
  assert.doesNotMatch(read('cloudflare/game.js'), /totalBets:|totalPayouts:/);
});

test('old paused crash results are hidden after the active result-display window', () => {
  assert.match(worker, /round\?\.status === 'CRASHED'.*RESULT_MS/s);
  assert.match(worker, /crashPoint: null,.*pausedByAdmin: true, bets: \[\]/s);
});


test('new player receives the one-time 5,000 demo-credit grant from the existing D1 trigger', () => {
  const migration = read('migrations/0003_treasury_profit_only.sql');
  assert.match(migration, /CREATE TRIGGER grant_welcome_credits[\s\S]*?AFTER INSERT ON users[\s\S]*?WHEN NEW\.role = 'player'[\s\S]*?credits_milli = 5000000/);
  assert.match(worker, /INSERT INTO users\(username, display_id, password_hash, role, credits_milli\) VALUES\(\?, \?, \?, 'player', 0\)/);
  assert.match(worker, /async function register[\s\S]*?await insertPlayer\(env, username, password\)/);
});

test('Crash and Apple share users.credits_milli; Apple no longer has a refill flow', () => {
  assert.match(apple, /SELECT credits_milli FROM users WHERE id=\? AND is_active=1/);
  assert.match(apple, /UPDATE users SET credits_milli=credits_milli-\?/);
  assert.match(apple, /UPDATE users SET credits_milli=credits_milli\+\?/);
  assert.match(apple, /APPLE_BET/);
  assert.match(apple, /APPLE_PAYOUT/);
  assert.match(apple, /mergeLegacyAppleBalance/);
  assert.doesNotMatch(apple, /apple_wallet SET balance_milli = \?|\/api\/apple\/refill|DEMO_START_MILLI/);
  assert.doesNotMatch(read('public/apple.js'), /apRefill|apple\/refill/);
  assert.doesNotMatch(read('public/apple.html'), /apRefill|إعادة شحن/);
});

test('both games are locked out of the Real mode and real wallet remains empty', () => {
  assert.match(worker, /const mode = 'demo'/);
  assert.match(worker, /path === '\/api\/wallet\/summary'[\s\S]*?balance: 0[\s\S]*?available: false/);
  assert.match(worker, /if \(user\.play_mode === 'real'\) fail/);
  assert.match(apple, /if \(user\.play_mode === 'real'\) fail/);
});


test('unified Apple wallet remains treasury-balanced and legacy migration is one-time', () => {
  assert.match(apple, /APPLE_WALLET_MERGED/);
  assert.match(apple, /APPLE_ACTIVE_ESCROW_MERGED/);
  assert.match(apple, /key='total_issued_milli'/);
  assert.match(apple, /UPDATE game_settings SET value=value-\?/);
  assert.match(apple, /UPDATE game_settings SET value=value\+\? WHERE key='reserve_milli' AND changes\(\)=1/);
  assert.match(worker, /FROM apple_games WHERE status='ACTIVE' AND mode='demo'/);
  assert.match(worker, /WHEN status='CASHED' THEN stake_milli-payout_milli/);
});

test('both games count against the same virtual reserve liability', () => {
  assert.match(worker, /CASE bombs WHEN 2 THEN 10545 WHEN 3 THEN 80078 WHEN 4 THEN 2562500/);
  assert.match(apple, /UPDATE game_settings SET value=value WHERE key='reserve_milli' AND value >=/);
  assert.match(worker, /reservedLiability: Number\(liabilities\.total\)/);
});
