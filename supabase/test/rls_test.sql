\set ON_ERROR_STOP on
\set alice '11111111-1111-1111-1111-111111111111'
\set bob   '22222222-2222-2222-2222-222222222222'

-- Alice creates a group with three members.
set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false);
insert into public.splitmini_groups (name, currency) values ('Trip', 'USD');
insert into public.splitmini_members (group_id, name)
  select g.id, n from public.splitmini_groups g, unnest(array['Ana', 'Beto', 'Caro']) n;
do $$ begin
  assert (select count(*) from public.splitmini_groups) = 1, 'group created';
  assert (select count(*) from public.splitmini_members) = 3, 'members created';
  assert (select owner_id from public.splitmini_groups) = '11111111-1111-1111-1111-111111111111', 'owner is the caller';
  -- Names are unique inside a group, ignoring case and spaces.
  begin insert into public.splitmini_members (group_id, name) select id, ' ana ' from public.splitmini_groups; raise exception 'duplicate member accepted';
  exception when unique_violation then null; end;
  begin insert into public.splitmini_groups (name, currency) values ('x', 'XXX'); raise exception 'unknown currency accepted';
  exception when check_violation then null; end;
  begin insert into public.splitmini_groups (name, currency) values ('  ', 'USD'); raise exception 'blank group name accepted';
  exception when check_violation then null; end;
end $$;

-- Expenses go in through the function, and only when the shares add up.
do $$
declare g uuid; a uuid; b uuid; c uuid; e uuid;
begin
  select id into g from public.splitmini_groups;
  select id into a from public.splitmini_members where name = 'Ana';
  select id into b from public.splitmini_members where name = 'Beto';
  select id into c from public.splitmini_members where name = 'Caro';

  e := public.splitmini_add_expense(g, 'expense', 'Dinner', 1000, a, date '2026-12-01',
    jsonb_build_object(a::text, 334, b::text, 333, c::text, 333));
  assert (select count(*) from public.splitmini_expenses) = 1, 'expense stored';
  assert (select count(*) from public.splitmini_shares where expense_id = e) = 3, 'shares stored';
  assert (select sum(amount) from public.splitmini_shares where expense_id = e) = 1000, 'shares add up';

  begin perform public.splitmini_add_expense(g, 'expense', 'Bad', 1000, a, date '2026-12-01', jsonb_build_object(a::text, 500, b::text, 400));
    raise exception 'shares that do not add up were accepted';
  exception when invalid_parameter_value then null; end;
  begin perform public.splitmini_add_expense(g, 'expense', '  ', 1000, a, date '2026-12-01', jsonb_build_object(a::text, 1000));
    raise exception 'blank description accepted';
  exception when check_violation then null; end;
  begin perform public.splitmini_add_expense(g, 'expense', 'Zero', 0, a, date '2026-12-01', jsonb_build_object(a::text, 0));
    raise exception 'zero amount accepted';
  exception when check_violation then null; end;
  begin perform public.splitmini_add_expense(g, 'expense', 'Old', 100, a, date '1999-01-01', jsonb_build_object(a::text, 100));
    raise exception 'out of range date accepted';
  exception when check_violation then null; end;
  begin perform public.splitmini_add_expense(g, 'expense', 'No shares', 100, a, date '2026-12-01', '{}'::jsonb);
    raise exception 'empty shares accepted';
  exception when invalid_parameter_value then null; end;
  begin perform public.splitmini_add_expense(g, 'payment', '', 100, a, date '2026-12-01', jsonb_build_object(a::text, 100));
    raise exception 'payment to self accepted';
  exception when invalid_parameter_value then null; end;
  begin perform public.splitmini_add_expense(g, 'payment', '', 100, a, date '2026-12-01', jsonb_build_object(b::text, 50, c::text, 50));
    raise exception 'payment to two people accepted';
  exception when invalid_parameter_value then null; end;
  perform public.splitmini_add_expense(g, 'payment', '', 333, b, date '2026-12-02', jsonb_build_object(a::text, 333));
  assert (select count(*) from public.splitmini_expenses) = 2, 'only valid ones stored';

  -- A share for a member of another group is refused by the composite foreign key.
  begin perform public.splitmini_add_expense(g, 'expense', 'Ghost', 100, a, date '2026-12-01', jsonb_build_object('99999999-9999-9999-9999-999999999999', 100));
    raise exception 'unknown member accepted';
  exception when foreign_key_violation then null; end;

  -- A member who appears in an expense cannot be removed; one who does not can.
  begin delete from public.splitmini_members where id = b; raise exception 'member with expenses removed';
  exception when foreign_key_violation then null; end;
  insert into public.splitmini_members (group_id, name) values (g, 'Dani');
  delete from public.splitmini_members where name = 'Dani';
  assert (select count(*) from public.splitmini_members) = 3, 'unused member removed';
end $$;

-- Tables cannot be written to directly: expenses and shares only come through the function.
do $$ begin
  begin insert into public.splitmini_expenses (group_id, owner_id, kind, description, amount, paid_by, spent_on)
    select group_id, owner_id, 'expense', 'direct', 100, id, now()::date from public.splitmini_members limit 1;
    raise exception 'direct expense insert accepted';
  exception when insufficient_privilege then null; end;
  begin insert into public.splitmini_shares (expense_id, group_id, member_id, owner_id, amount)
    select e.id, e.group_id, e.paid_by, e.owner_id, 1 from public.splitmini_expenses e limit 1;
    raise exception 'direct share insert accepted';
  exception when insufficient_privilege then null; end;
  begin update public.splitmini_expenses set amount = 1; raise exception 'expense update accepted';
  exception when insufficient_privilege then null; end;
  -- Ownership columns cannot be set by the client.
  begin insert into public.splitmini_groups (name, currency, owner_id) values ('x', 'USD', '22222222-2222-2222-2222-222222222222'); raise exception 'owner_id insert accepted';
  exception when insufficient_privilege then null; end;
end $$;

-- Bob sees nothing of Alice's and cannot touch it or add to it.
reset role;
select id as gid from public.splitmini_groups limit 1 \gset
select id as aid from public.splitmini_members where name = 'Ana' \gset
select set_config('t.gid', :'gid', false), set_config('t.aid', :'aid', false);
set role authenticated;
select set_config('request.jwt.claim.sub', :'bob', false);
do $$ begin
  assert (select count(*) from public.splitmini_groups) = 0, 'bob sees no groups';
  assert (select count(*) from public.splitmini_members) = 0, 'bob sees no members';
  assert (select count(*) from public.splitmini_expenses) = 0, 'bob sees no expenses';
  assert (select count(*) from public.splitmini_shares) = 0, 'bob sees no shares';
  delete from public.splitmini_expenses;
  delete from public.splitmini_members;
  delete from public.splitmini_groups;
  begin update public.splitmini_groups set name = 'hijacked'; raise exception 'groups can be updated';
  exception when insufficient_privilege then null; end;
end $$;
-- Bob cannot attach members or expenses to Alice's group.
do $$ begin
  begin insert into public.splitmini_members (group_id, name) values (current_setting('t.gid')::uuid, 'Intruder'); raise exception 'bob added a member to alices group';
  exception when insufficient_privilege then null; end;
  begin perform public.splitmini_add_expense(current_setting('t.gid')::uuid, 'expense', 'x', 100, current_setting('t.aid')::uuid, date '2026-12-01', jsonb_build_object(current_setting('t.aid'), 100));
    raise exception 'bob added an expense to alices group';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.splitmini_expenses) = 2, 'bob deleted no expenses';
  assert (select count(*) from public.splitmini_members) = 3, 'bob changed no members';
  assert (select count(*) from public.splitmini_groups where name = 'Trip') = 1, 'bob changed no group';
end $$;

-- Deleting an expense removes its shares; deleting the group removes everything.
set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false);
do $$ begin
  delete from public.splitmini_expenses where kind = 'payment';
  assert (select count(*) from public.splitmini_expenses) = 1, 'expense deleted';
  assert (select count(*) from public.splitmini_shares) = 3, 'its shares deleted with it';
  delete from public.splitmini_groups;
  assert (select count(*) from public.splitmini_expenses) = 0, 'group delete cascades to expenses';
  assert (select count(*) from public.splitmini_members) = 0, 'group delete cascades to members';
end $$;

-- The limits: 10 groups, 12 members per group, 500 expenses per group.
do $$
declare g uuid; m uuid; i int;
begin
  for i in 1..10 loop insert into public.splitmini_groups (name, currency) values ('G' || i, 'USD'); end loop;
  begin insert into public.splitmini_groups (name, currency) values ('G11', 'USD'); raise exception 'group limit not enforced';
  exception when others then if sqlstate <> '54000' then raise; end if; end;
  select id into g from public.splitmini_groups limit 1;
  for i in 1..12 loop insert into public.splitmini_members (group_id, name) values (g, 'P' || i); end loop;
  begin insert into public.splitmini_members (group_id, name) values (g, 'P13'); raise exception 'member limit not enforced';
  exception when others then if sqlstate <> '54000' then raise; end if; end;
  select id into m from public.splitmini_members where group_id = g limit 1;
  for i in 1..500 loop perform public.splitmini_add_expense(g, 'expense', 'e' || i, 100, m, date '2026-12-01', jsonb_build_object(m::text, 100)); end loop;
  begin perform public.splitmini_add_expense(g, 'expense', 'e501', 100, m, date '2026-12-01', jsonb_build_object(m::text, 100)); raise exception 'expense limit not enforced';
  exception when others then if sqlstate <> '54000' then raise; end if; end;
end $$;
reset role;

-- Signed-out requests get nothing.
set role anon;
do $$ begin
  begin perform 1 from public.splitmini_groups; raise exception 'anon can read groups';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.splitmini_expenses; raise exception 'anon can read expenses';
  exception when insufficient_privilege then null; end;
  begin perform public.splitmini_add_expense(gen_random_uuid(), 'expense', 'x', 1, gen_random_uuid(), date '2026-12-01', '{"a":1}'::jsonb); raise exception 'anon can add expenses';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'splitmini RLS tests passed' as result;
