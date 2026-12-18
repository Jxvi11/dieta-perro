-- =====================================================================
--  Dieta de Mika · esquema de base de datos para Supabase
--  Pega TODO este fichero en Supabase > SQL Editor > New query > Run
-- =====================================================================

-- 1) Comidas: una fila por toma (1, 2, 3...) con los gramos de cada ingrediente
create table if not exists public.comidas (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  fecha        date        not null,
  toma         smallint    not null check (toma between 1 and 6),
  fase         smallint    not null default 1,
  ingredientes jsonb       not null default '{}'::jsonb,  -- {"pollo":55,"zanahoria":10,...}
  kcal         numeric(7,1),
  grasa        numeric(6,2),
  autor        text,
  notas        text,
  user_id      uuid default auth.uid() references auth.users(id) on delete set null
);
create index if not exists comidas_fecha_idx on public.comidas (fecha);

-- 2) Seguimiento diario: heces, vómitos, apetito, peso, protector hepático...
create table if not exists public.seguimiento (
  fecha      date primary key,
  heces      smallint check (heces between 1 and 5),   -- 1 líquida ... 4 formada, 5 dura
  moco       boolean not null default false,
  vomitos    boolean not null default false,
  apetito    smallint check (apetito between 1 and 3), -- 1 poco, 2 normal, 3 muy bueno
  peso       numeric(4,2),
  protector  boolean not null default false,
  notas      text,
  autor      text,
  updated_at timestamptz not null default now()
);

-- 3) Ajustes compartidos: fase actual y fecha en que empezó
create table if not exists public.ajustes (
  id          smallint primary key default 1 check (id = 1),
  fase        smallint not null default 1,
  fase_inicio date     not null default current_date,
  updated_at  timestamptz not null default now()
);
insert into public.ajustes (id, fase, fase_inicio)
values (1, 1, '2026-12-19')
on conflict (id) do nothing;

-- 4) Seguridad: solo usuarios con sesión iniciada (tú y tu pareja)
alter table public.comidas     enable row level security;
alter table public.seguimiento enable row level security;
alter table public.ajustes     enable row level security;

drop policy if exists "autenticados" on public.comidas;
drop policy if exists "autenticados" on public.seguimiento;
drop policy if exists "autenticados" on public.ajustes;

create policy "autenticados" on public.comidas
  for all to authenticated using (true) with check (true);
create policy "autenticados" on public.seguimiento
  for all to authenticated using (true) with check (true);
create policy "autenticados" on public.ajustes
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.comidas, public.seguimiento, public.ajustes to authenticated;
revoke all on public.comidas, public.seguimiento, public.ajustes from anon;

-- 5) Tiempo real: si uno registra, al otro le aparece al momento
alter publication supabase_realtime add table public.comidas, public.seguimiento, public.ajustes;
