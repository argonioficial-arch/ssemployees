-- SSMobile: tarifas y presupuestos. Solo crea tablas nuevas (prefijo studio_ss_).
-- Requiere studio_private.is_staff() e is_owner() de la migración anterior.
begin;

create table public.studio_ss_tariffs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('license','app','look','dev_type','dev_example','integration','package','promo','setting')),
  slug text not null unique,
  name text not null check (length(btrim(name)) > 0),
  description text not null default '',
  price numeric(12,2) not null default 0 check (price >= 0),
  price_from boolean not null default false,          -- "desde"
  active boolean not null default true,               -- contratable
  availability text not null default 'available' check (availability in ('available','development','unavailable')),
  notes text not null default '',
  sort_order int not null default 0,
  meta jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.studio_ss_quotes (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  client_id uuid references public.studio_clients(id) on delete set null,
  client_name text not null default '',
  status text not null default 'draft' check (status in ('draft','pending','sent','accepted','rejected','done')),
  config jsonb not null,        -- selección completa, con nombre y precio de cada elemento
  breakdown jsonb not null,     -- desglose calculado en el momento de guardar
  original numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  subtotal numeric(12,2) not null,
  tax numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.studio_ss_quotes (client_id);
create index on public.studio_ss_quotes (created_at desc);

alter table public.studio_ss_tariffs enable row level security;
alter table public.studio_ss_quotes enable row level security;
revoke all on public.studio_ss_tariffs, public.studio_ss_quotes from anon, authenticated;
grant select, insert, update, delete on public.studio_ss_tariffs, public.studio_ss_quotes to authenticated;

-- Tarifas: el equipo las lee; solo los propietarios las cambian.
create policy studio_ss_tariffs_read on public.studio_ss_tariffs for select to authenticated using (studio_private.is_staff());
create policy studio_ss_tariffs_write on public.studio_ss_tariffs for all to authenticated
  using (studio_private.is_owner()) with check (studio_private.is_owner());
-- Presupuestos: todo el equipo.
create policy studio_ss_quotes_staff on public.studio_ss_quotes for all to authenticated
  using (studio_private.is_staff()) with check (studio_private.is_staff());

commit;
