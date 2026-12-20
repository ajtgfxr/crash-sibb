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
  assert.match(wallet, /المحفظة فارغة وغير مفعّلة/);
  assert.match(wallet, /لا توجد أي بوابة دفع متصلة/);
});

test('preview mode is blocked by server-side game handlers', () => {
  assert.match(worker, /if \(user\.play_mode === 'real'\) fail\('وضع المحفظة التجريبي للعرض فقط ولا يسمح باللعب أو خصم نقاط\.'/);
  assert.match(worker, /if \(user\.play_mode === 'real'\) fail\('وضع المحفظة التجريبي للعرض فقط ولا يسمح باللعب أو التسوية\.'/);
  assert.match(apple, /if \(user\.play_mode === 'real'\) fail\('وضع المحفظة التجريبي للعرض فقط ولا يسمح باللعب أو خصم نقاط\.'/);
});

test('registration mode selector routes preview users to the empty wallet', () => {
  assert.match(site, /حقيقي — واجهة تجريبية فقط/);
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
