-- Firma electrónica simple en la app (fase 7; decisión de Enric del 27/11/2026, pregunta 1). Pieza común para el
-- contrato del trabajador (parte 2) y el CPD que firma el cliente (parte 3). Firma simple (eIDAS art. 3.10, Ley 6/2020):
-- su valor depende de las evidencias [verificar validez en el contrato de trabajo y el CPD con la asesoría].
--
--   signature_requests   solicitud de firma sobre un PDF de `documents` (del expediente o de la petición). Al crearla
--                        la API guarda el SHA-256 del fichero, que no cambia. Estado: pending, signed, rejected,
--                        expired o cancelled. Al completarse, la API genera la copia con la hoja de evidencias.
--   signature_signers    firmantes (trabajador, contacto del cliente o la ETT), en orden. El trabajador y el cliente
--                        firman con un enlace de un solo uso: solo se guarda el hash del token. Antes de ver el
--                        documento confirman los 4 últimos caracteres de su documento de identidad (5 intentos).
--   signature_evidence   evidencias: solo se añaden (ni UPDATE ni DELETE, tampoco desde la API). Hora del servidor,
--                        IP, navegador, hash del documento, método de identificación, texto aceptado y canal.
--
-- Las rutas públicas (sin sesión) no leen tablas: llaman a funciones security definer que reciben el hash del token
-- (quien tiene el token es el firmante). Todas las escrituras de evidencias pasan por funciones.

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description) values
  ('signatures.manage', 'laboral', 'Crear solicitudes de firma, generar y enviar los enlaces y anularlas'),
  ('signatures.sign_ett', 'laboral', 'Firmar en nombre de la ETT (el representante de Mi ETT)');

insert into public.role_permissions (tenant_id, role_id, permission_code)
select r.tenant_id, r.id, p.permission_code
from public.roles r
join (values ('admin', 'signatures.manage'), ('admin', 'signatures.sign_ett'), ('laboral', 'signatures.manage'))
  as p (role_code, permission_code) on p.role_code = r.code
where r.is_system and r.deleted_at is null
on conflict do nothing;

create or replace function private.seed_tenant_signature_permissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.role_permissions (tenant_id, role_id, permission_code)
  select new.tenant_id, new.id, p.permission_code
  from (values ('admin', 'signatures.manage'), ('admin', 'signatures.sign_ett'), ('laboral', 'signatures.manage'))
    as p (role_code, permission_code)
  where p.role_code = new.code and new.is_system
  on conflict do nothing;
  return new;
end;
$$;

-- Los roles de serie los crea seed_tenant_roles al dar de alta la ETT: los permisos de firma se añaden al crear cada rol.
create trigger trg_roles_seed_signature_permissions after insert on public.roles
  for each row execute function private.seed_tenant_signature_permissions();

-- ---------------------------------------------------------------------------
-- Ajustes de la ETT
-- ---------------------------------------------------------------------------
alter table public.tenants
  add column signature_link_days smallint not null default 7 check (signature_link_days between 1 and 60),
  add column signature_request_days smallint not null default 30 check (signature_request_days between 1 and 365);

comment on column public.tenants.signature_link_days is 'Días que vale un enlace de firma (por defecto 7)';
comment on column public.tenants.signature_request_days is 'Días que vale una solicitud de firma antes de caducar (por defecto 30)';

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table public.signature_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  request_id uuid not null,
  hiring_file_id uuid,
  employment_contract_id uuid,
  kind varchar(30) not null check (kind in ('employment_contract', 'cpd', 'other')),
  title varchar(200) not null check (length(trim(title)) > 0),
  document_id uuid not null,
  document_sha256 char(64) not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  -- Texto exacto que acepta cada firmante («He leído…»).
  acceptance_text text not null,
  ordered boolean not null default false,
  -- simple: firma en la app. Más adelante, un proveedor de firma avanzada (preguntas 2 y 3).
  provider varchar(20) not null default 'simple' check (provider in ('simple')),
  status varchar(20) not null default 'pending' check (status in ('pending', 'signed', 'rejected', 'expired', 'cancelled')),
  expires_at timestamptz not null,
  completed_at timestamptz,
  signed_document_id uuid,
  signed_document_sha256 char(64) check (signed_document_sha256 ~ '^[0-9a-f]{64}$'),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason varchar(250),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, request_id) references public.requests (tenant_id, id) on delete cascade,
  foreign key (tenant_id, hiring_file_id) references public.hiring_files (tenant_id, id) on delete cascade,
  foreign key (tenant_id, employment_contract_id) references public.employment_contracts (tenant_id, id) on delete cascade,
  foreign key (tenant_id, document_id) references public.documents (tenant_id, id),
  foreign key (tenant_id, signed_document_id) references public.documents (tenant_id, id),
  check ((status = 'signed') = (completed_at is not null and signed_document_id is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check (kind <> 'employment_contract' or hiring_file_id is not null),
  check (employment_contract_id is null or hiring_file_id is not null)
);

create index signature_requests_request_idx on public.signature_requests (tenant_id, request_id, created_at desc);
create index signature_requests_file_idx on public.signature_requests (tenant_id, hiring_file_id);
create unique index signature_requests_contract_pending_uniq on public.signature_requests (employment_contract_id)
  where status = 'pending' and employment_contract_id is not null;
create unique index signature_requests_cpd_pending_uniq on public.signature_requests (request_id)
  where status = 'pending' and kind = 'cpd';

comment on table public.signature_requests is
  'Solicitudes de firma simple sobre un PDF (hash fijado al crearla). Evidencias en signature_evidence';

create table public.signature_signers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  signature_request_id uuid not null,
  position smallint not null check (position >= 1),
  role varchar(10) not null check (role in ('worker', 'client', 'ett')),
  candidate_id uuid,
  client_contact_id uuid,
  -- Nombre en el momento de crear la solicitud (lo que se enseña y sale en la hoja de evidencias).
  signer_name varchar(200) not null,
  status varchar(10) not null default 'pending' check (status in ('pending', 'signed', 'rejected')),
  -- Enlace (trabajador y cliente): solo el hash SHA-256 del token.
  token_hash char(64) unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_expires_at timestamptz,
  token_verified_at timestamptz,
  -- Firmó o rechazó con este enlace: ya no vale para firmar, pero sí para ver y descargar la copia firmada hasta que caduque.
  token_used_at timestamptz,
  failed_attempts smallint not null default 0,
  link_sent_at timestamptz,
  link_channel varchar(10) check (link_channel in ('whatsapp', 'email', 'sms', 'copy', 'other')),
  signed_at timestamptz,
  signed_by uuid references public.profiles (id) on delete set null,
  rejected_at timestamptz,
  reject_reason varchar(500),
  unique (tenant_id, id),
  unique (signature_request_id, position),
  foreign key (tenant_id, signature_request_id) references public.signature_requests (tenant_id, id) on delete cascade,
  foreign key (tenant_id, candidate_id) references public.candidates (tenant_id, id) on delete cascade,
  foreign key (tenant_id, client_contact_id) references public.client_contacts (tenant_id, id),
  check ((role = 'worker') = (candidate_id is not null)),
  check ((role = 'client') = (client_contact_id is not null)),
  check (role <> 'ett' or token_hash is null),
  check ((status = 'signed') = (signed_at is not null)),
  check ((status = 'rejected') = (rejected_at is not null))
);

create index signature_signers_request_idx on public.signature_signers (tenant_id, signature_request_id);

create table public.signature_evidence (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  signature_request_id uuid not null,
  signer_id uuid,
  event varchar(30) not null check (event in (
    'created', 'link_created', 'link_sent', 'viewed', 'verification_failed', 'verification_locked', 'verified', 'signed',
    'rejected', 'completed', 'cancelled', 'expired', 'document_mismatch')),
  -- Hora del servidor de base de datos (no la manda nadie).
  occurred_at timestamptz not null default now(),
  actor_user_id uuid references public.profiles (id) on delete set null,
  ip varchar(64),
  user_agent varchar(500),
  document_sha256 char(64),
  identification_method varchar(30) check (identification_method in ('id_document_last4', 'session')),
  accepted_text text,
  channel varchar(10),
  details jsonb not null default '{}'::jsonb,
  unique (tenant_id, id),
  foreign key (tenant_id, signature_request_id) references public.signature_requests (tenant_id, id) on delete cascade
);

create index signature_evidence_request_idx on public.signature_evidence (tenant_id, signature_request_id, id);

comment on table public.signature_evidence is
  'Evidencias de la firma: solo se añaden. Se conservan con el documento firmado [verificar plazo con la asesoría]';

-- Solo se añaden: se borran únicamente al borrar la ETT (o la solicitud por cascada al borrar la petición, que no hace la API).
create or replace function private.signature_evidence_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Las evidencias de firma no se borran' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' and (
       not exists (select 1 from public.tenants t where t.id = old.tenant_id)
       or not exists (select 1 from public.signature_requests s where s.tenant_id = old.tenant_id and s.id = old.signature_request_id)) then
    return old;
  end if;
  raise exception 'Las evidencias de firma no se cambian ni se borran' using errcode = '42501';
end;
$$;

create trigger trg_signature_evidence_append_only before update or delete on public.signature_evidence
  for each row execute function private.signature_evidence_append_only();
create trigger trg_signature_evidence_no_truncate before truncate on public.signature_evidence
  for each statement execute function private.signature_evidence_append_only();

-- Inmutables de la solicitud y reglas al crearla.
create or replace function private.signature_requests_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc record;
begin
  if tg_op = 'INSERT' then
    select d.entity_type, d.entity_id, d.mime_type into v_doc
    from public.documents d where d.tenant_id = new.tenant_id and d.id = new.document_id and d.deleted_at is null;
    if v_doc is null or v_doc.mime_type <> 'application/pdf' then
      raise exception 'El documento a firmar tiene que ser un PDF' using errcode = 'TN422';
    end if;
    if not ((v_doc.entity_type = 'hiring_file' and v_doc.entity_id = new.hiring_file_id)
            or (v_doc.entity_type = 'request' and v_doc.entity_id = new.request_id and new.hiring_file_id is null)) then
      raise exception 'El documento tiene que ser del expediente o de la petición de la solicitud' using errcode = 'TN422';
    end if;
    if new.hiring_file_id is not null and not exists (
      select 1 from public.hiring_files f where f.tenant_id = new.tenant_id and f.id = new.hiring_file_id
        and f.request_id = new.request_id and f.status = 'open') then
      raise exception 'El expediente no es de la petición o está cancelado' using errcode = 'TN422';
    end if;
    if new.employment_contract_id is not null and not exists (
      select 1 from public.employment_contracts k where k.tenant_id = new.tenant_id and k.id = new.employment_contract_id
        and k.hiring_file_id = new.hiring_file_id and k.status = 'active') then
      raise exception 'El contrato no es de este expediente o está cancelado' using errcode = 'TN422';
    end if;
    if new.kind = 'cpd' and new.hiring_file_id is not null then
      raise exception 'El CPD se firma desde la petición' using errcode = 'TN422';
    end if;
    new.status := 'pending';
    new.created_by := (select p.id from public.profiles p where p.id = auth.uid());
    new.created_at := now();
    return new;
  end if;
  if (new.request_id, new.hiring_file_id, new.employment_contract_id, new.kind, new.document_id, new.document_sha256,
      new.acceptance_text, new.ordered, new.provider, new.created_by, new.created_at)
     is distinct from (old.request_id, old.hiring_file_id, old.employment_contract_id, old.kind, old.document_id,
                       old.document_sha256, old.acceptance_text, old.ordered, old.provider, old.created_by, old.created_at) then
    raise exception 'El documento, su huella y los datos de la solicitud no cambian: anúlala y crea otra' using errcode = 'TN422';
  end if;
  if old.status <> 'pending' and new.status is distinct from old.status then
    raise exception 'La solicitud ya está cerrada' using errcode = 'TN409';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_signature_requests_before_write before insert or update on public.signature_requests
  for each row execute function private.signature_requests_before_write();

-- ---------------------------------------------------------------------------
-- Visibilidad
-- ---------------------------------------------------------------------------
create or replace function private.signature_visible(p_tenant_id uuid, p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_superadmin() or (
    p_tenant_id = private.current_tenant_id()
    and (private.hiring_file_visible(p_tenant_id, p_request_id)
         or exists (select 1 from public.requests r where r.tenant_id = p_tenant_id and r.id = p_request_id
                    and private.request_branch_visible(r.tenant_id, r.branch_id)))
  )
$$;

grant execute on function private.signature_visible(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Evidencias y operaciones (security definer). Las rutas con sesión comprueban aquí el permiso; las públicas, el token.
-- ---------------------------------------------------------------------------
create or replace function private.signature_add_evidence(
  p_tenant_id uuid, p_request_id uuid, p_signer_id uuid, p_event text, p_ip text, p_user_agent text,
  p_sha256 text default null, p_method text default null, p_accepted_text text default null, p_channel text default null,
  p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.signature_evidence (tenant_id, signature_request_id, signer_id, event, actor_user_id, ip, user_agent,
    document_sha256, identification_method, accepted_text, channel, details)
  values (p_tenant_id, p_request_id, p_signer_id, p_event, (select p.id from public.profiles p where p.id = auth.uid()),
    left(p_ip, 64), left(p_user_agent, 500), p_sha256, p_method, p_accepted_text, p_channel, coalesce(p_details, '{}'::jsonb))
$$;

-- Caduca la solicitud si ya pasó su plazo (se llama al leerla).
create or replace function private.signature_expire_if_due(p_tenant_id uuid, p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.signature_requests set status = 'expired'
  where tenant_id = p_tenant_id and id = p_request_id and status = 'pending' and expires_at < now();
  if found then
    perform private.signature_add_evidence(p_tenant_id, p_request_id, null, 'expired', null, null);
  end if;
end;
$$;

-- Con sesión (signatures.manage): evidencia de una acción de la ETT. created: al crear la solicitud; link_sent: la ETT
-- pulsó «enviar» (canal); cancelled: la anula, con el motivo.
create or replace function private.signature_log(p_request_id uuid, p_signer_id uuid, p_event text, p_ip text, p_user_agent text,
  p_channel text default null, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant_id();
  v_r public.signature_requests;
begin
  select s.* into v_r from public.signature_requests s where s.tenant_id = v_tenant and s.id = p_request_id;
  if v_r.id is null or not private.hiring_step_writable(v_tenant, v_r.request_id, 'signatures.manage')
     or p_event not in ('created', 'link_sent', 'cancelled') then
    raise exception 'No tienes permiso para esta solicitud de firma (signatures.manage)' using errcode = '42501';
  end if;
  if p_event = 'link_sent' then
    update public.signature_signers set link_sent_at = now(), link_channel = p_channel
    where tenant_id = v_tenant and id = p_signer_id and signature_request_id = p_request_id and token_hash is not null;
    if not found then
      raise exception 'Ese firmante no tiene un enlace activo: genéralo antes' using errcode = 'TN409';
    end if;
  elsif p_event = 'cancelled' then
    if v_r.status <> 'pending' then
      raise exception 'La solicitud ya está cerrada' using errcode = 'TN409';
    end if;
    update public.signature_requests
       set status = 'cancelled', cancelled_at = now(), cancelled_by = (select p.id from public.profiles p where p.id = auth.uid()),
           cancel_reason = p_details ->> 'reason'
     where id = p_request_id;
    update public.signature_signers set token_hash = null where signature_request_id = p_request_id;
  end if;
  perform private.signature_add_evidence(v_tenant, p_request_id, p_signer_id, p_event, p_ip, p_user_agent, null, null, null,
                                         p_channel, p_details);
end;
$$;

-- Con sesión (signatures.manage): enlace nuevo para un firmante (invalida el anterior).
create or replace function private.signature_new_link(p_signer_id uuid, p_token_hash text, p_ip text, p_user_agent text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant_id();
  v_s record;
  v_expires timestamptz;
begin
  select g.*, r.request_id, r.status as request_status, r.expires_at as request_expires_at
    into v_s
  from public.signature_signers g join public.signature_requests r on r.tenant_id = g.tenant_id and r.id = g.signature_request_id
  where g.tenant_id = v_tenant and g.id = p_signer_id;
  if v_s is null or not private.hiring_step_writable(v_tenant, v_s.request_id, 'signatures.manage') then
    raise exception 'No tienes permiso para enviar esta firma (signatures.manage)' using errcode = '42501';
  end if;
  if v_s.role = 'ett' then
    raise exception 'La ETT firma con su sesión, sin enlace' using errcode = 'TN422';
  end if;
  if v_s.request_status <> 'pending' or v_s.status <> 'pending' then
    raise exception 'La solicitud ya no está pendiente de esta firma' using errcode = 'TN409';
  end if;
  v_expires := least(now() + make_interval(days => (select t.signature_link_days from public.tenants t where t.id = v_tenant)),
                     v_s.request_expires_at);
  update public.signature_signers
     set token_hash = p_token_hash, token_expires_at = v_expires, token_verified_at = null, token_used_at = null, failed_attempts = 0
   where tenant_id = v_tenant and id = p_signer_id;
  perform private.signature_add_evidence(v_tenant, v_s.signature_request_id, p_signer_id, 'link_created', p_ip, p_user_agent,
                                         null, null, null, null, jsonb_build_object('expiresAt', v_expires));
  return v_expires;
end;
$$;

-- Público: todo lo que hace falta para enseñar el enlace. null si el token no existe (o ya se sustituyó).
create or replace function private.signature_public_context(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_waiting text;
  v_status text;
  v_pending text;
begin
  select g.id as signer_id, g.tenant_id, g.signature_request_id, g.position, g.role, g.signer_name, g.status as signer_status,
         g.token_expires_at, g.token_verified_at, g.failed_attempts, r.status, r.kind, r.title, r.document_sha256,
         r.acceptance_text, r.ordered, r.expires_at, d.storage_path, d.name as document_name,
         coalesce(lp.trade_name, co.name) as ett_name, g.token_used_at, sd.storage_path as signed_storage_path,
         sd.name as signed_document_name, r.signed_document_sha256, cl.legal_name as client_name, q.position_name,
         to_char(coalesce(f.start_date, q.start_date), 'YYYY-MM-DD') as start_date, to_char(q.end_date, 'YYYY-MM-DD') as end_date
    into v_s
  from public.signature_signers g
  join public.signature_requests r on r.tenant_id = g.tenant_id and r.id = g.signature_request_id
  join public.documents d on d.tenant_id = r.tenant_id and d.id = r.document_id
  join public.requests q on q.tenant_id = r.tenant_id and q.id = r.request_id
  join public.companies co on co.tenant_id = q.tenant_id and co.id = q.company_id
  join public.clients cl on cl.tenant_id = q.tenant_id and cl.id = q.client_id
  left join public.company_legal_profiles lp on lp.tenant_id = q.tenant_id and lp.company_id = q.company_id
  left join public.hiring_files f on f.tenant_id = r.tenant_id and f.id = r.hiring_file_id
  left join public.documents sd on sd.tenant_id = r.tenant_id and sd.id = r.signed_document_id
  where g.token_hash = p_token_hash;
  if v_s is null then
    return null;
  end if;
  perform private.signature_expire_if_due(v_s.tenant_id, v_s.signature_request_id);
  select r.status into v_status from public.signature_requests r
  where r.tenant_id = v_s.tenant_id and r.id = v_s.signature_request_id;
  if v_s.ordered then
    select string_agg(g.signer_name, ', ' order by g.position) into v_waiting
    from public.signature_signers g
    where g.tenant_id = v_s.tenant_id and g.signature_request_id = v_s.signature_request_id and g.position < v_s.position
      and g.status <> 'signed';
  end if;
  select string_agg(g.signer_name, ', ' order by g.position) into v_pending
  from public.signature_signers g
  where g.tenant_id = v_s.tenant_id and g.signature_request_id = v_s.signature_request_id and g.status = 'pending'
    and g.id <> v_s.signer_id;
  return jsonb_build_object(
    'tenantId', v_s.tenant_id, 'requestId', v_s.signature_request_id, 'signerId', v_s.signer_id, 'role', v_s.role,
    'signerName', v_s.signer_name, 'signerStatus', v_s.signer_status, 'status', v_status, 'kind', v_s.kind,
    'title', v_s.title, 'documentSha256', v_s.document_sha256, 'acceptanceText', v_s.acceptance_text,
    'tokenExpiresAt', v_s.token_expires_at, 'verified', v_s.token_verified_at is not null,
    'failedAttempts', v_s.failed_attempts, 'storagePath', v_s.storage_path, 'documentName', v_s.document_name,
    'ettName', v_s.ett_name, 'waitingFor', v_waiting, 'pendingSigners', v_pending, 'used', v_s.token_used_at is not null,
    'signedStoragePath', v_s.signed_storage_path, 'signedDocumentName', v_s.signed_document_name,
    'signedDocumentSha256', v_s.signed_document_sha256,
    'summary', jsonb_build_object('clientName', v_s.client_name, 'positionName', v_s.position_name,
                                  'startDate', v_s.start_date, 'endDate', v_s.end_date));
end;
$$;

-- Público: comprobar los 4 últimos caracteres del documento. 5 fallos bloquean el enlace (se borra su hash).
create or replace function private.signature_public_verify(p_token_hash text, p_code text, p_ip text, p_user_agent text,
  p_max_attempts integer default 5)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_expected text;
  v_ok boolean;
begin
  select g.* into v_s from public.signature_signers g where g.token_hash = p_token_hash for update;
  if v_s is null or v_s.token_used_at is not null then
    return jsonb_build_object('result', 'invalid');
  end if;
  if v_s.role = 'worker' then
    select c.id_document_hint into v_expected from public.candidates c
    where c.tenant_id = v_s.tenant_id and c.id = v_s.candidate_id and c.anonymized_at is null;
  else
    select right(upper(regexp_replace(cc.document_number, '[^0-9A-Za-z]', '', 'g')), 4) into v_expected
    from public.client_contacts cc where cc.tenant_id = v_s.tenant_id and cc.id = v_s.client_contact_id;
  end if;
  v_ok := v_expected is not null and length(v_expected) = 4
          and upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')) = upper(v_expected);
  if v_ok then
    update public.signature_signers set token_verified_at = now(), failed_attempts = 0 where id = v_s.id;
    perform private.signature_add_evidence(v_s.tenant_id, v_s.signature_request_id, v_s.id, 'verified', p_ip, p_user_agent,
                                           null, 'id_document_last4');
    return jsonb_build_object('result', 'ok', 'attemptsLeft', p_max_attempts);
  end if;
  if v_s.failed_attempts + 1 >= p_max_attempts then
    update public.signature_signers set token_hash = null, token_verified_at = null, failed_attempts = v_s.failed_attempts + 1
    where id = v_s.id;
    perform private.signature_add_evidence(v_s.tenant_id, v_s.signature_request_id, v_s.id, 'verification_locked', p_ip,
                                           p_user_agent, null, 'id_document_last4');
    return jsonb_build_object('result', 'locked', 'attemptsLeft', 0);
  end if;
  update public.signature_signers set failed_attempts = v_s.failed_attempts + 1 where id = v_s.id;
  perform private.signature_add_evidence(v_s.tenant_id, v_s.signature_request_id, v_s.id, 'verification_failed', p_ip,
                                         p_user_agent, null, 'id_document_last4');
  return jsonb_build_object('result', 'failed', 'attemptsLeft', p_max_attempts - v_s.failed_attempts - 1);
end;
$$;

-- Público: evidencia «ha visto el documento» o «el fichero no coincide» (tras verificar).
create or replace function private.signature_public_event(p_token_hash text, p_event text, p_ip text, p_user_agent text, p_sha256 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
begin
  select g.* into v_s from public.signature_signers g where g.token_hash = p_token_hash and g.token_verified_at is not null;
  if v_s is null or p_event not in ('viewed', 'document_mismatch') then
    raise exception 'Enlace no válido' using errcode = '42501';
  end if;
  perform private.signature_add_evidence(v_s.tenant_id, v_s.signature_request_id, v_s.id, p_event, p_ip, p_user_agent, p_sha256,
                                         'id_document_last4');
end;
$$;

-- Firma o rechazo de un firmante (común a enlace y sesión). Devuelve si la solicitud queda completa.
create or replace function private.signature_decide(p_signer_id uuid, p_sign boolean, p_accepted_text text, p_sha256 text,
  p_reason text, p_method text, p_ip text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
  v_r public.signature_requests;
  v_me uuid := (select p.id from public.profiles p where p.id = auth.uid());
begin
  select g.* into v_s from public.signature_signers g where g.id = p_signer_id for update;
  select r.* into v_r from public.signature_requests r where r.tenant_id = v_s.tenant_id and r.id = v_s.signature_request_id for update;
  if v_r.status <> 'pending' or v_s.status <> 'pending' then
    raise exception 'La solicitud ya no está pendiente de esta firma' using errcode = 'TN409';
  end if;
  if p_sign then
    if p_accepted_text is distinct from v_r.acceptance_text then
      raise exception 'El texto aceptado no es el de la solicitud' using errcode = 'TN422';
    end if;
    if p_sha256 is distinct from v_r.document_sha256 then
      raise exception 'El documento visto no es el de la solicitud' using errcode = 'TNDOC';
    end if;
    if v_r.ordered and exists (select 1 from public.signature_signers g where g.signature_request_id = v_r.id
                               and g.position < v_s.position and g.status <> 'signed') then
      raise exception 'Faltan las firmas anteriores' using errcode = 'TNORD';
    end if;
    update public.signature_signers
       set status = 'signed', signed_at = now(), signed_by = case when p_method = 'session' then v_me end,
           token_used_at = case when token_hash is not null then now() end
     where id = v_s.id;
    perform private.signature_add_evidence(v_s.tenant_id, v_r.id, v_s.id, 'signed', p_ip, p_user_agent, p_sha256, p_method,
                                           p_accepted_text);
  else
    update public.signature_signers
       set status = 'rejected', rejected_at = now(), reject_reason = p_reason,
           token_used_at = case when token_hash is not null then now() end
     where id = v_s.id;
    update public.signature_requests set status = 'rejected' where id = v_r.id;
    perform private.signature_add_evidence(v_s.tenant_id, v_r.id, v_s.id, 'rejected', p_ip, p_user_agent, p_sha256, p_method,
                                           null, null, jsonb_build_object('reason', p_reason));
  end if;
  return jsonb_build_object('tenantId', v_s.tenant_id, 'requestId', v_r.id,
    'complete', p_sign and not exists (select 1 from public.signature_signers g where g.signature_request_id = v_r.id
                                       and g.status <> 'signed'));
end;
$$;

-- Público: firmar o rechazar con el enlace (tras verificar y sin caducar).
create or replace function private.signature_public_decide(p_token_hash text, p_sign boolean, p_accepted_text text, p_sha256 text,
  p_reason text, p_ip text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
begin
  select g.* into v_s from public.signature_signers g where g.token_hash = p_token_hash;
  if v_s is null then
    raise exception 'Enlace no válido' using errcode = 'TNLNK';
  end if;
  if v_s.token_expires_at < now() then
    raise exception 'El enlace ha caducado' using errcode = 'TNEXP';
  end if;
  if v_s.token_verified_at is null then
    raise exception 'Antes hay que confirmar la identidad' using errcode = 'TN409';
  end if;
  return private.signature_decide(v_s.id, p_sign, p_accepted_text, p_sha256, p_reason, 'id_document_last4', p_ip, p_user_agent);
end;
$$;

-- Con sesión (signatures.sign_ett): firma de la ETT.
create or replace function private.signature_session_sign(p_signer_id uuid, p_accepted_text text, p_sha256 text, p_ip text,
  p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant_id();
  v_s record;
begin
  select g.role, r.request_id into v_s
  from public.signature_signers g join public.signature_requests r on r.tenant_id = g.tenant_id and r.id = g.signature_request_id
  where g.tenant_id = v_tenant and g.id = p_signer_id;
  if v_s is null or not private.hiring_step_writable(v_tenant, v_s.request_id, 'signatures.sign_ett') then
    raise exception 'No tienes permiso para firmar en nombre de la ETT (signatures.sign_ett)' using errcode = '42501';
  end if;
  if v_s.role <> 'ett' then
    raise exception 'Con la sesión solo firma la ETT; el trabajador y el cliente, con su enlace' using errcode = 'TN422';
  end if;
  perform private.signature_expire_if_due(v_tenant, (select signature_request_id from public.signature_signers where id = p_signer_id));
  return private.signature_decide(p_signer_id, true, p_accepted_text, p_sha256, null, 'session', p_ip, p_user_agent);
end;
$$;

-- Datos de la hoja de evidencias (solo con todas las firmas y aún pendiente de cerrar).
create or replace function private.signature_sheet(p_tenant_id uuid, p_request_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'requestId', r.id, 'title', r.title, 'kind', r.kind, 'originalSha256', r.document_sha256, 'createdAt', r.created_at,
    'storagePath', d.storage_path, 'entityType', d.entity_type, 'entityId', d.entity_id, 'documentName', d.name,
    'ettName', coalesce(lp.trade_name, co.name),
    'signers', (
      select jsonb_agg(jsonb_build_object(
        'role', g.role, 'name', g.signer_name, 'signedAt', g.signed_at, 'channel', g.link_channel,
        'method', e.identification_method, 'ip', e.ip, 'userAgent', e.user_agent, 'acceptedText', e.accepted_text,
        'actorName', p.full_name) order by g.position)
      from public.signature_signers g
      left join lateral (
        select x.* from public.signature_evidence x
        where x.signature_request_id = g.signature_request_id and x.signer_id = g.id and x.event = 'signed'
        order by x.id desc limit 1) e on true
      left join public.profiles p on p.id = g.signed_by
      where g.signature_request_id = r.id))
  from public.signature_requests r
  join public.documents d on d.tenant_id = r.tenant_id and d.id = r.document_id
  join public.requests q on q.tenant_id = r.tenant_id and q.id = r.request_id
  join public.companies co on co.tenant_id = q.tenant_id and co.id = q.company_id
  left join public.company_legal_profiles lp on lp.tenant_id = q.tenant_id and lp.company_id = q.company_id
  where r.tenant_id = p_tenant_id and r.id = p_request_id and r.status = 'pending'
    and not exists (select 1 from public.signature_signers g where g.signature_request_id = r.id and g.status <> 'signed')
$$;

-- Al completarse: guarda la copia firmada (la genera y la sube la API) y cierra la solicitud.
create or replace function private.signature_complete(p_tenant_id uuid, p_request_id uuid, p_storage_path text, p_name text,
  p_size bigint, p_sha256 text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.signature_requests;
  v_doc public.documents;
  v_type uuid;
  v_new uuid;
begin
  select r.* into v_r from public.signature_requests r where r.tenant_id = p_tenant_id and r.id = p_request_id for update;
  if v_r.status <> 'pending' or exists (select 1 from public.signature_signers g where g.signature_request_id = v_r.id
                                         and g.status <> 'signed') then
    raise exception 'La solicitud no tiene todas las firmas' using errcode = 'TN409';
  end if;
  select d.* into v_doc from public.documents d where d.tenant_id = p_tenant_id and d.id = v_r.document_id;
  select c.id into v_type from public.catalog_items c
  where c.tenant_id = p_tenant_id and c.catalog = 'document_type' and c.deleted_at is null
    and c.code = case v_r.kind when 'employment_contract' then 'hiring_contract' when 'cpd' then 'request_cpd_signed' end;
  insert into public.documents (tenant_id, entity_type, entity_id, type_id, name, storage_path, mime_type, size_bytes, status,
                                notes, validated_at)
  values (p_tenant_id, v_doc.entity_type, v_doc.entity_id, coalesce(v_type, v_doc.type_id), p_name, p_storage_path,
          'application/pdf', p_size, 'validated', 'Firmado en la app (firma simple) con la hoja de evidencias', now())
  returning id into v_new;
  update public.signature_requests
     set status = 'signed', completed_at = now(), signed_document_id = v_new, signed_document_sha256 = p_sha256
   where id = v_r.id;
  perform private.signature_add_evidence(p_tenant_id, v_r.id, null, 'completed', null, null, p_sha256, null, null, null,
                                         jsonb_build_object('signedDocumentId', v_new));
  return v_new;
end;
$$;

grant execute on function
  private.signature_add_evidence(uuid, uuid, uuid, text, text, text, text, text, text, text, jsonb),
  private.signature_expire_if_due(uuid, uuid),
  private.signature_log(uuid, uuid, text, text, text, text, jsonb),
  private.signature_new_link(uuid, text, text, text),
  private.signature_public_context(text),
  private.signature_public_verify(text, text, text, text, integer),
  private.signature_public_event(text, text, text, text, text),
  private.signature_decide(uuid, boolean, text, text, text, text, text, text),
  private.signature_public_decide(text, boolean, text, text, text, text, text),
  private.signature_session_sign(uuid, text, text, text, text),
  private.signature_complete(uuid, uuid, text, text, bigint, text),
  private.signature_sheet(uuid, uuid)
to authenticated, service_role;
-- La función común de firma y las evidencias sueltas no se llaman desde fuera.
revoke execute on function private.signature_decide(uuid, boolean, text, text, text, text, text, text),
  private.signature_add_evidence(uuid, uuid, uuid, text, text, text, text, text, text, text, jsonb) from authenticated;

-- ---------------------------------------------------------------------------
-- Historial y RLS
-- ---------------------------------------------------------------------------
create or replace function private.activity_label(p_entity_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_entity_type
    when 'client' then 'cliente'
    when 'client_center' then 'centro de trabajo'
    when 'client_contact' then 'contacto'
    when 'client_billing' then 'facturación'
    when 'document' then 'documento'
    when 'quote' then 'presupuesto'
    when 'quote_version' then 'versión del presupuesto'
    when 'quote_position' then 'puesto'
    when 'request' then 'petición'
    when 'candidate' then 'candidato'
    when 'application' then 'candidatura'
    when 'hiring_file' then 'expediente'
    when 'employment_contract' then 'contrato'
    when 'request_declaration' then 'declaración del art. 8'
    when 'signature_request' then 'solicitud de firma'
    else p_entity_type
  end
$$;

create trigger trg_signature_requests_activity after insert or update on public.signature_requests
  for each row execute function private.log_activity('signature_request', 'title', 'request', 'request_id');

create or replace function private.activity_visible(p_entity_type text, p_entity_id uuid, p_parent_type text, p_parent_id uuid)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return case p_entity_type
    when 'client' then exists (select 1 from public.clients c where c.id = p_entity_id)
    when 'client_billing' then
      (private.is_superadmin() or private.has_permission('clients.billing.manage'))
      and private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'client_center' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'client_contact' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'document' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'quote' then exists (select 1 from public.quotes q where q.id = p_entity_id)
    when 'quote_version' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'quote_position' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'request' then exists (select 1 from public.requests r where r.id = p_entity_id)
    when 'candidate' then exists (select 1 from public.candidates c where c.id = p_entity_id)
    when 'application' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'hiring_file' then exists (select 1 from public.hiring_files f where f.id = p_entity_id)
    when 'employment_contract' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'request_declaration' then private.activity_visible(p_parent_type, p_parent_id, null, null)
    when 'signature_request' then exists (select 1 from public.signature_requests s where s.id = p_entity_id)
    else false
  end;
end;
$$;

revoke all on table public.signature_requests, public.signature_signers, public.signature_evidence from anon;
revoke delete, truncate, references, trigger on table public.signature_requests, public.signature_signers from authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.signature_evidence from authenticated;
-- Los firmantes los cambian las funciones (enlace, intentos, firma); con sesión solo se crean.
revoke update on table public.signature_signers from authenticated;

alter table public.signature_requests enable row level security;
alter table public.signature_signers enable row level security;
alter table public.signature_evidence enable row level security;

create policy signature_requests_select on public.signature_requests for select to authenticated
using (private.signature_visible(tenant_id, request_id));
create policy signature_requests_insert on public.signature_requests for insert to authenticated
with check (private.hiring_step_writable(tenant_id, request_id, 'signatures.manage'));
create policy signature_requests_update on public.signature_requests for update to authenticated
using (private.hiring_step_writable(tenant_id, request_id, 'signatures.manage'))
with check (private.hiring_step_writable(tenant_id, request_id, 'signatures.manage'));

create policy signature_signers_select on public.signature_signers for select to authenticated
using (exists (select 1 from public.signature_requests s where s.tenant_id = signature_signers.tenant_id
               and s.id = signature_signers.signature_request_id));
create policy signature_signers_insert on public.signature_signers for insert to authenticated
with check (exists (select 1 from public.signature_requests s where s.tenant_id = signature_signers.tenant_id
                    and s.id = signature_signers.signature_request_id
                    and private.hiring_step_writable(s.tenant_id, s.request_id, 'signatures.manage')));

create policy signature_evidence_select on public.signature_evidence for select to authenticated
using (exists (select 1 from public.signature_requests s where s.tenant_id = signature_evidence.tenant_id
               and s.id = signature_evidence.signature_request_id));
