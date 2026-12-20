(() => {
  'use strict';
  const q = s => document.querySelector(s);
  const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const GAME = { crash: 'الطيارة', apple: 'تفاحة الحظ' }, MODE = { demo: 'تجريبي', real: 'وضع محفظة قديم (معطل)' };
  const pct = (a, b) => b ? (a / b * 100).toFixed(1) + '%' : '—';
  let data = null;

  function card(game, mode, s) {
    s = s || { games: 0, players: 0, wins: 0, staked: 0, paid: 0 };
    const profit = s.staked - s.paid;
    return `<div><span>${GAME[game]} — ${MODE[mode]}</span><b dir="ltr">${profit > 0 ? '+' : ''}${n(profit)}</b>
      <small>ربح المنصة${profit < 0 ? ' (خسارة)' : ''}<br>عدد الألعاب: ${s.games} · عدد اللاعبين: ${s.players}<br>مجموع الرهانات: ${n(s.staked)} · دُفع للاعبين: ${n(s.paid)}</small></div>`;
  }
  function render() {
    if (!data) return;
    const g = q('#gsGame').value, m = q('#gsMode').value;
    const games = g === 'all' ? ['crash', 'apple'] : [g], modes = m === 'all' ? ['demo', 'real'] : [m];
    q('#gsCards').innerHTML = games.flatMap(gm => modes.map(md => card(gm, md, data[gm]?.[md]))).join('');
    const ok = x => (g === 'all' || x.game === g) && (m === 'all' || x.mode === m);
    const daily = data.daily.filter(ok).sort((a, b) => b.day.localeCompare(a.day));
    q('#gsDaily').innerHTML = daily.length ? daily.map(x => `<tr><td>${e(x.day)}</td><td>${GAME[x.game]}</td><td>${MODE[x.mode]}</td><td>${x.games}</td><td>${n(x.staked)}</td><td dir="ltr">${n(x.staked - x.paid)}</td></tr>`).join('') : '<tr><td colspan="6">لا توجد بيانات.</td></tr>';
    const pl = data.players.filter(ok).sort((a, b) => b.net - a.net).slice(0, 25);
    q('#gsPlayers').innerHTML = pl.length ? pl.map(x => `<tr><td>${e(x.username)}</td><td>${GAME[x.game]}</td><td>${MODE[x.mode]}</td><td>${x.games}</td><td dir="ltr">${n(x.net)}</td></tr>`).join('') : '<tr><td colspan="5">لا توجد بيانات.</td></tr>';
    const lv = data.appleLevels.filter(x => m === 'all' || x.mode === m);
    q('#gsLevels').innerHTML = lv.length ? lv.map(x => `<tr><td>${MODE[x.mode]}</td><td>${x.bombs}</td><td>${x.games}</td><td>${n(x.staked)}</td><td>${n(x.paid)}</td><td>${pct(x.paid, x.staked)}</td></tr>`).join('') : '<tr><td colspan="6">لا توجد بيانات.</td></tr>';
  }
  async function load() {
    const p = new URLSearchParams();
    if (q('#gsFrom').value) p.set('from', q('#gsFrom').value);
    if (q('#gsTo').value) p.set('to', q('#gsTo').value);
    try { data = await api('/api/admin/games-stats?' + p); render(); }
    catch (err) { q('#gsCards').innerHTML = `<div><span>خطأ</span><b>—</b><small>${e(err.message)}</small></div>`; }
  }
  q('#gsRun').addEventListener('click', load);
  q('#gsGame').addEventListener('change', render); q('#gsMode').addEventListener('change', render);
  load();
})();
