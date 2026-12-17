const $ = s => document.querySelector(s);
const state = { user:null, round:null, lastRound:null, poll:null, toastTimer:null, lastLossRound:null, offset:0, raf:0, lastPaint:0, lastText:'', sig:'', lastAcctKey:'' };
const GROWTH=0.14, MAX_MULT=25, PAINT_MS=90;
const liveMultiplier=r=>{const t=Date.now()+state.offset;return Math.max(1,Math.floor(Math.min(MAX_MULT,Math.exp(GROWTH*Math.max(0,(t-r.bettingEndsAt)/1000)))*1000)/1000);};
const fmt = n => Number(n || 0).toLocaleString('en-US');
const fmtCredits = n => Number(n || 0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
const money = n => `${fmtCredits(n)} CR`;
const audio = window.crashAudio;
async function api(url, options={}) {
  const response = await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});
  const data = await response.json().catch(()=>({error:'Unexpected server response'}));
  if(!response.ok) throw new Error(data.error||`Request failed (${response.status})`);
  return data;
}
function toast(message,error=false){const el=$('#toast');el.textContent=message;el.classList.toggle('error',error);el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),2800);}
function openModal(id){$('#'+id).classList.remove('hidden');}
function closeModal(id){$('#'+id).classList.add('hidden');}
function updateAuthUI(){
  const signed=!!state.user;
  $('#authOpen').classList.toggle('hidden',signed);$('#logoutBtn').classList.toggle('hidden',!signed);
  $('#profileName').textContent=signed?state.user.username:'Guest pilot';
  $('#adminLink').classList.toggle('hidden',!signed||state.user.role!=='admin');
  $('#balance').innerHTML=signed?`${fmtCredits(state.user.credits)} <small>CR</small>`:'Sign in';
  $('#sideBalance').textContent=signed?money(state.user.credits):'—';
  $('#betBtn').disabled=!signed||!state.round||state.round.state!=='BETTING'||!!(state.round.bets||[]).find(b=>b.isMe&&b.status==='ACTIVE');
  $('#controlNote').textContent=signed?'Choose a stake before betting closes. These points have no monetary value.':'Sign in to join the next round. Demo credits have no monetary value.';
}
function setAuthMode(mode){document.querySelectorAll('[data-auth-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.authTab===mode));$('#authTitle').textContent=mode==='login'?'Welcome aboard.':'Create your pilot profile.';$('#authSubmit').innerHTML=mode==='login'?'SIGN IN <b>↗</b>':'CREATE PROFILE <b>↗</b>';$('#password').autocomplete=mode==='login'?'current-password':'new-password';$('#password').minLength=mode==='login'?1:10;$('#authMessage').textContent='';}
async function refreshMe(){const data=await api('/api/auth/me');state.user=data.user;updateAuthUI();if(state.user)await refreshAccount();}
async function refreshAccount(){
  if(!state.user)return;
  try{const data=await api('/api/account/summary');state.user.credits=data.user.credits;$('#balance').innerHTML=`${fmtCredits(data.user.credits)} <small>CR</small>`;$('#sideBalance').textContent=money(data.user.credits);$('#played').textContent=fmt(data.stats.rounds||0);$('#wins').textContent=fmt(data.stats.wins||0);}catch(_){}
}

const ui={};
let sceneW=0;
function measureScene(){sceneW=($('#flightScene')||{}).clientWidth||0;}
window.addEventListener('resize',measureScene,{passive:true});
function paintFlight(m,st,force){
  const now=performance.now();
  if(!force&&now-state.lastPaint<PAINT_MS)return;
  state.lastPaint=now;
  m=Number(m||1);
  const text=m.toFixed(2);
  if(text!==state.lastText){
    state.lastText=text;
    ui.mult=ui.mult||$('#multiplier');
    if(!ui.mult.firstChild||ui.mult.firstChild.nodeType!==3||!ui.mult.querySelector('span'))ui.mult.innerHTML=`${text}<span>×</span>`;
    else ui.mult.firstChild.nodeValue=text;
    ui.cash=ui.cash||$('#cashoutValue');ui.cash.textContent=`${text}×`;
    ui.risk=ui.risk||$('#risk');ui.alt=ui.alt||$('#altitude');ui.vel=ui.vel||$('#velocity');
    ui.risk.textContent=st==='FLYING'?(m<1.5?'LOW':m<3?'RISING':m<7?'HIGH':'EXTREME'):'—';
    ui.alt.textContent=String(Math.min(999,Math.round(Math.log(Math.max(1,m))*100))).padStart(3,'0');
    ui.vel.textContent=st==='FLYING'?(0.14*m).toFixed(1):'0.0';
  }
  const progress=st==='FLYING'?Math.min(1,Math.log(Math.max(1,m))/Math.log(MAX_MULT)):0;
  if(!sceneW)measureScene();
  ui.plane=ui.plane||$('#planeWrap');ui.traj=ui.traj||$('#trajectory');
  ui.plane.style.transform=`translate3d(${(progress*0.70*sceneW).toFixed(1)}px,${(-progress*105).toFixed(1)}px,0) rotate(-20deg)`;
  ui.traj.style.transform=`rotate(-27deg) scaleX(${progress.toFixed(4)})`;
  if(st==='FLYING')audio?.multiplier(m);
}
function frame(){
  const r=state.round;
  if(r&&r.state==='FLYING'&&!document.hidden)paintFlight(liveMultiplier(r),'FLYING',false);
  state.raf=requestAnimationFrame(frame);
}
function renderRound(r){
  const previous=state.round;
  state.round=r;
  if(!previous||previous.state!==r.state)audio?.phase(r.state);
  
  if(r.state==='BETTING')audio?.countdown(Math.max(0,(r.bettingEndsAt-(Date.now()+state.offset))/1000));
  $('#roundCode').textContent=r.code||'—';
  const chip=$('#phaseChip');chip.className='phase-chip '+(r.state==='FLYING'?'flying':(r.state==='CRASHED'||r.state==='STOPPED')?'crashed':'');
  chip.innerHTML=`<span></span> ${r.state==='STOPPED'?'PAUSED':r.state}`;
  const m=r.state==='FLYING'?liveMultiplier(r):(r.state==='CRASHED'||r.state==='STOPPED')?r.crashPoint:1;
  paintFlight(m,r.state,true);
  $('#flightLabel').textContent=r.state==='BETTING'?'NEXT FLIGHT IN':r.state==='FLYING'?'CURRENT MULTIPLIER':r.state==='STOPPED'?'SIMULATION PAUSED':r.state==='CRASHED'?'FLIGHT ENDED AT':'NEXT FLIGHT';
  $('#flightSub').textContent=r.state==='BETTING'?`${Math.max(0,Math.ceil((r.bettingEndsAt-(Date.now()+state.offset))/1000))} seconds to take-off`:r.state==='FLYING'?'Choose your exit point':r.state==='STOPPED'?'An administrator paused the simulation.':'The flight has ended. Next round loading…';
  if(r.state==='CRASHED'||r.state==='STOPPED'){$('#flightScene').classList.add('crashed');$('#multiplier').style.color='var(--red)';}
  else{$('#flightScene').classList.remove('crashed');$('#multiplier').style.color=r.state==='FLYING'?'var(--cyan)':'var(--text)';}
  const bets=r.bets||[];
  const mine=bets.find(b=>b.isMe);
  if(mine&&mine.status==='LOST'&&r.state==='CRASHED'&&state.lastLossRound!==r.id){state.lastLossRound=r.id;setTimeout(()=>audio?.action('lose'),750);}
  const canCash=!!(mine&&mine.status==='ACTIVE'&&r.state==='FLYING');
  $('#cashoutBtn').classList.toggle('hidden',!canCash);
  
  $('#betBtn').classList.toggle('hidden',canCash);
  $('#betBtn').disabled=!state.user||r.state!=='BETTING'||!!mine;
  $('#betBtn').innerHTML=mine?'BET PLACED <b>✓</b>':'PLACE DEMO BET <b>↗</b>';
  $('#controlNote').textContent=mine?.status==='CASHED_OUT'?`Exited at ${Number(mine.cashoutMultiplier).toFixed(3)}× — ${money(mine.payout)} returned.`:mine?.status==='LOST'?'This flight ended before you exited.':r.state==='BETTING'?'Betting is open. Place one demo bet for this round.':r.state==='FLYING'?'The multiplier is rising. Cash out before the flight ends.':r.state==='STOPPED'?'The simulator is paused by an administrator.':'Waiting for the next round.';
  const sig=bets.map(b=>b.displayId+b.status+b.stake+(b.cashoutMultiplier||'')).join('|');
  if(sig!==state.sig){state.sig=sig;$('#manifest').innerHTML=bets.length?bets.map(b=>`<div class="manifest-row"><span>${escapeHtml(b.displayId||'Pilot')}</span><span class="stake-value">${fmtCredits(b.stake)}</span><span class="status ${b.status==='CASHED_OUT'?'win':b.status==='LOST'?'lost':''}">${b.status==='CASHED_OUT'?`${Number(b.cashoutMultiplier).toFixed(2)}×`:b.status}</span></div>`).join(''):'<div class="empty-state">No pilots in this round yet.</div>';}
  $('#totalStaked').textContent=money(r.totalBets);$('#totalReturned').textContent=money(r.totalPayouts);
  updateAuthUI();
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function poll(){
  clearTimeout(state.poll);
  let delay=1500;
  const t0=Date.now();
  try{
    const r=await api('/api/game/state');
    state.offset=Number(r.serverTime)-Math.round((t0+Date.now())/2);
    renderRound(r);
    if(state.lastRound!==r.id){state.lastRound=r.id;loadHistory();}
    const mine=(r.bets||[]).find(b=>b.isMe);
    const key=`${r.id}:${r.state}:${mine?mine.status:''}`;
    if(state.user&&key!==state.lastAcctKey){state.lastAcctKey=key;refreshAccount();}
    if(r.state==='FLYING')delay=500;
    else if(r.state==='BETTING')delay=Math.min(1000,Math.max(120,r.bettingEndsAt-(Date.now()+state.offset)+40));
    else if(r.state==='CRASHED')delay=700;
    else delay=2000;
  }catch(e){$('#phaseChip').textContent='RECONNECTING';}
  state.poll=setTimeout(poll,delay);
}
async function loadHistory(){
  try{const data=await api('/api/game/history');const rows=data.rounds||[];
    $('#historyList').innerHTML=rows.length?rows.slice(0,8).map(r=>`<div class="history-item"><span>${escapeHtml(r.code)}</span><b class="${r.crashPoint>=3?'high':r.crashPoint>=1.7?'mid':''}">${Number(r.crashPoint).toFixed(2)}×</b></div>`).join(''):'<div class="empty-state">No completed rounds yet.</div>';
    $('#recentMultipliers').innerHTML=rows.slice(0,9).map(r=>`<span class="mult-tag ${r.crashPoint>=3?'high':r.crashPoint<1.5?'low':''}">${Number(r.crashPoint).toFixed(2)}×</span>`).join('')||'<span class="muted">No results yet</span>';
  }catch(_){}
}
async function submitAuth(e){
  e.preventDefault();const username=$('#username').value.trim(),password=$('#password').value;
  $('#authSubmit').disabled=true;$('#authMessage').textContent='';
  try{const endpoint=document.querySelector('[data-auth-tab].selected').dataset.authTab==='login'?'/api/auth/login':'/api/auth/register';const data=await api(endpoint,{method:'POST',body:JSON.stringify({username,password})});state.user=data.user;closeModal('auth');updateAuthUI();await refreshAccount();audio?.action('click');toast('Welcome to the demo simulation.');}
  catch(err){$('#authMessage').textContent=err.message;}
  finally{$('#authSubmit').disabled=false;}
}
async function placeBet(){
  const stake=Number($('#stake').value),auto=$('#autoCashout').value;
  $('#betBtn').disabled=true;$('#betBtn').innerHTML='PLACING… <b>↗</b>';
  try{const data=await api('/api/game/bet',{method:'POST',body:JSON.stringify({stake,autoCashout:auto})});state.user.credits=data.user.credits;renderRound(data.state);refreshAccount();audio?.action('bet');toast('Demo bet placed. Good luck.');}
  catch(e){toast(e.message,true);$('#betBtn').disabled=false;$('#betBtn').innerHTML='PLACE DEMO BET <b>↗</b>';}
}
async function cashout(){
  $('#cashoutBtn').disabled=true;
  try{const data=await api('/api/game/cashout',{method:'POST',body:'{}'});state.user.credits=data.balance;renderRound(data.state);refreshAccount();audio?.action('cashout');toast(`Exited at ${Number(data.multiplier).toFixed(3)}× · ${money(data.payout)} returned.`);}
  catch(e){toast(e.message,true);}
  finally{$('#cashoutBtn').disabled=false;}
}
async function showAccount(){
  if(!state.user){openModal('auth');return;}
  openModal('account');$('#accountDetails').textContent='Loading account details…';
  try{const data=await api('/api/account/summary');const entries=data.ledger.map(x=>`<tr><td>${escapeHtml(x.reason.replaceAll('_',' '))}</td><td>${x.amount>0?'+':''}${fmtCredits(x.amount)} CR</td></tr>`).join('');
    $('#accountDetails').innerHTML=`<p><b>${escapeHtml(data.user.username)}</b> · Member since ${escapeHtml(data.user.created_at)}</p><p>Rounds: ${fmt(data.stats.rounds||0)} &nbsp; Successful exits: ${fmt(data.stats.wins||0)}</p><h3>Demo credit activity</h3><table>${entries||'<tr><td>No activity yet</td></tr>'}</table>`;
  }catch(e){$('#accountDetails').textContent=e.message;}
}
function updateAudioButtons(){const on=audio?.enabled!==false;$('#soundToggle').textContent=on?'SOUND ON':'SOUND OFF';$('#soundToggle').setAttribute('aria-pressed',String(on));}
function updateMotionButton(){const on=document.documentElement.classList.contains('reduced-motion');$('#motionToggle').textContent=on?'REDUCED MOTION ON':'REDUCED MOTION OFF';$('#motionToggle').setAttribute('aria-pressed',String(on));}
$('#authOpen').addEventListener('click',()=>{setAuthMode('login');openModal('auth');});
$('#logoutBtn').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'});state.user=null;updateAuthUI();toast('Signed out.');}catch(e){toast(e.message,true);}});
$('#authForm').addEventListener('submit',submitAuth);
document.querySelectorAll('[data-auth-tab]').forEach(b=>b.addEventListener('click',()=>setAuthMode(b.dataset.authTab)));
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>closeModal(b.dataset.close)));
$('#betBtn').addEventListener('click',placeBet);$('#cashoutBtn').addEventListener('click',cashout);$('#accountBtn').addEventListener('click',showAccount);
$('#stakeDown').addEventListener('click',()=>$('#stake').value=Math.max(5,Math.round((Number($('#stake').value||5)-1)*1000)/1000));
$('#stakeUp').addEventListener('click',()=>$('#stake').value=Math.min(5000,Math.round((Number($('#stake').value||5)+1)*1000)/1000));
document.querySelectorAll('[data-stake]').forEach(b=>b.addEventListener('click',()=>$('#stake').value=b.dataset.stake));
document.querySelectorAll('[data-auto]').forEach(b=>b.addEventListener('click',()=>$('#autoCashout').value=b.dataset.auto));
$('#mobileMenu').addEventListener('click',()=>document.querySelector('.top-nav').classList.toggle('mobile-visible'));
$('#soundToggle').addEventListener('click',()=>{audio?.setEnabled(!audio.enabled);audio?.unlock();updateAudioButtons();});
$('#motionToggle').addEventListener('click',()=>{const on=!document.documentElement.classList.contains('reduced-motion');document.documentElement.classList.toggle('reduced-motion',on);localStorage.setItem('crashlab.reducedMotion',on?'on':'off');updateMotionButton();});
document.addEventListener('pointerdown',()=>audio?.unlock(),{once:true});
document.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey){audio?.setEnabled(!audio.enabled);updateAudioButtons();return;}
  if(![' ','Enter'].includes(e.key)||e.target.matches('input,textarea,select,button')||!$('#authModal').classList.contains('hidden')||!$('#accountModal').classList.contains('hidden'))return;
  const cash=$('#cashoutBtn');if(!cash.classList.contains('hidden')&&!cash.disabled){e.preventDefault();cashout();}
  else if(!$('#betBtn').classList.contains('hidden')&&!$('#betBtn').disabled){e.preventDefault();placeBet();}
});
if(localStorage.getItem('crashlab.reducedMotion')==='on')document.documentElement.classList.add('reduced-motion');
updateAudioButtons();updateMotionButton();
measureScene();refreshMe().catch(()=>{});poll();loadHistory();state.raf=requestAnimationFrame(frame);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
