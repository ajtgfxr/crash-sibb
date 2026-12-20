const $ = s => document.querySelector(s);
const audio = window.crashAudio;
let GROWTH_RATE = 0.14, MIN_BET = 5, MAX_BET = 5000, MAX_MULTIPLIER = 25;
const RING = 175.93;
const state = { user:null, round:null, roundKey:'', offset:0, polledAt:0, toastTimer:null, lossRound:null, betBusy:false, cashBusy:false, offline:false, authMode:'login', pendingQuickAccount:null, rebetReady:false, history:[], spectator:false, summary:null };

// localStorage can throw in private mode; the game must keep running.
const store = {
  get(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } },
  set(k,v){ try{ localStorage.setItem(k,v); }catch(_){} }
};
let lang = store.get('crashlab.lang') === 'en' ? 'en' : 'ar';

const TEXT = {
  en: { balance:'Balance:', sound:'Sound', motion:'Reduced Motion', admin:'Admin', signIn:'Sign in', logout:'Logout', min:'Min', max:'Max',
    autoLabel:'Auto cash-out at', cashOut:'Cash Out', liveBets:'Live Bets', totalBets:'Total Bets', returned:'Returned', player:'Player', stake:'Stake', result:'Result',
    footer:'محاكاة تعليمية بأرصدة افتراضية فقط. لا توجد أموال أو مدفوعات حقيقية.', createAccount:'Create account', username:'Username', password:'Password',
    pwHint:'At least 10 characters.', account:'Account', guest:'Guest', placeBet:'Place Bet', betPlaced:'Bet Placed ✓', autoOff:'off (e.g. 2.50)',
    connecting:'CONNECTING', reconnecting:'RECONNECTING…', betting:'PLACE YOUR BETS', flying:'FLYING', crashed:'CRASHED', paused:'PAUSED', rebet:'Rebet', fairness:'Fair play', spectator:'Spectator', share:'Share round', yourProgress:'YOUR PROGRESS', learnPath:'Learn the rhythm', roundsPlayed:'Rounds played', successfulExits:'Successful exits', bestExit:'Best exit', roundHistory:'Round history', refresh:'Refresh', fairnessKicker:'TRANSPARENT BY DESIGN', fairnessTitle:'Fair play, clearly explained', fairnessCopy:'Every round is controlled by the server. The client only displays the current state and cannot choose or change the crash point.', proofRoundLabel:'Round', proofStateLabel:'State', proofServerLabel:'Server time', demoOnlyNote:'هذه محاكاة تعليمية بأرصدة افتراضية فقط. لا توجد مدفوعات أو سحوبات فعلية.',
    crashedAt:'The flight ended at {x}×', takeoff:'Take-off in {s}s', pausedNote:'An administrator paused the simulation.',
    signNote:'Sign in to join the next round. Demo credits have no monetary value.', openNote:'Betting is open. Place one demo bet for this round.',
    flyNote:'Cash out before the flight ends.', waitNote:'Waiting for the next round.', wonNote:'Exited at {x}× — {m} returned.', lostNote:'This flight ended before you exited.',
    noBets:'No bets in this round yet.', playing:'In play', waiting:'Waiting', lost:'Lost', welcome:'Welcome to the demo simulation.', signedOut:'Signed out.', betToast:'Bet Placed !',
    loading:'Loading account details…', since:'Member since', rounds:'Rounds', wins:'Successful exits', activity:'Demo credit activity', noActivity:'No activity yet', you:'(you)', won:'You won', net:'Your net result', previewStake:'Stake', previewReturn:'Possible return', round:'Round', ready:'Ready',
     quickAccount:'Create a new account', quickAccountHint:'Creates your account with a ready ID and password.', demoIntroTitle:'Start with a free demo', demoIntroCopy:'Watch the practice round, then create an instant demo account for your first bet.', accountReady:'Your account is ready', saveCredentials:'Save these login details now. The password will not be shown again.', loginIdLabel:'Login ID', playerIdLabel:'Player ID', passwordLabel:'Password', copyCredentials:'Copy login details', confirmAndPlay:'Register & play', credentialsCopied:'Login details copied.' },
  ar: { balance:'الرصيد:', sound:'الصوت', motion:'تقليل الحركة', admin:'الإدارة', signIn:'تسجيل الدخول', logout:'خروج', min:'أقل', max:'أقصى',
    autoLabel:'سحب تلقائي عند', cashOut:'اسحب', liveBets:'الرهانات الحالية', totalBets:'إجمالي الرهانات', returned:'المسترد', player:'اللاعب', stake:'الرهان', result:'النتيجة',
    footer:'اللعب بمال حقيقي ينطوي على خسارة، والخسارة لا تُرد. للبالغين 18+ فقط.', createAccount:'حساب جديد', username:'اسم المستخدم', password:'كلمة المرور',
    pwHint:'10 أحرف على الأقل.', account:'الحساب', guest:'زائر', placeBet:'راهن', betPlaced:'تم الرهان ✓', autoOff:'بدون (مثال 2.50)',
    connecting:'جارٍ الاتصال', reconnecting:'جارٍ إعادة الاتصال…', betting:'ضع رهانك', flying:'الطائرة في الجو', crashed:'تحطمت', paused:'متوقفة', rebet:'راهن بنفس الرهان', fairness:'اللعب النزيه', spectator:'وضع المشاهدة', share:'مشاركة الجولة', yourProgress:'تقدمك', learnPath:'اتعلم الإيقاع', roundsPlayed:'الجولات التي لعبتها', successfulExits:'مرات السحب الناجح', bestExit:'أفضل سحب', roundHistory:'سجل الجولات', refresh:'تحديث', fairnessKicker:'شفافية من البداية', fairnessTitle:'اللعب النزيه بوضوح', fairnessCopy:'كل جولة يتحكم فيها الخادم. العميل يعرض الحالة فقط ولا يستطيع اختيار أو تغيير نقطة الانهيار.', proofRoundLabel:'الجولة', proofStateLabel:'الحالة', proofServerLabel:'وقت الخادم', demoOnlyNote:'هذه محاكاة تعليمية بنقاط تجريبية فقط، بدون إيداع أو سحب.',
    crashedAt:'انتهت الرحلة عند {x}×', takeoff:'الإقلاع بعد {s} ث', pausedNote:'المدير أوقف المحاكاة مؤقتًا.',
    signNote:'سجّل الدخول لتشارك في الجولة القادمة. النقاط ليس لها قيمة مالية.', openNote:'الرهان مفتوح. رهان تجريبي واحد في كل جولة.',
    flyNote:'اسحب قبل انتهاء الرحلة.', waitNote:'في انتظار الجولة القادمة.', wonNote:'سحبت عند {x}× — استرددت {m}.', lostNote:'انتهت الرحلة قبل أن تسحب.',
    noBets:'لا توجد رهانات في هذه الجولة.', playing:'في اللعب', waiting:'منتظر', lost:'خسر', welcome:'أهلًا بك في المحاكاة.', signedOut:'تم تسجيل الخروج.', betToast:'Bet Placed !',
    loading:'جارٍ تحميل الحساب…', since:'عضو منذ', rounds:'الجولات', wins:'مرات السحب الناجح', activity:'حركة النقاط', noActivity:'لا توجد حركة بعد', you:'(أنت)', won:'كسبت', net:'صافي مكسبك أو خسارتك', previewStake:'الرهان', previewReturn:'العائد المتوقع', round:'الجولة', ready:'جاهز',
     quickAccount:'إنشاء حساب جديد', quickAccountHint:'ينشئ حسابك برقم دخول وكلمة سر جاهزين.', demoIntroTitle:'ابدأ بجولة تجريبية مجانية', demoIntroCopy:'شاهد الجولة التجريبية ثم أنشئ حسابًا فوريًا لأول رهان لك.', accountReady:'حسابك جاهز', saveCredentials:'احفظ بيانات الدخول الآن؛ كلمة المرور لن تظهر مرة أخرى.', loginIdLabel:'معرّف الدخول', playerIdLabel:'رقم اللاعب', passwordLabel:'كلمة المرور', copyCredentials:'نسخ بيانات الدخول', confirmAndPlay:'تسجيل ودخول للعب', credentialsCopied:'تم نسخ بيانات الدخول.' }
};
const t = (key, vars={}) => String(TEXT[lang][key] ?? key).replace(/\{(\w)\}/g, (_,k) => vars[k]);
const fmtCredits = n => Number(n || 0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
const money = n => `${fmtCredits(n)} CR`;
const escapeHtml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const serverNow = () => Date.now() + state.offset;

const ERRORS_AR={'Please sign in':'سجّل الدخول أولًا','Betting is closed':'الرهان مقفول، استنى الجولة الجاية','Not enough demo credits':'رصيدك لا يكفي',
  'You already placed a bet this round':'راهنت بالفعل في هذه الجولة','Too late — the plane has crashed':'متأخر، الطائرة تحطمت','No active bet to cash out':'لا يوجد رهان تسحبه','The round is not flying':'الطائرة ليست في الجو',
  'Bet must be between 5 and 5,000 demo credits (up to 3 decimal places)':'الرهان من 5 إلى 5,000 نقطة','Auto cash-out value is outside the allowed range':'السحب التلقائي من 1.01 إلى 25',
  'That username is already in use':'اسم المستخدم مستخدم بالفعل','Incorrect login details or account unavailable':'بيانات الدخول غلط أو الحساب موقوف',
  'Too many requests. Please wait and try again.':'طلبات كتير، استنى شوية وحاول تاني','Username must be 3–20 letters, numbers or _. Password must be 10–128 characters.':'اسم المستخدم 3–20 حرف إنجليزي أو رقم أو _ ، وكلمة المرور 10 أحرف على الأقل',
  'Account unavailable':'الحساب غير متاح حاليًا','The virtual reserve cannot fund a new demo account right now':'الخزنة الافتراضية لا تكفي لإنشاء حساب جديد حاليًا',
  'The virtual reserve cannot cover all maximum demo payouts right now':'الخزنة الافتراضية لا تكفي لتغطية جميع العوائد القصوى حاليًا',
  'The uncommitted virtual reserve does not have enough demo credits':'الرصيد المتاح في الخزنة لا يكفي لهذا الإجراء',
  'Virtual reserve integrity check failed; payout was not changed':'حدث اختلاف في سلامة الخزنة؛ لم يتم تغيير الرصيد'};
async function api(url, options={}) {
  const controller = new AbortController(), timer = setTimeout(()=>controller.abort(), 10000);
  try{
    const response = await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json'},signal:controller.signal,...options});
    const data = await response.json().catch(()=>({error:'Unexpected server response'}));
    if(!response.ok){
      let message=data.error||`Request failed (${response.status})`;
      if(lang==='ar'){
        message=ERRORS_AR[message]||message;
        const betRange=String(data.error||'').match(/^Bet must be between ([0-9.]+) and ([0-9,]+) demo credits/);
        if(betRange)message=`قيمة الرهان يجب أن تكون بين ${betRange[1]} و${betRange[2]} نقطة (حتى 3 أرقام عشرية)`;
      }
      throw new Error(message);
    }
    return data;
  } finally { clearTimeout(timer); }
}
function toast(message,error=false){const el=$('#toast');el.textContent=message;el.classList.toggle('error',error);el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),2800);}
function openModal(name){$(`#${name}Modal`).classList.remove('hidden');}
function closeModal(name){$(`#${name}Modal`).classList.add('hidden');}
const myBet = () => (state.round?.bets||[]).find(b=>b.isMe);

function renderHistory(){
  const el=$('#roundHistory'); if(!el)return;
  el.innerHTML=state.history.length?state.history.map(r=>`<button class="history-item" type="button" data-round="${escapeHtml(r.id||'')}"><span>#${escapeHtml(r.code||'—')}</span><b class="${Number(r.crashPoint||0)>=10?'high':Number(r.crashPoint||0)>=2?'mid':'low'}">${Number(r.crashPoint||0).toFixed(2)}×</b></button>`).join(''):`<div class="empty">${t('waitNote')}</div>`;
}
function renderInsights(){
  const stats=state.summary?.stats||{}; const rounds=Number(stats.rounds||0), wins=Number(stats.wins||0);
  const best=Number(store.get('crashlab.bestExit')||0);
  $('#statRounds').textContent=rounds; $('#statWins').textContent=wins; $('#statBest').textContent=best?`${best.toFixed(2)}×`:'—';
  const level=rounds>=50?'Veteran':rounds>=10?'Explorer':rounds>=1?'Rookie':'New'; $('#levelBadge').textContent=level;
  const badges=$('#badges'); badges.innerHTML=[['First flight',rounds>=1],['Calm exit',wins>=1],['10 rounds',rounds>=10]].map(([name,on])=>`<span class="badge ${on?'unlocked':'locked'}">${on?'✦':'○'} ${name}</span>`).join('');
}
async function loadHistory(){} // history removed from the game screen
function showFairness(){const r=state.round;$('#fairRound').textContent=r?.code||'—';$('#fairState').textContent=r?.state||'—';$('#fairServer').textContent=r?.serverTime?new Date(r.serverTime).toLocaleTimeString():'—';openModal('fairness');}
async function shareCurrentRound(){const r=state.round;if(!r)return;const text=`Crash Lab · Round #${r.code}`;try{if(navigator.share)await navigator.share({title:'Crash Lab',text});else{await navigator.clipboard.writeText(text);toast(lang==='ar'?'تم نسخ الجولة للمشاركة':'Round copied to clipboard');}}catch(_){} }
function renderUser(){
  const u=state.user;
  $('#authOpen').classList.toggle('hidden',!!u);$('#logoutBtn').classList.toggle('hidden',!u);
  $('#adminLink').classList.toggle('hidden',u?.role!=='admin');
  $('#userName').textContent=u?u.username:t('guest');
  $('#balance').textContent=u?money(u.credits):'—';
}

function renderControls(){
  const r=state.round, mine=myBet(), phase=r?.state;
  const bettingOpen=phase==='BETTING'&&!mine;
  const canCash=!state.cashBusy&&!state.offline&&phase==='FLYING'&&mine?.status==='ACTIVE';
  const canRebet=false; // always a normal Place Bet button
  const action=$('#actionBtn'), label=$('#actionLabel'), value=$('#actionValue');
  const left=phase==='BETTING'&&r ? Math.max(0,(r.bettingEndsAt-serverNow())/1000) : 0;
  action.disabled=state.betBusy||state.cashBusy||state.offline||(!bettingOpen&&!canCash&&!canRebet);
  action.className='act '+(canCash?'act-cash':canRebet?'act-rebet':'act-bet');
  action.classList.toggle('countdown-alert',bettingOpen&&left<=3&&left>0);
  label.textContent=canCash?t('cashOut'):canRebet?t('rebet'):mine?t('betPlaced'):t('placeBet');
  value.textContent=canCash?`${(state.round?.multiplier||1).toFixed(2)}×`:'';
  $('#cashoutBtn').disabled=!canCash;
  $('#betBtn').disabled=!bettingOpen;
  const intro=$('#demoIntro'); intro.classList.add('hidden');
  const note=$('#controlNote');
  note.className='note'+(mine?.status==='CASHED_OUT'?' win':mine?.status==='LOST'?' lose':'');
  note.textContent=mine?.status==='CASHED_OUT'?t('wonNote',{x:Number(mine.cashoutMultiplier).toFixed(2),m:money(mine.payout)})
    :mine?.status==='LOST'?t('lostNote'):phase==='STOPPED'?t('pausedNote'):!state.user?t('signNote')
    :phase==='BETTING'?t('openNote'):phase==='FLYING'?t('flyNote'):t('waitNote');
  renderPreview();
}

function renderPreview(){
  const stake=Math.max(0,Number($('#stake').value)||0), auto=Number($('#autoCashout').value)||0;
  $('#previewStake').textContent=stake?money(stake):'—';
  $('#previewReturn').textContent=auto>=1.01?money(stake*auto):'—';
}

function renderBets(){
  const r=state.round, bets=r?.bets||[];
  $('#liveCount').textContent=`(${bets.length})`;
  $('#totalStaked').textContent=fmtCredits(bets.reduce((s,b)=>s+b.stake,0));
  const returned=bets.reduce((s,b)=>s+(b.payout||0),0);
  $('#totalReturned').textContent=(returned?'+':'')+fmtCredits(returned);$('#totalReturned').parentElement.classList.toggle('st-win',returned>0);
  $('#manifest').innerHTML=bets.length?bets.map(b=>{
    const [cls,label]=b.status==='CASHED_OUT'?['st-win',`${Number(b.cashoutMultiplier).toFixed(2)}×`]:b.status==='LOST'?['st-lost',t('lost')]:['st-play',t(r.state==='BETTING'?'waiting':'playing')];
    const row=b.status==='CASHED_OUT'?' won':b.status==='LOST'?' out':'';
    return `<div class="bet-row${row}${b.isMe?' me':''}"><span class="who" dir="ltr">${escapeHtml(b.displayId||'—')}${b.isMe?' '+t('you'):''}</span><span class="amt">${fmtCredits(b.stake)}</span><span class="${cls}">${label}</span></div>`;
  }).join(''):`<div class="empty">${t('noBets')}</div>`;
}

// The plane breaks into blue pieces that stay until the next round.
function shatter(x,y){
  let html='';
  for(let i=0;i<28;i++){
    const size=9+Math.random()*19, tx=Math.random()*94+3, ty=Math.random()*90+5;
    html+=`<i class="shard s${i%3}" style="--x:${x}%;--y:${y}%;--tx:${tx}%;--ty:${ty}%;--r:${Math.round(Math.random()*540-270)}deg;width:${size}px;height:${size}px"></i>`;
  }
  $('#shards').innerHTML=html;
}

// Smooth flight animation between server polls.
function drawStage(){
  const r=state.round, stage=$('#stage');
  const phase=state.offline?'OFFLINE':r?.state||'CONNECTING';
  for(const [cls,on] of [['betting',phase==='BETTING'],['flying',phase==='FLYING'],['crashed',phase==='CRASHED'],['paused',phase==='STOPPED']])stage.classList.toggle(cls,on);
  $('#status').textContent=t({BETTING:'betting',FLYING:'flying',CRASHED:'crashed',STOPPED:'paused',OFFLINE:'reconnecting'}[phase]||'connecting');
  let m=1;
  if(r?.state==='FLYING'){
    // Never run more than half a second ahead of the last server answer.
    const now=Math.min(serverNow(),state.polledAt+900);
    m=Math.max(r.multiplier,Math.min(MAX_MULTIPLIER,Math.exp(GROWTH_RATE*Math.max(0,now-r.bettingEndsAt)/1000)));
  } else if(r?.crashPoint) m=r.crashPoint;
  const mult=$('#multiplier');mult.textContent=`${m.toFixed(2)}x`;
  mult.style.setProperty('--mult-progress',String(Math.min(1,Math.log(Math.max(1,m))/Math.log(10))));
  mult.classList.toggle('mid',m>=2&&m<10);mult.classList.toggle('top',m>=10);
  stage.style.setProperty('--flight-speed',String(Math.max(.8,Math.min(5,m/2))));
  const left=r?.state==='BETTING'?Math.max(0,(r.bettingEndsAt-serverNow())/1000):0;
  $('#ringNum').textContent=left.toFixed(1);
  const total=r?Math.max(1,(r.bettingEndsAt-r.startedAt)/1000):1;
  $('#ringFg').style.strokeDashoffset=String(RING*(1-Math.min(1,left/total)));
  $('#stageNote').textContent=r?.state==='BETTING'?t('takeoff',{s:Math.ceil(left)}):r?.state==='STOPPED'?t('pausedNote'):r?.state==='CRASHED'&&myBet()?.status==='LOST'?(lang==='ar'?`خسرت ${money(myBet().stake)}`:`You lost ${money(myBet().stake)}`):'';
  if(!$('#cashoutBtn').disabled){if($('#cashoutValue'))$('#cashoutValue').textContent=`${m.toFixed(2)}×`;$('#actionValue').textContent=`${m.toFixed(2)}×`;}

  const airborne=!!r&&r.state!=='BETTING';
  const seconds=airborne?Math.log(m)/GROWTH_RATE:0;
  const span=Math.max(6,seconds*1.3);
  const point=s=>({x:10+(s/span)*84, y:100-height(Math.exp(GROWTH_RATE*s))});
  const tip=point(seconds);
  const points=[];
  for(let i=0;i<=30;i++){const p=point(seconds*i/30);points.push(`${p.x.toFixed(2)},${p.y.toFixed(2)}`);}
  $('#trailLine').setAttribute('points',airborne?points.join(' '):'');
  $('#trailArea').setAttribute('points',airborne?`10,82 ${points.join(' ')} ${tip.x.toFixed(2)},82`:'');
  const crashed=r?.state==='CRASHED'||r?.state==='STOPPED';
  if(!crashed){if($('#shards').firstChild)$('#shards').innerHTML='';}
  // calm crash: no shards, the stage just dims
  $('#plane').style.left=`${tip.x}%`;$('#plane').style.bottom=`${100-tip.y}%`;
  $('#planeRot').style.transform=`translate(-50%,-50%) rotate(${-Math.min(28,seconds*3)}deg)`;
}
// Height of a multiplier on the stage, in percent from the bottom (log scale).
function height(v){return 18+Math.log(Math.max(1,v))/Math.log(MAX_MULTIPLIER)*62;}
function renderGuides(){
  $('#guides').innerHTML=[2,3,5,10,25].filter(v=>v<=MAX_MULTIPLIER).map(v=>`<div class="guide" style="bottom:${height(v).toFixed(2)}%"><span>${v}x</span></div>`).join('');
}
function winPop(){} // no pop-up on cash-out; the note under the button shows the result
function frame(){drawStage();requestAnimationFrame(frame);}

function renderRound(r){
  if(!r){state.round=null;renderControls();renderBets();return;}
  // Ignore a slow, older response arriving after a newer one.
  if(state.round&&r.serverTime<state.round.serverTime)return;
  state.round=r;state.offset=r.serverTime-Date.now();state.polledAt=r.serverTime;
  $('#roundMeta').textContent=r?`${t('round')} #${r.code}`:t('connecting');$('#proofRound').textContent=`${t('round')} #${r.code}`;
  audio?.phase(r.state);
  if(r.state==='FLYING')audio?.multiplier(r.multiplier);
  if(r.state==='BETTING')audio?.countdown(Math.max(0,(r.bettingEndsAt-r.serverTime)/1000));
  const mine=myBet();
  if(mine?.status==='LOST'&&state.lossRound!==r.id){state.lossRound=r.id;setTimeout(()=>audio?.action('lose'),750);}
  renderControls();renderBets();
  if(mine?.status==='CASHED_OUT'&&state.winRound!==r.id){state.winRound=r.id;winPop(mine.payout,mine.cashoutMultiplier);}
  if(mine?.status==='LOST'||mine?.status==='CASHED_OUT')state.rebetReady=true;
  if(r.state==='BETTING'&&!mine&&state.rebetReady)renderControls();
  const key=`${r.id}:${r.state}:${mine?.status||''}`;
  if(key!==state.roundKey){state.roundKey=key;refreshAccount();loadHistory();}
}

async function refreshMe(){const data=await api('/api/auth/me');state.user=data.user;renderUser();renderControls();}
async function refreshAccount(){
  if(!state.user)return;
  try{const data=await api('/api/account/summary');if(state.user){state.user.credits=data.user.credits;state.summary=data;renderUser();renderInsights();}}catch(_){}
}
// Every request counts against the hosting quota: poll fast only while it matters.
function pollDelay(){
  if(document.hidden)return 15000;
  if(state.offline)return 3000;
  const r=state.round;
  if(r?.state==='FLYING')return 700;
  if(r?.state==='BETTING')return Math.max(300,Math.min(1500,r.bettingEndsAt-serverNow()));
  return 1200;
}
async function poll(){
  state.pollTimer=null;
  try{const r=await api('/api/game/state');state.offline=false;renderRound(r);}
  catch(_){state.offline=true;renderControls();}
  finally{state.pollTimer=setTimeout(poll,pollDelay());}
}
function setAuthMode(mode){
  state.authMode=mode;
  document.querySelectorAll('[data-auth-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.authTab===mode));
  const title=t(mode==='login'?'signIn':'createAccount');
  $('#authTitle').textContent=title;$('#authSubmit').textContent=title;
  $('#pwHint').classList.toggle('hidden',mode==='login');
  $('#password').autocomplete=mode==='login'?'current-password':'new-password';
  $('#password').minLength=mode==='login'?1:10;$('#authMessage').textContent='';
}
async function submitAuth(e){
  e.preventDefault();$('#authSubmit').disabled=true;$('#authMessage').textContent='';
  try{const data=await api(`/api/auth/${state.authMode}`,{method:'POST',body:JSON.stringify({username:$('#username').value.trim(),password:$('#password').value})});
    state.user=data.user;$('#password').value='';closeModal('auth');renderUser();renderControls();refreshAccount();audio?.action('click');toast(t('welcome'));}
  catch(err){$('#authMessage').textContent=err.message;}
  finally{$('#authSubmit').disabled=false;}
}
async function quickCreateAccount(){
  const button=$('#quickAccountBtn');
  button.disabled=true;
  $('#authMessage').textContent='';
  try{
    const data=await api('/api/auth/quick-preview',{method:'POST',body:'{}'});
    state.pendingQuickAccount=data;
    $('#quickLoginId').textContent=data.credentials.username;
    $('#quickPassword').textContent=data.credentials.password;
    openModal('quickAccount');
  }catch(error){
    $('#authMessage').textContent=error.message;
  }finally{
    button.disabled=false;
  }
}
async function confirmQuickAccount(){
  const pending=state.pendingQuickAccount;
  if(!pending)return;
  const button=$('#quickAccountConfirm');
  button.disabled=true;
  $('#quickAccountMessage').textContent='';
  try{
    // This is the point where the account is actually created and the session begins.
    const credentials={
      username:pending.credentials.username,
      password:pending.credentials.password
    };
    let data;
    try{
      data=await api('/api/auth/register',{method:'POST',body:JSON.stringify(credentials)});
    }catch(registerError){
      // If the first response was lost after commit, resume the account instead of stranding it.
      if(!/already in use/i.test(registerError.message))throw registerError;
      data=await api('/api/auth/login',{method:'POST',body:JSON.stringify(credentials)});
    }
    state.user=data.user;
    state.pendingQuickAccount=null;
    $('#quickPassword').textContent='';
    $('#quickLoginId').textContent='';
    closeModal('quickAccount');
    closeModal('auth');
    renderUser();renderControls();refreshAccount();
    audio?.action('click');toast(t('welcome'));
  }catch(error){
    $('#quickAccountMessage').textContent=error.message;
  }finally{
    button.disabled=false;
  }
}
async function copyQuickCredentials(){
  const pending=state.pendingQuickAccount;
  if(!pending)return;
  const value=`Login ID: ${pending.credentials.username}\nPassword: ${pending.credentials.password}`;
  try{
    await navigator.clipboard.writeText(value);
    toast(t('credentialsCopied'));
  }catch(_){
    toast(lang==='ar'?'تعذر النسخ تلقائيًا؛ انسخ البيانات يدويًا.':'Could not copy automatically; copy the details manually.',true);
  }
}

async function placeBet(){
  if(!state.user&&state.round?.state==='BETTING'){quickCreateAccount();return;}
  if($('#betBtn').disabled)return;
  if(window.Site&&Site.mode==='real'&&!Site.termsOk()){Site.goDeposit();return;}
  state.betBusy=true;renderControls();
  try{const data=await api('/api/game/bet',{method:'POST',body:JSON.stringify({stake:Number($('#stake').value),autoCashout:$('#autoCashout').value})});
    state.user.credits=data.user.credits;state.rebetReady=false;store.set('crashlab.stake',$('#stake').value);store.set('crashlab.auto',$('#autoCashout').value);renderUser();renderRound(data.state);audio?.action('bet');toast(t('betToast'));}
  catch(e){toast(e.message,true);}
  finally{state.betBusy=false;renderControls();}
}
async function cashout(){
  if($('#cashoutBtn').disabled)return;
  state.cashBusy=true;renderControls();
  try{const data=await api('/api/game/cashout',{method:'POST',body:'{}'});
    const exit=Number(data.state?.bets?.find(b=>b.isMe)?.cashoutMultiplier||0);if(exit>Number(store.get('crashlab.bestExit')||0))store.set('crashlab.bestExit',String(exit));
    state.user.credits=data.balance;renderUser();renderRound(data.state);renderInsights();audio?.action('cashout');}
  catch(e){toast(e.message,true);}
  finally{state.cashBusy=false;renderControls();}
}
async function showAccount(){
  if(!state.user){setAuthMode('login');openModal('auth');return;}
  openModal('account');$('#accountDetails').textContent=t('loading');
  try{const data=await api('/api/account/summary');state.summary=data;renderInsights();
    const entries=data.ledger.map(x=>`<tr><td>${escapeHtml(x.reason.replaceAll('_',' '))}</td><td dir="ltr">${x.amount>0?'+':''}${money(x.amount)}</td></tr>`).join('');
    $('#accountDetails').innerHTML=`<p><b>${escapeHtml(data.user.username)}</b> · ${t('since')} ${escapeHtml(data.user.created_at)}</p><p><b>${t('playerIdLabel')}:</b> <code dir="ltr">${escapeHtml(data.user.displayId||'—')}</code></p><p>${t('rounds')}: ${Number(data.stats.rounds||0)} &nbsp; ${t('wins')}: ${Number(data.stats.wins||0)}</p><p>${t('net')}: <b dir="ltr">${data.stats.net>0?'+':''}${money(data.stats.net||0)}</b></p><h3>${t('activity')}</h3><table>${entries||`<tr><td>${t('noActivity')}</td></tr>`}</table>`;
  }catch(e){$('#accountDetails').textContent=e.message;}
}

function setLanguage(next){
  lang=next;store.set('crashlab.lang',lang);
  document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
  document.documentElement.dataset.lang=lang;
  document.querySelectorAll('[data-i]').forEach(el=>el.textContent=t(el.dataset.i));
  $('#langToggle').textContent=lang==='ar'?'English':'العربية';
  $('#quickAccountBtn').textContent=t('quickAccount');
  $('#langToggle').setAttribute('aria-label',lang==='ar'?'Switch language to English':'تغيير اللغة إلى العربية');
  $('#autoCashout').placeholder=t('autoOff');
  setAuthMode(state.authMode);renderUser();renderControls();renderBets();renderHistory();renderInsights();
}
async function loadClientConfig(){
  const cfg=await api('/api/config');
  const number=(value,fallback,min,max)=>Number.isFinite(Number(value))&&Number(value)>=min&&Number(value)<=max?Number(value):fallback;
  MIN_BET=number(cfg.minBet,MIN_BET,0.001,1000000);
  MAX_BET=number(cfg.maxBet,MAX_BET,MIN_BET,100000000);
  MAX_MULTIPLIER=number(cfg.maxMultiplier,MAX_MULTIPLIER,1,1000);
  GROWTH_RATE=number(cfg.growthRate,GROWTH_RATE,0.001,10);
  $('#stake').min=String(MIN_BET);$('#stake').max=String(MAX_BET);
  $('#autoCashout').max=String(MAX_MULTIPLIER);
  renderGuides();renderPreview();
}
const updateAudioButton=()=>$('#soundToggle').setAttribute('aria-pressed',String(audio?.enabled===true));
function setMotion(on){document.documentElement.classList.toggle('reduced-motion',on);$('#motionToggle').setAttribute('aria-pressed',String(on));}
function toggleSound(){if(!audio)return;audio.setEnabled(!audio.enabled);audio.unlock();updateAudioButton();}
function setStake(action){
  const current=Number($('#stake').value)||MIN_BET;
  const step=Math.max(MIN_BET,Math.round(current*.25*1000)/1000);
  const value=action==='min'?MIN_BET:action==='decrement'?current-step:action==='increment'?current+step:action==='half'?current/2:action==='double'?current*2:Math.min(MAX_BET,state.user?.credits??MAX_BET);
  $('#stake').value=Math.round(Math.max(MIN_BET,Math.min(MAX_BET,value))*1000)/1000;
  document.querySelectorAll('[data-amount]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.amount)===Number($('#stake').value)));
  renderPreview();
}

$('#userBtn').addEventListener('click',showAccount);
$('#authOpen').addEventListener('click',()=>{setAuthMode('login');openModal('auth');});
$('#logoutBtn').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'});state.user=null;renderUser();renderControls();toast(t('signedOut'));}catch(e){toast(e.message,true);}});
$('#authForm').addEventListener('submit',submitAuth);
$('#quickAccountBtn').addEventListener('click',quickCreateAccount);
$('#quickAccountConfirm').addEventListener('click',confirmQuickAccount);
$('#copyQuickCredentials').addEventListener('click',copyQuickCredentials);
document.querySelectorAll('[data-auth-tab]').forEach(b=>b.addEventListener('click',()=>setAuthMode(b.dataset.authTab)));
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>closeModal(b.dataset.close)));
$('#actionBtn').addEventListener('click',()=>{const mine=myBet();if(state.round?.state==='FLYING'&&mine?.status==='ACTIVE')cashout();else placeBet();});
$('#betBtn').addEventListener('click',placeBet);
$('#cashoutBtn').addEventListener('click',cashout);
$('#demoIntroBtn').addEventListener('click',quickCreateAccount);
document.querySelectorAll('[data-stake]').forEach(b=>b.addEventListener('click',()=>setStake(b.dataset.stake)));
document.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{ $('#stake').value=b.dataset.amount; document.querySelectorAll('[data-amount]').forEach(x=>x.classList.toggle('selected',x===b)); renderPreview(); }));
document.querySelectorAll('[data-auto]').forEach(b=>b.addEventListener('click',()=>$('#autoCashout').value=b.dataset.auto));
$('#stake').addEventListener('input',renderPreview);
$('#autoCashout').addEventListener('input',renderPreview);
$('#soundToggle').addEventListener('click',toggleSound);
$('#motionToggle').addEventListener('click',()=>{const on=!document.documentElement.classList.contains('reduced-motion');setMotion(on);store.set('crashlab.reducedMotion',on?'on':'off');});
$('#langToggle').addEventListener('click',()=>setLanguage(lang==='ar'?'en':'ar'));
$('#fairnessBtn').addEventListener('click',showFairness);
$('#shareRound').addEventListener('click',shareCurrentRound);
$('#refreshHistory').addEventListener('click',loadHistory);
$('#spectatorBtn').addEventListener('click',()=>{state.spectator=!state.spectator;document.documentElement.classList.toggle('spectator-mode',state.spectator);$('#spectatorBtn').setAttribute('aria-pressed',String(state.spectator));});
document.addEventListener('pointerdown',()=>audio?.unlock(),{once:true});
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,textarea,select'))return;
  if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey){toggleSound();return;}
  if(![' ','Enter'].includes(e.key)||e.target.matches('button,a')||document.querySelector('.modal:not(.hidden)'))return;
  e.preventDefault();
  if(state.round?.state==='FLYING'&&myBet()?.status==='ACTIVE')cashout();else placeBet();
});

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.pollTimer){clearTimeout(state.pollTimer);state.pollTimer=null;poll();}});
setMotion(store.get('crashlab.reducedMotion')!=='off');
if(store.get('crashlab.stake'))$('#stake').value=store.get('crashlab.stake');
if(store.get('crashlab.auto'))$('#autoCashout').value=store.get('crashlab.auto');
{const f=(k,fn)=>{const b=document.createElement('button');b.type='button';b.className='stepper half-double';b.textContent=k;b.onclick=()=>{const i=$('#stake');const v=Math.min(5000,Math.max(5,Math.round(fn(Number(i.value)||0)*100)/100));i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));};return b;};const i=$('#stake');i.after(f('½',x=>x/2),f('×2',x=>x*2));}
updateAudioButton();setLanguage(lang);
async function bootstrap(){
  try{await loadClientConfig();}catch(error){console.warn('Using safe local game settings:',error.message);renderGuides();}
  refreshMe().catch(()=>{});loadHistory();poll();frame();
}
bootstrap();
