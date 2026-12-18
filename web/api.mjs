import config from './config.mjs';

export const configured=Boolean(config.url&&config.key);
let session, refresh, ended=false;
export function openSession(data){
  if(!data?.access_token||!data?.refresh_token)throw Error('Falta verificar el correo.');
  if(ended)throw Error('La sesión ha terminado.');
  session={access:data.access_token,refresh:data.refresh_token,until:Date.now()+data.expires_in*1000};
}
async function request(path,method,body,access,extra={},blob=false){
  if(!configured)throw Error('Falta configurar Supabase para este sitio.');
  const headers={apikey:config.key,...extra};
  if(access)headers.Authorization='Bearer '+access;
  if(body!==undefined&&!(body instanceof Blob)){
    body=JSON.stringify(body);headers['Content-Type']='application/json';
  }
  let res;
  try{
    res=await fetch(config.url+path,{method,headers,body,cache:'no-store',redirect:'error',
      credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
  }catch{throw Error('No hay respuesta de la nube. Comprueba tu conexión.')}
  if(!res.ok){
    let message='No se pudo completar la solicitud. Revisa los datos y los permisos.';
    if(res.status===429)message='Demasiados intentos. Espera antes de volver a probar.';
    if(res.status===409)message='Ese nombre o registro ya existe.';
    if(path.startsWith('/auth/')&&res.status!==429)message='Revisa el correo, la clave o el código. Solo se admite el perfil autorizado.';
    if(path.endsWith('/pf_import'))message='Importación rechazada. Revisa la divisa, los importes y los identificadores repetidos.';
    throw Object.assign(Error(message),{status:res.status});
  }
  if(blob)return res.blob();
  const raw=await res.text();
  return raw?JSON.parse(raw):null;
}
export const auth=(route,data)=>request('/auth/v1/'+route,'POST',data);
export async function closeSession(){
  const old=session; session=null;ended=true;
  if(old)await request('/auth/v1/logout?scope=local','POST',{},old.access);
}
async function renew(){
  if(!session)throw Error('Acceso privado.');
  if(!refresh)refresh=auth('token?grant_type=refresh_token',{refresh_token:session.refresh})
    .then(openSession).catch(e=>{
      if([400,401,403].includes(e.status))window.dispatchEvent(new Event('pf-expired'));
      throw e;
    }).finally(()=>{refresh=null});
  await refresh;
}
export async function call(path,method='GET',body,headers,blob=false){
  if(!session)throw Error('Acceso privado.');
  if(session.until<Date.now()+60000)await renew();
  const token=session.access;
  try{return await request(path,method,body,token,headers,blob)}
  catch(e){
    if(e.status!==401)throw e;
    if(session?.access===token)await renew();
    return request(path,method,body,session.access,headers,blob);
  }
}
export const rest=(path,...args)=>call('/rest/v1/'+path,...args);
export const rpc=(name,data)=>rest('rpc/pf_'+name,'POST',data);
export async function pages(path){
  const all=[];
  for(;;){
    const rows=await rest(path+'&limit=500&offset='+all.length);
    all.push(...rows);
    if(!rows.length||rows.length<500)return all;
  }
}
const safeID=id=>/^[0-9a-f]{32}$/.test(id);
function validate(t){
  if(!safeID(t.id)||!['LONG','SHORT'].includes(t.side)||typeof t.symbol!=='string'||
    !['opened','closed','volume','entry','exit','net','swap','gross','charges'].every(k=>Number.isFinite(t[k])))
    throw Error('Se ha detectado una operación no válida.');
  return t;
}
export function bridge(account,uid,alias,manage){
  const id=account.id, filter='account_id=eq.'+id;
  let cache,chartCache;
  const object=path=>'/storage/v1/object/pf-reviews/'+uid+'/'+id+'/'+path;
  const photos=new Map();
  async function remove(path){
    if(path)await call('/storage/v1/object/pf-reviews','DELETE',{prefixes:[uid+'/'+id+'/'+path]});
  }
  function marketData(){
    if(!chartCache)chartCache=rest('pf_market?select=quotes,charts&'+filter)
      .then(rows=>rows[0]||{}).catch(e=>{chartCache=null;throw e});
    return chartCache;
  }
  return {
    scope:uid+'-'+id+'-',alias,manage,label:account.label,
    invalidate(){cache=chartCache=null},
    async market(ticker){
      const q=(await marketData()).quotes?.[ticker];
      if(!q)throw Error('Sin velas guardadas para este instrumento en la cuenta seleccionada.');
      return Response.json({...q,bars:q.frames.M5,active:false});
    },
    async journal(path){
      if(path.startsWith('/chart')){
        const key=path.split('=')[1], chart=(await marketData()).charts?.[key];
        if(!chart?.bars?.length||!chart.bars.every(row=>Array.isArray(row)&&row.length===5&&row.every(Number.isFinite)))
          throw Error('No hay velas guardadas para ese cierre.');
        return chart;
      }
      const [a]=await rest('pf_accounts?select=*&id=eq.'+id);
      if(!a)throw Error('Cuenta no disponible.');
      if(cache?.revision===a.revision)return cache;
      const [trades,stats]=await Promise.all([
        pages('pf_trades?select=data&'+filter+'&order=closed.desc,id.asc'),
        rest('pf_stats?select=*&'+filter)
      ]);
      const [after]=await rest('pf_accounts?select=revision&id=eq.'+id);
      if(after?.revision!==a.revision)throw Error('La cuenta se está actualizando. Vuelve a cargar el diario.');
      cache={revision:a.revision,trades:trades.map(row=>validate(row.data)),currency:a.currency,digits:a.digits,
        updated:a.synced_at?Date.parse(a.synced_at):null,market_time:a.market_time,
        performance:stats[0]?.performance||{reason:'unverified'},orders_available:stats[0]?.orders_available};
      return cache;
    },
    async read(store,key){
      if(store==='photos'){
        const path=photos.get(key);
        if(!path)throw Error('Captura no disponible.');
        return call(object(path),'GET',undefined,{},true);
      }
      const rows=await pages('pf_reviews?select=id,data&'+filter+'&order=id');
      photos.clear();
      return rows.map(({id,data})=>{
        if(!safeID(id))throw Error('Revisión no válida.');
        if(data.photo&&/^[a-f0-9-]{36}$/.test(data.photo))photos.set(id,data.photo);
        return {...data,id,hasPhoto:photos.has(id)};
      });
    },
    async save(item,file){
      if(!safeID(item.id))throw Error('Identificador no válido.');
      const previous=photos.get(item.id);
      const photo=file?crypto.randomUUID():null;
      if(file)await call(object(photo),'POST',file,{'Content-Type':file.type});
      try{
        if(item.reviewed)await rest('pf_reviews?on_conflict=account_id,id','POST',
          {owner_id:uid,account_id:id,id:item.id,data:{...item,photo}},{Prefer:'resolution=merge-duplicates'});
        else await rest('pf_reviews?'+filter+'&id=eq.'+item.id,'DELETE');
      }catch(e){
        // Si hubo un corte de red, la transacción pudo llegar al servidor.
        if(e.status&&e.status<500&&photo)await remove(photo).catch(()=>{});
        throw e;
      }
      if(photo)photos.set(item.id,photo);else photos.delete(item.id);
      if(previous)await remove(previous).catch(()=>window.dispatchEvent(new Event('pf-orphan')));
    }
  };
}
