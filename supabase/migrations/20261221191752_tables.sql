-- 14 tables of the הנגריה data model.
-- Money is stored in whole ILS (integer), as pricing.py returns it.

-- Customers and staff. One row per Supabase Auth user (T09: auth method still open).
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null unique,
  name       text not null default '',
  phone      text not null default '',
  role       public.user_role not null default 'customer',
  created_at timestamptz not null default now()
);

-- Materials and finishes (T05: example values until the carpenter supplies real ones).
create table public.materials (
  code   text primary key check (code ~ '^[a-z0-9_-]{1,40}$'),
  name   text not null,
  color  text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  edge   text not null check (edge ~ '^#[0-9a-fA-F]{6}$'),
  active boolean not null default true,
  sort   integer not null default 0
);

create table public.catalog_models (
  id          bigint generated always as identity primary key,
  category    public.catalog_category not null,
  title       text not null,
  description text not null default '',
  template    jsonb not null,
  fixed_price integer check (fixed_price is null or fixed_price > 0),  -- null = priced by rules, never 0
  active      boolean not null default true,
  sort        integer not null default 0
);

-- Versioned business rules. The newest version per kind is active. Rows are never updated.
create table public.rule_sets (
  id         bigint generated always as identity primary key,
  kind       public.rule_kind not null,
  version    integer not null check (version > 0),
  data       jsonb not null,
  author_id  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kind, version)
);

-- A design draft. Owned by a profile, or by a guest token (T09: guest retention open).
create table public.configurations (
  id          text primary key,
  owner_id    uuid references public.profiles (id) on delete cascade,
  guest_token text,
  model_id    bigint references public.catalog_models (id) on delete set null,
  version     integer not null default 1 check (version > 0),
  data        jsonb not null,
  saved       boolean not null default false,
  locked      boolean not null default false,  -- true once submitted as an order
  updated_at  timestamptz not null default now(),
  check (owner_id is not null or guest_token is not null)
);

-- Immutable history of every design version.
create table public.configuration_versions (
  id         bigint generated always as identity primary key,
  config_id  text not null references public.configurations (id) on delete cascade,
  version    integer not null check (version > 0),
  data       jsonb not null,
  author_id  uuid references public.profiles (id) on delete set null,
  source     public.version_source not null,
  created_at timestamptz not null default now(),
  unique (config_id, version)
);

create table public.quotes (
  id              bigint generated always as identity primary key,
  config_id       text not null references public.configurations (id) on delete cascade,
  config_version  integer not null,
  pricing_version integer not null,
  lines           jsonb not null default '[]'::jsonb,
  total           integer not null check (total > 0),  -- an unavailable quote is never stored as 0
  currency        text not null default 'ILS' check (currency ~ '^[A-Z]{3}$'),
  created_at      timestamptz not null default now(),
  foreign key (config_id, config_version) references public.configuration_versions (config_id, version)
);

create table public.orders (
  id                bigint generated always as identity primary key,
  customer_id       uuid not null references public.profiles (id) on delete restrict,
  config_id         text not null references public.configurations (id) on delete restrict,
  submitted_version integer not null,
  current_version   integer not null,
  current_quote_id  bigint not null references public.quotes (id) on delete restrict,
  status            public.order_status not null default 'SUBMITTED',
  carpenter_note    text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (current_version >= submitted_version)
);

create table public.professional_reviews (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references public.orders (id) on delete cascade,
  config_version integer not null,
  quote_id       bigint not null references public.quotes (id) on delete restrict,
  reviewer_id    uuid not null references public.profiles (id) on delete restrict,
  outcome        public.review_outcome not null,
  notes          text not null default '',
  created_at     timestamptz not null default now()
);

create table public.customer_acceptances (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references public.orders (id) on delete cascade,
  config_version integer not null,
  quote_id       bigint not null references public.quotes (id) on delete restrict,
  user_id        uuid not null references public.profiles (id) on delete restrict,
  created_at     timestamptz not null default now()
);

-- Payment links. No card data is ever stored here.
create table public.payments (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references public.orders (id) on delete restrict,
  quote_id       bigint not null references public.quotes (id) on delete restrict,
  config_version integer not null,
  amount         integer not null check (amount > 0),
  currency       text not null check (currency ~ '^[A-Z]{3}$'),
  provider_ref   text not null unique,
  url            text not null,
  status         public.payment_status not null default 'pending',
  created_at     timestamptz not null default now()
);

-- Provider webhooks. event_id is unique so a repeated webhook is processed once.
-- status holds the provider event type, result what the server did with it (e.g. paid, mismatch, ignored_paid).
create table public.payment_events (
  id           bigint generated always as identity primary key,
  event_id     text not null unique,
  provider_ref text not null,
  status       text not null,
  result       text not null,
  created_at   timestamptz not null default now()
);

-- Append-only audit trail. meta must stay non-sensitive.
create table public.audit_events (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  resource   text not null,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Agent conversation bound to one configuration (T14: content retention open).
create table public.conversations (
  id         text primary key,
  config_id  text not null references public.configurations (id) on delete cascade,
  messages   jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
