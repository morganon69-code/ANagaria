-- Row Level Security. The FastAPI backend writes with the service role, which bypasses RLS.
-- Browser clients (anon / authenticated) get read access to public catalog data and to their own rows only.
-- No insert/delete policies exist for clients: every write goes through the server.

alter table public.profiles               enable row level security;
alter table public.materials              enable row level security;
alter table public.catalog_models         enable row level security;
alter table public.rule_sets              enable row level security;
alter table public.configurations         enable row level security;
alter table public.configuration_versions enable row level security;
alter table public.quotes                 enable row level security;
alter table public.orders                 enable row level security;
alter table public.professional_reviews   enable row level security;
alter table public.customer_acceptances   enable row level security;
alter table public.payments               enable row level security;
alter table public.payment_events         enable row level security;
alter table public.audit_events           enable row level security;
alter table public.conversations          enable row level security;

-- Server-only tables: no client privileges at all (no policies, and grants removed).
revoke all on public.rule_sets, public.payment_events, public.audit_events, public.conversations
  from anon, authenticated;

-- Every other table: clients may only read; the one exception is profiles.name/phone below.
revoke insert, update, delete, truncate on
  public.profiles, public.materials, public.catalog_models, public.configurations,
  public.configuration_versions, public.quotes, public.orders, public.professional_reviews,
  public.customer_acceptances, public.payments
  from anon, authenticated;

-- profiles: a user reads and edits their own contact details. role and email stay server-only.
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
grant update (name, phone) on public.profiles to authenticated;
create policy "profiles: update own contact" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Public catalog: anyone can read active entries.
create policy "materials: read active" on public.materials
  for select to anon, authenticated using (active);
create policy "catalog_models: read active" on public.catalog_models
  for select to anon, authenticated using (active);

-- Own designs (guest drafts are reached only through the backend).
create policy "configurations: read own" on public.configurations
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "configuration_versions: read own" on public.configuration_versions
  for select to authenticated using (exists (
    select 1 from public.configurations c where c.id = config_id and c.owner_id = (select auth.uid())));
create policy "quotes: read own" on public.quotes
  for select to authenticated using (exists (
    select 1 from public.configurations c where c.id = config_id and c.owner_id = (select auth.uid())));

-- Own orders and what hangs off them.
create policy "orders: read own" on public.orders
  for select to authenticated using (customer_id = (select auth.uid()));
create policy "professional_reviews: read own" on public.professional_reviews
  for select to authenticated using (exists (
    select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
create policy "customer_acceptances: read own" on public.customer_acceptances
  for select to authenticated using (exists (
    select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
create policy "payments: read own" on public.payments
  for select to authenticated using (exists (
    select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
