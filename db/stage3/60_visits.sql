SET search_path=clinic,public;
CREATE TABLE IF NOT EXISTS visit_sessions (
 appointment_id bigint PRIMARY KEY REFERENCES appointments(id),
 doctor_id bigint NOT NULL REFERENCES doctors(id),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz CHECK (finished_at >= started_at),
 draft jsonb NOT NULL DEFAULT '{}'::jsonb,
 revision bigint NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_visit ON visit_sessions(doctor_id) WHERE finished_at IS NULL;

CREATE OR REPLACE FUNCTION protect_active_visit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.slot_id<>OLD.slot_id OR NEW.status IN ('cancelled','no_show'))
    AND EXISTS(SELECT FROM visit_sessions WHERE appointment_id=OLD.id AND finished_at IS NULL)
 THEN RAISE EXCEPTION 'Приём уже начат'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER active_visit_guard BEFORE UPDATE ON appointments
 FOR EACH ROW EXECUTE FUNCTION protect_active_visit();

\ir 65_important_notifications.sql
