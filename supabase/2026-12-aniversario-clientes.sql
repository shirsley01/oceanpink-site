-- =========================================================
-- Ocean Pink — Aniversário das clientes (dia e mês, opcional)
-- Correr uma vez no SQL Editor do Supabase.
-- =========================================================

-- 1) Novas colunas na ficha da cliente
alter table public.clients
  add column if not exists birthday_day smallint,
  add column if not exists birthday_month smallint,
  add column if not exists birthday_given_at timestamptz;

-- Só aceita datas válidas (29/02 é permitido)
alter table public.clients
  drop constraint if exists clients_birthday_valid;

alter table public.clients
  add constraint clients_birthday_valid check (
    (birthday_day is null and birthday_month is null)
    or (
      birthday_month between 1 and 12
      and birthday_day between 1
        and (array[31,29,31,30,31,30,31,31,30,31,30,31])[birthday_month]
    )
  );


-- 2) A agenda pergunta se deve mostrar o campo.
--    Responde só verdadeiro/falso; não revela nenhum dado.
create or replace function public.public_client_needs_birthday(
  p_phone_e164 text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from clients
    where phone_e164 = p_phone_e164
      and birthday_month is not null
  );
$$;


-- 3) Guarda o aniversário depois da marcação.
--    Nunca substitui uma data já guardada e só funciona
--    se a cliente acabou de fazer uma marcação (últimos 30 min).
create or replace function public.public_set_client_birthday(
  p_phone_e164 text,
  p_day integer,
  p_month integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if p_day is null or p_month is null
     or p_month not between 1 and 12
     or p_day not between 1
       and (array[31,29,31,30,31,30,31,31,30,31,30,31])[p_month]
  then
    return false;
  end if;

  update clients c
     set birthday_day = p_day,
         birthday_month = p_month,
         birthday_given_at = now()
   where c.phone_e164 = p_phone_e164
     and c.birthday_month is null
     and exists (
       select 1
       from bookings b
       where b.client_id = c.id
         and b.created_at > now() - interval '30 minutes'
     );

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;


-- 4) Permissões: o site (anon) só pode chamar estas duas funções
revoke all on function public.public_client_needs_birthday(text) from public;
revoke all on function public.public_set_client_birthday(text, integer, integer) from public;

grant execute on function public.public_client_needs_birthday(text) to anon, authenticated;
grant execute on function public.public_set_client_birthday(text, integer, integer) to anon, authenticated;


-- =========================================================
-- Consulta útil (não faz parte da instalação):
-- clientes que fazem anos nos próximos 30 dias
-- =========================================================
-- select name, phone_e164, birthday_day, birthday_month
-- from public.clients
-- where birthday_month is not null
--   and (
--     make_date(extract(year from current_date)::int, birthday_month,
--       least(birthday_day, case when birthday_month = 2 then 28 else 31 end))
--     between current_date and current_date + 30
--     or
--     make_date(extract(year from current_date)::int + 1, birthday_month,
--       least(birthday_day, case when birthday_month = 2 then 28 else 31 end))
--     between current_date and current_date + 30
--   )
-- order by birthday_month, birthday_day;
