-- LOCAL TESTING ONLY. A minimal stand-in for Supabase's roles and auth.uid(), so the migration
-- and its RLS policies can be exercised on a plain PostgreSQL server. Never run on Supabase.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
