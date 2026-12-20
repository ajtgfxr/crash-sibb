(() => {
  'use strict';
  const S = window.Site, $ = s => document.querySelector(s);
  const fmt = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let cfg = null, bombs = 2, game = null, balance = 0, busy = false, lastEnd = null;
  const real = () => S.mode === 'real';

  const say = (t, cls = '') => { const m = $('#apMsg'); m.textContent = t; m.className = 'ap-msg ' + cls; };
  function levels() {
    $('#apLevels').innerHTML = cfg.levels.map(l => `<button class="sx-btn${l.bombs === bombs ? ' on' : ''}" data-b="${l.bombs}" type="button">${l.bombs} فاسدة</button>`).join('');
    $('#apLevels').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (game && game.status === 'ACTIVE') return; bombs = +b.dataset.b; levels(); draw(); }));
  }
  function draw() {
    const previewLevels = S.mode === 'real' ? cfg.unifiedLevels : cfg.levels;
    const lad = (game ? game.ladder : previewLevels.find(l => l.bombs === bombs).ladder);
    const active = game && game.status === 'ACTIVE', cur = game ? game.row : -1;
    let html = '';
    for (let r = cfg.rows - 1; r >= 0; r--) {
      const done = game && r < game.row, isCur = active && r === cur;
      let cells = '';
      for (let c = 0; c < cfg.cols; c++) {
        let cls = 'ap-cell', ico = '🍎', dis = !isCur;
        if (game) {
          const picked = game.picks[r] === c, bomb = game.layout && game.layout[r] && game.layout[r].includes(c);
          if (done && picked) { cls += ' safe'; ico = '🍏'; }
          else if (game.layout && (r <= game.row) && bomb) { cls += ' rotten'; ico = '🤢'; }
          else if (!active && picked && r === game.row && !bomb) { cls += ' safe'; ico = '🍏'; }
          else if (!isCur && !done) cls += ' ghost';
        } else cls += ' ghost';
        cells += `<button class="${cls}" data-r="${r}" data-c="${c}" type="button" ${dis ? 'disabled' : ''} aria-label="تفاحة">${ico}</button>`;
      }
      html += `<div class="ap-row${isCur ? ' cur' : ''}${done ? ' done' : ''}"><div class="ap-mult">x${lad[r]}</div>${cells}</div>`;
    }
    $('#apGrid').innerHTML = html;
    $('#apGrid').querySelectorAll('.ap-cell:not(:disabled)').forEach(b => b.addEventListener('click', () => pick(+b.dataset.c)));
    $('#apBal').textContent = real() ? fmt(balance) + ' (العب واكسب مال حقيقي)' : fmt(balance) + ' CR (تجريبي)';
    $('#apStart').disabled = busy || active;
    $('#apCash').disabled = busy || !active || game.row < 1;
    $('#apCash').textContent = active && game.row > 0 ? `اسحب ${fmt(game.stake * lad[game.row - 1])}` : 'اسحب';
    $('#apRefill').classList.toggle('sx-hidden', real() || active || balance >= cfg.minStake);
  }
  function history(rows) {
    $('#apHist').innerHTML = rows.length ? rows.map(h => `<div class="ap-hist-row"><span>${fmt(h.stake)}</span><span class="${h.status === 'CASHED' ? 'w' : 'l'}">${h.status === 'CASHED' ? '+' + fmt(h.payout) : 'خسارة'}</span></div>`).join('') : 'لسه مفيش ألعاب.';
  }
  async function refresh() {
    const d = await S.api('/api/apple/state'); balance = d.balance; game = d.game; history(d.history); draw();
  }
  async function act(fn) {
    if (busy) return; busy = true; draw();
    try { await fn(); } catch (e) { say(e.message, 'lose'); if (e.status === 409) await refresh().catch(() => {}); }
    busy = false; draw();
  }
  function ended(d) {
    game = d.game; balance = d.balance;
    if (d.result === 'lost') say('تفاحة فاسدة! خسرت الجولة.', 'lose');
    else say(`مبروك! سحبت ${fmt(d.payout)} (x${d.multiplier})`, 'win');
    S.api('/api/apple/state').then(x => history(x.history)).catch(() => {});
    S.nudge();
  }
  const start = () => act(async () => {
    const stake = Number($('#apStake').value);
    if (real() && !S.termsOk()) return S.goDeposit();
    if (real() && balance < Math.max(stake, cfg.minStake)) { say('رصيدك غير كافٍ. صفحة الدفع غير مفعّلة بعد.', 'lose'); return S.goDeposit(); }
    const d = await S.api('/api/apple/start', { method: 'POST', body: { stake, bombs } });
    game = d.game; balance = d.balance; say('اختار تفاحة من الصف السفلي');
  });
  const pick = col => act(async () => {
    const d = await S.api('/api/apple/pick', { method: 'POST', body: { col } });
    if (d.result === 'safe') { game = d.game; balance = d.balance; say('تفاحة سليمة! كمّل أو اسحب.', 'win'); } else ended(d);
  });
  const cash = () => act(async () => { ended(await S.api('/api/apple/cashout', { method: 'POST' })); });

  async function init() {
    cfg = await S.api('/api/apple/config');
    levels(); draw();
    $('#apStart').addEventListener('click', start); $('#apCash').addEventListener('click', cash);
    document.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { $('#apStake').value = b.dataset.s; }));
    $('#apRefill').addEventListener('click', () => act(async () => { const d = await S.api('/api/apple/refill', { method: 'POST' }); balance = d.balance; say('تم شحن الرصيد التجريبي'); }));
    await S.ready;
    if (!S.user) { say('سجّل الدخول عشان تبدأ اللعب'); $('#apStart').textContent = 'سجّل الدخول'; $('#apStart').onclick = () => S.openAuth(); $('#apStart').disabled = false; $('#apStart').removeEventListener('click', start); return; }
    await refresh();
    if (real() && balance < cfg.minStake) say('رصيدك غير كافٍ. صفحة الدفع غير مفعّلة بعد.');
  }
  init().catch(e => say(e.message, 'lose'));
})();
