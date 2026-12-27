SET search_path=clinic,public;
ALTER TABLE users DROP CONSTRAINT IF EXISTS account_identifier;
ALTER TABLE users ADD CONSTRAINT account_identifier CHECK (
 (role='patient' AND login IS NULL AND email IS NOT NULL AND length(email)<=254
  AND email=lower(trim(email)) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
 OR (role<>'patient' AND login IS NOT NULL AND email IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_patient_email ON users(email);
CREATE OR REPLACE FUNCTION register_patient(p_email text,p_hash text,p_name text,p_birth date,p_oms text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE uid bigint; pid bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(742031,2);
 IF EXISTS(SELECT 1 FROM patients WHERE lower(full_name)=lower(p_name) AND birth_date=p_birth) THEN
  RAISE NOTICE 'Possible duplicate name and birth date';
 END IF;
 INSERT INTO users(email,password_hash,role) VALUES(lower(trim(p_email)),p_hash,'patient') RETURNING id INTO uid;
 INSERT INTO patients(user_id,full_name,birth_date,oms_number) VALUES(uid,p_name,p_birth,p_oms) RETURNING id INTO pid;
 RETURN pid;
END $$;
