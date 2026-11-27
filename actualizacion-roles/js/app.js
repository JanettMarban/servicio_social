const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const nowT=()=>{const d=new Date();return pad(d.getHours())+':'+pad(d.getMinutes())};
const toMin=t=>{const [h,m]=t.split(':').map(Number);return h*60+m};
const dur=r=>r.salida?toMin(r.salida)-toMin(r.entrada):0;
const fmt=m=>{m=Math.round(+m||0);return Math.floor(m/60)+' h '+pad(m%60)+' min'};
const esc=t=>String(t==null?'':t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fdate=d=>new Date(d+'T12:00').toLocaleDateString('es',{day:'2-digit',month:'short',year:'numeric'}).replace('.','');
const ROL={alumno:'Servicio social',jefe:'Jefe inmediato',admin:'Administrador'};
let U=null,P=null,D=null,MOUNTED='';

async function api(a,b){
  const r=await fetch('api.php?action='+a,{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(b||{})});
  const j=await r.json().catch(()=>({error:'Respuesta no válida del servidor'}));
  if(!r.ok||j.error){const e=new Error(j.error||'Error de conexión');e.code=r.status;throw e}
  return j;
}
const toast=t=>{$('toast').textContent=t||''};
function show(v){['auth','perfil','app'].forEach(x=>$(x).hidden=x!==v);toast('')}
function toLogin(m){U=P=D=null;MOUNTED='';document.querySelector('main').classList.remove('wide');$('who').innerHTML='';show('auth');toast(m||'')}

/* ---------- componentes ---------- */
const bar=(m,meta)=>{const pct=Math.min(100,m/60/meta*100);return `<div class="track"><i style="width:${pct}%"></i></div><small>${Math.floor(pct)}% · ${m>=meta*60?'meta cumplida':'faltan '+fmt(meta*60-m)}</small>`};
const est=r=>r.salida?`<span class="est ${r.estado}">${{pendiente:'Pendiente',aprobado:'Aprobado',rechazado:'Rechazado'}[r.estado]}</span>`:'<span class="est pendiente">En curso</span>';
const cmt=r=>r.comentario?`<span class="cmt">${esc(r.comentario)}</span>`:'';
const T=(c,h,rows,empty)=>rows.length?`<div class="list"><div class="t h" style="--c:${c}">${h.map(x=>`<span>${x}</span>`).join('')}</div>${rows.map(r=>`<div class="t" style="--c:${c}">${r.map(x=>`<span>${x}</span>`).join('')}</div>`).join('')}</div>`:`<p class="empty">${empty}</p>`;
const TABS=items=>`<div class="tabs" role="tablist">${items.map((t,i)=>`<button class="tab${i?'':' on'}" data-act="tab" data-tab="${t[0]}" id="tb-${t[0]}">${t[1]}</button>`).join('')}</div>`;
function showTab(n){document.querySelectorAll('#app .tab').forEach(b=>b.classList.toggle('on',b.dataset.tab===n));document.querySelectorAll('#app .pane').forEach(p=>p.hidden=p.id!=='t-'+n)}
const decide=r=>`<span class="actions"><button class="sm ok" data-act="aprobar" data-id="${r.id}">Aprobar</button><button class="sm no" data-act="rechazar" data-id="${r.id}">Rechazar</button></span>`;

/* ---------- vistas ---------- */
const MOUNT={},PAINT={};

MOUNT.alumno=()=>`
<div class="panel"><h2>Registrar horas</h2>
  <div class="row" style="margin-top:10px">
    <label>Fecha<input type="date" id="rf" value="${today()}"></label>
    <label>Hora de entrada<span class="field"><input type="time" id="re"><button class="now" type="button" data-act="ahora" data-t="re">Ahora</button></span></label>
    <label>Hora de salida<span class="field"><input type="time" id="rs"><button class="now" type="button" data-act="ahora" data-t="rs">Ahora</button></span></label>
    <button class="btn" data-act="reg_add">Registrar</button>
  </div>
  <p class="sub" style="margin-top:8px">Tu jefe inmediato debe aprobar cada registro para que cuente en tu acumulado.</p>
</div>
<div class="panel"><div class="bar"><h2>Mi avance</h2><a href="#" data-act="perfil_edit">Editar mis datos</a></div><div id="a-res"></div></div>
<div class="panel"><h2>Mis registros</h2><div id="a-list"></div></div>`;
PAINT.alumno=()=>{
  const s=D.alumnos[0];if(!s)return;
  $('a-res').innerHTML=`<div class="datos"><div><small>Nombre</small><b>${esc(s.nombre)}</b></div><div><small>Matrícula</small><b>${esc(s.matricula)}</b></div><div><small>Carrera</small><b>${esc(s.carrera)}</b></div><div><small>Periodo</small><b>${fdate(s.inicio)} – ${fdate(s.fin)}</b></div><div><small>Jefe inmediato</small><b>${esc(s.jefe||'sin asignar')}</b></div></div>
  <div class="kpis"><div class="kpi"><b>${fmt(s.aprobados)}</b><span>Horas aprobadas</span></div><div class="kpi"><b>${fmt(s.pendientes)}</b><span>Por aprobar</span></div><div class="kpi"><b>${+s.meta} h</b><span>Horas requeridas</span></div></div>
  <div style="margin-top:12px">${bar(+s.aprobados,+s.meta)}</div>`;
  $('a-list').innerHTML=T('110px 70px 120px 90px minmax(130px,1fr) 50px',['Fecha','Entrada','Salida','Horas','Estado',''],
    D.registros.map(r=>[fdate(r.fecha),r.entrada,r.salida||`<button class="sm" data-act="reg_out" data-id="${r.id}">Marcar salida</button>`,r.salida?fmt(dur(r)):'—',est(r)+cmt(r),
      r.estado==='aprobado'?'':`<button class="x" data-act="reg_del" data-id="${r.id}" aria-label="Eliminar registro">×</button>`]),'Aún no tienes registros.');
};

MOUNT.jefe=()=>`<div class="panel">${TABS([['pend','Por aprobar'],['alum','Mis alumnos'],['hist','Historial']])}
  <div class="pane" id="t-pend"></div><div class="pane" id="t-alum" hidden></div><div class="pane" id="t-hist" hidden></div></div>`;
PAINT.jefe=()=>{
  const pend=D.registros.filter(r=>r.estado==='pendiente'&&r.salida);
  $('tb-pend').textContent='Por aprobar'+(pend.length?` (${pend.length})`:'');
  $('t-pend').innerHTML=T('minmax(120px,1.2fr) 110px 70px 70px 90px 170px',['Alumno','Fecha','Entrada','Salida','Horas',''],
    pend.map(r=>[esc(r.alumno),fdate(r.fecha),r.entrada,r.salida,fmt(dur(r)),decide(r)]),'No hay registros por aprobar.');
  $('t-alum').innerHTML=T('minmax(130px,1.2fr) 100px 150px 100px 100px minmax(150px,1.2fr)',['Alumno','Matrícula','Periodo','Aprobadas','Por aprobar','Avance'],
    D.alumnos.map(s=>[esc(s.nombre),esc(s.matricula),`${fdate(s.inicio)} – ${fdate(s.fin)}`,`<b>${fmt(s.aprobados)}</b>`,fmt(s.pendientes),bar(+s.aprobados,+s.meta)]),'Aún no tienes alumnos asignados.');
  $('t-hist').innerHTML=T('minmax(120px,1.2fr) 110px 120px 90px minmax(130px,1fr)',['Alumno','Fecha','Horario','Horas','Estado'],
    D.registros.filter(r=>r.estado!=='pendiente').map(r=>[esc(r.alumno),fdate(r.fecha),`${r.entrada} – ${r.salida}`,fmt(dur(r)),est(r)+cmt(r)]),'Todavía no has revisado registros.');
};

MOUNT.admin=()=>`<div class="panel">${TABS([['res','Resumen'],['reg','Registros'],['usr','Usuarios']])}
  <div class="pane" id="t-res"></div>
  <div class="pane" id="t-reg" hidden>
    <div class="filters"><select id="f-al" data-f="1" aria-label="Alumno"></select>
      <select id="f-es" data-f="1" aria-label="Estado"><option value="">Todos los estados</option><option value="pendiente">Pendientes</option><option value="aprobado">Aprobados</option><option value="rechazado">Rechazados</option></select>
      <button class="btn ghost" data-act="csv">Copiar como CSV</button></div>
    <div id="r-list"></div></div>
  <div class="pane" id="t-usr" hidden>
    <h2>Crear usuario</h2><p class="sub">Aquí das de alta jefes y administradores. Los jefes también pueden crear su cuenta desde el inicio de sesión: tú la autorizas aquí. Los alumnos crean su propia cuenta.</p>
    <div class="row" style="margin:10px 0 20px">
      <label>Rol<select id="nr"><option value="jefe">Jefe inmediato</option><option value="admin">Administrador</option></select></label>
      <label>Usuario<input id="nu" autocomplete="off"></label>
      <label>Nombre completo<input id="nn" autocomplete="off"></label>
      <label>Contraseña<input id="np" type="password" autocomplete="new-password"></label>
      <button class="btn" data-act="user_add">Crear</button></div>
    <div id="u-list"></div></div></div>`;
const adminRows=()=>D.registros.filter(r=>(!$('f-al').value||String(r.alumno_id)===$('f-al').value)&&(!$('f-es').value||r.estado===$('f-es').value));
PAINT.admin=()=>{
  const pend=D.registros.filter(r=>r.estado==='pendiente'&&r.salida).length;
  $('tb-reg').textContent='Registros'+(pend?` (${pend} por aprobar)`:'');
  const por=D.usuarios.filter(u=>u.rol==='jefe'&&!+u.activo).length;
  $('tb-usr').textContent='Usuarios'+(por?` (${por} por autorizar)`:'');
  const jopt=j=>D.jefes.map(x=>`<option value="${x.id}"${+x.id===+j?' selected':''}>${esc(x.nombre)}</option>`).join('');
  $('t-res').innerHTML=T('minmax(170px,1.3fr) 100px minmax(190px,1.2fr) 125px 115px minmax(170px,1.2fr)',['Alumno','Matrícula','Jefe inmediato','Aprobadas','Por aprobar','Avance'],
    D.alumnos.map(s=>[`${esc(s.nombre)}<small><br>${fdate(s.inicio)} – ${fdate(s.fin)}</small>`,esc(s.matricula),`<select data-jefe="${s.id}" aria-label="Jefe de ${esc(s.nombre)}">${jopt(s.jefe_id)}</select>`,`<b>${fmt(s.aprobados)}</b>`,fmt(s.pendientes),bar(+s.aprobados,+s.meta)]),'Aún no hay alumnos registrados.');
  const v=$('f-al').value;
  $('f-al').innerHTML='<option value="">Todos los alumnos</option>'+D.alumnos.map(s=>`<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
  $('f-al').value=v;
  $('r-list').innerHTML=T('minmax(120px,1.2fr) 105px 65px 65px 90px minmax(120px,1fr) 190px',['Alumno','Fecha','Entrada','Salida','Horas','Estado',''],
    adminRows().map(r=>[esc(r.alumno),fdate(r.fecha),r.entrada,r.salida||'—',r.salida?fmt(dur(r)):'—',est(r)+cmt(r),
      `<span class="actions">${r.estado==='pendiente'&&r.salida?`<button class="sm ok" data-act="aprobar" data-id="${r.id}">Aprobar</button><button class="sm no" data-act="rechazar" data-id="${r.id}">Rechazar</button>`:''}<button class="x" data-act="reg_del" data-id="${r.id}" aria-label="Eliminar registro">×</button></span>`]),'No hay registros con ese filtro.');
  $('u-list').innerHTML=T('minmax(110px,1fr) minmax(130px,1.2fr) 120px 140px 280px',['Usuario','Nombre','Rol','Estado',''],
    D.usuarios.map(u=>{const por=u.rol==='jefe'&&!+u.activo;return [esc(u.usuario),esc(u.nombre),ROL[u.rol],por?'<span class="est pendiente">Por autorizar</span>':'<span class="est aprobado">Activo</span>',
      `<span class="actions">${por?`<button class="sm ok" data-act="user_ok" data-id="${u.id}">Autorizar</button>`:''}<button class="sm" data-act="user_pw" data-id="${u.id}">Restablecer contraseña</button></span>`]}),'');
};

/* ---------- flujo ---------- */
function mount(){$('app').innerHTML=MOUNT[U.rol]();MOUNTED=U.rol;document.querySelector('main').classList.toggle('wide',U.rol!=='alumno')}
async function load(){
  D=await api('data');
  if(MOUNTED!==U.rol)mount();
  $('who').innerHTML=`${U.nombre===ROL[U.rol]?'':esc(U.nombre)+' · '}${ROL[U.rol]} · <a href="#" data-act="logout">Cerrar sesión</a>`;
  PAINT[U.rol]();
}
async function enter(){show('app');MOUNTED='';await load()}
async function boot(){
  try{const j=await api('me');U=j.user;P=j.perfil}catch(e){U=null;toast(e.message)}
  if(!U){show('auth');return}
  if(U.rol==='alumno'&&!P){await openPerfil(false);return}
  await enter();
}
async function openPerfil(edit){
  const j=await api('jefes');
  $('pj').innerHTML='<option value="">Elige a tu jefe inmediato…</option>'+j.jefes.map(x=>`<option value="${x.id}">${esc(x.nombre)}</option>`).join('');
  if(P){$('pn').value=P.nombre;$('pm').value=P.matricula;$('pc').value=P.carrera;$('pi').value=P.inicio;$('pf').value=P.fin;$('pj').value=P.jefe_id;$('ph').value=P.meta}
  $('pcancel').hidden=!edit;
  $('perfil-sub').textContent=edit?'Actualiza tus datos.':'Llénalos una sola vez para empezar a registrar horas.';
  show('perfil');
  if(!j.jefes.length)toast('Todavía no hay jefes dados de alta. Pide al administrador que cree a tu jefe inmediato.');
}
const ACT={
  'to-reg'(){$('auth-login').hidden=true;$('auth-reg').hidden=false;$('auth-t').textContent='Crear cuenta';toast('')},
  'to-login'(){$('auth-login').hidden=false;$('auth-reg').hidden=true;$('auth-t').textContent='Iniciar sesión';toast('')},
  async login(){await api('login',{usuario:$('lu').value,password:$('lp').value});$('lp').value='';await boot()},
  async register(){
    if($('rp').value!==$('rp2').value)return toast('Las contraseñas no coinciden.');
    const j=await api('register',{rol:$('rr').value,nombre:$('rn').value,usuario:$('ru').value,password:$('rp').value});
    $('rp').value=$('rp2').value='';
    if(j.pendiente){ACT['to-login']();toast('Cuenta creada. El administrador debe autorizarla antes de que puedas entrar.');return}
    await boot()},
  async logout(){try{await api('logout')}catch(e){}toLogin('')},
  async perfil_edit(){await openPerfil(true)},
  async perfil_cancel(){await enter()},
  async perfil_save(){
    await api('perfil_save',{nombre:$('pn').value,matricula:$('pm').value,carrera:$('pc').value,inicio:$('pi').value,fin:$('pf').value,jefe_id:$('pj').value,meta:$('ph').value});
    P=(await api('me')).perfil;await enter();toast('Datos guardados.')},
  ahora(b){$(b.dataset.t).value=nowT()},
  tab(b){showTab(b.dataset.tab)},
  async reg_add(){
    const f=$('rf').value,e=$('re').value,s=$('rs').value;
    if(!f||!e)return toast('Elige la fecha y la hora de entrada.');
    if(s&&toMin(s)<=toMin(e))return toast('La salida debe ser después de la entrada.');
    await api('reg_save',{fecha:f,entrada:e,salida:s||null});
    $('re').value=$('rs').value='';await load();
    toast(s?'Registro enviado a tu jefe para su aprobación.':'Entrada guardada. Marca la salida cuando termines.')},
  async reg_out(b,id){
    const r=D.registros.find(x=>String(x.id)===id),t=nowT();
    if(toMin(t)<=toMin(r.entrada))return toast('La hora actual es anterior a la entrada. Revisa el registro.');
    await api('reg_save',{id,fecha:r.fecha,entrada:r.entrada,salida:t});await load();toast('Salida registrada a las '+t+'. Queda pendiente de aprobación.')},
  async reg_del(b,id){if(!confirm('¿Eliminar este registro?'))return;await api('reg_delete',{id});await load()},
  async aprobar(b,id){await api('reg_review',{id,decision:'aprobado'});await load();toast('Registro aprobado.')},
  async rechazar(b,id){
    const c=prompt('Motivo del rechazo (el alumno lo verá):');if(c===null)return;
    await api('reg_review',{id,decision:'rechazado',comentario:c});await load();toast('Registro rechazado.')},
  async user_add(){
    await api('user_create',{rol:$('nr').value,usuario:$('nu').value,nombre:$('nn').value,password:$('np').value});
    $('nu').value=$('nn').value=$('np').value='';await load();toast('Usuario creado.')},
  async user_pw(b,id){
    const p=prompt('Nueva contraseña (mínimo 8 caracteres):');if(!p)return;
    await api('user_reset',{id,password:p});toast('Contraseña actualizada.')},
  async user_ok(b,id){await api('user_activar',{id});await load();toast('Jefe autorizado. Ya puede entrar y los alumnos pueden elegirlo.')},
  async csv(){
    const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
    const csv='Fecha,Alumno,Entrada,Salida,Horas,Estado,Comentario\n'+adminRows().slice().reverse().map(r=>[r.fecha,q(r.alumno),r.entrada,r.salida||'',r.salida?(dur(r)/60).toFixed(2):'',r.estado,q(r.comentario)].join(',')).join('\n');
    try{await navigator.clipboard.writeText(csv);toast('CSV copiado. Pégalo en Excel.')}catch(e){toast('No se pudo copiar.')}}
};
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-act]');if(!b)return;
  if(b.tagName==='A')ev.preventDefault();
  try{await ACT[b.dataset.act](b,b.dataset.id)}
  catch(e){if(e.code===401&&U)return toLogin('Tu sesión terminó. Entra de nuevo.');toast(e.message)}
});
document.addEventListener('change',async ev=>{
  const t=ev.target;
  if(t.id==='rr'){$('rn-w').hidden=t.value!=='jefe';return}
  if(t.dataset.f)return PAINT.admin();
  if(t.dataset.jefe){try{await api('alumno_jefe',{alumno_id:t.dataset.jefe,jefe_id:t.value});await load();toast('Jefe actualizado.')}catch(e){toast(e.message)}}
});
document.addEventListener('keydown',ev=>{
  if(ev.key!=='Enter'||!ev.target.closest('#auth'))return;
  document.querySelector($('auth-reg').hidden?'[data-act=login]':'[data-act=register]').click();
});
setInterval(()=>{if(U&&!$('app').hidden)load().catch(e=>{if(e.code===401)toLogin('Tu sesión terminó. Entra de nuevo.')})},20000);
boot();