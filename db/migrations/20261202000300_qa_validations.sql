-- Validaciones del QA del 02/12/2026 (B6): NIF/CIF/NIE con su control en clientes y código postal español de 5 cifras.
-- Solo se comprueban al dar de alta o al cambiar el dato: lo que ya hay no se toca.

-- NIF español: DNI (8 cifras y letra), NIE (X/Y/Z, 7 cifras y letra) o CIF (letra, 7 cifras y control: cifra o letra).
create or replace function private.valid_spanish_tax_id(p_value text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := upper(regexp_replace(coalesce(p_value, ''), '[\s.-]', '', 'g'));
  v_letters constant text := 'TRWAGMYFPDXBNJZSQVHLCKE';
  v_num bigint;
  v_sum integer := 0;
  v_d integer;
  v_control integer;
  i integer;
begin
  if v ~ '^[0-9]{8}[A-Z]$' then
    return substr(v_letters, (left(v, 8)::bigint % 23)::int + 1, 1) = right(v, 1);
  end if;
  if v ~ '^[XYZ][0-9]{7}[A-Z]$' then
    v_num := (position(left(v, 1) in 'XYZ') - 1)::text || substr(v, 2, 7);
    return substr(v_letters, (v_num % 23)::int + 1, 1) = right(v, 1);
  end if;
  if v ~ '^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$' then
    for i in 1..7 loop
      v_d := substr(v, i + 1, 1)::int;
      if i % 2 = 0 then
        v_sum := v_sum + v_d;
      else
        v_sum := v_sum + (v_d * 2) / 10 + (v_d * 2) % 10;
      end if;
    end loop;
    v_control := (10 - v_sum % 10) % 10;
    return right(v, 1) = v_control::text or right(v, 1) = substr('JABCDEFGHI', v_control + 1, 1);
  end if;
  return false;
end;
$$;

grant execute on function private.valid_spanish_tax_id(text) to authenticated, service_role;

create or replace function private.clients_tax_id_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tax_id is not null and new.tax_id_type = 'nif'
     and (tg_op = 'INSERT' or new.tax_id is distinct from old.tax_id or new.tax_id_type is distinct from old.tax_id_type)
     and not private.valid_spanish_tax_id(new.tax_id) then
    raise exception 'El NIF «%» no es válido: revisa las cifras y la letra o el dígito de control', new.tax_id using errcode = 'TN422';
  end if;
  return new;
end;
$$;

create trigger trg_clients_tax_id_check before insert or update on public.clients
  for each row execute function private.clients_tax_id_check();

create or replace function private.addresses_postal_code_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.country_code = 'ES' and new.postal_code is not null
     and (tg_op = 'INSERT' or new.postal_code is distinct from old.postal_code or new.country_code is distinct from old.country_code)
     and not (new.postal_code ~ '^[0-9]{5}$' and left(new.postal_code, 2)::int between 1 and 52) then
    raise exception 'El código postal «%» no es válido: en España son 5 cifras (01000 a 52999)', new.postal_code using errcode = 'TN422';
  end if;
  return new;
end;
$$;

create trigger trg_addresses_postal_code_check before insert or update on public.addresses
  for each row execute function private.addresses_postal_code_check();
