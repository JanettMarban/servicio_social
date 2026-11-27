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
  let r;
  try{r=await fetch('api.php?action='+a,{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(b||{})})}
  catch(_){const e=new Error('No se pudo comunicar con el servidor. Revisa tu conexión a la red e inténtalo de nuevo.');e.code=0;throw e}
  const j=await r.json().catch(()=>({error:'El servidor respondió algo que no se entiende. Avisa al administrador.'}));
  if(!r.ok||j.error){const e=new Error(j.error||'Error de conexión');e.code=r.status;throw e}
  return j;
}
const toast=t=>{$('toast').textContent=t||''};

/* ---------- ventana emergente para errores ---------- */
(()=>{const st=document.createElement('style');st.textContent=`
.dlg-bg{position:fixed;inset:0;background:rgba(10,18,24,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:1000;animation:dlgf .15s ease-out}
.dlg{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:16px;padding:24px 22px 18px;width:100%;max-width:380px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.35);animation:dlgp .18s ease-out}
.dlg .ic{width:52px;height:52px;border-radius:50%;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;font:700 1.7rem/1 Figtree,system-ui,sans-serif;color:#b42318;background:rgba(180,35,24,.12);border:2px solid #b42318}
.dlg.info .ic{color:var(--acc);background:transparent;border-color:var(--acc)}
.dlg h2{font-size:1.15rem;margin:0 0 6px}
.dlg p{margin:0 0 18px;color:var(--mute);overflow-wrap:anywhere}
.dlg .btn{width:100%}
@keyframes dlgf{from{opacity:0}to{opacity:1}}
@keyframes dlgp{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.dlg-bg,.dlg{animation:none}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .dlg .ic{color:#ff9b8f;border-color:#ff9b8f}}`;
document.head.appendChild(st)})();
let _dlg=null;
function alerta(texto,titulo,tipo){
  if(_dlg)_dlg.close();
  const prev=document.activeElement,bg=document.createElement('div');
  bg.className='dlg-bg';
  bg.innerHTML=`<div class="dlg ${tipo==='info'?'info':''}" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-m"><div class="ic" aria-hidden="true">${tipo==='info'?'i':'!'}</div><h2 id="dlg-t">${esc(titulo||'Ocurrió un problema')}</h2><p id="dlg-m">${esc(texto)}</p><button class="btn" type="button">Entendido</button></div>`;
  const close=()=>{document.removeEventListener('keydown',key,true);bg.remove();_dlg=null;if(prev&&prev.focus&&document.contains(prev))prev.focus()};
  const key=e=>{if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();e.stopPropagation();close()}};
  bg.addEventListener('click',e=>{if(e.target===bg||e.target.tagName==='BUTTON')close()});
  document.addEventListener('keydown',key,true);
  document.body.appendChild(bg);bg.querySelector('button').focus();_dlg={close};
}
// Convierte un error en una ventana con título según el tipo de problema
function fallo(e){
  const c=e&&e.code,m=(e&&e.message)||'Error desconocido';
  const t=c===0?'Sin conexión con el servidor':c===401||c===403?'Acceso denegado':c>=500?'Error del servidor':'Revisa los datos';
  alerta(m,t);
}
function show(v){['auth','perfil','app'].forEach(x=>$(x).hidden=x!==v);toast('')}
function toLogin(m){U=P=D=null;MOUNTED='';document.querySelector('main').classList.remove('wide');$('who').innerHTML='';show('auth');if(m)alerta(m,'Sesión terminada','info')}

/* ---------- componentes ---------- */
const bar=(m,meta)=>{const pct=Math.min(100,m/60/meta*100);return `<div class="track"><i style="width:${pct}%"></i></div><small>${Math.floor(pct)}% · ${m>=meta*60?'meta cumplida':'faltan '+fmt(meta*60-m)}</small>`};
const est=r=>r.salida?`<span class="est ${r.estado}">${{pendiente:'Pendiente',aprobado:'Aprobado',rechazado:'Rechazado'}[r.estado]}</span>`:'<span class="est pendiente">En curso</span>';
const cmt=r=>r.comentario?`<span class="cmt">${esc(r.comentario)}</span>`:'';
const T=(c,h,rows,empty)=>rows.length?`<div class="list"><div class="t h" style="--c:${c}">${h.map(x=>`<span>${x}</span>`).join('')}</div>${rows.map(r=>`<div class="t" style="--c:${c}">${r.map((x,i)=>`<span data-l="${h[i]}">${x}</span>`).join('')}</div>`).join('')}</div>`:`<p class="empty">${empty}</p>`;
const TABS=items=>`<div class="tabs" role="tablist">${items.map((t,i)=>`<button class="tab${i?'':' on'}" data-act="tab" data-tab="${t[0]}" id="tb-${t[0]}">${t[1]}</button>`).join('')}</div>`;
function showTab(n){document.querySelectorAll('#app .tab').forEach(b=>b.classList.toggle('on',b.dataset.tab===n));document.querySelectorAll('#app .pane').forEach(p=>p.hidden=p.id!=='t-'+n)}
const decide=r=>`<span class="actions"><button class="sm ok" data-act="aprobar" data-id="${r.id}">Aprobar</button><button class="sm no" data-act="rechazar" data-id="${r.id}">Rechazar</button></span>`;

/* ---------- vistas ---------- */
const MOUNT={},PAINT={};

MOUNT.alumno=()=>`
<div class="panel"><div class="bar"><h2>Mis datos y avance</h2><a href="#" data-act="perfil_edit">Editar mis datos</a></div><div id="a-res"></div></div>
<div class="panel"><h2>Registrar horas</h2>
  <div class="row" style="margin-top:10px">
    <label>Fecha<input type="date" id="rf" value="${today()}"></label>
    <label>Hora de entrada<span class="field"><input type="time" id="re"><button class="now" type="button" data-act="ahora" data-t="re">Ahora</button></span></label>
    <label>Hora de salida<span class="field"><input type="time" id="rs"><button class="now" type="button" data-act="ahora" data-t="rs">Ahora</button></span></label>
    <button class="btn" data-act="reg_add">Registrar</button>
  </div>
  <p class="sub" style="margin-top:8px">Tu jefe inmediato debe aprobar cada registro para que cuente en tu acumulado.</p>
</div>
<div class="panel"><h2>Mis registros</h2><div id="a-list"></div></div>`;
PAINT.alumno=()=>{
  const s=D.alumnos[0];if(!s)return;
  const falta=Math.max(0,+s.meta*60-+s.aprobados);
  const c=(l,v,big)=>`<div${big?' class="big"':''}><small>${l}</small><b>${v}</b></div>`;
  $('a-res').innerHTML=`<div class="ficha">${c('Nombre completo',esc(s.nombre))}${c('Matrícula',esc(s.matricula))}${c('Carrera',esc(s.carrera))}${c('Periodo',fdate(s.inicio)+' – '+fdate(s.fin))}${c('Jefe inmediato',esc(s.jefe||'sin asignar'))}${c('Horas requeridas',+s.meta+' h')}${c('Horas aprobadas',fmt(s.aprobados),1)}${c('Por aprobar',fmt(s.pendientes),1)}${c('Faltan',falta?fmt(falta):'Meta cumplida',1)}</div>
  <div style="margin-top:14px">${bar(+s.aprobados,+s.meta)}</div>`;
  $('a-list').innerHTML=T('minmax(0,1.2fr) minmax(0,.7fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.6fr) 36px',['Fecha','Entrada','Salida','Horas','Estado',''],
    D.registros.map(r=>[fdate(r.fecha),r.entrada,r.salida||`<button class="sm" data-act="reg_out" data-id="${r.id}">Marcar salida</button>`,r.salida?fmt(dur(r)):'—',est(r)+cmt(r),
      r.estado==='aprobado'?'':`<button class="x" data-act="reg_del" data-id="${r.id}" aria-label="Eliminar registro">×</button>`]),'Aún no tienes registros.');
};

MOUNT.jefe=()=>`<div class="panel">${TABS([['pend','Por aprobar'],['alum','Mis alumnos'],['hist','Historial']])}
  <div class="pane" id="t-pend"></div><div class="pane" id="t-alum" hidden></div><div class="pane" id="t-hist" hidden></div></div>`;
PAINT.jefe=()=>{
  const pend=D.registros.filter(r=>r.estado==='pendiente'&&r.salida);
  $('tb-pend').textContent='Por aprobar'+(pend.length?` (${pend.length})`:'');
  $('t-pend').innerHTML=T('minmax(0,1.4fr) minmax(0,1fr) minmax(0,.7fr) minmax(0,.7fr) minmax(0,1fr) minmax(0,1.5fr)',['Alumno','Fecha','Entrada','Salida','Horas',''],
    pend.map(r=>[esc(r.alumno),fdate(r.fecha),r.entrada,r.salida,fmt(dur(r)),decide(r)]),'No hay registros por aprobar.');
  $('t-alum').innerHTML=T('minmax(0,1.5fr) minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.2fr)',['Alumno','Periodo','Horas','Avance'],
    D.alumnos.map(s=>[`<b>${esc(s.nombre)}</b><small><br>${esc(s.matricula)} · ${esc(s.carrera)}</small>`,`${fdate(s.inicio)}<small><br>al ${fdate(s.fin)}</small>`,`<b>${fmt(s.aprobados)}</b><small><br>${fmt(s.pendientes)} por aprobar</small>`,bar(+s.aprobados,+s.meta)]),'Aún no tienes alumnos asignados.');
  $('t-hist').innerHTML=T('minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) minmax(0,.9fr) minmax(0,1.4fr)',['Alumno','Fecha','Horario','Horas','Estado'],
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
  $('t-res').innerHTML=T('minmax(0,1.4fr) minmax(0,1fr) minmax(0,1.7fr) minmax(0,1fr) minmax(0,1.2fr)',['Alumno','Periodo','Jefe inmediato','Horas','Avance'],
    D.alumnos.map(s=>[`<b>${esc(s.nombre)}</b><small><br>${esc(s.matricula)} · ${esc(s.carrera)}</small>`,`${fdate(s.inicio)}<small><br>al ${fdate(s.fin)}</small>`,`<select data-jefe="${s.id}" aria-label="Jefe de ${esc(s.nombre)}">${jopt(s.jefe_id)}</select>`,`<b>${fmt(s.aprobados)}</b><small><br>${fmt(s.pendientes)} por aprobar</small>`,bar(+s.aprobados,+s.meta)]),'Aún no hay alumnos registrados.');
  const v=$('f-al').value;
  $('f-al').innerHTML='<option value="">Todos los alumnos</option>'+D.alumnos.map(s=>`<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
  $('f-al').value=v;
  $('r-list').innerHTML=T('minmax(0,1.3fr) minmax(0,1fr) minmax(0,.7fr) minmax(0,.7fr) minmax(0,1fr) minmax(0,1.3fr) minmax(0,1.5fr)',['Alumno','Fecha','Entrada','Salida','Horas','Estado',''],
    adminRows().map(r=>[esc(r.alumno),fdate(r.fecha),r.entrada,r.salida||'—',r.salida?fmt(dur(r)):'—',est(r)+cmt(r),
      `<span class="actions">${r.estado==='pendiente'&&r.salida?`<button class="sm ok" data-act="aprobar" data-id="${r.id}">Aprobar</button><button class="sm no" data-act="rechazar" data-id="${r.id}">Rechazar</button>`:''}<button class="x" data-act="reg_del" data-id="${r.id}" aria-label="Eliminar registro">×</button></span>`]),'No hay registros con ese filtro.');
  $('u-list').innerHTML=T('minmax(0,1fr) minmax(0,1.2fr) minmax(0,.9fr) minmax(0,1fr) minmax(0,2fr)',['Usuario','Nombre','Rol','Estado',''],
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
  try{const j=await api('me');U=j.user;P=j.perfil}catch(e){U=null;fallo(e)}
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
  if(!j.jefes.length)alerta('Todavía no hay jefes dados de alta. Pide al administrador que cree a tu jefe inmediato.','Aún no hay jefes','info');
}
const ACT={
  'to-reg'(){$('auth-login').hidden=true;$('auth-reg').hidden=false;$('auth-t').textContent='Crear cuenta';toast('')},
  'to-login'(){$('auth-login').hidden=false;$('auth-reg').hidden=true;$('auth-t').textContent='Iniciar sesión';toast('')},
  async login(){await api('login',{usuario:$('lu').value,password:$('lp').value});$('lp').value='';await boot()},
  async register(){
    if($('rp').value!==$('rp2').value)return alerta('Las dos contraseñas deben ser iguales.','Las contraseñas no coinciden');
    const j=await api('register',{rol:$('rr').value,nombre:$('rn').value,usuario:$('ru').value,password:$('rp').value});
    $('rp').value=$('rp2').value='';
    if(j.pendiente){ACT['to-login']();alerta('El administrador debe autorizarla antes de que puedas entrar.','Cuenta creada','info');return}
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
    if(!f||!e)return alerta('Elige la fecha y la hora de entrada.','Faltan datos');
    if(s&&toMin(s)<=toMin(e))return alerta('La salida debe ser después de la entrada.','Revisa las horas');
    await api('reg_save',{fecha:f,entrada:e,salida:s||null});
    $('re').value=$('rs').value='';await load();
    toast(s?'Registro enviado a tu jefe para su aprobación.':'Entrada guardada. Marca la salida cuando termines.')},
  async reg_out(b,id){
    const r=D.registros.find(x=>String(x.id)===id),t=nowT();
    if(toMin(t)<=toMin(r.entrada))return alerta('La hora actual es anterior a la entrada. Revisa el registro.','Revisa las horas');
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
    try{await navigator.clipboard.writeText(csv);toast('CSV copiado. Pégalo en Excel.')}catch(e){alerta('No se pudo copiar al portapapeles.','Error')}}
};
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-act]');if(!b)return;
  if(b.tagName==='A')ev.preventDefault();
  try{await ACT[b.dataset.act](b,b.dataset.id)}
  catch(e){if(e.code===401&&U)return toLogin('Tu sesión terminó. Entra de nuevo.');fallo(e)}
});
document.addEventListener('change',async ev=>{
  const t=ev.target;
  if(t.id==='rr'){$('rn-w').hidden=t.value!=='jefe';return}
  if(t.dataset.f)return PAINT.admin();
  if(t.dataset.jefe){try{await api('alumno_jefe',{alumno_id:t.dataset.jefe,jefe_id:t.value});await load();toast('Jefe actualizado.')}catch(e){fallo(e)}}
});
document.addEventListener('keydown',ev=>{
  if(ev.key!=='Enter'||!ev.target.closest('#auth'))return;
  document.querySelector($('auth-reg').hidden?'[data-act=login]':'[data-act=register]').click();
});
setInterval(()=>{if(U&&!$('app').hidden)load().catch(e=>{if(e.code===401)toLogin('Tu sesión terminó. Entra de nuevo.')})},20000);
boot();