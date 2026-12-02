-- Firma: arreglos del QA del 02/12/2026 (docs/qa/2026-12-02-qa-demo.md, sección 1).
--
--   F3  La identificación con el documento queda en el dispositivo, no en el enlace: al verificar, la API da un token de
--       sesión corto (30 min; solo su hash aquí) que se exige para ver el documento, firmar y rechazar. Otro navegador
--       con el mismo enlace vuelve a pedir el código (y cuenta intentos).
--   F5  No se firma sin haber abierto el documento en esa sesión.
--   F6  El CPD se firma solo sobre un documento de tipo «Contrato de puesta a disposición» (request_cpd), no sobre el
--       CPD previo ni otros. Tipo nuevo de documento.
--   F7  No se pide otra firma de un CPD o de un contrato ya firmados.

alter table public.signature_signers
  add column session_hash char(64) check (session_hash ~ '^[0-9a-f]{64}$'),
  add column session_expires_at timestamptz,
  add column session_viewed_at timestamptz;

comment on column public.signature_signers.session_hash is
  'Hash del token de sesión del navegador que se identificó (30 min). Sin él no se ve el documento ni se firma';

-- Público: abre la sesión del navegador tras verificar (la API la llama justo después de signature_public_verify).
create or replace function private.signature_public_start_session(p_token_hash text, p_session_hash text, p_minutes integer default 30)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expires timestamptz := now() + make_interval(mins => p_minutes);
begin
  update public.signature_signers
     set session_hash = p_session_hash, session_expires_at = v_expires, session_viewed_at = null
   where token_hash = p_token_hash and token_verified_at is not null and token_used_at is null;
  if not found then
    raise exception 'Enlace no válido' using errcode = 'TNLNK';
  end if;
  return v_expires;
end;
$$;

-- Público: ¿este navegador tiene la sesión? (y si ya abrió el documento)
create or replace function private.signature_public_session(p_token_hash text, p_session_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'valid', coalesce(g.session_hash = p_session_hash and g.session_expires_at > now(), false),
    'viewed', coalesce(g.session_hash = p_session_hash and g.session_expires_at > now() and g.session_viewed_at is not null, false),
    'expiresAt', case when g.session_hash = p_session_hash then g.session_expires_at end)
  from public.signature_signers g where g.token_hash = p_token_hash
$$;

drop function private.signature_public_event(text, text, text, text, text);
drop function private.signature_public_decide(text, boolean, text, text, text, text, text);

-- Público: evidencia «ha visto el documento» o «el fichero no coincide», con la sesión del navegador.
create or replace function private.signature_public_event(p_token_hash text, p_session_hash text, p_event text, p_ip text,
  p_user_agent text, p_sha256 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s record;
begin
  select g.* into v_s from public.signature_signers g
  where g.token_hash = p_token_hash and g.session_hash = p_session_hash and g.session_expires_at > now();
  if v_s is null or p_event not in ('viewed', 'document_mismatch') then
    raise exception 'Antes hay que confirmar la identidad en este navegador' using errcode = 'TN409';
  end if;
  if p_event = 'viewed' then
    update public.signature_signers set session_viewed_at = coalesce(session_viewed_at, now()) where id = v_s.id;
  end if;
  perform private.signature_add_evidence(v_s.tenant_id, v_s.signature_request_id, v_s.id, p_event, p_ip, p_user_agent, p_sha256,
                                         'id_document_last4', null, null, jsonb_build_object('session', left(p_session_hash, 12)));
end;
$$;

-- Público: firmar o rechazar con el enlace y la sesión del navegador; para firmar, con el documento abierto en ella.
create or replace function private.signature_public_decide(p_token_hash text, p_session_hash text, p_sign boolean,
  p_accepted_text text, p_sha256 text, p_reason text, p_ip text, p_user_agent text)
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
  if v_s.session_hash is distinct from p_session_hash or v_s.session_expires_at < now() then
    raise exception 'Antes hay que confirmar la identidad en este navegador' using errcode = 'TN409';
  end if;
  if p_sign and v_s.session_viewed_at is null then
    raise exception 'Abre el documento antes de firmarlo' using errcode = 'TN409';
  end if;
  return private.signature_decide(v_s.id, p_sign, p_accepted_text, p_sha256, p_reason, 'id_document_last4', p_ip, p_user_agent);
end;
$$;

grant execute on function
  private.signature_public_start_session(text, text, integer),
  private.signature_public_session(text, text),
  private.signature_public_event(text, text, text, text, text, text),
  private.signature_public_decide(text, text, boolean, text, text, text, text, text)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- F6: tipo de documento del CPD que se firma
-- ---------------------------------------------------------------------------
create or replace function private.seed_hiring_catalogs(p_tenant_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.catalog_items (tenant_id, catalog, code, name, retention_required)
  select p_tenant_id, 'document_type', v.code, v.name, v.retention
  from (values
    ('request_cpd', 'Contrato de puesta a disposición (CPD) para firmar', true),
    ('request_cpd_signed', 'CPD firmado por la empresa usuaria', true),
    ('request_client_declaration', 'Declaración de la empresa usuaria (art. 8)', true),
    ('hiring_contract', 'Contrato de trabajo firmado', true),
    ('hiring_prl_training', 'Certificado de formación PRL', true),
    ('hiring_health_fitness', 'Certificado de aptitud (vigilancia de la salud)', true),
    ('hiring_ppe_delivery', 'Entrega de EPI firmada', false),
    ('hiring_ss_registration', 'Justificante de alta en la Seguridad Social', true),
    ('hiring_contrata', 'Comunicación a Contrat@', true),
    ('hiring_basic_copy', 'Copia básica del contrato', true)
  ) as v (code, name, retention)
  where not exists (
    select 1 from public.catalog_items c
    where c.tenant_id = p_tenant_id and c.catalog = 'document_type' and c.deleted_at is null
      and (c.code = v.code or lower(c.name) = lower(v.name))
  )
$$;

select private.seed_hiring_catalogs(id) from public.tenants;

create or replace function private.signature_requests_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  select t.code into v_type
  from public.documents d join public.catalog_items t on t.tenant_id = d.tenant_id and t.id = d.type_id
  where d.tenant_id = new.tenant_id and d.id = new.document_id;
  if new.kind = 'cpd' and v_type is distinct from 'request_cpd' then
    raise exception 'El CPD se firma sobre el documento «Contrato de puesta a disposición (CPD) para firmar», no sobre el CPD previo ni otros'
      using errcode = 'TN422';
  end if;
  if new.kind = 'cpd' and (
       exists (select 1 from public.signature_requests s where s.tenant_id = new.tenant_id and s.request_id = new.request_id
               and s.kind = 'cpd' and s.status = 'signed')
       or exists (select 1 from public.requests r where r.tenant_id = new.tenant_id and r.id = new.request_id
                  and r.cpd_signed_at is not null)) then
    raise exception 'El CPD de esta petición ya está firmado' using errcode = 'TN409';
  end if;
  if new.employment_contract_id is not null and (
       exists (select 1 from public.signature_requests s where s.tenant_id = new.tenant_id
               and s.employment_contract_id = new.employment_contract_id and s.status = 'signed')
       or exists (select 1 from public.employment_contracts k where k.tenant_id = new.tenant_id
                  and k.id = new.employment_contract_id and k.signed_at is not null)) then
    raise exception 'Ese contrato ya está firmado' using errcode = 'TN409';
  end if;
  return new;
end;
$$;

create trigger trg_signature_requests_rules before insert on public.signature_requests
  for each row execute function private.signature_requests_rules();
