\set ON_ERROR_STOP on
BEGIN;
\ir 01_schema.sql
\ir patient_identity.sql
\ir slot_history.sql
\ir 02_integrity.sql
\ir 03_routines.sql
\ir 04_indexes.sql
COMMIT;
