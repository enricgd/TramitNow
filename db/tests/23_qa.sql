-- Arreglos del QA del 02/12/2026: NIF/CIF con control y código postal (B6), SMI (L4), límites de jornada y contratos
-- (L3, L7), forma de pago a 90 días fuera (L8) y estados al cubrir plazas (B3). Datos inventados.
select plan(12);

select ok(private.valid_spanish_tax_id('B00000117') and private.valid_spanish_tax_id('12345678Z') and private.valid_spanish_tax_id('X1234567L'),
          'CIF, DNI y NIE con su control');
select ok(not private.valid_spanish_tax_id('B00000118') and not private.valid_spanish_tax_id('12345678A'), 'con el control mal, no');
select throws_ok(
  $$ insert into public.clients (tenant_id, company_id, branch_id, code, legal_name, tax_id_type, tax_id)
     values ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1',
             'QAT', 'Cliente Ficticio QA, S.L.', 'nif', 'B00000118') $$,
  'TN422', null, 'un cliente con NIF no válido no entra');
select throws_ok(
  $$ insert into public.addresses (tenant_id, street, postal_code, country_code) values ('10000000-0000-0000-0000-00000000000a', 'Calle Ficticia', '4801', 'ES') $$,
  'TN422', null, 'código postal español de 5 cifras');
select lives_ok(
  $$ insert into public.addresses (tenant_id, street, postal_code, country_code) values ('10000000-0000-0000-0000-00000000000a', 'Rue Fictive', '75001', 'FR') $$,
  'fuera de España, otro formato');
select ok((private.minimum_wage_at(current_date)).annual_amount > 0, 'hay un SMI vigente en el catálogo');
select results_eq(
  $$ select max_daily_hours::float8, max_weekly_hours::float8, production_contract_max_months::int, contract_communication_day_kind::text
     from public.tenants where id = '10000000-0000-0000-0000-00000000000a' $$,
  $$ values (9::float8, 40::float8, 6, 'calendar') $$,
  'límites por defecto: 9 h al día, 40 a la semana, 6 meses y días naturales [verificar]');
select is((select count(*)::int from public.catalog_items where catalog = 'payment_method' and deleted_at is null
           and status = 'active' and lower(name) like '%90 d%'), 0, 'ninguna forma de pago activa a 90 días');

-- B3: cubrir todas las plazas pasa la petición a «Cubierta» y la persona deja de estar disponible.
alter table public.requests disable trigger trg_requests_before_write;
insert into public.clients (id, tenant_id, company_id, branch_id, code, legal_name) values
  ('81000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
   '30000000-0000-0000-0000-0000000000a1', 'QAB3', 'Cliente Ficticio B3, S.L.');
insert into public.quotes (id, tenant_id, company_id, branch_id, client_id, code) values
  ('84000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
   '30000000-0000-0000-0000-0000000000a1', '81000000-0000-0000-0000-0000000000a9', 'PRE-QAB3');
insert into public.quote_versions (id, tenant_id, quote_id, version_number, ss_rates) values
  ('85000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a9', 1, '{}');
insert into public.quote_positions (id, tenant_id, quote_id, version_id, name, annual_base_salary, annual_hours) values
  ('86000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a9',
   '85000000-0000-0000-0000-0000000000a9', 'Mozo', 22000, 1750);
insert into public.requests (id, tenant_id, company_id, branch_id, code, client_id, quote_id, quote_version_id, quote_position_id,
  positions_count, position_name, salary_hour, status) values
  ('87000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-0000000000a1',
   '30000000-0000-0000-0000-0000000000a1', 'PET-QAB3', '81000000-0000-0000-0000-0000000000a9', '84000000-0000-0000-0000-0000000000a9',
   '85000000-0000-0000-0000-0000000000a9', '86000000-0000-0000-0000-0000000000a9', 1, 'Mozo', 12.57, 'selecting');
alter table public.requests enable trigger trg_requests_before_write;
update public.requests set status = 'selecting' where id = '87000000-0000-0000-0000-0000000000a9';
insert into public.candidates (id, tenant_id, code, first_name, status) values
  ('88000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', 'CAN-QAB3', 'Persona Ficticia', 'available');

select pg_temp.login('a0000000-0000-0000-0000-000000000002');
insert into public.applications (id, tenant_id, candidate_id, request_id, origin, legal_basis) values
  ('8b000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-00000000000a', '88000000-0000-0000-0000-0000000000a9',
   '87000000-0000-0000-0000-0000000000a9', 'applied', 'precontractual');
update public.applications set stage = 'proposed',
  slot_id = (select id from public.request_slots where request_id = '87000000-0000-0000-0000-0000000000a9' and slot_number = 1)
where id = '8b000000-0000-0000-0000-0000000000a9';
update public.applications set stage = 'confirmed' where id = '8b000000-0000-0000-0000-0000000000a9';
select is((select status::text from public.requests where id = '87000000-0000-0000-0000-0000000000a9'), 'covered',
          'con todas las plazas cubiertas, la petición pasa a «Cubierta»');
select is((select status::text from public.candidates where id = '88000000-0000-0000-0000-0000000000a9'), 'unavailable',
          'y la persona confirmada deja de estar disponible');
update public.applications set stage = 'interview', slot_id = null where id = '8b000000-0000-0000-0000-0000000000a9';
select is((select status::text from public.requests where id = '87000000-0000-0000-0000-0000000000a9'), 'selecting',
          'si se libera una plaza, vuelve a «En selección»');
select is((select status::text from public.candidates where id = '88000000-0000-0000-0000-0000000000a9'), 'available',
          'y la persona vuelve a estar disponible');
reset role;

select * from finish();
