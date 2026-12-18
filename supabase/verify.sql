-- SOLO SQL Editor. Sin tráfico a Auth, sin correos ni datos financieros.
-- Las identidades técnicas existen únicamente dentro de esta transacción.
begin;
do $$
begin
 if (select count(*) from pf_private.members where enabled)<>1 then raise exception 'Se requiere un miembro'; end if;
 if exists(select from storage.buckets where id='pf-reviews' and public)
   or (select count(*) from pg_tables where schemaname='public' and tablename like 'pf_%' and rowsecurity)<>8
 then raise exception 'Revisar RLS o bucket'; end if;
 begin
  insert into auth.users(id,email) values(gen_random_uuid(),'pf-not-allowed@example.invalid');
  raise exception 'Se aceptó un correo ajeno';
 exception when insufficient_privilege then null;
 end;
end $$;
insert into pf_private.members(email) values('pf-a@example.invalid'),('pf-b@example.invalid');
insert into auth.users(id,email,email_confirmed_at) values
 ('a0000000-0000-4000-8000-000000000001','pf-a@example.invalid',now()),
 ('b0000000-0000-4000-8000-000000000002','pf-b@example.invalid',now());
set local role authenticated;
set local request.jwt.claims='{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
declare file_id uuid; reader_id uuid;
begin
 if (select count(*) from public.pf_profiles)<>1 then raise exception 'RLS perfil'; end if;
 update public.pf_profiles set alias='QA';
 insert into public.pf_accounts(label,broker,kind,source,currency,digits) values('A','QA','demo','file','USD',2) returning id into file_id;
 insert into public.pf_accounts(label,broker,kind,source,currency,digits) values('B','QA','demo','mt5','EUR',2) returning id into reader_id;
 perform set_config('pf.reader_id',reader_id::text,true);
 perform set_config('pf.file_id',file_id::text,true);
 perform public.pf_import(file_id,'{"currency":"USD","digits":2,"trades":[],"movements":[]}'::jsonb);
 if (select revision from public.pf_accounts where id=file_id)<>1 then raise exception 'Importación'; end if;
 perform public.pf_pair(reader_id,repeat('b',64),encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'));
 perform public.pf_request(reader_id);
 if has_table_privilege('authenticated','public.pf_trades','INSERT') then raise exception 'Inserción directa'; end if;
 if has_column_privilege('authenticated','public.pf_accounts','owner_id','UPDATE') then raise exception 'Cambio de titular'; end if;
end $$;
set local request.jwt.claims='{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$
begin
 if exists(select from public.pf_accounts) or exists(select from public.pf_profiles where alias='QA') then raise exception 'Fuga RLS'; end if;
 update public.pf_accounts set label='Denegado';
 if found then raise exception 'Escritura ajena'; end if;
 begin
  perform public.pf_import(current_setting('pf.file_id')::uuid,'{}'::jsonb);
  raise exception 'Importación ajena';
 exception when no_data_found then null;
 end;
 begin
  perform public.pf_request(current_setting('pf.reader_id')::uuid);
  raise exception 'Sincronización ajena' using errcode='23514';
 exception when raise_exception then null;
 end;
end $$;
set local role anon;
do $$
declare job jsonb;
begin
 if has_table_privilege('anon','public.pf_accounts','SELECT') or has_function_privilege('anon','public.pf_import(uuid,jsonb)','EXECUTE') then raise exception 'Acceso anónimo'; end if;
 begin
  perform public.pf_device(repeat('c',64));
  raise exception 'Clave ajena aceptada';
 exception when no_data_found then null;
 end;
 job:=public.pf_device(repeat('a',64));
 if job->>'id' is distinct from current_setting('pf.reader_id') or job->>'requested' is null then raise exception 'Cola'; end if;
 perform public.pf_device(repeat('a',64),(job->>'requested')::uuid,null,true);
 if public.pf_device(repeat('a',64))->>'requested' is not null then raise exception 'Cola pendiente'; end if;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select public.pf_request(current_setting('pf.reader_id')::uuid,true);
set local role anon;
do $$
begin
 begin
  perform public.pf_device(repeat('a',64));
  raise exception 'Clave revocada aceptada';
 exception when no_data_found then null;
 end;
end $$;
select 'OK' as pf_rls_check;
rollback;
