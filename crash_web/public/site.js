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
    ['promo', '/promo.html', 'المختبر', '🧪'], ['wallet', '/wallet.html', 'المحفظة التجريبية', '💳'], ['help', '/help.html', 'المساعدة', '❓'], ['account', '/account.html', 'حسابي', '👤']];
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
          ${u ? `<button class="sx-badge ${real ? 'real' : 'demo'}" id="sxMode" type="button">${real ? 'حقيقي · معاينة فقط' : 'افتراضي'} ⇄</button>` : ''}
          <a class="sx-btn gold" href="/wallet.html" id="sxDeposit">المحفظة</a>
          ${u ? `<span class="sx-user">${esc(u.username)}</span><button class="sx-btn" id="sxLogout" type="button">خروج</button>`
              : `<button class="sx-btn go" id="sxLogin" type="button">تسجيل الدخول</button>`}
        </div></div>
        ${u && real ? `<div class="sx-realbar" dir="rtl">وضع المحفظة التجريبي غير مفعّل للعب أو للمعاملات. <a href="/crash.html" id="sxBackDemo">العودة للمحاكاة الافتراضية</a></div>` : ''}
      </header>
      <nav class="sx-bar" dir="rtl">${TABS.filter(t => BAR.includes(t[0])).map(t => `<a class="${t[0] === page ? 'on' : ''}" href="${t[1]}"><b>${t[3]}</b>${t[2]}</a>`).join('')}</nav>`;
    host.querySelector('#sxLogin')?.addEventListener('click', () => Site.openAuth());
    host.querySelector('#sxMode')?.addEventListener('click', () => askMode(true));
    host.querySelector('#sxBackDemo')?.addEventListener('click', async (event) => { event.preventDefault(); try { await Site.setMode('demo'); location.href = '/crash.html'; } catch (e) { toast(e.message); } });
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

  // ---- mode choice shown immediately after the first authenticated session ----
  function askMode(force) {
    if (document.querySelector('.sx-modal.mode')) return;
    const m = modal(`<h2 class="sx-h2">اختار طريقة التجربة</h2><p class="sx-muted" style="margin:0">اختيارك بيتحفظ في حسابك، وتقدر تغيّره من هنا في أي وقت.</p>
      <div class="sx-choice"><button id="mDemo" type="button"><b>🎮 محاكاة افتراضية</b><span class="sx-muted">اللعب بالنقاط الافتراضية فقط. تقدر تدخل الطيارة وتفاحة الحظ.</span></button>
      <button id="mReal" type="button" class="real"><b>💼 حقيقي — واجهة تجريبية فقط</b><span class="sx-muted">للتجربة البصرية فقط. سيتم فتح صفحة المحفظة الفارغة؛ لا توجد أموال حقيقية أو إيداع أو سحب أو لعب بهذا الوضع.</span></button></div>`);
    m.classList.add('mode');
    const done = async (mode) => {
      try { await Site.setMode(mode); } catch (e) { toast(e.message); return; }
      m.remove(); renderNav();
      if (mode === 'real') location.href = '/wallet.html';
      else location.href = page === 'wallet' ? '/crash.html' : location.pathname;
    };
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
  Site.setMode = async (mode) => {
    if (!['demo', 'real'].includes(mode)) throw new Error('وضع الاختيار غير صحيح');
    await api('/api/account/mode', { method: 'POST', body: { mode } });
    store.set('crashlab.mode', mode);
    if (Site.user?.displayId) store.set(`crashlab.modeAsked.${Site.user.displayId}`, '1');
    else store.sset('crashlab.modeAsked', '1');
  };
  Site.requireLogin = () => { if (Site.user) return true; Site.openAuth(); return false; };
  Site.goDeposit = () => { location.href = '/wallet.html'; };
  Site.nudge = () => {};
  Site.afterAuth = async () => { await loadUser(); };


  async function loadUser() {
    try { Site.user = (await api('/api/auth/me')).user; } catch (_) { Site.user = null; }
    if (Site.user?.mode) store.set('crashlab.mode', Site.user.mode);
    renderNav();
    if (Site.user && Site.mode === 'real' && (page === 'crash' || page === 'apple')) { location.replace('/wallet.html'); return Site.user; }
    const modeWasChosen = Site.user?.displayId
      ? store.get(`crashlab.modeAsked.${Site.user.displayId}`) === '1'
      : store.sget('crashlab.modeAsked') === '1';
    if (Site.user && !modeWasChosen) askMode(false);
    return Site.user;
  }
  Site.ready = loadUser();
  if ('serviceWorker' in navigator && location.protocol === 'https:') { window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}), { once: true }); }

  if (isCrash) {
    // The crash screen keeps its own sign-in form; re-check once it reports a sign-in/out.
    const authBtn = document.getElementById('authOpen');
    if (authBtn) new MutationObserver(() => loadUser()).observe(authBtn, { attributes: true, attributeFilter: ['class'] });
  }
})();
