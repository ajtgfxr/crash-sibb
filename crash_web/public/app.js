const $ = s => document.querySelector(s);
const GROWTH = 0.14, MAX_MULT = 25, BETTING_MS = 6300;
const state = { user:null, round:null, offset:0, lastRound:null, lastLossRound:null, toastTimer:null, lang:localStorage.getItem('crashlab.lang')||'en', busy:false, betsKey:'', size:{w:600,h:300}, shown:{} };
const audio = window.crashAudio;

/* ---------- text (English / Arabic) ---------- */
const I18N = {
  en:{
    balance:'Balance:', sound:'Sound', muted:'Muted', motion:'Reduced Motion', admin:'Admin', signIn:'Sign in', logout:'Logout', createAccount:'Create account',
    guest:'Guest', previous:'Previous', min:'Min', max:'Max', autoLabel:'Auto cash-out at', autoPh:'off (e.g. 2.50)', cashOut:'Cash Out',
    liveBets:'Live Bets', totalBets:'Total Bets', returned:'Returned', player:'Player', stake:'Stake', result:'Result',
    footer:'Educational simulation — demo credits only. No real money, deposits or withdrawals.',
    username:'Username', password:'Password', pwHint:'At least 10 characters.', account:'Account',
    stBetting:'PLACE YOUR BET', stFlying:'FLYING', stCrashed:'CRASHED', stPaused:'PAUSED', stConnecting:'CONNECTING',
    closesIn:'Betting closes in {s}s', crashedAt:'Crashed at {m}x', pausedNote:'Paused by an administrator', connecting:'Connecting…', waitingNext:'Next round starting…',
    bet:'Place Bet', betPlaced:'Bet placed', betClosed:'Betting closed', signInToPlay:'Sign in to play',
    noteGuest:'Sign in to join the next round. Demo credits have no monetary value.',
    noteOpen:'Choose your stake before betting closes.', noteFlying:'Cash out before the plane flies away!', notePlaced:'Bet placed. Good luck!', noteWait:'Wait for the next round to bet.',
    noteWon:'Cashed out at {m}x — {p} returned.', noteLost:'The plane flew away before you cashed out.', notePaused:'The game is paused by an administrator.',
    noBets:'No bets yet', playing:'Playing', lost:'Lost',
    w1:'GOOD', w2:'NICE!', w3:'GREAT!', w4:'WOW!',
    welcome:'Welcome!', signedOut:'Signed out.', toastBet:'Bet placed. Good luck!', toastCash:'Cashed out at {m}x · {p} returned.',
    welcomeBack:'Welcome back!', signInTitle:'Sign in', createTitle:'Create account', create:'Create account',
    memberSince:'Member since', rounds:'Rounds', wins:'Cash-outs', activity:'Credit activity', noActivity:'No activity yet', loading:'Loading…',
    langBtn:'العربية'
  },
  ar:{
    balance:'الرصيد:', sound:'الصوت', muted:'صامت', motion:'تقليل الحركة', admin:'الإدارة', signIn:'تسجيل الدخول', logout:'خروج', createAccount:'إنشاء حساب',
    guest:'زائر', previous:'السابق', min:'الأدنى', max:'الأقصى', autoLabel:'سحب تلقائي عند', autoPh:'متوقف (مثال 2.50)', cashOut:'اسحب',
    liveBets:'الرهانات المباشرة', totalBets:'إجمالي الرهانات', returned:'المسترد', player:'اللاعب', stake:'الرهان', result:'النتيجة',
    footer:'محاكاة تعليمية — رصيد تجريبي فقط. لا أموال حقيقية ولا إيداع ولا سحب.',
    username:'اسم المستخدم', password:'كلمة المرور', pwHint:'10 أحرف على الأقل.', account:'الحساب',
    stBetting:'ضع رهانك', stFlying:'تحلّق', stCrashed:'تحطّمت', stPaused:'متوقفة', stConnecting:'جارِ الاتصال',
    closesIn:'يُغلق الرهان خلال {s} ث', crashedAt:'تحطّمت عند {m}x', pausedNote:'أوقفها المسؤول مؤقتًا', connecting:'جارِ الاتصال…', waitingNext:'الجولة التالية تبدأ…',
    bet:'ضع الرهان', betPlaced:'تم الرهان', betClosed:'أُغلق الرهان', signInToPlay:'سجّل الدخول للعب',
    noteGuest:'سجّل الدخول للانضمام للجولة القادمة. الرصيد تجريبي وليس له قيمة مالية.',
    noteOpen:'اختر مبلغ الرهان قبل إغلاق الرهان.', noteFlying:'اسحب قبل أن تطير الطائرة بعيدًا!', notePlaced:'تم الرهان. بالتوفيق!', noteWait:'انتظر الجولة القادمة للرهان.',
    noteWon:'سحبت عند {m}x — استرددت {p}.', noteLost:'طارت الطائرة قبل أن تسحب.', notePaused:'اللعبة متوقفة من المسؤول.',
    noBets:'لا توجد رهانات بعد', playing:'يلعب', lost:'خسر',
    w1:'جيد', w2:'رائع!', w3:'ممتاز!', w4:'خرافي!',
    welcome:'أهلًا بك!', signedOut:'تم تسجيل الخروج.', toastBet:'تم الرهان. بالتوفيق!', toastCash:'سحبت عند {m}x · استرددت {p}.',
    welcomeBack:'أهلًا بعودتك!', signInTitle:'تسجيل الدخول', createTitle:'إنشاء حساب', create:'إنشاء حساب',
    memberSince:'عضو منذ', rounds:'الجولات', wins:'مرات السحب', activity:'حركة الرصيد', noActivity:'لا توجد حركة بعد', loading:'جارِ التحميل…',
    langBtn:'English'
  }
};
const t = (k, v={}) => (I18N[state.lang][k] ?? I18N.en[k] ?? k).replace(/\{(\w+)\}/g,(_,n)=>v[n]);

const fmt = n => Number(n || 0).toLocaleString('en-US');
const fmtCredits = n => Number(n || 0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
const escapeHtml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function setText(el, value){ if(state.shown[el.id]!==value){ state.shown[el.id]=value; el.textContent=value; } }

async function api(url, options={}) {
  const response = await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});
  const data = await response.json().catch(()=>({error:'Unexpected server response'}));
  if(!response.ok) throw new Error(data.error||`Request failed (${response.status})`);
  return data;
}
function toast(message,error=false){const el=$('#toast');el.textContent=message;el.classList.toggle('error',error);el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),2800);}
const openModal = id => $('#'+id).classList.remove('hidden');
const closeModal = id => $('#'+id).classList.add('hidden');

/* ---------- language ---------- */
function applyLang(){
  const rtl = state.lang==='ar';
  document.documentElement.lang = state.lang; document.documentElement.dir = rtl?'rtl':'ltr';
  document.querySelectorAll('[data-i]').forEach(el=>{ el.textContent=t(el.dataset.i); });
  $('#langToggle').textContent=t('langBtn');
  $('#autoCashout').placeholder=t('autoPh');
  setAuthMode(document.querySelector('[data-auth-tab].selected')?.dataset.authTab||'login');
  updateAudioButtons(); updateAuthUI(); state.shown={};
  if(state.round) renderRound(state.round);
  loadHistory();
}

/* ---------- account / auth ---------- */
function updateAuthUI(){
  const signed=!!state.user;
  $('#authOpen').classList.toggle('hidden',signed);$('#logoutBtn').classList.toggle('hidden',!signed);
  $('#userName').textContent=signed?state.user.username:t('guest');
  $('#adminLink').classList.toggle('hidden',!signed||state.user.role!=='admin');
  $('#balance').textContent=signed?fmtCredits(state.user.credits):'—';
  updateControls();
}
function setAuthMode(mode){
  document.querySelectorAll('[data-auth-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.authTab===mode));
  const login=mode==='login';
  $('#authTitle').textContent=login?t('signInTitle'):t('createTitle');
  $('#authSubmit').textContent=login?t('signIn'):t('create');
  $('#password').autocomplete=login?'current-password':'new-password';
  $('#password').minLength=login?1:10;
  $('#pwHint').classList.toggle('hidden',login);
  $('#authMessage').textContent='';
}
async function refreshMe(){const data=await api('/api/auth/me');state.user=data.user;updateAuthUI();if(state.user)await refreshAccount();}
async function refreshAccount(){
  if(!state.user)return;
  try{const data=await api('/api/account/summary');state.user.credits=data.user.credits;$('#balance').textContent=fmtCredits(data.user.credits);}catch(_){}
}
async function showAccount(){
  if(!state.user){setAuthMode('login');openModal('authModal');return;}
  openModal('accountModal');$('#accountDetails').textContent=t('loading');
  try{
    const data=await api('/api/account/summary');
    const rows=data.ledger.map(x=>`<tr><td>${escapeHtml(x.reason.replaceAll('_',' '))}</td><td dir="ltr">${x.amount>0?'+':''}${fmtCredits(x.amount)}</td></tr>`).join('');
    $('#accountDetails').innerHTML=`<p><b>${escapeHtml(data.user.username)}</b> · ${t('memberSince')} ${escapeHtml(data.user.created_at)}</p><p>${t('rounds')}: ${fmt(data.stats.rounds||0)} &nbsp; ${t('wins')}: ${fmt(data.stats.wins||0)}</p><h3>${t('activity')}</h3><table>${rows||`<tr><td>${t('noActivity')}</td></tr>`}</table>`;
  }catch(e){$('#accountDetails').textContent=e.message;}
}
async function submitAuth(e){
  e.preventDefault();const username=$('#username').value.trim(),password=$('#password').value;
  const mode=document.querySelector('[data-auth-tab].selected').dataset.authTab;
  $('#authSubmit').disabled=true;$('#authMessage').textContent='';
  try{
    const data=await api(mode==='login'?'/api/auth/login':'/api/auth/register',{method:'POST',body:JSON.stringify({username,password})});
    state.user=data.user;closeModal('authModal');$('#password').value='';updateAuthUI();await refreshAccount();audio?.action('click');toast(mode==='login'?t('welcomeBack'):t('welcome'));
  }catch(err){$('#authMessage').textContent=err.message;}
  finally{$('#authSubmit').disabled=false;}
}

/* ---------- flight geometry ---------- */
// Height follows the multiplier on a log scale, so the 2x/3x/5x/10x/25x lines match the plane exactly.
const progressOf = m => Math.min(1,Math.log(Math.max(1,m))/Math.log(MAX_MULT));
const planeX = p => 8+64*Math.sqrt(p);
const planeY = p => 10+72*p;
function buildGuides(){
  $('#guides').innerHTML=[2,3,5,10,25].map(m=>`<div class="guide" style="bottom:${planeY(progressOf(m))}%"><span>${m}x</span></div>`).join('');
}
function localMultiplier(r,now){
  const elapsed=Math.max(0,(now-r.bettingEndsAt)/1000);
  const m=Math.floor(Math.min(MAX_MULT,Math.exp(GROWTH*elapsed))*1000)/1000;
  // never run more than a moment ahead of the last number the server confirmed
  return Math.max(Number(r.multiplier)||1,Math.min(m,Math.min(MAX_MULT,(Number(r.multiplier)||1)*Math.exp(GROWTH*0.4))));
}
function wordFor(m){return m>=10?t('w4'):m>=5?t('w3'):m>=2?t('w2'):m>=1.5?t('w1'):'';}
const RING_LEN=2*Math.PI*28;

function frame(){
  const r=state.round;
  if(r){
    const now=Date.now()+state.offset;
    let m=1;
    if(r.state==='FLYING')m=localMultiplier(r,now);
    else if(r.state==='CRASHED'||r.state==='STOPPED')m=Number(r.crashPoint||1);
    const p=progressOf(m);
    setText($('#multiplier'),`${m.toFixed(2)}x`);
    // trail + plane
    const pts=[];const N=36;
    if(p>0.001)for(let i=0;i<=N;i++){const q=p*i/N;pts.push(`${planeX(q).toFixed(2)},${(100-planeY(q)).toFixed(2)}`);}
    const line=pts.join(' ');
    if(state.shown.trail!==line){state.shown.trail=line;$('#trailLine').setAttribute('points',line);$('#trailArea').setAttribute('points',pts.length?`${planeX(0).toFixed(2)},100 ${line} ${planeX(p).toFixed(2)},100`:'');}
    const plane=$('#plane');plane.style.left=`${planeX(p)}%`;plane.style.bottom=`${planeY(p)}%`;
    const q=Math.max(p,0.03),dx=32/Math.sqrt(q)*state.size.w/100,dy=72*state.size.h/100;
    $('#planeRot').style.transform=`translate(-50%,-50%) rotate(${r.state==='BETTING'?-6:-Math.atan2(dy,dx)*180/Math.PI}deg)`;
    // countdown ring / note
    if(r.state==='BETTING'){
      const left=Math.max(0,(r.bettingEndsAt-now)/1000);
      setText($('#ringNum'),left.toFixed(1));
      $('#ringFg').style.strokeDashoffset=String(RING_LEN*(1-Math.min(1,left/(BETTING_MS/1000))));
      setText($('#stageNote'),t('closesIn',{s:left.toFixed(1)}));
    }
    if(r.state==='FLYING'){
      setText($('#word'),wordFor(m));
      const mine=(r.bets||[]).find(b=>b.isMe&&b.status==='ACTIVE');
      if(mine)setText($('#cashoutValue'),`${m.toFixed(2)}x · ${fmtCredits(mine.stake*m)}`);
    }
  }
  requestAnimationFrame(frame);
}

/* ---------- round rendering (runs on every server update) ---------- */
function renderRound(r){
  const previous=state.round;
  state.round=r;
  if(!previous||previous.state!==r.state)audio?.phase(r.state);
  if(r.state==='FLYING')audio?.multiplier(Number(r.multiplier));
  if(r.state==='BETTING')audio?.countdown(Math.max(0,(r.bettingEndsAt-(Date.now()+state.offset))/1000));

  const stage=$('#stage');
  stage.classList.toggle('betting',r.state==='BETTING');
  stage.classList.toggle('flying',r.state==='FLYING');
  stage.classList.toggle('crashed',r.state==='CRASHED'||r.state==='STOPPED');
  stage.classList.toggle('paused',r.state==='STOPPED');
  setText($('#status'),r.state==='BETTING'?t('stBetting'):r.state==='FLYING'?t('stFlying'):r.state==='STOPPED'?t('stPaused'):r.state==='CRASHED'?t('stCrashed'):t('stConnecting'));
  if(r.state==='CRASHED')setText($('#stageNote'),t('waitingNext'));
  else if(r.state==='STOPPED')setText($('#stageNote'),t('pausedNote'));
  else if(r.state==='FLYING')setText($('#stageNote'),'');
  if(r.state!=='FLYING')setText($('#word'),'');

  const mine=(r.bets||[]).find(b=>b.isMe);
  if(mine&&mine.status==='LOST'&&r.state==='CRASHED'&&state.lastLossRound!==r.id){state.lastLossRound=r.id;setTimeout(()=>audio?.action('lose'),750);}

  // live bets (only touch the DOM when something changed)
  const bets=r.bets||[];
  const key=JSON.stringify(bets)+state.lang;
  if(key!==state.betsKey){
    state.betsKey=key;
    $('#manifest').innerHTML=bets.length?bets.map(b=>{
      const res=b.status==='CASHED_OUT'?`<span class="st-win">${Number(b.cashoutMultiplier).toFixed(2)}x</span>`:b.status==='LOST'?`<span class="st-lost">${t('lost')}</span>`:`<span class="st-play">${t('playing')}</span>`;
      return `<div class="bet-row${b.isMe?' me':''}"><span class="who">${escapeHtml(b.displayId||'—')}</span><span class="amt" dir="ltr">${fmtCredits(b.stake)}</span>${res}</div>`;
    }).join(''):`<div class="empty">${t('noBets')}</div>`;
  }
  setText($('#liveCount'),`(${bets.length})`);
  setText($('#totalStaked'),fmtCredits(r.totalBets));
  setText($('#totalReturned'),fmtCredits(r.totalPayouts));
  updateControls();
}

function updateControls(){
  const r=state.round,signed=!!state.user;
  const mine=r&&(r.bets||[]).find(b=>b.isMe);
  const canCash=!!(mine&&mine.status==='ACTIVE'&&r.state==='FLYING');
  const betting=!!r&&r.state==='BETTING';
  $('#betBtn').disabled=signed?(!betting||!!mine||state.busy):false;
  $('#betLabel').textContent=!signed?t('signInToPlay'):mine?t('betPlaced'):betting?t('bet'):t('betClosed');
  $('#cashoutBtn').disabled=!canCash||state.busy;
  if(!canCash)$('#cashoutValue').textContent='',state.shown.cashoutValue='';
  let note='',cls='';
  if(!signed)note=t('noteGuest');
  else if(!r)note=t('connecting');
  else if(r.state==='STOPPED')note=t('notePaused');
  else if(mine?.status==='CASHED_OUT'){note=t('noteWon',{m:Number(mine.cashoutMultiplier).toFixed(2),p:fmtCredits(mine.payout)});cls='win';}
  else if(mine?.status==='LOST'){note=t('noteLost');cls='lose';}
  else if(canCash)note=t('noteFlying');
  else if(mine)note=t('notePlaced');
  else if(betting)note=t('noteOpen');
  else note=t('noteWait');
  const el=$('#controlNote');el.textContent=note;el.className='note '+cls;
}

/* ---------- server polling ---------- */
async function poll(){
  try{
    const t0=Date.now();const r=await api('/api/game/state');const t1=Date.now();
    state.offset=Number(r.serverTime)-(t0+t1)/2;
    renderRound(r);
    if(state.lastRound!==r.id){state.lastRound=r.id;loadHistory();}
    if(state.user&&(r.state==='CRASHED'||!state.accountAt||t1-state.accountAt>4000)){state.accountAt=t1;refreshAccount();}
  }catch(e){setText($('#status'),t('stConnecting'));}
}
async function loadHistory(){
  try{
    const data=await api('/api/game/history');const rows=(data.rounds||[]).slice(0,14);
    $('#recent').innerHTML=rows.map(r=>`<span class="tag ${r.crashPoint<2?'low':r.crashPoint>=10?'high':''}">${Number(r.crashPoint).toFixed(2)}x</span>`).join('')||'<span class="muted">—</span>';
  }catch(_){}
}

/* ---------- actions ---------- */
async function placeBet(){
  if(!state.user){setAuthMode('login');openModal('authModal');return;}
  const stake=Number($('#stake').value),auto=$('#autoCashout').value;
  state.busy=true;updateControls();
  try{const data=await api('/api/game/bet',{method:'POST',body:JSON.stringify({stake,autoCashout:auto})});state.user.credits=data.user.credits;$('#balance').textContent=fmtCredits(data.user.credits);state.busy=false;renderRound(data.state);audio?.action('bet');toast(t('toastBet'));}
  catch(e){state.busy=false;updateControls();toast(e.message,true);}
}
async function cashout(){
  state.busy=true;updateControls();
  try{const data=await api('/api/game/cashout',{method:'POST',body:'{}'});state.user.credits=data.balance;$('#balance').textContent=fmtCredits(data.balance);state.busy=false;renderRound(data.state);audio?.action('cashout');toast(t('toastCash',{m:Number(data.multiplier).toFixed(2),p:fmtCredits(data.payout)}));}
  catch(e){state.busy=false;updateControls();toast(e.message,true);}
}
function setStake(v){const n=Math.max(5,Math.min(5000,Math.round(v*1000)/1000));$('#stake').value=Number.isFinite(n)?n:5;}
function stakeAction(a){
  const cur=Number($('#stake').value)||5;
  if(a==='min')setStake(5);
  else if(a==='half')setStake(cur/2);
  else if(a==='double')setStake(cur*2);
  else if(a==='max')setStake(Math.max(5,Math.min(5000,Math.floor((state.user?.credits??5000)*1000)/1000)));
  audio?.action('click');
}
function updateAudioButtons(){
  const on=audio?.enabled!==false;
  $('#soundToggle').textContent=on?t('sound'):t('muted');$('#soundToggle').setAttribute('aria-pressed',String(on));
}
function updateMotionButton(){$('#motionToggle').setAttribute('aria-pressed',String(document.documentElement.classList.contains('reduced-motion')));}

/* ---------- wiring ---------- */
$('#authOpen').addEventListener('click',()=>{setAuthMode('login');openModal('authModal');});
$('#userBtn').addEventListener('click',showAccount);
$('#logoutBtn').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'});state.user=null;updateAuthUI();if(state.round)renderRound(state.round);toast(t('signedOut'));}catch(e){toast(e.message,true);}});
$('#authForm').addEventListener('submit',submitAuth);
document.querySelectorAll('[data-auth-tab]').forEach(b=>b.addEventListener('click',()=>setAuthMode(b.dataset.authTab)));
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>closeModal(b.dataset.close+'Modal')));
$('#betBtn').addEventListener('click',placeBet);$('#cashoutBtn').addEventListener('click',cashout);
document.querySelectorAll('[data-stake]').forEach(b=>b.addEventListener('click',()=>stakeAction(b.dataset.stake)));
document.querySelectorAll('[data-auto]').forEach(b=>b.addEventListener('click',()=>{$('#autoCashout').value=$('#autoCashout').value===b.dataset.auto?'':b.dataset.auto;}));
$('#stake').addEventListener('change',()=>setStake(Number($('#stake').value)));
$('#soundToggle').addEventListener('click',()=>{audio?.setEnabled(!audio.enabled);audio?.unlock();updateAudioButtons();});
$('#motionToggle').addEventListener('click',()=>{const on=!document.documentElement.classList.contains('reduced-motion');document.documentElement.classList.toggle('reduced-motion',on);localStorage.setItem('crashlab.reducedMotion',on?'on':'off');updateMotionButton();});
$('#langToggle').addEventListener('click',()=>{state.lang=state.lang==='ar'?'en':'ar';localStorage.setItem('crashlab.lang',state.lang);applyLang();});
document.addEventListener('pointerdown',()=>audio?.unlock(),{once:true});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeModal('authModal');closeModal('accountModal');return;}
  if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey&&!e.target.matches('input,textarea')){audio?.setEnabled(!audio.enabled);updateAudioButtons();return;}
  if(![' ','Enter'].includes(e.key)||e.target.matches('input,textarea,select,button,a')||!$('#authModal').classList.contains('hidden')||!$('#accountModal').classList.contains('hidden'))return;
  const cash=$('#cashoutBtn');
  if(!cash.disabled){e.preventDefault();cashout();}
  else if(state.user&&!$('#betBtn').disabled){e.preventDefault();placeBet();}
});
if('ResizeObserver' in window)new ResizeObserver(()=>{const s=$('#stage');state.size={w:s.clientWidth||600,h:s.clientHeight||300};}).observe($('#stage'));
if(localStorage.getItem('crashlab.reducedMotion')==='on')document.documentElement.classList.add('reduced-motion');

buildGuides();updateMotionButton();applyLang();
refreshMe().catch(()=>{});poll();setInterval(poll,250);requestAnimationFrame(frame);
