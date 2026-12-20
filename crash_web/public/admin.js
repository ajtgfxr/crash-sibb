const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt = value => Number(value || 0).toLocaleString('en-US');
const money = value => Number(value || 0).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:3});
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch {} }
};
let lang = 'ar';
let pausedByAdmin = false;
let latestReport = null;
let currentPlayer = null;
let currentCreditName = '';
let creditRequestId = null;
let toastTimer = null;

const TEXT = {
  en: {
    controlRoom:'CONTROL ROOM',backToGame:'Back to simulator',signOut:'Sign out',systemOps:'SYSTEM OPERATIONS',control:'Control',room:'room.',
    adminIntro:'Manage player accounts and virtual demo credits. All adjustments are recorded in the audit trail.',virtualOnly:'VIRTUAL CREDITS ONLY',
    registeredPlayers:'REGISTERED PLAYERS',roundsGenerated:'ROUNDS GENERATED',sinceLaunch:'Since simulator launch',creditsCirculation:'DEMO CREDITS IN CIRCULATION',fictionalPoints:'Fictional points only',virtualReserve:'VIRTUAL RESERVE',programProfit:'PROGRAM RESULT',programProfitHelp:'Settled game results only · excludes admin adjustments',checkingIntegrity:'Checking ledger integrity…',
    roundControl:'ROUND CONTROL',simulationStatus:'Simulation status:',finishBeforePause:'The current flight will finish before the simulator pauses.',stopAfterRound:'STOP AFTER ROUND',resumeSimulator:'RESUME SIMULATOR',
    playerDirectory:'PLAYER DIRECTORY',playerAccounts:'Player accounts',userDirectoryHelp:'Search, adjust demo credits, or pause an account.',searchUser:'Search username…',player:'PLAYER',demoCredits:'DEMO CREDITS',status:'STATUS',joined:'JOINED',actions:'ACTIONS',
    loadingAccounts:'Loading accounts…',operations:'OPERATIONS',atGlance:'At a glance',gameStateLabel:'Game state',activePlayers:'Active players',availableReserve:'Available reserve',pauseExplanation:'Pause safely: the current round and its result finish before new rounds stop.',
    accountability:'ACCOUNTABILITY',auditTrail:'Administrative audit trail',auditHelp:'A record of account, balance, and simulator-control changes.',time:'TIME',administrator:'ADMINISTRATOR',action:'ACTION',target:'TARGET',details:'DETAILS',loadingAudit:'Loading audit trail…',
    reporting:'REPORTING',operationsReport:'Operations report',reportHelp:'Rounds, bets, payouts, player performance, and daily totals.',fromDate:'From',toDate:'To',runReport:'RUN REPORT',exportCsv:'EXPORT CSV',rounds:'ROUNDS',bets:'BETS',staked:'STAKED',paidOut:'PAID OUT',averageCrash:'AVG. CRASH',highestCrash:'HIGHEST CRASH',topPlayers:'Top players',net:'NET',dailyTotals:'Daily totals',day:'DAY',runReportToLoad:'Run a report to load data.',
    creditAdjustment:'DEMO CREDIT ADJUSTMENT',adjustBalance:'Adjust player balance',creditModalHelp:'This changes fictional points only. Enter a positive or negative amount and provide a reason.',amount:'Amount (+ / −)',reason:'Reason',saveAdjustment:'SAVE ADJUSTMENT',playerDetails:'PLAYER DETAILS',loading:'Loading…',
    active:'ACTIVE',suspended:'SUSPENDED',detailsButton:'DETAILS',creditsButton:'CREDITS',suspend:'SUSPEND',activate:'ACTIVATE',noPlayers:'No players found.',noAudit:'No admin actions recorded.',
    loadingUser:'Loading player details…',playerState:'Account status',playerBalance:'Balance',playerBets:'Bets',playerWins:'Successful exits',playerStaked:'Total staked',playerNet:'Net result',creditActivity:'Credit activity',noActivity:'No activity',
    liquid:'available',committed:'committed',integrityMismatch:'MISMATCH — review virtual reserve ledger',
    paused:'PAUSED',betting:'BETTING',flying:'FLYING',crashed:'CRASHED',stopped:'STOPPED',
    newRoundsPaused:'New rounds are paused. Resume to start the next flight.',currentFlightPause:'The current flight and result display will finish before the simulator pauses.',
    refreshed:'Dashboard refreshed',playerStatusUpdated:'Player status updated',creditsAdjusted:'Demo credits adjusted and logged',pauseQueued:'The simulator will pause after this round.',simulatorResumed:'Simulation resumed.',runReportFirst:'Run a report first.',
    noPlayerActivity:'No player activity in this range.',noDailyActivity:'No daily activity in this range.',requestFailed:'Request failed',
    errors:{'Please sign in':'Please sign in.','Admin access required':'Administrator access required.','Player not found':'Player not found.','Adjustment would make balance negative':'This adjustment would make the balance negative.','Invalid request':'Invalid request.','Invalid pause request':'Invalid pause request.','The uncommitted virtual reserve does not have enough demo credits':'The available reserve cannot cover this adjustment.'}
  },
  ar: {
    controlRoom:'لوحة التحكم',backToGame:'العودة إلى اللعبة',signOut:'تسجيل الخروج',systemOps:'إدارة النظام',control:'غرفة',room:'التحكم.',
    adminIntro:'إدارة حسابات اللاعبين والنقاط التجريبية. جميع التعديلات تُسجّل في سجل المراجعة.',virtualOnly:'نقاط افتراضية فقط',
    registeredPlayers:'إجمالي اللاعبين',roundsGenerated:'الجولات المنفذة',sinceLaunch:'منذ تشغيل المحاكاة',creditsCirculation:'النقاط التجريبية المتداولة',fictionalPoints:'نقاط افتراضية فقط',virtualReserve:'الخزنة الافتراضية',programProfit:'صافي نتيجة البرنامج',programProfitHelp:'من الجولات المنتهية فقط · دون تعديلات الإدارة',checkingIntegrity:'جارٍ فحص سلامة السجل…',
    roundControl:'التحكم في الجولات',simulationStatus:'حالة المحاكاة:',finishBeforePause:'ستنتهي الجولة الحالية قبل إيقاف المحاكاة.',stopAfterRound:'إيقاف اللعبة بعد الجولة الحالية',resumeSimulator:'تشغيل اللعبة من جديد',
    playerDirectory:'إدارة اللاعبين',playerAccounts:'حسابات اللاعبين',userDirectoryHelp:'ابحث عن لاعب، أو عدّل رصيده، أو أوقف حسابه.',searchUser:'ابحث باسم اللاعب…',player:'اللاعب',demoCredits:'النقاط التجريبية',status:'الحالة',joined:'تاريخ الانضمام',actions:'الإجراءات',
    loadingAccounts:'جارٍ تحميل الحسابات…',operations:'التشغيل',atGlance:'ملخص سريع',gameStateLabel:'حالة اللعبة',activePlayers:'اللاعبون النشطون',availableReserve:'الخزنة المتاحة',pauseExplanation:'يتم الإيقاف بأمان بعد انتهاء الجولة الحالية وعرض نتيجتها.',
    accountability:'المراجعة والمتابعة',auditTrail:'سجل عمليات الإدارة',auditHelp:'سجل لتغييرات الحسابات والأرصدة وإعدادات المحاكاة.',time:'الوقت',administrator:'المسؤول',action:'العملية',target:'الحساب المستهدف',details:'التفاصيل',loadingAudit:'جارٍ تحميل سجل الإدارة…',
    reporting:'التقارير',operationsReport:'تقرير التشغيل',reportHelp:'الجولات والرهانات والمدفوعات وأداء اللاعبين والإجماليات اليومية.',fromDate:'من',toDate:'إلى',runReport:'إنشاء التقرير',exportCsv:'تصدير CSV',rounds:'الجولات',bets:'الرهانات',staked:'إجمالي الرهانات',paidOut:'إجمالي المدفوع',averageCrash:'متوسط المضاعف',highestCrash:'أعلى مضاعف',topPlayers:'أفضل اللاعبين',net:'الصافي',dailyTotals:'الإجماليات اليومية',day:'اليوم',runReportToLoad:'أنشئ التقرير لعرض البيانات.',
    creditAdjustment:'تعديل النقاط التجريبية',adjustBalance:'تعديل الرصيد التجريبي',creditModalHelp:'هذا التعديل يخص نقاطًا افتراضية فقط. أدخل قيمة موجبة أو سالبة واكتب سبب التعديل.',amount:'القيمة (+ / −)',reason:'سبب التعديل',saveAdjustment:'حفظ التعديل',playerDetails:'بيانات اللاعب',loading:'جارٍ التحميل…',
    active:'شغّال',suspended:'موقوف',detailsButton:'عرض البيانات',creditsButton:'تعديل الرصيد',suspend:'إيقاف الحساب',activate:'تشغيل الحساب',noPlayers:'لا يوجد لاعب بهذا الاسم.',noAudit:'لم تتم أي عملية بعد.',
    loadingUser:'جارٍ تحميل بيانات اللاعب…',playerState:'حالة الحساب',playerBalance:'الرصيد',playerBets:'عدد الرهانات',playerWins:'مرات الربح',playerStaked:'مجموع رهاناته',playerNet:'صافي ربحه أو خسارته',creditActivity:'آخر حركات الرصيد',noActivity:'لا توجد حركات بعد',
    liquid:'متاح',committed:'محجوز للاعبين',integrityMismatch:'تنبيه: الأرقام غير متطابقة، راجع سجل الخزنة',
    paused:'متوقفة',betting:'تستقبل الرهانات',flying:'الطيارة تطير الآن',crashed:'الجولة انتهت',stopped:'متوقفة',
    newRoundsPaused:'اللعبة متوقفة الآن. اضغط الزر لتشغيلها من جديد.',currentFlightPause:'اللعبة تعمل الآن. إذا أوقفتها فستنتهي الجولة الحالية أولًا ثم تتوقف.',
    refreshed:'تم تحديث الأرقام',playerStatusUpdated:'تم تغيير حالة الحساب',creditsAdjusted:'تم تعديل الرصيد وتسجيل العملية',pauseQueued:'ستتوقف اللعبة بعد انتهاء الجولة الحالية.',simulatorResumed:'تم تشغيل اللعبة.',runReportFirst:'اضغط «إنشاء التقرير» أولًا.',
    noPlayerActivity:'لا يوجد نشاط في هذه الفترة.',noDailyActivity:'لا توجد بيانات في هذه الفترة.',requestFailed:'حدث خطأ، حاول مرة أخرى',
    errors:{'Please sign in':'سجّل الدخول أولًا.','Admin access required':'هذه الصفحة للمسؤول فقط.','Player not found':'لم يتم العثور على اللاعب.','Adjustment would make balance negative':'لا يمكن الخصم: المبلغ أكبر من رصيد اللاعب.','Invalid request':'الطلب غير صالح.','Invalid pause request':'طلب الإيقاف غير صالح.','The uncommitted virtual reserve does not have enough demo credits':'الخزنة المتاحة لا تكفي لتنفيذ هذا التعديل.'}
  }
};
const t = key => TEXT[lang][key] ?? key;
const translateError = message => TEXT[lang].errors[message] || message || t('requestFailed');
const statusText = status => ({BETTING:t('betting'),FLYING:t('flying'),CRASHED:t('crashed'),STOPPED:t('stopped'),PAUSED:t('paused')})[status] || status || '—';

function setLanguage(next, refreshData = true) {
  lang = next;
  store.set('crashlab.lang', lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.dataset.lang = lang;
  document.querySelectorAll('[data-i]').forEach(element => { element.textContent = t(element.dataset.i); });
  $('#userSearch').placeholder = t('searchUser');
  $('#reportFrom').setAttribute('aria-label', t('fromDate'));
  $('#reportTo').setAttribute('aria-label', t('toDate'));
  $('#refreshAdmin').title = lang === 'ar' ? 'تحديث' : 'Refresh';
  $('#refreshAdmin').setAttribute('aria-label', $('#refreshAdmin').title);
  $('#creditAmount').setAttribute('aria-label', t('amount'));
  $('#creditReason').setAttribute('aria-label', t('reason'));
  renderLiveAdminData();
  if (currentCreditName && !$('#creditModal').classList.contains('hidden')) {
    $('#creditTitle').textContent = `${t('adjustBalance')} — ${currentCreditName}`;
  }
  if (currentPlayer && !$('#userModal').classList.contains('hidden')) {
    openPlayerDetails(currentPlayer.id, currentPlayer.name).catch(() => {});
  }
  if (refreshData) Promise.all([loadOverview(), loadUsers(), loadAudit(), loadSystemHealth()]).catch(() => {});
}

async function api(url, options = {}) {
  const response = await fetch(url, {credentials:'same-origin', headers:{'Content-Type':'application/json'}, ...options});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(translateError(data.error || `Request failed (${response.status})`));
  return data;
}
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2600);
}
function fail(error) {
  $('#adminError').textContent = error.message;
  $('#adminError').classList.remove('hidden');
}
function clearFail() { $('#adminError').classList.add('hidden'); }

async function loadOverview() {
  const data = await api('/api/admin/overview');
  $('#usersTotal').textContent = fmt(data.users.total);
  $('#usersActive').textContent = `منهم ${fmt(data.users.active || 0)} حساب شغّال`;
  $('#roundsTotal').textContent = fmt(data.rounds.total);
  $('#creditsTotal').textContent = money(data.credits.total);
  $('#reserveTotal').textContent = money(data.reserve);
  const programProfit = Number(data.programProfit || 0);
  $('#programProfit').textContent = `${programProfit > 0 ? '+' : ''}${money(programProfit)} CR`;
  $('#programProfit').classList.toggle('profit-positive', programProfit > 0);
  $('#programProfit').classList.toggle('profit-negative', programProfit < 0);
  $('#integrityState').textContent = data.integrityOk
    ? `${money(data.availableReserve)} ${t('liquid')} · ${money(data.reservedLiability)} ${t('committed')}`
    : t('integrityMismatch');
  $('#integrityState').classList.toggle('integrity-error', !data.integrityOk);
  $('#opsState').textContent = statusText(data.game.state);
  $('#opsPlayers').textContent = fmt(data.users.active || 0);
  $('#opsReserve').textContent = money(data.availableReserve);
  pausedByAdmin = !!data.game.pausedByAdmin;
  $('#gameState').textContent = statusText(data.game.state);
  $('#gameControlButton').textContent = pausedByAdmin ? t('resumeSimulator') : t('stopAfterRound');
  $('#gameControlNote').textContent = pausedByAdmin ? t('newRoundsPaused') : t('currentFlightPause');
  $('#gameControlButton').classList.toggle('control-resume', pausedByAdmin);
}

async function loadSystemHealth() {
  const data = await api('/api/admin/system-health');
  const ok = value => value === 'ok' ? 'سليم' : value === 'degraded' ? 'متأثر' : 'خطأ';
  const status = (id, value) => { const el = $(id); el.textContent = value; el.classList.toggle('health-ok', value === 'سليم'); el.classList.toggle('health-bad', value !== 'سليم'); };
  status('#healthDb', ok(data.database.status));
  $('#healthDbLatency').textContent = `زمن الاستجابة: ${data.database.latencyMs == null ? '—' : data.database.latencyMs + ' ms'}`;
  status('#healthCoordinator', ok(data.coordinator.status));
  $('#healthSessions').textContent = fmt(data.activity.activeSessions);
  $('#healthBets').textContent = fmt(data.activity.activeBets);
  $('#healthRequests').textContent = fmt(data.activity.requestsLast10Min);
  $('#healthGame').textContent = statusText(data.game.state);
  $('#healthUpdated').textContent = `آخر تحديث: ${new Date(data.generatedAt).toLocaleTimeString('ar-EG')}`;
  $('#healthSummary').textContent = data.database.status === 'ok' && data.coordinator.status === 'ok'
    ? 'كل الخدمات الأساسية تستجيب بشكل طبيعي.' : 'يوجد مكوّن يحتاج إلى مراجعة. راجع حالة قاعدة البيانات ومنسّق الجولات.';
}

async function loadUsers() {
  const query = encodeURIComponent($('#userSearch').value.trim());
  const data = await api('/api/admin/users?q=' + query);
  $('#userRows').innerHTML = data.users.map(user => `
    <tr>
      <td><strong>${esc(user.username)}</strong> <span class="muted">#${user.id}</span></td>
      <td><b class="credit-value">${money(user.credits)} CR</b></td>
      <td><span class="status-pill ${user.is_active ? '':'off'}">${user.is_active ? t('active') : t('suspended')}</span></td>
      <td><span class="date-cell" dir="ltr">${esc(user.created_at)}</span></td>
      <td class="action-cell">
        <button type="button" data-view="${user.id}" data-name="${esc(user.username)}">${t('detailsButton')}</button>
        <button type="button" data-credit="${user.id}" data-name="${esc(user.username)}" data-bal="${user.credits}">${t('creditsButton')}</button>
        <button type="button" class="${user.is_active ? 'danger-action':''}" data-status="${user.id}" data-active="${user.is_active ? 0:1}">${user.is_active ? t('suspend') : t('activate')}</button>
      </td>
    </tr>`).join('') || `<tr><td colspan="5" class="empty-cell">${t('noPlayers')}</td></tr>`;
}

function auditLabel(action) {
  const labels = lang === 'ar' ? {CREDIT_ADJUSTMENT:'تعديل رصيد تجريبي',REAL_WALLET_ADJUST:'محفظة قديمة (غير مفعّلة)',PLAYER_ACTIVATED:'تشغيل حساب لاعب',PLAYER_SUSPENDED:'إيقاف حساب لاعب'}
    : {CREDIT_ADJUSTMENT:'Credit adjustment',PLAYER_ACTIVATED:'Player activated',PLAYER_SUSPENDED:'Player suspended'};
  return labels[action] || action;
}
async function loadAudit() {
  const data = await api('/api/admin/audit'); window.auditData = data.entries;
  $('#auditRows').innerHTML = data.entries.map(entry => `
    <tr><td><span class="date-cell" dir="ltr">${esc(entry.created_at)}</span></td><td>${esc(entry.admin)}</td>
    <td>${esc(auditLabel(entry.action))}</td><td>${esc(entry.target || '—')}</td><td>${esc(entry.details || '—')}</td></tr>`).join('')
    || `<tr><td colspan="5" class="empty-cell">${t('noAudit')}</td></tr>`;
}

async function openPlayerDetails(id, name) {
  currentPlayer = {id, name};
  $('#userTitle').textContent = name;
  $('#userDetails').textContent = t('loadingUser');
  $('#userModal').classList.remove('hidden');
  try {
    const data = await api(`/api/admin/users/${id}`);
    const user = data.user;
    const reasonAr = r => ({ADMIN_ADJUST:'تعديل من الإدارة',BET:'رهان',PAYOUT:'ربح',WIN:'ربح',REFUND:'استرجاع',SIGNUP:'رصيد ترحيب',WELCOME:'رصيد ترحيب'})[String(r).toUpperCase()] || String(r).replaceAll('_',' ');
    const ledger = data.ledger.map(item => `<tr><td>${esc(reasonAr(item.reason))}</td><td dir="ltr" class="ledger-amount">${item.amount >= 0 ? '+' : ''}${money(item.amount)} CR</td><td dir="ltr">${esc(item.created_at)}</td></tr>`).join('');
    $('#userDetails').innerHTML = `
      <div class="player-detail-summary">
        <div><span>${t('playerState')}</span><b class="status-pill ${user.is_active ? '':'off'}">${user.is_active ? t('active') : t('suspended')}</b></div>
        <div><span>${t('playerBalance')}</span><b dir="ltr">${money(user.credits)} CR</b></div>
      </div>
      <div class="player-detail-stats">
        <div><span>${t('playerBets')}</span><b>${fmt(data.stats.bets)}</b></div>
        <div><span>${t('playerWins')}</span><b>${fmt(data.stats.wins)}</b></div>
        <div><span>${t('playerStaked')}</span><b dir="ltr">${money(data.stats.staked)} CR</b></div>
        <div><span>${t('playerNet')}</span><b dir="ltr" class="${data.stats.net >= 0 ? 'net-positive':''}">${data.stats.net >= 0 ? '+':''}${money(data.stats.net)} CR</b></div>
      </div>
      <h3 class="detail-section-title">${t('creditActivity')}</h3>
      <div class="admin-table-wrap"><table class="admin-table"><tbody>${ledger || `<tr><td colspan="3" class="empty-cell">${t('noActivity')}</td></tr>`}</tbody></table></div>`;
  } catch (error) { $('#userDetails').textContent = error.message; }
}

$('#userRows').addEventListener('click', async event => {
  const view = event.target.closest('[data-view]');
  const credit = event.target.closest('[data-credit]');
  const status = event.target.closest('[data-status]');
  if (view) { await openPlayerDetails(view.dataset.view, view.dataset.name); return; }
  if (credit) {
    currentCreditName = credit.dataset.name;
    $('#creditTitle').textContent = `${t('adjustBalance')} — ${credit.dataset.name}`;
    $('#creditForm').reset();
    $('#targetId').value = credit.dataset.credit;
    $('#creditMessage').textContent = '';
    window.currentBal = Number(credit.dataset.bal) || 0;
    $('#creditModal').classList.remove('hidden');
    return;
  }
  if (status) {
    status.disabled = true;
    try {
      await api(`/api/admin/users/${status.dataset.status}/status`, {method:'POST', body:JSON.stringify({active:status.dataset.active === '1'})});
      await Promise.all([loadUsers(), loadOverview()]);
      toast(t('playerStatusUpdated'));
    } catch (error) { toast(error.message); }
    finally { status.disabled = false; }
  }
});

$('#creditAmount').addEventListener('input', () => { creditRequestId = null; });
$('#creditReason').addEventListener('input', () => { creditRequestId = null; });
$('#creditForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (Math.abs(Number($('#creditAmount').value)) >= 1000000 && !confirm('المبلغ كبير جدًا (' + $('#creditAmount').value + '). هل أنت متأكد؟')) return;
  const submit = $('#creditForm button[type="submit"]');
  submit.disabled = true;
  $('#creditMessage').textContent = '';
  try {
    creditRequestId ||= (crypto.randomUUID ? crypto.randomUUID() :
      Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2,'0')).join(''));
    await api(`/api/admin/users/${$('#targetId').value}/credits`, {method:'POST', body:JSON.stringify({
      amount:Number($('#creditAmount').value),reason:$('#creditReason').value,requestId:creditRequestId
    })});
    creditRequestId = null;
    $('#creditModal').classList.add('hidden');
    await Promise.all([loadUsers(), loadOverview(), loadAudit()]);
    toast(t('creditsAdjusted'));
  } catch (error) { $('#creditMessage').textContent = error.message; }
  finally { submit.disabled = false; }
});

function renderReport(report) {
  if (!report) return;
  const summary = report.summary;
  $('#reportRounds').textContent = fmt(summary.rounds);
  $('#reportBets').textContent = fmt(summary.bets);
  $('#reportStaked').textContent = money(summary.staked);
  $('#reportPaid').textContent = money(summary.paid);
  $('#reportAverage').textContent = Number(summary.averageCrash || 0).toFixed(2) + '×';
  $('#reportHighest').textContent = Number(summary.highestCrash || 0).toFixed(2) + '×';
  $('#reportPlayers').innerHTML = report.players.map(player => `
    <tr><td>${esc(player.username)}</td><td>${fmt(player.bets)}</td><td dir="ltr">${money(player.staked)} CR</td>
    <td dir="ltr" class="${player.net >= 0 ? 'net-positive':''}">${player.net >= 0 ? '+':''}${money(player.net)} CR</td></tr>`).join('')
    || `<tr><td colspan="4" class="empty-cell">${t('noPlayerActivity')}</td></tr>`;
  $('#reportDaily').innerHTML = report.daily.map(day => `
    <tr><td dir="ltr">${esc(day.day)}</td><td>${fmt(day.rounds)}</td><td>${fmt(day.bets)}</td><td dir="ltr">${money(day.staked)} CR</td></tr>`).join('')
    || `<tr><td colspan="4" class="empty-cell">${t('noDailyActivity')}</td></tr>`;
}
function renderLiveAdminData() {
  if (latestReport) renderReport(latestReport);
}
async function loadReport() {
  const query = new URLSearchParams();
  if ($('#reportFrom').value) query.set('from', $('#reportFrom').value);
  if ($('#reportTo').value) query.set('to', $('#reportTo').value);
  if ($('#reportFrom').value && $('#reportTo').value && $('#reportFrom').value > $('#reportTo').value) {
    throw Error(lang === 'ar' ? 'تاريخ البداية يجب أن يسبق تاريخ النهاية أو يساويه.' : 'The start date must be before or equal to the end date.');
  }
  latestReport = await api('/api/admin/report?' + query);
  renderReport(latestReport);
}

$('#loadReport').addEventListener('click', async () => {
  const button = $('#loadReport');
  button.disabled = true;
  clearFail();
  try { await loadReport(); toast(lang === 'ar' ? 'تم إنشاء التقرير' : 'Report generated'); }
  catch (error) { fail(error); }
  finally { button.disabled = false; }
});
$('#exportReport').addEventListener('click', () => {
  if (!latestReport) { toast(t('runReportFirst')); return; }
  const csvLabels = lang === 'ar'
    ? {section:'القسم',metric:'المؤشر',value:'القيمة',summary:'الملخص',rounds:'الجولات',bets:'الرهانات',staked:'إجمالي الرهانات',paid:'إجمالي المدفوع',average:'متوسط المضاعف',highest:'أعلى مضاعف',top:'أفضل اللاعبين',player:'اللاعب',net:'الصافي',daily:'الإجماليات اليومية',day:'اليوم'}
    : {section:'SECTION',metric:'METRIC',value:'VALUE',summary:'SUMMARY',rounds:'ROUNDS',bets:'BETS',staked:'STAKED',paid:'PAID OUT',average:'AVERAGE CRASH',highest:'HIGHEST CRASH',top:'TOP PLAYERS',player:'PLAYER',net:'NET',daily:'DAILY TOTALS',day:'DAY'};
  const rows = [
    [csvLabels.section,csvLabels.metric,csvLabels.value],
    [csvLabels.summary,csvLabels.rounds,latestReport.summary.rounds],[csvLabels.summary,csvLabels.bets,latestReport.summary.bets],
    [csvLabels.summary,csvLabels.staked,latestReport.summary.staked],[csvLabels.summary,csvLabels.paid,latestReport.summary.paid],
    [csvLabels.summary,csvLabels.average,latestReport.summary.averageCrash],[csvLabels.summary,csvLabels.highest,latestReport.summary.highestCrash],
    [],[csvLabels.top,csvLabels.player,csvLabels.bets,csvLabels.staked,csvLabels.net],
    ...latestReport.players.map(player => [csvLabels.top,player.username,player.bets,player.staked,player.net]),
    [],[csvLabels.daily,csvLabels.day,csvLabels.rounds,csvLabels.bets,csvLabels.staked],
    ...latestReport.daily.map(day => [csvLabels.daily,day.day,day.rounds,day.bets,day.staked])
  ];
  const csv = '\uFEFF' + rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"','""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = 'crash-lab-operations-report.csv'; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('#userSearch').addEventListener('input', () => { clearTimeout(window.searchTimer); window.searchTimer = setTimeout(() => loadUsers().catch(fail), 260); });
$('#refreshAdmin').addEventListener('click', async () => {
  const button = $('#refreshAdmin'); button.disabled = true; clearFail();
  try { await Promise.all([loadOverview(), loadUsers(), loadAudit(), loadSystemHealth()]); toast(t('refreshed')); }
  catch (error) { fail(error); }
  finally { button.disabled = false; }
});
document.querySelectorAll('[data-close]').forEach(element => element.addEventListener('click', () => $('#creditModal').classList.add('hidden')));
document.querySelectorAll('[data-close-user]').forEach(element => element.addEventListener('click', () => $('#userModal').classList.add('hidden')));
$('#adminLogout').addEventListener('click', async () => {
  const button = $('#adminLogout'); button.disabled = true;
  try { await api('/api/auth/logout', {method:'POST', body:'{}'}); location.href = '/'; }
  catch (error) { toast(error.message); button.disabled = false; }
});
$('#refreshHealth')?.addEventListener('click', () => loadSystemHealth().catch(fail));
$('#gameControlButton').addEventListener('click', async () => {
  const button = $('#gameControlButton'); button.disabled = true;
  try {
    const next = !pausedByAdmin;
    await api('/api/admin/game/pause', {method:'POST', body:JSON.stringify({paused:next})});
    await loadOverview();
    toast(next ? t('pauseQueued') : t('simulatorResumed'));
  } catch (error) { toast(error.message); }
  finally { button.disabled = false; }
});

(async function initAdmin() {
  setLanguage(lang, false);
  try {
    const me = await api('/api/auth/me');
    if (!me.user || me.user.role !== 'admin') { location.href = '/'; return; }
    await Promise.all([loadOverview(), loadUsers(), loadAudit(), loadReport(), loadSystemHealth()]);
  } catch (error) { fail(error); }
})();

document.addEventListener('click', e => {
  if (e.target.id === 'zeroBalance') { $('#creditAmount').value = -(window.currentBal || 0); if (!$('#creditReason').value) $('#creditReason').value = 'تصفير الرصيد'; }
  if (e.target.id === 'auditCsv') {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['الوقت','من قام بها','نوع العملية','اللاعب','التفاصيل'], ...(window.auditData || []).map(x => [x.created_at, x.admin, auditLabel(x.action), x.target, x.details])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], {type:'text/csv'}));
    a.download = 'سجل-العمليات.csv'; a.click();
  }
});
