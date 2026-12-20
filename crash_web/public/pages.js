(() => {
  'use strict';
  const S = window.Site, page = document.body.dataset.page;
  if (page === 'wallet') {
    document.getElementById('walletBackDemo')?.addEventListener('click', async () => {
      if (!S.user) { S.openAuth(); return; }
      const button = document.getElementById('walletBackDemo'); button.disabled = true;
      try { await S.setMode('demo'); location.href = '/crash.html'; }
      catch (error) { S.toast(error.message); button.disabled = false; }
    });
  }
  if (page === 'account') (async () => {
    await S.ready;
    const box = document.getElementById('acBody');
    if (!S.user) {
      box.innerHTML = '<div class="sx-empty">سجّل الدخول عشان تشوف بيانات حسابك.<br><br><button class="sx-btn go" id="acLogin" type="button">تسجيل الدخول</button></div>';
      document.getElementById('acLogin').onclick = () => S.openAuth(); return;
    }
    const e = S.esc, walletMode = S.mode === 'real';
    box.innerHTML = `<p><b>${e(S.user.username)}</b></p>
      <p class="sx-muted">معرّف اللاعب: <code dir="ltr">${e(S.user.displayId || '—')}</code></p>
      <p>طريقة التجربة الحالية: <b>${walletMode ? 'حقيقي — معاينة المحفظة فقط (غير مفعّل)' : 'افتراضي — محاكاة بالنقاط'}</b></p>
      <p class="sx-muted">هذه الصفحة لا تعرض سجل اللعب أو النتائج السابقة أو إحصائيات الأداء.</p>
      <div class="sx-seg"><button class="sx-btn${walletMode ? '' : ' on'}" data-m="demo" type="button">المحاكاة الافتراضية</button><button class="sx-btn${walletMode ? ' on' : ''}" data-m="real" type="button">حقيقي (معاينة فقط)</button></div>`;
    box.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', async () => {
      try { await S.setMode(b.dataset.m); location.href = b.dataset.m === 'real' ? '/wallet.html' : '/crash.html'; }
      catch (error) { S.toast(error.message); }
    }));
  })();
})();
