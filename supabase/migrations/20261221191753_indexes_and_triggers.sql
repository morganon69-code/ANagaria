-- Indexes for foreign keys and common lookups.
create index configurations_owner_id_idx         on public.configurations (owner_id);
create index configurations_model_id_idx         on public.configurations (model_id);
create index configuration_versions_author_idx   on public.configuration_versions (author_id);
create index rule_sets_author_idx                on public.rule_sets (author_id);
create index quotes_config_idx                   on public.quotes (config_id, config_version);
create index orders_customer_idx                 on public.orders (customer_id);
create index orders_config_idx                   on public.orders (config_id);
create index orders_quote_idx                    on public.orders (current_quote_id);
create index orders_status_idx                   on public.orders (status);
create index professional_reviews_order_idx      on public.professional_reviews (order_id);
create index professional_reviews_quote_idx      on public.professional_reviews (quote_id);
create index professional_reviews_reviewer_idx   on public.professional_reviews (reviewer_id);
create index customer_acceptances_order_idx      on public.customer_acceptances (order_id);
create index customer_acceptances_quote_idx      on public.customer_acceptances (quote_id);
create index customer_acceptances_user_idx       on public.customer_acceptances (user_id);
create index payments_order_idx                  on public.payments (order_id);
create index payments_quote_idx                  on public.payments (quote_id);
create index payment_events_provider_ref_idx     on public.payment_events (provider_ref);
create index audit_events_actor_idx              on public.audit_events (actor_id);
create index audit_events_created_idx            on public.audit_events (created_at desc);
create index conversations_config_idx            on public.conversations (config_id);
create index catalog_models_active_idx           on public.catalog_models (category, sort) where active;
-- At most one live payment link per order.
create unique index payments_one_pending_per_order on public.payments (order_id) where status = 'pending';
-- Guest tokens identify one draft each.
create unique index configurations_guest_token_idx on public.configurations (guest_token) where guest_token is not null;

-- updated_at maintenance.
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger configurations_updated_at before update on public.configurations
  for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger conversations_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();

-- History tables are append-only. Content columns cannot change, even for the service role.
-- FK maintenance (author/actor set null when a profile is deleted, cascade when a draft is deleted) stays allowed.
create function public.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'check_violation';
end $$;

create trigger configuration_versions_append_only
  before update of config_id, version, data, source, created_at on public.configuration_versions
  for each row execute function public.forbid_change();
create trigger rule_sets_append_only
  before update of kind, version, data, created_at or delete on public.rule_sets
  for each row execute function public.forbid_change();
create trigger audit_events_append_only
  before update of action, resource, meta, created_at or delete on public.audit_events
  for each row execute function public.forbid_change();
create trigger payment_events_append_only before update or delete on public.payment_events
  for each row execute function public.forbid_change();

-- A new Supabase Auth user gets a customer profile. Role is never taken from client metadata.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name, phone)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'name', ''), coalesce(new.phone, ''));
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
