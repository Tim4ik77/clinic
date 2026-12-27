\set ON_ERROR_STOP on
BEGIN;
SET search_path=clinic,public;
SELECT pg_advisory_xact_lock(742031,2);
\ir ../stage2/sql/slot_history.sql
\ir ../stage2/sql/appointment_rules.sql
DROP FUNCTION IF EXISTS available_slots(bigint,bigint,text,timestamptz,timestamptz,bigint);
\ir ../stage2/sql/03_routines.sql
\ir ../stage3/15_notifications.sql
\ir ../stage3/50_answers.sql
COMMIT;
