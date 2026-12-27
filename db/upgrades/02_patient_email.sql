\set ON_ERROR_STOP on
BEGIN;
SET search_path=clinic,public;
SELECT pg_advisory_xact_lock(742031,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE users ALTER COLUMN login DROP NOT NULL;
-- Only demo accounts receive synthetic addresses. Reject unknown legacy logins.
UPDATE users SET email=CASE WHEN login ~ '^patient([1-9]|1[0-2])$' THEN login||'@example.com'
                           ELSE lower(trim(login)) END,
                 login=NULL, token_version=token_version+1
WHERE role='patient' AND email IS NULL;
SET CONSTRAINTS ALL IMMEDIATE;
DROP FUNCTION IF EXISTS register_patient(text,text,text,date,text);
\ir ../stage2/sql/patient_identity.sql
REVOKE ALL ON FUNCTION register_patient(text,text,text,date,text) FROM PUBLIC;
DO $$
BEGIN
 IF EXISTS (SELECT FROM information_schema.columns WHERE table_schema='clinic'
            AND table_name='patient_directory' AND column_name='login') THEN
   ALTER VIEW patient_directory RENAME COLUMN login TO email;
 END IF;
END $$;
CREATE OR REPLACE VIEW patient_directory AS
SELECT p.id AS patient_id, p.user_id, p.full_name, p.birth_date, p.oms_number,
       u.email, u.is_blocked, u.created_at
FROM patients p JOIN users u ON u.id=p.user_id;
COMMIT;
