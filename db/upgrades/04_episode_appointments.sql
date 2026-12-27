\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path=clinic,public;
SELECT pg_advisory_xact_lock(742031,2);
SELECT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='clinic'
 AND table_name='appointments' AND column_name='episode_id') AS legacy \gset
\if :legacy
LOCK TABLE appointments IN ACCESS EXCLUSIVE MODE;
DROP INDEX IF EXISTS clinic.episode_appointments;
\ir ../stage2/sql/episode_appointments.sql
INSERT INTO episode_appointments(episode_id,appointment_id)
 SELECT episode_id,id FROM appointments WHERE episode_id IS NOT NULL;
DO $$
BEGIN
 IF EXISTS (
  SELECT FROM appointments a LEFT JOIN episode_appointments ea ON ea.appointment_id=a.id
  WHERE a.episode_id IS DISTINCT FROM ea.episode_id
 ) THEN RAISE EXCEPTION 'Incomplete episode link migration'; END IF;
END $$;
\ir ../stage3/episode_views.sql
ALTER TABLE appointments
 DROP COLUMN episode_id,
 ADD FOREIGN KEY (care_action_id) REFERENCES care_actions(id),
 ADD CHECK ((booking_type='self') = (care_action_id IS NULL));
\ir ../stage2/sql/appointment_rules.sql
\ir ../stage2/sql/episode_activity.sql
\ir ../stage2/sql/03_routines.sql
\ir ../stage3/60_visits.sql
CREATE TRIGGER serialize BEFORE INSERT OR UPDATE OR DELETE ON episode_appointments
 FOR EACH STATEMENT EXECUTE FUNCTION serialize_writes();
CREATE CONSTRAINT TRIGGER validate_state AFTER INSERT OR UPDATE OR DELETE ON episode_appointments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_state();
\endif
COMMIT;
