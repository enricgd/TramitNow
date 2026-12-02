-- Arreglos legales y funcionales del QA del 02/12/2026 (docs/qa/2026-12-02-qa-demo.md, secciones 2 y 3).
--
--   L3  Límites de jornada por ETT (9 h ordinarias al día y 40 h a la semana de media, art. 34 ET; el convenio puede
--       cambiarlos): la API avisa en la petición.
--   L4  Salario mínimo interprofesional (catálogo global con su fecha de vigencia): la API avisa si el salario queda
--       por debajo.
--   L7  Duración máxima del contrato de circunstancias de la producción (art. 15.2 ET: 6 meses, 12 por convenio) y
--       plazo de Contrat@ en días naturales o hábiles [verificar].
--   L8  «Confirming a 90 días» fuera de las formas de pago (Ley 15/2010: máximo 60 días entre empresas): se borra si
--       nadie la usa y se desactiva si sí.
--   B3  La petición pasa a «Cubierta» al cubrir todas sus plazas (y vuelve a «En selección» si se libera alguna), y la
--       persona confirmada deja de estar «Disponible».

-- ---------------------------------------------------------------------------
-- Ajustes de la ETT
-- ---------------------------------------------------------------------------
alter table public.tenants
  add column max_daily_hours numeric(4, 2) not null default 9 check (max_daily_hours between 1 and 24),
  add column max_weekly_hours numeric(5, 2) not null default 40 check (max_weekly_hours between 1 and 80),
  add column production_contract_max_months smallint not null default 6 check (production_contract_max_months between 1 and 12),
  add column contract_communication_day_kind varchar(10) not null default 'calendar'
    check (contract_communication_day_kind in ('calendar', 'business'));

comment on column public.tenants.max_daily_hours is
  'Horas ordinarias de trabajo efectivo al día (9 por defecto, art. 34.3 ET; el convenio puede cambiarlo)';
comment on column public.tenants.max_weekly_hours is
  'Horas a la semana de promedio en cómputo anual (40 por defecto, art. 34.1 ET)';
comment on column public.tenants.production_contract_max_months is
  'Duración máxima del contrato por circunstancias de la producción (6 meses; hasta 12 por convenio sectorial, art. 15.2 ET) [verificar]';
comment on column public.tenants.contract_communication_day_kind is
  'Plazo de Contrat@ en días naturales (calendar) o hábiles (business) [verificar con la asesoría]';

-- ---------------------------------------------------------------------------
-- Salario mínimo interprofesional (global)
-- ---------------------------------------------------------------------------
create table public.minimum_wages (
  id uuid primary key default gen_random_uuid(),
  valid_from date not null unique,
  annual_amount numeric(10, 2) not null check (annual_amount > 0),
  monthly_amount numeric(10, 2) not null check (monthly_amount > 0),
  payments smallint not null default 14,
  -- Horas de referencia de la jornada completa al año para pasarlo a €/h [verificar].
  reference_annual_hours numeric(6, 1) not null default 1792 check (reference_annual_hours > 0),
  source varchar(250) not null,
  created_at timestamptz not null default now()
);

comment on table public.minimum_wages is
  'SMI por fecha de vigencia. Se añade una fila al publicarse el real decreto de cada año [verificar la cifra vigente]';

-- RD 87/2025 (SMI 2025: 1.184 €/mes en 14 pagas). La de 2026, cuando se publique [verificar].
insert into public.minimum_wages (valid_from, annual_amount, monthly_amount, payments, source)
values ('2025-01-01', 16576, 1184, 14, 'Real Decreto 87/2025 [verificar si hay SMI 2026 publicado]');

revoke all on table public.minimum_wages from anon;
revoke insert, update, delete, truncate, references, trigger on table public.minimum_wages from authenticated;
alter table public.minimum_wages enable row level security;
create policy minimum_wages_select on public.minimum_wages for select to authenticated using (true);

-- SMI vigente en una fecha.
create or replace function private.minimum_wage_at(p_date date)
returns public.minimum_wages
language sql
stable
security definer
set search_path = ''
as $$
  select m.* from public.minimum_wages m where m.valid_from <= p_date order by m.valid_from desc limit 1
$$;

grant execute on function private.minimum_wage_at(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- L8: formas de pago a más de 60 días
-- ---------------------------------------------------------------------------
with payment as (
  select c.id, c.tenant_id,
         exists (select 1 from public.client_billing_profiles b where b.tenant_id = c.tenant_id and b.payment_method_id = c.id)
         or exists (select 1 from public.quote_versions v where v.tenant_id = c.tenant_id and v.payment_method_id = c.id)
         or exists (select 1 from public.company_billing_settings s where s.tenant_id = c.tenant_id and s.payment_method_id = c.id)
         as used
  from public.catalog_items c
  where c.catalog = 'payment_method' and c.deleted_at is null and lower(c.name) like '%90 d%'
)
update public.catalog_items c
   set status = 'inactive', deleted_at = case when p.used then null else now() end
  from payment p
 where c.id = p.id;

-- ---------------------------------------------------------------------------
-- B3: estado de la petición y de la persona al cubrir plazas
-- ---------------------------------------------------------------------------
create or replace function private.request_coverage_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req record;
  v_filled integer;
  v_total integer;
begin
  select r.id, r.tenant_id, r.status into v_req from public.requests r
  where r.tenant_id = new.tenant_id and r.id = new.request_id;
  select count(*) filter (where s.status in ('covered', 'started')), count(*) into v_filled, v_total
  from public.request_slots s where s.tenant_id = new.tenant_id and s.request_id = new.request_id;
  if v_total > 0 and v_filled = v_total and v_req.status in ('new', 'publishing', 'selecting') then
    update public.requests set status = 'covered' where tenant_id = v_req.tenant_id and id = v_req.id;
  elsif v_filled < v_total and v_req.status = 'covered' then
    update public.requests set status = 'selecting' where tenant_id = v_req.tenant_id and id = v_req.id;
  end if;
  return null;
end;
$$;

create trigger trg_request_slots_coverage after update of status on public.request_slots
  for each row when (old.status is distinct from new.status) execute function private.request_coverage_status();

create or replace function private.applications_candidate_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage in ('confirmed', 'on_mission') and (tg_op = 'INSERT' or old.stage is distinct from new.stage) then
    update public.candidates set status = 'unavailable'
    where tenant_id = new.tenant_id and id = new.candidate_id and status <> 'discarded' and anonymized_at is null;
  elsif tg_op = 'UPDATE' and old.stage in ('confirmed', 'on_mission') and new.stage not in ('confirmed', 'on_mission', 'finished', 'left')
        and not exists (select 1 from public.applications a where a.tenant_id = new.tenant_id and a.candidate_id = new.candidate_id
                        and a.id <> new.id and a.stage in ('confirmed', 'on_mission')) then
    update public.candidates set status = 'available'
    where tenant_id = new.tenant_id and id = new.candidate_id and status = 'unavailable' and anonymized_at is null;
  end if;
  return null;
end;
$$;

create trigger trg_applications_candidate_status after insert or update of stage on public.applications
  for each row execute function private.applications_candidate_status();
