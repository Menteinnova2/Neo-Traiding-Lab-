import {auth,openSession,closeSession,call,rest,rpc,configured,bridge} from './api.mjs';
import {parseFile} from './import.mjs';
const $=id=>document.getElementById(id);
const login=$('login'), modal=$('manager');
const kinds={real:'Real',demo:'Demo',funded:'Fondeada'};
const modes={
  login:['Iniciar sesión','Entra con tu correo de Neo Trading Lab.','Entrar'],
  signup:['Crear perfil','Solo para la dirección autorizada. Usa una clave propia de 12 caracteres o más.','Enviar código'],
  confirm:['Verificar correo','Escribe el código de confirmación que recibiste.','Confirmar y entrar'],
  recover:['Recuperar acceso','Si la cuenta existe, recibirás un código por correo.','Enviar código'],
  reset:['Cambiar contraseña','Escribe el código y una nueva clave de 12 caracteres o más.','Guardar contraseña']
};
let mode, email, uid, alias, selected, accounts=[],frame,timer,checking=false;
function screen(next){
  mode=next;
  const [title,sub,button]=modes[mode];
  $('heading').textContent=title;$('subtitle').textContent=sub;$('submit').textContent=button;
  $('passLabel').textContent=next==='reset'?'Nueva contraseña':'Contraseña';
  const code=['confirm','reset'].includes(next), pass=!['recover','confirm'].includes(next);
  $('emailField').hidden=login.elements.email.disabled=code;
  $('passField').hidden=login.elements.password.disabled=!pass;
  $('otpField').hidden=login.elements.otp.disabled=!code;
  login.elements.otp.required=code;
  login.elements.password.autocomplete=next==='login'?'current-password':'new-password';
  login.elements.password.minLength=next==='login'?1:12;
  login.elements.password.value=login.elements.otp.value='';
  $('mode').textContent=mode==='login'?'Crear mi perfil':'Volver a iniciar sesión';
  $('forgot').hidden=mode!=='login';
  $('authNote').textContent=configured?'':'Falta vincular este sitio con Supabase.';
  $('submit').disabled=!configured;
}
$('forgot').onclick=()=>screen('recover');
$('mode').onclick=()=>screen(mode==='login'?'signup':'login');
screen('login');
login.onsubmit=async e=>{
  e.preventDefault();
  const fields=login.elements;
  if(!fields.email.disabled)email=fields.email.value.trim().toLowerCase();
  const password=fields.password.value,token=fields.otp.value.trim();
  $('authNote').textContent='Verificando…';
  $('submit').disabled=$('mode').disabled=$('forgot').disabled=true;
  try{
    if(mode==='signup'){
      const data=await auth('signup',{email,password});
      if(data?.access_token)throw Error('Activa la confirmación de correo en Supabase antes de continuar.');
      return screen('confirm');
    }
    if(mode==='recover'){
      await auth('recover',{email});
      return screen('reset');
    }
    const result=mode==='login'?await auth('token?grant_type=password',{email,password}):
      await auth('verify',{email,token,type:mode==='confirm'?'signup':'recovery'});
    openSession(result);
    fields.password.value=fields.otp.value='';
    if(mode==='reset')await call('/auth/v1/user','PUT',{password});
    const [profile]=await rest('pf_profiles?select=owner_id,alias');
    if(!profile)throw Error('Tu perfil no está autorizado.');
    uid=profile.owner_id;alias=profile.alias;
    await list();
    $('entry').hidden=true;$('space').hidden=false;
    activate(accounts[0]);
    timer=setInterval(check,60000);
  }catch(e){$('authNote').textContent=e.message}
  finally{$('submit').disabled=!configured;$('mode').disabled=$('forgot').disabled=false}
};
async function leave(){
  clearInterval(timer);window.pfBridge=null;
  document.body.replaceChildren();
  try{await closeSession()}finally{location.replace('/')}
}
$('exit').onclick=leave;
window.addEventListener('pf-expired',leave);
window.addEventListener('pf-orphan',()=>{$('state').textContent='Revisa Storage. Queda una captura anterior sin borrar.'});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function list(){
  accounts=await rest('pf_accounts?select=*&order=created_at.asc');
  $('accounts').replaceChildren(...accounts.map(a=>new Option(a.label+' · '+kinds[a.kind]+' · '+a.currency,a.id)));
  if(!accounts.length)$('accounts').add(new Option('Sin cuentas',''));
  renderCards();
}
function stamp(s){return new Date(s).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'})}
function renderCards(){
  const box=$('accountCards');
  if(!box)return;
  box.replaceChildren(...accounts.map(a=>{
    const card=document.createElement('article'); card.className='account-card'+(selected?.id===a.id?' active':'');
    const btn=document.createElement('button'); btn.type='button';
    const title=document.createElement('b'); title.textContent=a.label;
    const pl=document.createElement('span'); pl.textContent=a.balance==null?'Balance —':'Balance '+Number(a.balance).toFixed(a.digits)+' '+a.currency;
    const meta=document.createElement('small'); meta.textContent=a.broker+' · '+kinds[a.kind]+(a.synced_at?' · '+stamp(a.synced_at):' · Sin sincronizar');
    btn.append(title,pl,meta); btn.onclick=()=>activate(a); card.append(btn); return card;
  }));
}
function status(){
  const a=selected;
  $('sync').hidden=!a||a.source==='api';
  if(!a){$('state').textContent='Añade tu primera cuenta';return}
  $('accounts').value=a.id;
  const last=a.synced_at?'Último corte '+stamp(a.synced_at):'Sin historial guardado';
  const state=a.failed_at?'Error de lectura · ':a.requested?'En cola · ':a.balance!=null?
    a.balance.toFixed(a.digits)+' '+a.currency+' · ':'';
  $('state').textContent=state+last;
  $('sync').textContent=a.source==='file'?'Importar':a.source==='api'?'API no disponible':a.linked?'Sincronizar':'Vincular';
  $('sync').disabled=!!a.requested;
}
function activate(a){
  selected=a;status();renderCards();
  $('workspace').replaceChildren();
  window.pfBridge=null;
  frame=null;
  if(!a)return manage();
  window.pfBridge=bridge(a,uid,()=>alias,manage);
  frame=document.createElement('iframe');
  frame.title='Neo Trading Lab · '+a.label;
  frame.src='/lab#journal';
  $('workspace').append(frame);
}
function notify(event){frame?.contentDocument?.dispatchEvent(new Event(event))}
async function check(){
  if(!selected||checking||document.hidden)return;
  checking=true;
  const a=selected;
  try{
    const [next]=await rest('pf_accounts?select=*&id=eq.'+a.id);
    if(a!==selected)return;
    if(!next)return leave();
    const changed=a.revision!==next.revision;
    Object.assign(a,next);status();
    if(changed){window.pfBridge.invalidate();notify('pf-sync')}
  }catch{$('state').textContent='Sin conexión con la nube · Último corte en pantalla'}
  finally{checking=false}
}
document.addEventListener('visibilitychange',check);
$('accounts').onchange=()=>activate(accounts.find(a=>a.id===$('accounts').value));
function manage(){
  $('notice').textContent='';
  $('profile').elements.alias.value=alias;
  $('add').open=!selected;
  $('ledger').open=false;
  $('cash').replaceChildren();
  $('current').hidden=!selected;
  if(selected){
    const a=selected;
    $('broker').textContent=a.broker+' · '+kinds[a.kind]+' · '+a.currency;
    $('rename').elements.label.value=a.label;
    $('info').textContent=(a.balance!=null?'Saldo '+a.balance.toFixed(a.digits)+' '+a.currency+' · ':'')+
      (a.synced_at?'Actualizado el '+stamp(a.synced_at):'Aún no hay un corte guardado.');
    $('mt').hidden=a.source!=='mt5';$('upload').hidden=a.source!=='file';
    $('pairing').textContent=a.linked?'Lector vinculado. Para recibir solicitudes deja el conector en modo watch.':
      'En el PC del lector, ejecuta Conector.bat pair y elige esta cuenta. Nunca introduzcas aquí una clave de MT5.';
    $('revoke').hidden=!a.linked;
    $('upload').reset();
  }
  if(!modal.open)modal.showModal();
}
$('manage').onclick=manage;
$('close').onclick=()=>modal.close();
function handle(id,task){
  const node=$(id);
  node[node.tagName==='FORM'?'onsubmit':'onclick']=async e=>{
    e.preventDefault();
    const btn=node.tagName==='FORM'?node.querySelector('button'):node;
    btn.disabled=true;
    $('notice').textContent='';
    try{await task(node)}
    catch(e){$(modal.open?'notice':'state').textContent=e.message}
    finally{btn.disabled=false; if(id==='sync'&&selected?.requested)btn.disabled=true}
  };
}
handle('profile',async form=>{
  const value=form.elements.alias.value.trim();
  await rest('pf_profiles?owner_id=eq.'+uid,'PATCH',{alias:value});
  alias=value;notify('pf-profile');$('notice').textContent='Perfil guardado.';
});
handle('newAccount',async form=>{
  const values=Object.fromEntries(new FormData(form));
  values.currency=values.currency.trim().toUpperCase();values.digits=Number(values.digits);
  values.label=values.label.trim();values.broker=values.broker.trim();
  const [created]=await rest('pf_accounts','POST',values,{Prefer:'return=representation'});
  await list();form.reset();
  activate(accounts.find(a=>a.id===created.id));
  manage();$('notice').textContent='Cuenta añadida. '+(created.source==='mt5'?'Vincula ahora el lector de Windows.':created.source==='file'?'Selecciona tu exportación.':'Cuenta creada. La API permanecerá sin sincronizar hasta disponer de una integración compatible.');
});
handle('rename',async form=>{
  const id=selected.id;
  await rest('pf_accounts?id=eq.'+id,'PATCH',{label:form.elements.label.value.trim()});
  await list();activate(accounts.find(a=>a.id===id));manage();$('notice').textContent='Nombre actualizado.';
});
handle('sync',async()=>{
  const a=selected;
  if(!a?.linked)return manage();
  await rpc('request',{p_account:a.id});
  if(selected===a){a.requested=true;status();await check()}
});
handle('revoke',async()=>{
  if(!confirm('¿Revocar la clave del lector de esta cuenta? Se mantendrá el historial.'))return;
  await rpc('request',{p_account:selected.id,p_revoke:true});
  selected.linked=false;selected.requested=null;status();manage();
});
handle('upload',async form=>{
  const a=selected;
  const data=await parseFile(form.elements.history.files[0],a);
  if(selected!==a||!modal.open)return;
  const total=data.trades.reduce((sum,t)=>sum+t.net,0).toFixed(a.digits);
  if(!confirm(a.label+' · '+a.broker+'\n'+data.trades.length+' cierres · '+data.movements.length+
     ' movimientos\nNeto del archivo '+total+' '+a.currency+'\nConfirma cuenta y moneda. Los registros idénticos no se duplicarán.'))return;
  await rpc('import',{p_account:a.id,p_data:data});
  if(selected===a){
    await check();manage();
    $('notice').textContent='Historial guardado. La rentabilidad queda en N/D si falta la base de capital verificada.';
  }
});
$('ledger').ontoggle=async()=>{
  if(!$('ledger').open||!selected)return;
  const a=selected, filter='?account_id=eq.'+a.id+'&limit=50&order=';
  const box=$('cash');box.textContent='Consultando…';
  try{
    const [flows,balances]=await Promise.all([rest('pf_movements'+filter+'occurred.desc'),rest('pf_balances'+filter+'observed_at.desc')]);
    if(selected!==a)return;
    box.textContent='Últimos 50 registros por categoría';
    const names={deposit:'Depósito',withdrawal:'Retirada',credit:'Crédito',adjustment:'Ajuste',bonus:'Bono'};
    const line=(date,label,amount)=>{
      const p=document.createElement('p');p.textContent=date+' · '+label+' · '+amount.toFixed(a.digits)+' '+a.currency;box.append(p);
    };
    for(const f of flows)line(new Date(f.occurred).toISOString().slice(0,16).replace('T',' '),names[f.kind],f.amount);
    for(const b of balances)line(stamp(b.observed_at),'Saldo',b.balance);
    if(!flows.length&&!balances.length)box.textContent='Sin movimientos ni saldos guardados.';
  }catch(e){box.textContent=e.message}
};
