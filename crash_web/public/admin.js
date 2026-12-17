const $=s=>document.querySelector(s);
const fmt=n=>Number(n||0).toLocaleString('en-US');
const money=n=>Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let pausedByAdmin=false;
let latestReport=null;
async function api(url,options={}){const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json'},...options});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Request failed');return d;}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),2500);}
function fail(e){$('#adminError').textContent=e.message;$('#adminError').classList.remove('hidden');}
async function loadOverview(){
  const d=await api('/api/admin/overview');
  $('#usersTotal').textContent=fmt(d.users.total);$('#usersActive').textContent=`${fmt(d.users.active||0)} active`;
  $('#roundsTotal').textContent=fmt(d.rounds.total);$('#creditsTotal').textContent=money(d.credits.total);
  $('#reserveTotal').textContent=money(d.reserve);
  $('#integrityState').textContent=d.integrityOk?`${money(d.availableReserve)} liquid · ${money(d.reservedLiability)} committed`:'MISMATCH — review virtual reserve ledger';
  $('#integrityState').classList.toggle('integrity-error',!d.integrityOk);
  $('#opsState').textContent=d.game.state;
  $('#opsPlayers').textContent=fmt(d.users.active||0);
  $('#opsReserve').textContent=money(d.availableReserve);
  pausedByAdmin=!!d.game.pausedByAdmin;
  $('#gameState').textContent=d.game.state;
  $('#gameControlButton').textContent=pausedByAdmin?'RESUME SIMULATOR':'STOP AFTER ROUND';
  $('#gameControlNote').textContent=pausedByAdmin?'New rounds are paused. Resume to start the next flight.':'The current flight and result display will finish before the simulator pauses.';
  $('#gameControlButton').classList.toggle('control-resume',pausedByAdmin);
}
async function loadUsers(){
  const q=encodeURIComponent($('#userSearch').value.trim());const d=await api('/api/admin/users?q='+q);
  $('#userRows').innerHTML=d.users.map(u=>`<tr><td>${esc(u.username)} <span class="muted">#${u.id}</span></td><td>${money(u.credits)} CR</td><td><span class="status-pill ${u.is_active?'':'off'}">${u.is_active?'ACTIVE':'SUSPENDED'}</span></td><td>${esc(u.created_at)}</td><td><button data-view="${u.id}" data-name="${esc(u.username)}">DETAILS</button><button data-credit="${u.id}" data-name="${esc(u.username)}">CREDITS</button><button data-status="${u.id}" data-active="${u.is_active?0:1}">${u.is_active?'SUSPEND':'ACTIVATE'}</button></td></tr>`).join('')||'<tr><td colspan="5">No players found.</td></tr>';
}
async function loadAudit(){const d=await api('/api/admin/audit');$('#auditRows').innerHTML=d.entries.map(x=>`<tr><td>${esc(x.created_at)}</td><td>${esc(x.admin)}</td><td>${esc(x.action)}</td><td>${esc(x.target||'—')}</td><td>${esc(x.details)}</td></tr>`).join('')||'<tr><td colspan="5">No admin actions recorded.</td></tr>';}
$('#userRows').addEventListener('click',async e=>{
  const v=e.target.closest('[data-view]'),c=e.target.closest('[data-credit]'),s=e.target.closest('[data-status]');
  if(v){$('#userTitle').textContent=v.dataset.name;$('#userDetails').textContent='Loading…';$('#userModal').classList.remove('hidden');try{const d=await api(`/api/admin/users/${v.dataset.view}`);$('#userDetails').innerHTML=`<p><b>${esc(d.user.username)}</b> · ${d.user.is_active?'ACTIVE':'SUSPENDED'} · ${money(d.user.credits)} CR</p><p>Bets: ${fmt(d.stats.bets)} &nbsp; Wins: ${fmt(d.stats.wins)} &nbsp; Staked: ${money(d.stats.staked)} CR &nbsp; Net: ${d.stats.net>=0?'+':''}${money(d.stats.net)} CR</p><h3>Credit activity</h3><table>${d.ledger.map(x=>`<tr><td>${esc(x.reason)}</td><td>${x.amount>=0?'+':''}${money(x.amount)} CR</td><td>${esc(x.created_at)}</td></tr>`).join('')||'<tr><td>No activity</td></tr>'}</table>`;}catch(err){$('#userDetails').textContent=err.message;}return;}
  if(c){$('#targetId').value=c.dataset.credit;$('#creditTitle').textContent=`Adjust ${c.dataset.name}`;$('#creditForm').reset();$('#targetId').value=c.dataset.credit;$('#creditModal').classList.remove('hidden');}
  if(s){try{await api(`/api/admin/users/${s.dataset.status}/status`,{method:'POST',body:JSON.stringify({active:s.dataset.active==='1'})});await Promise.all([loadUsers(),loadOverview()]);toast('Player status updated');}catch(err){toast(err.message);}}
});
$('#creditForm').addEventListener('submit',async e=>{
  e.preventDefault();
  try{await api(`/api/admin/users/${$('#targetId').value}/credits`,{method:'POST',body:JSON.stringify({amount:Number($('#creditAmount').value),reason:$('#creditReason').value})});$('#creditModal').classList.add('hidden');await Promise.all([loadUsers(),loadOverview(),loadAudit()]);toast('Demo credits adjusted and logged');}
  catch(err){$('#creditMessage').textContent=err.message;}
});
document.querySelectorAll('[data-close]').forEach(x=>x.addEventListener('click',()=>$('#creditModal').classList.add('hidden')));
$('#userSearch').addEventListener('input',()=>{clearTimeout(window.searchTimer);window.searchTimer=setTimeout(()=>loadUsers().catch(fail),250);});
$('#refreshAdmin').addEventListener('click',async()=>{try{await Promise.all([loadOverview(),loadUsers(),loadAudit()]);toast('Dashboard refreshed');}catch(e){fail(e);}});
async function loadReport(){
  const q=new URLSearchParams();if($('#reportFrom').value)q.set('from',$('#reportFrom').value);if($('#reportTo').value)q.set('to',$('#reportTo').value);
  latestReport=await api('/api/admin/report?'+q);const s=latestReport.summary;
  $('#reportRounds').textContent=fmt(s.rounds);$('#reportBets').textContent=fmt(s.bets);$('#reportStaked').textContent=money(s.staked);$('#reportPaid').textContent=money(s.paid);$('#reportAverage').textContent=Number(s.averageCrash||0).toFixed(2)+'×';$('#reportHighest').textContent=Number(s.highestCrash||0).toFixed(2)+'×';
  $('#reportPlayers').innerHTML=latestReport.players.map(x=>`<tr><td>${esc(x.username)}</td><td>${fmt(x.bets)}</td><td>${money(x.staked)} CR</td><td class="${x.net>=0?'net-positive':''}">${x.net>=0?'+':''}${money(x.net)} CR</td></tr>`).join('')||'<tr><td colspan="4">No player activity in this range.</td></tr>';
  $('#reportDaily').innerHTML=latestReport.daily.map(x=>`<tr><td>${esc(x.day)}</td><td>${fmt(x.rounds)}</td><td>${fmt(x.bets)}</td><td>${money(x.staked)} CR</td></tr>`).join('')||'<tr><td colspan="4">No daily activity in this range.</td></tr>';
}
$('#loadReport').addEventListener('click',()=>loadReport().catch(fail));
$('#exportReport').addEventListener('click',()=>{if(!latestReport){toast('Run a report first');return;}const rows=[['PLAYER','BETS','STAKED','NET'],...latestReport.players.map(x=>[x.username,x.bets,x.staked,x.net])];const csv=rows.map(r=>r.map(x=>`"${String(x).replaceAll('"','""')}"`).join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='crash-lab-player-report.csv';a.click();URL.revokeObjectURL(a.href);});
document.querySelectorAll('[data-close-user]').forEach(x=>x.addEventListener('click',()=>$('#userModal').classList.add('hidden')));
$('#adminLogout').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'});location.href='/';}catch(e){toast(e.message);}});
$('#gameControlButton').addEventListener('click',async()=>{
  $('#gameControlButton').disabled=true;
  try{const next=!pausedByAdmin;await api('/api/admin/game/pause',{method:'POST',body:JSON.stringify({paused:next})});await loadOverview();toast(next?'Simulation will pause after this round.':'Simulation resumed.');}
  catch(e){toast(e.message);}
  finally{$('#gameControlButton').disabled=false;}
});
(async()=>{try{const me=await api('/api/auth/me');if(!me.user||me.user.role!=='admin'){location.href='/';return;}await Promise.all([loadOverview(),loadUsers(),loadAudit(),loadReport()]);}catch(e){fail(e);}})();
