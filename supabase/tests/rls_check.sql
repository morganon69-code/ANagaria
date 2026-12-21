-- Manual RLS check: psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_check.sql
-- Runs inside a transaction and rolls back, so it leaves no data behind.
begin;
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"name":"לקוח א"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{}', 'authenticated', 'authenticated');
do $$ begin
  assert (select count(*) from public.profiles) = 2, 'profile trigger';
  assert (select role from public.profiles where email = 'a@example.com') = 'customer', 'default role';
end $$;

insert into public.configurations (id, owner_id, data) values ('cfg_a', '00000000-0000-0000-0000-00000000000a', '{}'),
                                                              ('cfg_b', '00000000-0000-0000-0000-00000000000b', '{}');
insert into public.configuration_versions (config_id, version, data, source) values ('cfg_a', 1, '{}', 'create'), ('cfg_b', 1, '{}', 'create');
insert into public.quotes (config_id, config_version, pricing_version, total, currency) values ('cfg_a', 1, 1, 9800, 'ILS'), ('cfg_b', 1, 1, 5400, 'ILS');
insert into public.orders (customer_id, config_id, submitted_version, current_version, current_quote_id)
  select '00000000-0000-0000-0000-00000000000a', 'cfg_a', 1, 1, id from public.quotes where config_id = 'cfg_a';
insert into public.audit_events (action, resource) values ('test', 'x');

-- Constraints the server relies on.
do $$ begin
  begin insert into public.quotes (config_id, config_version, pricing_version, total, currency) values ('cfg_a', 1, 1, 0, 'ILS');
        raise exception 'zero quote accepted'; exception when check_violation then null; end;
  begin update public.audit_events set action = 'x'; raise exception 'audit update allowed'; exception when check_violation then null; end;
  begin update public.configuration_versions set data = '{"x":1}'; raise exception 'version edit allowed'; exception when check_violation then null; end;
end $$;
-- Deleting a user still works: their drafts cascade, history keeps a null author.
insert into public.audit_events (actor_id, action, resource) values ('00000000-0000-0000-0000-00000000000b', 'test', 'y');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from public.configurations where id = 'cfg_b') = 0, 'draft cascaded';
  assert (select actor_id from public.audit_events where resource = 'y') is null, 'actor set null';
end $$;

-- anon: catalog yes, private data no.
set local role anon;
do $$ begin
  assert (select count(*) from public.catalog_models) = 6, 'anon reads catalog';
  assert (select count(*) from public.materials) = 4, 'anon reads materials';
  assert (select count(*) from public.configurations) = 0, 'anon sees no configs';
  assert (select count(*) from public.orders) = 0, 'anon sees no orders';
  begin perform 1 from public.rule_sets; raise exception 'anon read rule_sets'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- user A sees only own rows and cannot write.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
do $$ begin
  assert (select count(*) from public.profiles) = 1, 'own profile only';
  assert (select count(*) from public.configurations) = 1, 'own config only';
  assert (select count(*) from public.quotes) = 1, 'own quote only';
  assert (select count(*) from public.orders) = 1, 'own order only';
  update public.profiles set phone = '050' where id = auth.uid();
  begin update public.profiles set role = 'admin'; raise exception 'role escalation'; exception when insufficient_privilege then null; end;
  begin insert into public.orders (customer_id, config_id, submitted_version, current_version, current_quote_id)
          values (auth.uid(), 'cfg_a', 1, 1, 1); raise exception 'client insert order'; exception when insufficient_privilege then null; end;
  begin update public.configurations set data = '{"x":1}'; raise exception 'client edit config'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.audit_events; raise exception 'client read audit'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.conversations; raise exception 'client read conversations'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- user B sees nothing of A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
do $$ begin
  assert (select count(*) from public.profiles) = 0, 'B profile is gone';
  assert (select count(*) from public.orders) = 0, 'B sees no orders of A';
  assert (select count(*) from public.configurations where id = 'cfg_a') = 0, 'B sees no config of A';
end $$;
reset role;
select 'RLS checks passed' as result;
rollback;
