(() => {
  'use strict';
  const body = document.body, page = body.dataset.page || 'home', isCrash = page === 'crash';
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} },
    sget: k => { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
    sset: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} }
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Arabic (simple Egyptian-friendly) is the default language everywhere.
  if (!isCrash) { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; body.classList.add('sx'); }
  else body.classList.add('sx');

  async function api(path, opts = {}) {
    const res = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'حصل خطأ، حاول مرة أخرى'); e.status = res.status; throw e; }
    return data;
  }
  const toast = (msg) => { const t = document.createElement('div'); t.className = 'sx-toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2800); };

  const Site = { user: null, api, toast, esc, store };
  Object.defineProperty(Site, 'mode', { get: () => store.get('crashlab.mode') === 'real' ? 'real' : 'demo' });
  window.Site = Site;

  const TABS = [['home', '/', 'الرئيسية', '🏠'], ['crash', '/crash.html', 'الطيارة', '✈️'], ['apple', '/apple.html', 'تفاحة الحظ', '🍎'],
    ['promo', '/promo.html', 'العروض', '🎁'], ['wallet', '/wallet.html', 'المحفظة', '💳'], ['help', '/help.html', 'المساعدة', '❓'], ['account', '/account.html', 'حسابي', '👤']];
  const BAR = ['home', 'crash', 'apple', 'wallet', 'account'];

  function renderNav() {
    let host = document.getElementById('sx-nav');
    if (!host) { host = document.createElement('div'); host.id = 'sx-nav'; body.prepend(host); }
    const u = Site.user, real = Site.mode === 'real';
    host.innerHTML = `
      <header class="sx-top" dir="rtl"><div class="sx-top-in">
        <a class="sx-logo" href="/">Crash<i>Lab</i></a>
        <nav class="sx-tabs">${TABS.map(t => `<a class="sx-tab${t[0] === page ? ' on' : ''}" href="${t[1]}">${t[3]} ${t[2]}</a>`).join('')}</nav>
        <div class="sx-side">
          ${u ? `<button class="sx-badge ${real ? 'real' : 'demo'}" id="sxMode" type="button">${real ? 'العب واكسب مال حقيقي' : 'تجريبي'} ⇄</button>` : ''}
          <a class="sx-btn gold" href="/wallet.html" id="sxDeposit">المحفظة</a>
          ${u ? `<span class="sx-user">${esc(u.username)}</span><button class="sx-btn" id="sxLogout" type="button">خروج</button>`
              : `<button class="sx-btn go" id="sxLogin" type="button">تسجيل الدخول</button>`}
        </div></div>
        ${u && real ? `<div class="sx-realbar" dir="rtl">وضع العب واكسب مال حقيقي — رصيدك: <b id="sxRealBal">${Site.realBalance == null ? '…' : Number(Site.realBalance).toFixed(2)}</b> <a href="/wallet.html">المحفظة</a>${Site.termsOk() ? '' : ' · <b>لازم توافق على الشروط قبل اللعب</b>'}</div>` : ''}
      </header>
      <nav class="sx-bar" dir="rtl">${TABS.filter(t => BAR.includes(t[0])).map(t => `<a class="${t[0] === page ? 'on' : ''}" href="${t[1]}"><b>${t[3]}</b>${t[2]}</a>`).join('')}</nav>`;
    host.querySelector('#sxLogin')?.addEventListener('click', () => Site.openAuth());
    host.querySelector('#sxMode')?.addEventListener('click', () => askMode(true));
    host.querySelector('#sxLogout')?.addEventListener('click', async () => {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch (_) {}
      try { sessionStorage.removeItem('crashlab.modeAsked'); } catch (_) {}
      location.href = '/';
    });
  }

  function modal(html) {
    const m = document.createElement('div'); m.className = 'sx-modal'; m.dir = 'rtl';
    m.innerHTML = `<div class="bk"></div><div class="box">${html}</div>`;
    document.body.append(m); return m;
  }

  // ---- mode question (asked right after sign-in, never at account creation) ----
  function askMode(force) {
    if (document.querySelector('.sx-modal.mode')) return;
    const m = modal(`<h2 class="sx-h2">تحب تلعب إزاي؟</h2><p class="sx-muted" style="margin:0">تقدر تغيّر اختيارك في أي وقت من الشريط العلوي.</p>
      <div class="sx-choice"><button id="mDemo" type="button"><b>🎮 لعب تجريبي</b><span class="sx-muted">رصيد افتراضي مجاني، رصيد تدريب مستقل لكل لعبة، مع فرص أكثر تساهلًا للتعلم.</span></button>
      <button id="mReal" type="button" class="real"><b>💼 العب واكسب مال حقيقي</b><span class="sx-muted">رصيد واحد بمال حقيقي مشترك بين اللعبتين. الخسارة غير مستردة، وهتراجع الشروط قبل ما تبدأ. للبالغين 18+ فقط.</span></button></div>`);
    m.classList.add('mode');
    const done = async (mode) => { try { await Site.setMode(mode); } catch (e) { toast(e.message); return; } m.remove(); renderNav(); if (mode === 'real') location.href = '/wallet.html'; else if (force) location.reload(); };
    m.querySelector('.bk').addEventListener('click', () => { if (!force) return; m.remove(); });
    m.querySelector('#mDemo').addEventListener('click', () => done('demo'));
    m.querySelector('#mReal').addEventListener('click', () => done('real'));
  }

  // ---- auth modal for pages that do not have the game's own one ----
  Site.openAuth = () => {
    if (isCrash && document.getElementById('authOpen')) { document.getElementById('authOpen').click(); return; }
    let tab = 'login';
    const m = modal(`<h2 class="sx-h2">تسجيل الدخول</h2>
      <div class="sx-seg"><button class="sx-btn on" data-t="login" type="button">دخول</button><button class="sx-btn" data-t="register" type="button">حساب جديد</button></div>
      <label class="sx-label">اسم المستخدم</label><input class="sx-field" id="sxU" autocomplete="username" maxlength="20">
      <label class="sx-label">كلمة المرور</label><input class="sx-field" id="sxP" type="password" autocomplete="current-password">
      <p class="sx-label sx-hidden" id="sxHint">10 أحرف على الأقل.</p>
      <button class="sx-btn go big" id="sxGo" style="width:100%" type="button">دخول</button><p class="sx-msg" id="sxMsg"></p>
      <button class="sx-btn" id="sxQuick" style="width:100%" type="button">إنشاء حساب تلقائي</button><div id="sxCred"></div>`);
    const $ = s => m.querySelector(s);
    m.querySelector('.bk').addEventListener('click', () => m.remove());
    m.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      tab = b.dataset.t; m.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b));
      $('#sxGo').textContent = tab === 'login' ? 'دخول' : 'إنشاء الحساب'; $('#sxHint').classList.toggle('sx-hidden', tab === 'login');
    }));
    const submit = async (username, password, path) => {
      $('#sxMsg').textContent = '';
      try { await api(path, { method: 'POST', body: { username, password } }); location.reload(); }
      catch (e) { $('#sxMsg').textContent = e.message; }
    };
    $('#sxGo').addEventListener('click', () => submit($('#sxU').value.trim(), $('#sxP').value, tab === 'login' ? '/api/auth/login' : '/api/auth/register'));
    $('#sxQuick').addEventListener('click', async () => {
      try {
        const { credentials: c } = await api('/api/auth/quick-preview', { method: 'POST' });
        $('#sxCred').innerHTML = `<div class="sx-card" style="margin-top:10px"><p class="sx-label">احفظ البيانات دلوقتي — كلمة المرور مش هتظهر تاني.</p>
          <p>المعرّف: <b dir="ltr">${esc(c.username)}</b></p><p>كلمة المرور: <b dir="ltr">${esc(c.password)}</b></p>
          <button class="sx-btn" id="sxCopy" type="button">نسخ</button> <button class="sx-btn go" id="sxConfirm" type="button">تمام، ادخل</button></div>`;
        $('#sxCopy').addEventListener('click', () => navigator.clipboard?.writeText(`${c.username}\n${c.password}`).then(() => toast('تم النسخ')));
        $('#sxConfirm').addEventListener('click', () => submit(c.username, c.password, '/api/auth/register'));
      } catch (e) { $('#sxMsg').textContent = e.message; }
    });
  };
  Site.setMode = async (mode) => { await api('/api/account/mode', { method: 'POST', body: { mode } }); store.set('crashlab.mode', mode); store.sset('crashlab.modeAsked', '1'); };
  Site.refreshReal = async () => { try { const d = await api('/api/wallet/summary'); Site.realBalance = d.real; const el = document.getElementById('sxRealBal'); if (el) el.textContent = Number(d.real).toFixed(2); return d; } catch (_) { return null; } };
  Site.requireLogin = () => { if (Site.user) return true; Site.openAuth(); return false; };
  Site.goDeposit = () => { location.href = '/wallet.html'; };
  // Real-money terms: must be accepted (stored locally AND checked again by the server before any real transaction).
  Site.termsOk = () => store.get('crashlab.termsV1') === '1';

  // ---- gentle, dismissible invitation to try real play (demo mode only) ----
  Site.nudge = () => {
    if (Site.mode !== 'demo' || !Site.user) return;
    const last = Number(store.sget('crashlab.nudgeAt') || 0);
    if (Date.now() - last < 4 * 60 * 1000 || document.querySelector('.sx-nudge')) return;
    store.sset('crashlab.nudgeAt', String(Date.now()));
    const n = document.createElement('div'); n.className = 'sx-nudge'; n.dir = 'rtl';
    n.innerHTML = `<span>عجبتك اللعبة؟ تحب تجرب العب واكسب مال حقيقي؟</span><a class="sx-btn gold" href="/wallet.html">العب واكسب مال حقيقي</a><button class="sx-btn" type="button">لاحقاً</button>`;
    n.querySelector('button').addEventListener('click', () => n.remove()); document.body.append(n);
    setTimeout(() => n.remove(), 15000);
  };

  async function loadUser() {
    try { Site.user = (await api('/api/auth/me')).user; } catch (_) { Site.user = null; }
    if (Site.user?.mode) store.set('crashlab.mode', Site.user.mode);
    renderNav();
    if (Site.user && Site.mode === 'real') Site.refreshReal();
    if (Site.user && !store.sget('crashlab.modeAsked')) askMode(false);
    return Site.user;
  }
  Site.ready = loadUser();

  if (isCrash) {
    // The crash screen keeps its own sign-in form; re-check once it reports a sign-in/out.
    const authBtn = document.getElementById('authOpen');
    if (authBtn) new MutationObserver(() => loadUser()).observe(authBtn, { attributes: true, attributeFilter: ['class'] });
    const rounds = document.getElementById('statRounds');
    if (rounds) { let n = 0; new MutationObserver(() => { n++; if (n % 3 === 0) Site.nudge(); }).observe(rounds, { childList: true, characterData: true, subtree: true }); }
  }
})();
