
const { createClient } = supabase;
const cfg = window.APP_CONFIG || {};
const content = document.getElementById('content');
const loginView = document.getElementById('loginView');
const appView = document.getElementById('appView');
const loginError = document.getElementById('loginError');
const pageTitle = document.getElementById('pageTitle');
const pageSubtitle = document.getElementById('pageSubtitle');
let sb = null;
let currentPage = 'dashboard';
let visitUserId = null;
let visitRequestInProgress = false;

// Supabase decide si han transcurrido 30 minutos desde la última visita.
// No se registran páginas individuales ni renovaciones de token.
async function recordAppVisit(){
  if(!sb || !visitUserId || document.visibilityState !== 'visible' || visitRequestInProgress) return;
  visitRequestInProgress = true;
  try {
    const {error} = await sb.rpc('registrar_visita_estadisticas');
    if(error) console.warn('No se pudo registrar la visita:', error.message);
  } catch(error) {
    console.warn('No se pudo registrar la visita:', error);
  } finally {
    visitRequestInProgress = false;
  }
}
document.addEventListener('visibilitychange', ()=>{
  if(document.visibilityState === 'visible') void recordAppVisit();
});
window.addEventListener('pageshow', event=>{
  if(event.persisted) void recordAppVisit();
});

function configured(){
  return cfg.SUPABASE_URL && cfg.SUPABASE_KEY &&
    !cfg.SUPABASE_URL.includes('PEGA_AQUI') &&
    !cfg.SUPABASE_KEY.includes('PEGA_AQUI');
}
function initClient(){
  if(!configured()) return false;
  sb = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
  });
  return true;
}
function esc(v){
  if(v===null || v===undefined) return '';
  return String(v).replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
}
function n(v){ return v===null || v===undefined ? '—' : v; }
function roleCells(r){
  return `<td>${n(r.cuartos_jugados)}</td><td>${n(r.cuartos_portera)}</td><td>${n(r.cuartos_campo)}</td><td>${n(r.cuartos_sin_posicion)}</td>`;
}
function roleLegend(rows){
  const inferred=rows.some(r=>Number(r.cuartos_inferidos)>0);
  return `<p class="muted role-legend">CJ: cuartos jugados · CP: portera · CC: campo · SP: sin posición identificada.${inferred?' El histórico incluye posiciones inferidas a partir de las paradas; pendientes de confirmar.':''} Las medias solo usan cuartos con posición asignada.</p>`;
}
function rivalForPlayer(g){
  const isOwn = v => ['KUKULLAGA','KUKULLAGA ETXEBARRI 2017'].includes(String(v||'').trim().toUpperCase());
  if(isOwn(g.equipo) && !isOwn(g.rival)) return g.rival;
  if(isOwn(g.rival) && !isOwn(g.equipo)) return g.equipo;
  return g.rival_kukullaga || '—';
}
const rankStyles=document.createElement('style');
rankStyles.textContent=`.ranking-grid>div{min-width:0}.rank-table{min-width:0;width:100%;table-layout:auto;font-size:13px}.rank-table th,.rank-table td{padding:8px 5px;white-space:nowrap}.rank-table th:first-child,.rank-table td:first-child{width:1%;padding-right:3px;padding-left:8px;text-align:left}.rank-table th:nth-child(2),.rank-table td:nth-child(2){text-align:left;padding-left:4px;white-space:normal;overflow-wrap:normal;width:99%}.rank-table th:last-child,.rank-table td:last-child{padding-right:9px}.role-legend{font-size:12px;margin:10px 0 12px}.ranking-grid{grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:1050px){.ranking-grid{grid-template-columns:1fr}}`;
document.head.appendChild(rankStyles);
function pct(v){ return v===null || v===undefined ? '—' : `${v}%`; }
function fmtDate(v){
  if(!v) return '—';
  const [y,m,d]=v.split('-'); return `${d}/${m}/${y}`;
}
function toast(msg){
  const t=document.getElementById('toast'); t.textContent=msg;t.classList.remove('hidden');
  setTimeout(()=>t.classList.add('hidden'),2500);
}

function sortMatchesOldestFirst(rows){
  return [...rows].sort((a,b)=>{
    const fa = a.fecha || '';
    const fb = b.fecha || '';
    if(fa !== fb) return fa.localeCompare(fb); // YYYY-MM-DD: antiguo -> reciente
    return (Number(a.partido_id)||0) - (Number(b.partido_id)||0);
  });
}

async function query(view, select='*', filters=[]){
  let q=sb.from(view).select(select);
  for(const [op,col,val] of filters) q=q[op](col,val);
  const {data,error}=await q;
  if(error) throw error;
  return data||[];
}
function setPageMeta(title, subtitle=''){
  pageTitle.textContent=title; pageSubtitle.textContent=subtitle;
}
function loading(){ content.innerHTML='<div class="card empty">Cargando datos…</div>'; }
function fail(err){
  console.error(err);
  content.innerHTML=`<div class="card"><strong>Error al consultar Supabase</strong><p class="error">${esc(err.message||err)}</p><p class="muted">Revisa permisos RLS, nombres de vistas y configuración.</p></div>`;
}
function statCard(label,value){ return `<div class="card kpi"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`; }

async function showDashboard(){
  currentPage='dashboard'; setPageMeta('Resumen','Visión general de los datos cargados'); loading();
  try{
    const [matches, ranking]=await Promise.all([
      query('v_partidos_resumen'),
      query('v_ranking_general')
    ]);
    const totalGoals=ranking.reduce((a,r)=>a+(Number(r.goles)||0),0);
    const totalShots=ranking.reduce((a,r)=>a+(Number(r.lanzamientos)||0),0);
    const accuracy=totalShots ? (100*totalGoals/totalShots).toFixed(1)+'%' : '—';
    const leader=[...ranking].sort((a,b)=>(b.goles||0)-(a.goles||0))[0];

    content.innerHTML=`
      <div class="grid cards">
        ${statCard('Partidos',matches.length)}
        ${statCard('Goles',totalGoals)}
        ${statCard('Lanzamientos',totalShots)}
        ${statCard('% tiro equipo',accuracy)}
      </div>
      <div class="two-col">
        <div>
          <div class="section-title"><h3>Últimos partidos</h3></div>
          ${renderMatches(sortMatchesOldestFirst(matches).slice(0,5))}
        </div>
        <div>
          <div class="section-title"><h3>Goleadoras</h3></div>
          ${renderBars(ranking,'goles')}
        </div>
      </div>`;
  }catch(e){fail(e)}
}
function renderMatches(rows){
  if(!rows.length) return '<div class="card empty">No hay partidos.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Partido</th><th>Resultado</th><th>Cuartos</th></tr></thead><tbody>
    ${rows.map(r=>`<tr class="clickable" onclick="showMatch(${Number(r.partido_id)})">
      <td>${fmtDate(r.fecha)}</td><td>${esc(r.equipo)} - ${esc(r.rival)}</td>
      <td>${n(r.resultado_equipo)} - ${n(r.resultado_rival)}</td><td>${n(r.cuartos_registrados)}</td>
    </tr>`).join('')}
  </tbody></table></div>`;
}
function renderBars(rows,key){
  const sorted=[...rows].sort((a,b)=>(Number(b[key])||0)-(Number(a[key])||0)).slice(0,7);
  const max=Math.max(1,...sorted.map(r=>Number(r[key])||0));
  return `<div class="card bar-list">${sorted.map(r=>`
    <div class="bar-row"><span>${esc(r.jugadora)}</span>
      <div class="bar"><i style="width:${100*(Number(r[key])||0)/max}%"></i></div>
      <strong>${n(r[key])}</strong>
    </div>`).join('')}</div>`;
}
async function showMatches(){
  currentPage='partidos'; setPageMeta('Partidos','Consulta y detalle por partido'); loading();
  try{
    let rows=await query('v_partidos_resumen');
    // Orden: partido más antiguo arriba, más reciente abajo
    rows = sortMatchesOldestFirst(rows);
    content.innerHTML=`<div class="section-title"><h3>${rows.length} partidos</h3></div>${renderMatches(rows)}`;
  }catch(e){fail(e)}
}
function renderScoreboard(m){
  return `
    <div class="scoreboard">
      <div class="scoreboard-inner">
        <div>
          <div class="club-name">${esc(m.equipo)}</div>
          <div class="score-number">${n(m.resultado_equipo)}</div>
        </div>
        <div class="score-sep">—</div>
        <div>
          <div class="club-name">${esc(m.rival)}</div>
          <div class="score-number">${n(m.resultado_rival)}</div>
        </div>
      </div>
      <div class="score-date">${fmtDate(m.fecha)}</div>
    </div>`;
}

function renderQuarterBreakdown(rows){
  if(!rows.length) return '<div class="card empty">No hay detalle por cuartos.</div>';
  const m = rows[0];
  rows.sort((a,b)=>a.cuarto-b.cuarto);

  return `<div class="table-wrap"><table><thead><tr>
    <th>Cuarto</th>
    <th>${esc(m.equipo)}</th>
    <th>${esc(m.rival)}</th>
    <th>0–3 min</th>
    <th>3–6 min</th>
    <th>6–10 min</th>
    <th>Dato</th>
  </tr></thead><tbody>
    ${rows.map(r=>`<tr>
      <td>${n(r.cuarto)}</td>
      <td>${n(r.goles_cuarto_equipo)}</td>
      <td>${n(r.goles_cuarto_rival)}</td>
      <td>${n(r.equipo_0_3)} – ${n(r.rival_0_3)}</td>
      <td>${n(r.equipo_3_6)} – ${n(r.rival_3_6)}</td>
      <td>${n(r.equipo_6_10)} – ${n(r.rival_6_10)}</td>
      <td><span class="badge ${r.estimado?'bad':'good'}">${r.estimado?'Estimado':'Real'}</span></td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

async function showMatch(id){
  setPageMeta('Detalle del partido','Marcador, cuartos y estadísticas individuales'); loading();
  try{
    const [m,totals,detail,scoreDetail]=await Promise.all([
      query('v_partidos_resumen','*',[['eq','partido_id',id]]),
      query('v_totales_jugadora_partido_posicion','*',[['eq','partido_id',id]]),
      query('v_estadisticas_partido_detalle','*',[['eq','partido_id',id]]),
      query('v_marcador_partido_detalle','*',[['eq','partido_id',id]])
    ]);
    if(!m.length){
      content.innerHTML='<div class="card empty">Partido no encontrado.</div>';
      return;
    }
    const p=m[0];
    totals.sort((a,b)=>(b.goles||0)-(a.goles||0));

    content.innerHTML=`
      <button class="secondary back" onclick="showMatches()">← Volver a partidos</button>

      ${renderScoreboard(p)}

      <div class="section-title"><h3>Resultado por cuartos y tramos</h3></div>
      ${renderQuarterBreakdown(scoreDetail)}

      <div class="section-title"><h3>Totales por jugadora</h3></div>
      ${roleLegend(totals)}${renderPlayerTotals(totals)}

      <div class="section-title"><h3>Detalle por cuarto</h3></div>
      ${renderDetail(detail)}
    `;
  }catch(e){fail(e)}
}
function renderPlayerTotals(rows){
  return `<div class="table-wrap"><table><thead><tr>
    <th>Jugadora</th><th>CJ</th><th>CP</th><th>CC</th><th>SP</th><th>Goles</th><th>Fallados</th><th>Lanz.</th><th>%</th><th>Robos</th><th>Pérdidas</th><th>Paradas</th>
  </tr></thead><tbody>${rows.map(r=>`<tr>
    <td>${esc(r.jugadora)}</td>${roleCells(r)}<td>${n(r.goles)}</td><td>${n(r.tiros_fallados)}</td>
    <td>${n(r.lanzamientos)}</td><td>${pct(r.porcentaje_tiro)}</td><td>${n(r.rob)}</td><td>${n(r.perdidas)}</td><td>${n(r.par)}</td>
  </tr>`).join('')}</tbody></table></div>`;
}
function renderDetail(rows){
  rows.sort((a,b)=>(a.cuarto-b.cuarto)||a.jugadora.localeCompare(b.jugadora));
  return `<div class="table-wrap"><table><thead><tr>
    <th>Cuarto</th><th>Jugadora</th><th>PE</th><th>ROB</th><th>DOB</th><th>PAS</th><th>Fallados</th><th>Goles</th><th>Lanz.</th><th>%</th><th>PAR</th>
  </tr></thead><tbody>${rows.map(r=>`<tr>
    <td>${n(r.cuarto)}</td><td>${esc(r.jugadora)}</td><td>${n(r.pe)}</td><td>${n(r.rob)}</td><td>${n(r.dob)}</td>
    <td>${n(r.pas)}</td><td>${n(r.tiros_fallados)}</td><td>${n(r.goles)}</td><td>${n(r.lanzamientos)}</td>
    <td>${pct(r.porcentaje_tiro)}</td><td>${n(r.par)}</td>
  </tr>`).join('')}</tbody></table></div>`;
}
async function showPlayers(){
  currentPage='jugadoras'; setPageMeta('Jugadoras','Acumulados de todos los partidos cargados'); loading();
  try{
    const rows=await query('v_totales_jugadora_general_posicion');
    rows.sort((a,b)=>a.jugadora.localeCompare(b.jugadora));
    content.innerHTML=`${roleLegend(rows)}<div class="table-wrap"><table><thead><tr>
      <th>Jugadora</th><th>Partidos</th><th>CJ</th><th>CP</th><th>CC</th><th>SP</th><th>Goles</th><th>Lanz.</th><th>% tiro</th><th>Robos</th><th>Pérdidas</th><th>Paradas</th>
    </tr></thead><tbody>${rows.map(r=>`<tr class="clickable" onclick="showPlayer(${Number(r.jugadora_id)})">
      <td>${esc(r.jugadora)}</td><td>${n(r.partidos_jugados)}</td>${roleCells(r)}<td>${n(r.goles)}</td>
      <td>${n(r.lanzamientos)}</td><td>${pct(r.porcentaje_tiro)}</td><td>${n(r.rob)}</td><td>${n(r.perdidas)}</td><td>${n(r.par)}</td>
    </tr>`).join('')}</tbody></table></div>`;
  }catch(e){fail(e)}
}
async function showPlayer(id){
  setPageMeta('Ficha de jugadora','Evolución partido a partido'); loading();
  try{
    const [general, games]=await Promise.all([
      query('v_totales_jugadora_general_posicion','*',[['eq','jugadora_id',id]]),
      query('v_totales_jugadora_partido_posicion','*',[['eq','jugadora_id',id]])
    ]);
    if(!general.length){content.innerHTML='<div class="card empty">Jugadora no encontrada.</div>';return}
    const r=general[0];
    games.sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''));
    content.innerHTML=`
      <button class="secondary back" onclick="showPlayers()">← Volver a jugadoras</button>
      <div class="section-title"><h3>${esc(r.jugadora)}</h3></div>
      <div class="grid cards">
        ${statCard('Partidos',n(r.partidos_jugados))}
        ${statCard('Goles',n(r.goles))}
        ${statCard('Lanzamientos',n(r.lanzamientos))}
        ${statCard('% tiro',pct(r.porcentaje_tiro))}
        ${statCard('Robos',n(r.rob))}
        ${statCard('Pérdidas',n(r.perdidas))}
        ${statCard('Paradas',n(r.par))}
        ${statCard('Cuartos',n(r.cuartos_jugados))}
        ${statCard('Cuartos de portera',n(r.cuartos_portera))}
        ${statCard('Cuartos de campo',n(r.cuartos_campo))}
        ${statCard('Sin posición',n(r.cuartos_sin_posicion))}
        ${statCard('Paradas / CP',n(r.paradas_por_cuarto_portera))}
        ${statCard('Goles / CC',n(r.goles_por_cuarto_campo))}
        ${statCard('Lanzamientos / CC',n(r.lanzamientos_por_cuarto_campo))}
        ${statCard('Robos / CC',n(r.robos_por_cuarto_campo))}
        ${statCard('Pérdidas / CC',n(r.perdidas_por_cuarto_campo))}
      </div>
      ${roleLegend([r])}<div class="section-title"><h3>Partido a partido</h3></div>
      <div class="table-wrap"><table><thead><tr>
        <th>Fecha</th><th>Rival</th><th>CJ</th><th>CP</th><th>CC</th><th>SP</th><th>Goles</th><th>Fallados</th><th>Lanz.</th><th>%</th><th>Robos</th><th>Pérdidas</th>
      </tr></thead><tbody>${games.map(g=>`<tr class="clickable" onclick="showMatch(${Number(g.partido_id)})">
        <td>${fmtDate(g.fecha)}</td><td>${esc(rivalForPlayer(g))}</td>${roleCells(g)}<td>${n(g.goles)}</td>
        <td>${n(g.tiros_fallados)}</td><td>${n(g.lanzamientos)}</td><td>${pct(g.porcentaje_tiro)}</td>
        <td>${n(g.rob)}</td><td>${n(g.perdidas)}</td>
      </tr>`).join('')}</tbody></table></div>`;
  }catch(e){fail(e)}
}
async function showRankings(){
  currentPage='rankings'; setPageMeta('Rankings','Comparativas acumuladas'); loading();
  try{
    const rows=await query('v_ranking_general_posicion');
    const block=(title,html)=>`<div><div class="section-title"><h3>${title}</h3></div>${html}</div>`;
    content.innerHTML=`${roleLegend(rows)}
      <div class="two-col ranking-grid">
        ${block('Máximas goleadoras',rankingTable(rows,'ranking_goles','goles','Goles',false,'goles_por_cuarto_campo','G/CC'))}
        ${block('Máximas lanzadoras',rankingTable(rows,'ranking_lanzamientos','lanzamientos','Lanz.',false,'lanzamientos_por_cuarto_campo','L/CC'))}
        ${block('Mejor % tiro',rankingTable(rows,'ranking_porcentaje_tiro','porcentaje_tiro','% tiro',true))}
        ${block('Más robos',rankingTable(rows,'ranking_robos','rob','Robos',false,'robos_por_cuarto_campo','R/CC'))}
        ${block('Menos pérdidas',rankingTable(rows,'ranking_menos_perdidas','perdidas','Pérdidas',false,'perdidas_por_cuarto_campo','P/CC'))}
        ${block('Más pérdidas',rankingTable(rows,'ranking_mas_perdidas','perdidas','Pérdidas',false,'perdidas_por_cuarto_campo','P/CC'))}
        ${block('Más paradas',rankingTable(rows.filter(r=>Number(r.cuartos_portera)>0 || Number(r.par)>0),'ranking_paradas','par','Paradas',false,'paradas_por_cuarto_portera','PAR/CP'))}
        ${block('Mejor media de paradas por cuarto',averageRanking(rows,'paradas_por_cuarto_portera','PAR/CP'))}
        ${block('Mejor media de goles por cuarto de campo',averageRanking(rows,'goles_por_cuarto_campo','G/CC'))}
      </div>`;
  }catch(e){fail(e)}
}
function rankingTable(rows,rankKey,valueKey,label,isPct=false,avgKey=null,avgLabel=''){
  const sorted=[...rows].sort((a,b)=>(a[rankKey]??999)-(b[rankKey]??999)||a.jugadora.localeCompare(b.jugadora));
  if(!sorted.length) return '<div class="card empty">Sin datos suficientes.</div>';
  return `<div class="table-wrap"><table class="rank-table"><thead><tr><th>#</th><th>Jugadora</th><th>CJ</th><th>CP</th><th>CC</th><th>SP</th><th>${label}</th>${avgKey?`<th>${avgLabel}</th>`:''}</tr></thead><tbody>
  ${sorted.map(r=>`<tr><td class="rank-number">${n(r[rankKey])}</td><td>${esc(r.jugadora)}</td>${roleCells(r)}<td>${isPct?pct(r[valueKey]):n(r[valueKey])}</td>${avgKey?`<td>${n(r[avgKey])}</td>`:''}</tr>`).join('')}
  </tbody></table></div>`;
}
function averageRanking(rows,key,label){
  const sorted=rows.filter(r=>r[key]!==null&&r[key]!==undefined).sort((a,b)=>Number(b[key])-Number(a[key])||a.jugadora.localeCompare(b.jugadora));
  let rank=0, previous=null;
  const ranked=sorted.map(r=>{const value=Number(r[key]);if(previous===null||value!==previous)rank++;previous=value;return {...r,rank_media:rank};});
  return rankingTable(ranked,'rank_media',key,label);
}
async function route(page){
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
  if(page==='dashboard') return showDashboard();
  if(page==='partidos') return showMatches();
  if(page==='jugadoras') return showPlayers();
  if(page==='rankings') return showRankings();
}
async function setSessionUI(session){
  if(session){
    const newUser = visitUserId !== session.user.id;
    visitUserId = session.user.id;
    loginView.classList.add('hidden'); appView.classList.remove('hidden');
    document.getElementById('userEmail').textContent=session.user.email||'';
    if(newUser){
      void recordAppVisit();
      await route(currentPage);
    }
  }else{
    visitUserId = null;
    appView.classList.add('hidden'); loginView.classList.remove('hidden');
  }
}
document.querySelectorAll('.nav-btn').forEach(b=>b.addEventListener('click',()=>route(b.dataset.page)));
document.getElementById('refreshBtn').addEventListener('click',()=>route(currentPage));
document.getElementById('loginForm').addEventListener('submit',async e=>{
  e.preventDefault(); loginError.textContent='';
  if(!sb){loginError.textContent='Falta configurar config.js';return}
  const email=document.getElementById('email').value.trim();
  const password=document.getElementById('password').value;
  const {error}=await sb.auth.signInWithPassword({email,password});
  if(error) loginError.textContent=error.message;
});
document.getElementById('logoutBtn').addEventListener('click',()=>sb.auth.signOut());

(async function start(){
  if(!initClient()){
    loginError.textContent='Primero configura SUPABASE_URL y SUPABASE_KEY en config.js.';
    return;
  }
  const {data:{session}}=await sb.auth.getSession();
  await setSessionUI(session);
  sb.auth.onAuthStateChange((_event,session)=>{
    // Evitar llamadas asíncronas a Supabase dentro del callback de Auth.
    setTimeout(()=>{ void setSessionUI(session); },0);
  });
})();
