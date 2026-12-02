-- Firma simple: permisos de serie, la huella y el documento no cambian, evidencias que solo se añaden (ni la API ni
-- postgres las cambian), firmantes que solo cambian las funciones, verificación con intentos y aislamiento. Inventado.
select plan(21);

select results_eq(
  $$ select r.code::text, rp.permission_code::text from public.role_permissions rp join public.roles r on r.id = rp.role_id
     where r.tenant_id = '10000000-0000-0000-0000-00000000000a' and rp.permission_code like 'signatures.%' order by 1, 2 $$,
  $$ values ('admin', 'signatures.manage'), ('admin', 'signatures.sign_ett'), ('laboral', 'signatures.manage') $$,
  'crear y enviar firmas: admin y laboral; firmar por la ETT: admin');

alter table public.requests disable trigger trg_requests_before_write;
insert into public.clients (id, tenant_id, company_id, branch_id, code, legal_name) values
  ('81000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
   '30000000-0000-0000-0000-0000000000a1', 'FIRT', 'Cliente Ficticio de Firma, S.L.');
insert into public.client_contacts (id, tenant_id, client_id, name, signs_cpds, document_type, document_number) values
  ('83000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '81000000-0000-0000-0000-0000000000f1',
   'Contacto Ficticio', true, 'nif', '00001234S');
insert into public.quotes (id, tenant_id, company_id, branch_id, client_id, code) values
  ('84000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
   '30000000-0000-0000-0000-0000000000a1', '81000000-0000-0000-0000-0000000000f1', 'PRE-FIRT');
insert into public.quote_versions (id, tenant_id, quote_id, version_number, ss_rates) values
  ('85000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000f1', 1, '{}');
insert into public.quote_positions (id, tenant_id, quote_id, version_id, name, annual_base_salary, annual_hours) values
  ('86000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000f1',
   '85000000-0000-0000-0000-0000000000f1', 'Mozo', 22000, 1750);
insert into public.requests (id, tenant_id, company_id, branch_id, code, client_id, quote_id, quote_version_id, quote_position_id,
  positions_count, position_name, salary_hour) values
  ('87000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
   '30000000-0000-0000-0000-0000000000a1', 'PET-FIRT', '81000000-0000-0000-0000-0000000000f1', '84000000-0000-0000-0000-0000000000f1',
   '85000000-0000-0000-0000-0000000000f1', '86000000-0000-0000-0000-0000000000f1', 1, 'Mozo', 12.57);
alter table public.requests enable trigger trg_requests_before_write;
insert into public.documents (id, tenant_id, entity_type, entity_id, type_id, name, storage_path, mime_type, size_bytes) values
  ('8c000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', 'request', '87000000-0000-0000-0000-0000000000f1',
   (select id from public.catalog_items where tenant_id = '10000000-0000-0000-0000-00000000000a' and code = 'request_cpd'),
   'CPD.pdf', '10000000-0000-0000-0000-00000000000a/request/87000000-0000-0000-0000-0000000000f1/cpd.pdf', 'application/pdf', 100);

-- Selección no crea solicitudes de firma.
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select throws_ok(
  $$ insert into public.signature_requests (tenant_id, request_id, kind, title, document_id, document_sha256, acceptance_text, expires_at)
     values ('10000000-0000-0000-0000-00000000000a', '87000000-0000-0000-0000-0000000000f1', 'cpd', 'CPD', '8c000000-0000-0000-0000-0000000000f1',
             repeat('a', 64), 'He leído', now() + interval '30 days') $$,
  '42501', null, 'Selección no pide firmas (signatures.manage)');
reset role;

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select lives_ok(
  $$ insert into public.signature_requests (id, tenant_id, request_id, kind, title, document_id, document_sha256, acceptance_text, expires_at)
     values ('8f000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '87000000-0000-0000-0000-0000000000f1', 'cpd',
             'CPD ficticio', '8c000000-0000-0000-0000-0000000000f1', repeat('a', 64), 'He leído y firmo', now() + interval '30 days') $$,
  'el administrador pide la firma del CPD');
select throws_ok(
  $$ insert into public.signature_requests (tenant_id, request_id, kind, title, document_id, document_sha256, acceptance_text, expires_at)
     values ('10000000-0000-0000-0000-00000000000a', '87000000-0000-0000-0000-0000000000f1', 'cpd', 'CPD', '8c000000-0000-0000-0000-0000000000f1',
             repeat('a', 64), 'He leído', now() + interval '30 days') $$,
  '23505', null, 'una sola solicitud pendiente por CPD');
select throws_ok(
  $$ update public.signature_requests set document_sha256 = repeat('b', 64) where id = '8f000000-0000-0000-0000-0000000000f1' $$,
  'TN422', null, 'la huella del documento no cambia');
select lives_ok(
  $$ insert into public.signature_signers (id, tenant_id, signature_request_id, position, role, client_contact_id, signer_name)
     values ('8f100000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-00000000000a', '8f000000-0000-0000-0000-0000000000f1',
             1, 'client', '83000000-0000-0000-0000-0000000000f1', 'Contacto Ficticio') $$,
  'con su firmante');
select throws_ok(
  $$ update public.signature_signers set status = 'signed', signed_at = now() where id = '8f100000-0000-0000-0000-0000000000f1' $$,
  '42501', null, 'una firma no se marca a mano: solo con las funciones de firma');
select throws_ok(
  $$ insert into public.signature_evidence (tenant_id, signature_request_id, event) values
       ('10000000-0000-0000-0000-00000000000a', '8f000000-0000-0000-0000-0000000000f1', 'signed') $$,
  '42501', null, 'ni se inventan evidencias');
do $$ begin perform private.signature_new_link('8f100000-0000-0000-0000-0000000000f1', repeat('c', 64), '203.0.113.7', 'Navegador de prueba'); end $$;
reset role;

select ok((select token_expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour'
           from public.signature_signers where id = '8f100000-0000-0000-0000-0000000000f1'),
          'el enlace caduca a los 7 días de la ETT');
-- Sin sesión (como las rutas públicas): solo con el hash del token.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"role":"authenticated"}', true); end $$;
select is((private.signature_public_verify(repeat('c', 64), '9999', null, null) ->> 'result'), 'failed', 'código equivocado');
select is((private.signature_public_verify(repeat('c', 64), '1234S', null, null) ->> 'result'), 'failed',
          'cinco caracteres no valen: son los 4 últimos');
select is((private.signature_public_verify(repeat('c', 64), '234s', null, null) ->> 'result'), 'ok',
          'los 4 últimos del documento del contacto (sin distinguir mayúsculas)');
select ok(private.signature_public_start_session(repeat('c', 64), repeat('e', 64)) > now(), 'al verificar se abre la sesión del navegador');
select is((private.signature_public_session(repeat('c', 64), repeat('f', 64)) ->> 'valid')::boolean, false,
          'otro navegador con el mismo enlace no está identificado');
select throws_ok(
  $$ select private.signature_public_decide(repeat('c', 64), repeat('e', 64), true, 'He leído y firmo', repeat('a', 64), null, null, null) $$,
  'TN409', 'Abre el documento antes de firmarlo', 'sin abrir el documento en esa sesión no se firma');
select is(private.signature_public_context(repeat('d', 64)), null, 'un token que no existe no da nada');
select is((select count(*)::int from public.signature_requests), 0, 'sin sesión no se leen las tablas');
reset role;

select is((select array_agg(event::text order by id) from public.signature_evidence where signature_request_id = '8f000000-0000-0000-0000-0000000000f1'),
          array['link_created', 'verification_failed', 'verification_failed', 'verified'], 'cada paso deja su evidencia');
select throws_ok(
  $$ update public.signature_evidence set ip = '198.51.100.1' where signature_request_id = '8f000000-0000-0000-0000-0000000000f1' $$,
  '42501', null, 'las evidencias no se cambian, tampoco como postgres');
select throws_ok(
  $$ delete from public.signature_evidence where signature_request_id = '8f000000-0000-0000-0000-0000000000f1' $$,
  '42501', null, 'ni se borran');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.signature_requests where id = '8f000000-0000-0000-0000-0000000000f1'), 0,
          'otra ETT no ve la solicitud');
reset role;

select * from finish();
