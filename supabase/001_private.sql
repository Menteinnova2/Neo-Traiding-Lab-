-- Ejecutar una vez en un proyecto Supabase NUEVO, exclusivo de Neo Trading Lab.
-- Registro bloqueado hasta insertar el correo permitido desde SQL Editor.
begin;
create schema pf_private;
revoke all on schema pf_private from public, anon, authenticated;
create table pf_private.members (
  email text primary key check (email = lower(trim(email)) and email like '%@%.%'),
  enabled boolean not null default true
);
revoke all on pf_private.members from public, anon, authenticated;
alter table pf_private.members enable row level security;

create function pf_private.guard_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from pf_private.members where enabled and email=lower(new.email))
     or new.is_anonymous then
    raise exception 'Registro privado' using errcode='42501';
  end if;
  return new;
end $$;
create trigger pf_guard before insert or update of email on auth.users
for each row execute function pf_private.guard_signup();

-- Se consulta el usuario actual, para que una baja bloquee incluso un JWT vigente.
create function pf_private.allowed(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users u join pf_private.members m on lower(u.email)=m.email
    where u.id=p_uid and m.enabled and u.email_confirmed_at is not null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now()))
$$;
create function pf_private.me() returns uuid
language sql stable security definer set search_path = '' as $$
  select auth.uid() where pf_private.allowed(auth.uid())
$$;
create table public.pf_profiles (
 owner_id uuid primary key references auth.users on delete cascade,
 alias text not null default 'Trader' check(length(trim(alias)) between 1 and 32)
);
create function pf_private.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.pf_profiles(owner_id) values(new.id);
 return new;
end $$;
create trigger pf_profile after insert on auth.users
for each row execute function pf_private.new_profile();

create table public.pf_accounts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default pf_private.me() references public.pf_profiles on delete cascade,
 label text not null check(length(trim(label)) between 1 and 40),
 broker text not null check(length(trim(broker)) between 1 and 60),
 kind text not null check(kind in ('real','demo','funded')),
 source text not null check(source in ('mt5','file')),
 currency text not null check(currency ~ '^[A-Z0-9]{2,8}$'),
 digits smallint not null check(digits between 0 and 8),
 created_at timestamptz not null default now(), synced_at timestamptz,
 balance numeric, market_time bigint, requested uuid, failed_at timestamptz,
 linked boolean not null default false, revision bigint not null default 0,
 unique(owner_id,id), unique(owner_id,label)
);
create index pf_accounts_owner on public.pf_accounts(owner_id,created_at);
create table pf_private.devices (
 account_id uuid primary key, owner_id uuid not null, fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 key_hash bytea unique not null, unique(owner_id,fingerprint),
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade
);
revoke all on pf_private.devices from public, anon, authenticated;
alter table pf_private.devices enable row level security;

create table public.pf_trades (
 owner_id uuid not null, account_id uuid not null,
 id text not null check(id ~ '^[a-f0-9]{32}$'), closed bigint not null,
 data jsonb not null, primary key(account_id,id),
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade,
 check(closed between 946684800000 and 4102444799999 and
   data ?& array['symbol','side','opened','entry','exit','volume','gross','charges','swap','net'] and
   length(data->>'symbol') between 1 and 64 and data->>'side' in ('LONG','SHORT')
   and (data->>'opened')::bigint between 946684800000 and closed and
   (data->>'volume')::numeric>0 and (data->>'entry')::numeric>0 and (data->>'exit')::numeric>0)
);
create index pf_trades_page on public.pf_trades(owner_id,account_id,closed desc,id);
create table public.pf_movements (
 owner_id uuid not null, account_id uuid not null, ticket text not null check(ticket ~ '^[0-9]{1,22}$'),
 occurred bigint not null check(occurred between 946684800000 and 4102444799999),
 kind text not null check(kind in ('deposit','withdrawal','adjustment','credit','bonus')),
 amount numeric not null, primary key(account_id,ticket),
 check(case kind when 'deposit' then amount>0 when 'withdrawal' then amount<0 else true end),
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade
);
create index pf_movements_time on public.pf_movements(owner_id,account_id,occurred desc);
create table public.pf_balances (
 owner_id uuid not null, account_id uuid not null, observed_at timestamptz not null,
 balance numeric not null, primary key(account_id,observed_at),
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade
);
create table public.pf_stats (
 owner_id uuid not null, account_id uuid primary key, performance jsonb not null, orders_available boolean not null,
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade
);
create table public.pf_market (
 owner_id uuid not null, account_id uuid primary key, quotes jsonb not null, charts jsonb not null,
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade
);
create table public.pf_reviews (
 owner_id uuid not null default pf_private.me(), account_id uuid not null, id text not null,
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<40000),
 primary key(account_id,id),
 foreign key(owner_id,account_id) references public.pf_accounts(owner_id,id) on delete cascade,
 foreign key(account_id,id) references public.pf_trades(account_id,id) on delete cascade
);
do $$
declare t text;
begin
 foreach t in array array['pf_profiles','pf_accounts','pf_trades','pf_movements','pf_balances','pf_stats','pf_market','pf_reviews'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy pf_own on public.%I to authenticated using (owner_id=(select pf_private.me())) with check (owner_id=(select pf_private.me()))',t);
 end loop;
end $$;
grant update(alias) on public.pf_profiles to authenticated;
grant insert(label,broker,kind,source,currency,digits), update(label) on public.pf_accounts to authenticated;
grant insert,update,delete on public.pf_reviews to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('pf-reviews','pf-reviews',false,8388608,array['image/png','image/jpeg','image/webp']);
create policy pf_photo on storage.objects for all to authenticated
 using (bucket_id='pf-reviews' and (storage.foldername(name))[1]=(select pf_private.me())::text)
 with check (bucket_id='pf-reviews' and (storage.foldername(name))[1]=(select pf_private.me())::text);

create function pf_private.pf_request(p_account uuid, p_revoke boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 update public.pf_accounts set requested=case when p_revoke then null else gen_random_uuid() end,
  linked=not p_revoke, failed_at=null
 where owner_id=pf_private.me() and id=p_account and linked and source='mt5';
 if not found then raise exception 'Conector no vinculado'; end if;
 if p_revoke then
  -- Conservar la huella para impedir mezclar otra cuenta al revincular.
  update pf_private.devices set key_hash=pg_catalog.sha256(convert_to(gen_random_uuid()::text,'UTF8'))
    where account_id=p_account;
 end if;
end $$;

create function pf_private.pf_pair(p_account uuid,p_fingerprint text,p_digest text) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid := pf_private.me();
begin
 update public.pf_accounts set linked=true, requested=gen_random_uuid(), failed_at=null
 where id=p_account and owner_id=who and source='mt5' and not linked;
 if not found or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'Vínculo inválido'; end if;
 insert into pf_private.devices as d values(p_account,who,p_fingerprint,decode(p_digest,'hex'))
 on conflict(account_id) do update set key_hash=excluded.key_hash where d.fingerprint=excluded.fingerprint;
 if not found then raise exception 'Otra identidad MT5'; end if;
end $$;

-- Una transacción por cuenta. Las filas repetidas no vuelven a sumarse.
create function pf_private.ingest(a public.pf_accounts, doc jsonb, request_id uuid) returns void
language plpgsql set search_path='' as $$
declare
 manual boolean := a.source='file'; amount_now numeric; ts timestamptz:=clock_timestamp();
begin
 if jsonb_typeof(doc->'trades') is distinct from 'array' or jsonb_typeof(doc->'movements') is distinct from 'array'
    or doc->>'currency' is distinct from a.currency or (doc->>'digits')::int is distinct from a.digits
    or octet_length(doc::text)>24000000 then raise exception 'Formato o divisa incorrectos'; end if;
 if exists(select from jsonb_array_elements(doc->'trades') t
    where jsonb_typeof(t->'symbol') is distinct from 'string' or jsonb_typeof(t->'side') is distinct from 'string'
      or exists(select from unnest(array['entry','exit','volume','gross','charges','swap','net','opened','closed']) k
                where jsonb_typeof(t->k) is distinct from 'number')
      or abs((t->>'net')::numeric - ((t->>'gross')::numeric+(t->>'charges')::numeric+(t->>'swap')::numeric)) > 0.500001*power(10::numeric,-a.digits))
   then raise exception 'Cierre inválido'; end if;
 if manual then
  if exists(select from jsonb_array_elements(doc->'trades') t join public.pf_trades old
    on old.account_id=a.id and old.id=t->>'id' where t<>old.data)
   or exists(select from jsonb_array_elements(doc->'movements') m join public.pf_movements old
    on old.account_id=a.id and old.ticket=m->>'ticket'
    where (old.occurred,old.kind,old.amount) is distinct from
      ((m->>'occurred')::bigint,m->>'kind',(m->>'amount')::numeric))
    then raise exception 'Conflicto con historial previo'; end if;
 else
  if jsonb_typeof(doc->'balance') is distinct from 'number' then raise exception 'Falta saldo'; end if;
  amount_now:=(doc->>'balance')::numeric;
 end if;

 insert into public.pf_trades as existing(owner_id,account_id,id,closed,data)
 select a.owner_id,a.id,t->>'id',(t->>'closed')::bigint,t from jsonb_array_elements(doc->'trades') t
 on conflict(account_id,id) do update set closed=excluded.closed,data=excluded.data where existing.data<>excluded.data;
 insert into public.pf_movements as prior
 select a.owner_id,a.id,m->>'ticket',(m->>'occurred')::bigint,m->>'kind',(m->>'amount')::numeric
 from jsonb_array_elements(doc->'movements') m
 on conflict(account_id,ticket) do update set occurred=excluded.occurred,kind=excluded.kind,amount=excluded.amount
 where (prior.occurred,prior.kind,prior.amount) is distinct from (excluded.occurred,excluded.kind,excluded.amount);

 if not manual then
  if (select count(*) from public.pf_trades where account_id=a.id)<>jsonb_array_length(doc->'trades')
     or (select count(*) from public.pf_movements where account_id=a.id)<>jsonb_array_length(doc->'movements')
     then raise exception 'Historial incompleto'; end if;
  if amount_now is distinct from a.balance then
    insert into public.pf_balances values(a.owner_id,a.id,ts,amount_now);
  end if;
  insert into public.pf_stats values(a.owner_id,a.id,doc->'performance',(doc->>'orders_available')::boolean)
   on conflict(account_id) do update set performance=excluded.performance,orders_available=excluded.orders_available;
  insert into public.pf_market values(a.owner_id,a.id,doc->'quotes',doc->'charts')
   on conflict(account_id) do update set quotes=excluded.quotes,charts=excluded.charts;
 end if;
 update public.pf_accounts set synced_at=ts, revision=revision+1, balance=amount_now,
   market_time=case when not manual then (doc->>'market_time')::bigint end,
   requested=case when requested=request_id then null else requested end,failed_at=null where id=a.id;
end $$;

create function pf_private.pf_import(p_account uuid,p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare a public.pf_accounts;
begin
 select * into strict a from public.pf_accounts where owner_id=pf_private.me() and id=p_account and source='file' for update;
 perform pf_private.ingest(a,p_data,null);
end $$;

-- La clave del lector solo permite consultar su petición y subir un corte, nunca leer el diario.
create function pf_private.pf_device(p_key text,p_request uuid default null,p_data jsonb default null,p_failed boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.pf_accounts;
begin
 select ac.* into strict a from public.pf_accounts ac join pf_private.devices d on d.account_id=ac.id
  where ac.linked and ac.source='mt5' and p_key ~ '^[0-9a-f]{64}$'
    and d.key_hash=pg_catalog.sha256(convert_to(p_key,'UTF8')) and pf_private.allowed(ac.owner_id)
  for update of ac;
 if p_failed then
  update public.pf_accounts set failed_at=clock_timestamp(),
   requested=case when requested=p_request then null else requested end where id=a.id;
 elsif p_data is not null then
  perform pf_private.ingest(a,p_data,p_request);
 end if;
 return jsonb_build_object('id',a.id,'requested',a.requested,'revision',a.revision);
end $$;

-- PostgREST solo expone funciones invocadoras. El esquema privado queda fuera de Data API.
create function public.pf_request(p_account uuid,p_revoke boolean default false) returns void
 language sql security invoker set search_path='' as $$select pf_private.pf_request(p_account,p_revoke)$$;
create function public.pf_pair(p_account uuid,p_fingerprint text,p_digest text) returns void
 language sql security invoker set search_path='' as $$select pf_private.pf_pair(p_account,p_fingerprint,p_digest)$$;
create function public.pf_import(p_account uuid,p_data jsonb) returns void
 language sql security invoker set search_path='' as $$select pf_private.pf_import(p_account,p_data)$$;
create function public.pf_device(p_key text,p_request uuid default null,p_data jsonb default null,p_failed boolean default false)
 returns jsonb language sql security invoker set search_path='' as $$
 select pf_private.pf_device(p_key,p_request,p_data,p_failed)$$;
revoke execute on all functions in schema pf_private from public,anon,authenticated;
grant usage on schema pf_private to authenticated,anon;
grant execute on function pf_private.me(),pf_private.pf_request(uuid,boolean),pf_private.pf_pair(uuid,text,text),
 pf_private.pf_import(uuid,jsonb) to authenticated;
grant execute on function pf_private.pf_device(text,uuid,jsonb,boolean) to anon;
revoke execute on function public.pf_request(uuid,boolean),public.pf_pair(uuid,text,text),
 public.pf_import(uuid,jsonb),public.pf_device(text,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.pf_request(uuid,boolean),public.pf_pair(uuid,text,text),public.pf_import(uuid,jsonb) to authenticated;
grant execute on function public.pf_device(text,uuid,jsonb,boolean) to anon;
commit;
