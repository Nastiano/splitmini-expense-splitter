-- SplitMini schema: groups, members, expenses and their shares, owned per user, protected by Row Level Security.
-- Money is stored as whole minor units (bigint), never as floats.
-- Expenses are written only through splitmini_add_expense(), which checks that the shares add up and
-- inserts the expense and its shares in one transaction. The tables are not directly insertable.

create table public.splitmini_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  currency text not null check (currency in ('USD', 'EUR', 'GBP', 'CLP', 'MXN', 'ARS', 'BRL', 'JPY')),
  created_at timestamptz not null default now()
);
create index splitmini_groups_owner_idx on public.splitmini_groups (owner_id);

create table public.splitmini_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.splitmini_groups (id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 30),
  created_at timestamptz not null default now(),
  unique (id, group_id)
);
create unique index splitmini_members_name_idx on public.splitmini_members (group_id, lower(btrim(name)));

create table public.splitmini_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.splitmini_groups (id) on delete cascade,
  owner_id uuid not null,
  kind text not null check (kind in ('expense', 'payment')),
  description text not null default '' check (char_length(description) <= 80),
  amount bigint not null check (amount > 0 and amount <= 99999999999),
  paid_by uuid not null,
  spent_on date not null check (spent_on between date '2000-01-01' and date '2100-12-31'),
  created_at timestamptz not null default now(),
  check (kind = 'payment' or char_length(btrim(description)) >= 1),
  unique (id, group_id),
  -- The payer must be a member of the same group; a member with expenses cannot be removed.
  foreign key (paid_by, group_id) references public.splitmini_members (id, group_id) on delete restrict
);
create index splitmini_expenses_group_idx on public.splitmini_expenses (group_id, spent_on desc, created_at desc);

create table public.splitmini_shares (
  expense_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  owner_id uuid not null,
  amount bigint not null check (amount >= 0 and amount <= 99999999999),
  primary key (expense_id, member_id),
  foreign key (expense_id, group_id) references public.splitmini_expenses (id, group_id) on delete cascade,
  foreign key (member_id, group_id) references public.splitmini_members (id, group_id) on delete restrict
);

-- Demo limits: 10 groups per user, 12 members per group, 500 expenses per group.
create or replace function public.splitmini_limit_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.splitmini_groups where owner_id = new.owner_id) >= 10 then
    raise exception 'Group limit reached (10)' using errcode = '54000';
  end if;
  return new;
end $$;

create or replace function public.splitmini_limit_members() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.splitmini_members where group_id = new.group_id) >= 12 then
    raise exception 'Member limit reached (12)' using errcode = '54000';
  end if;
  return new;
end $$;

create or replace function public.splitmini_limit_expenses() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.splitmini_expenses where group_id = new.group_id) >= 500 then
    raise exception 'Expense limit reached (500)' using errcode = '54000';
  end if;
  return new;
end $$;

create trigger splitmini_groups_limit before insert on public.splitmini_groups for each row execute function public.splitmini_limit_groups();
create trigger splitmini_members_limit before insert on public.splitmini_members for each row execute function public.splitmini_limit_members();
create trigger splitmini_expenses_limit before insert on public.splitmini_expenses for each row execute function public.splitmini_limit_expenses();

-- Deleting a group removes its expenses (and their shares) before its members, because members who
-- appear in an expense are protected from deletion.
create or replace function public.splitmini_clear_group() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.splitmini_expenses where group_id = old.id;
  return old;
end $$;
create trigger splitmini_groups_clear before delete on public.splitmini_groups for each row execute function public.splitmini_clear_group();

alter table public.splitmini_groups enable row level security;
alter table public.splitmini_members enable row level security;
alter table public.splitmini_expenses enable row level security;
alter table public.splitmini_shares enable row level security;

create policy "own groups" on public.splitmini_groups for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "own members" on public.splitmini_members for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.splitmini_groups g where g.id = group_id and g.owner_id = (select auth.uid())));
create policy "own expenses read" on public.splitmini_expenses for select to authenticated using (owner_id = (select auth.uid()));
create policy "own expenses delete" on public.splitmini_expenses for delete to authenticated using (owner_id = (select auth.uid()));
create policy "own shares read" on public.splitmini_shares for select to authenticated using (owner_id = (select auth.uid()));

revoke all on public.splitmini_groups, public.splitmini_members, public.splitmini_expenses, public.splitmini_shares from anon, authenticated;
grant select, delete on public.splitmini_groups to authenticated;
grant insert (name, currency) on public.splitmini_groups to authenticated;
grant select, delete on public.splitmini_members to authenticated;
grant insert (group_id, name) on public.splitmini_members to authenticated;
grant select, delete on public.splitmini_expenses to authenticated;
grant select on public.splitmini_shares to authenticated;

-- Adds an expense (or a payment) and its shares atomically. It runs with the table owner's rights (clients
-- cannot insert into these tables), so it checks the caller itself: the group must belong to auth.uid(),
-- and the composite foreign keys keep the payer and every share inside that group.
-- p_shares is a JSON object { "<member id>": <amount in minor units>, ... } that must add up to p_amount.
create or replace function public.splitmini_add_expense(
  p_group_id uuid, p_kind text, p_description text, p_amount bigint, p_paid_by uuid, p_spent_on date, p_shares jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  total bigint;
  entry record;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if jsonb_typeof(p_shares) is distinct from 'object' or p_shares = '{}'::jsonb then
    raise exception 'Shares are required' using errcode = '22023';
  end if;
  select coalesce(sum(value::bigint), 0) into total from jsonb_each_text(p_shares);
  if total <> p_amount then
    raise exception 'Shares (%) do not add up to the amount (%)', total, p_amount using errcode = '22023';
  end if;
  if p_kind = 'payment' and (select count(*) from jsonb_object_keys(p_shares)) <> 1 then
    raise exception 'A payment goes to exactly one member' using errcode = '22023';
  end if;
  if p_kind = 'payment' and p_shares ? p_paid_by::text then
    raise exception 'A payment cannot go to the payer' using errcode = '22023';
  end if;
  if not exists (select 1 from public.splitmini_groups g where g.id = p_group_id and g.owner_id = auth.uid()) then
    raise exception 'Group not found' using errcode = '42501';
  end if;

  insert into public.splitmini_expenses (group_id, owner_id, kind, description, amount, paid_by, spent_on)
  values (p_group_id, auth.uid(), p_kind, coalesce(btrim(p_description), ''), p_amount, p_paid_by, p_spent_on)
  returning id into new_id;

  for entry in select key, value from jsonb_each_text(p_shares) loop
    insert into public.splitmini_shares (expense_id, group_id, member_id, owner_id, amount)
    values (new_id, p_group_id, entry.key::uuid, auth.uid(), entry.value::bigint);
  end loop;
  return new_id;
end $$;

revoke all on function public.splitmini_add_expense(uuid, text, text, bigint, uuid, date, jsonb) from public, anon;
revoke all on function public.splitmini_limit_groups(), public.splitmini_limit_members(), public.splitmini_limit_expenses(), public.splitmini_clear_group() from public, anon, authenticated;
grant execute on function public.splitmini_add_expense(uuid, text, text, bigint, uuid, date, jsonb) to authenticated;
