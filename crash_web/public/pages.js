(() => {
  'use strict';
  const S = window.Site, page = document.body.dataset.page;
  if (page === 'wallet') {
    document.querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b));
      ['dep', 'wd', 'hist'].forEach(k => document.getElementById('w-' + k).classList.toggle('sx-hidden', k !== b.dataset.w));
    }));
  }
  if (page === 'wallet') {
    const boxes = [...document.querySelectorAll('.w-term')], go = document.getElementById('wGo'), all = document.getElementById('wAll');
    const sync = () => { const ok = boxes.every(b => b.checked); go.disabled = !ok; go.classList.toggle('dis', !ok); if (all) all.checked = ok; };
    if (S.termsOk()) boxes.forEach(b => b.checked = true);
    boxes.forEach(b => b.addEventListener('change', sync)); all?.addEventListener('change', () => { boxes.forEach(b => b.checked = all.checked); sync(); });
    sync();
    go.addEventListener('click', () => { if (!boxes.every(b => b.checked)) return; S.store.set('crashlab.termsV1', '1'); S.api('/api/account/accept-terms', { method: 'POST', body: { version: 1 } }).catch(() => {}); location.href = '/deposit.html'; });
  }
  if (page === 'wallet') (async () => {
    await S.ready; if (!S.user) return;
    const d = await S.api('/api/wallet/summary').catch(() => null); if (!d) return;
    document.getElementById('wBal').textContent = Number(d.real).toFixed(2);
    const R = { APPLE_BET: 'رهان تفاحة الحظ', APPLE_WIN: 'ربح تفاحة الحظ', CRASH_BET: 'رهان الطيارة', CRASH_WIN: 'ربح الطيارة', ADMIN_ADJUST: 'تعديل من الإدارة' };
    if (d.ledger.length) document.getElementById('wLedger').innerHTML = '<table class="sx-table">' + d.ledger.map(x => `<tr><td>${S.esc(R[x.reason] || x.reason)}</td><td dir="ltr" style="color:${x.amount >= 0 ? 'var(--sx-green2)' : 'var(--sx-red)'}">${x.amount > 0 ? '+' : ''}${Number(x.amount).toFixed(2)}</td><td class="sx-muted">${S.esc(x.created_at)}</td></tr>`).join('') + '</table>';
  })();
  if (page === 'account') (async () => {
    await S.ready; const box = document.getElementById('acBody');
    if (!S.user) { box.innerHTML = '<div class="sx-empty">سجّل الدخول عشان تشوف حسابك.<br><br><button class="sx-btn go" id="acLogin" type="button">تسجيل الدخول</button></div>'; document.getElementById('acLogin').onclick = () => S.openAuth(); return; }
    let sum = null; try { sum = await S.api('/api/account/summary'); } catch (_) {}
    const e = S.esc, real = S.mode === 'real';
    box.innerHTML = `<p><b>${e(S.user.username)}</b> ${sum ? `<span class="sx-muted">· رقم اللاعب <code dir="ltr">${e(sum.user.displayId || '—')}</code></span>` : ''}</p>
      <p>وضع اللعب الحالي: <b style="color:${real ? 'var(--sx-gold)' : 'var(--sx-green2)'}">${real ? 'العب واكسب مال حقيقي' : 'تجريبي'}</b></p>
      <div class="sx-seg"><button class="sx-btn${real ? '' : ' on'}" data-m="demo" type="button">تجريبي</button><button class="sx-btn${real ? ' on' : ''}" data-m="real" type="button">العب واكسب مال حقيقي</button></div>
      ${sum ? `<h2 class="sx-h2">إحصائيات الطيارة (رصيد تجريبي)</h2><p>الجولات: ${sum.stats.rounds} · الناجحة: ${sum.stats.wins} · الصافي: <span dir="ltr">${sum.stats.net}</span></p>` : ''}
      <a class="sx-btn gold" href="/wallet.html">العب واكسب مال حقيقي</a>`;
    box.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', async () => { try { await S.setMode(b.dataset.m); } catch (err) { return S.toast(err.message); } b.dataset.m === 'real' ? S.goDeposit() : location.reload(); }));
  })();
})();
