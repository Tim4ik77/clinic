\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(742031,2);
\ir ../stage3/65_important_notifications.sql
COMMIT;
