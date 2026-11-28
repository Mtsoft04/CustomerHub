-- Run as the separate schema owner after migrations and before releasing the API.
-- The operator provisions a non-superuser LOGIN role first.
\set ON_ERROR_STOP on
\getenv runtime_role CUSTOMERHUB_RUNTIME_ROLE
BEGIN;
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'runtime_role') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'runtime_role') \gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO %I', schemaname, tablename, :'runtime_role')
FROM pg_tables
WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'audit_logs') \gexec
SELECT format('GRANT SELECT, INSERT ON TABLE public.audit_logs TO %I', :'runtime_role') \gexec
SELECT format('REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs FROM %I', :'runtime_role') \gexec
SELECT format('REVOKE ALL ON TABLE public._prisma_migrations FROM %I', :'runtime_role') \gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'runtime_role') \gexec
SELECT NOT has_schema_privilege(:'runtime_role', 'public', 'CREATE')
  AND NOT has_table_privilege(:'runtime_role', 'public._prisma_migrations', 'SELECT')
  AND NOT has_table_privilege(:'runtime_role', 'public.audit_logs', 'DELETE') AS runtime_is_restricted \gset
\if :runtime_is_restricted
COMMIT;
\else
ROLLBACK;
\echo Runtime role has unsafe inherited privileges.
\quit 1
\endif
