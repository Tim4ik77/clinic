SET search_path = clinic, public;
CREATE FUNCTION serialize_writes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('transaction_isolation') <> 'read committed' THEN
  RAISE EXCEPTION 'clinic writes require READ COMMITTED';
 END IF;
 PERFORM pg_advisory_xact_lock(742031,2);
 RETURN NULL;
END $$;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='clinic' LOOP
  EXECUTE format('CREATE TRIGGER serialize BEFORE INSERT OR UPDATE OR DELETE ON clinic.%I FOR EACH STATEMENT EXECUTE FUNCTION clinic.serialize_writes()',t.tablename);
 END LOOP;
END $$;


\ir appointment_rules.sql
CREATE TRIGGER appointment_guard BEFORE INSERT OR UPDATE OR DELETE ON appointments FOR EACH ROW EXECUTE FUNCTION guard_appointment();

CREATE FUNCTION appointment_effects() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.care_action_id IS NOT NULL THEN
  UPDATE care_actions SET status=CASE WHEN NEW.status IN ('cancelled','no_show') THEN 'assigned' WHEN NEW.status='completed' THEN 'completed' ELSE 'booked' END WHERE id=NEW.care_action_id;
 END IF;
 IF TG_OP='INSERT' AND NEW.care_action_id IS NOT NULL THEN
     INSERT INTO episode_appointments(episode_id,appointment_id)
     SELECT episode_id,NEW.id FROM care_actions WHERE id=NEW.care_action_id;
 END IF;
 UPDATE episodes SET last_activity_at=clock_timestamp()
 WHERE id=(SELECT episode_id FROM episode_appointments WHERE appointment_id=NEW.id);
 INSERT INTO notifications(user_id,message) SELECT user_id,'Appointment '||NEW.id||': '||NEW.status FROM patients WHERE id=NEW.patient_id;
 RETURN NULL;
END $$;
CREATE TRIGGER appointment_effects AFTER INSERT OR UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION appointment_effects();

CREATE FUNCTION protect_note() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE aid bigint; st text; doc bigint;
BEGIN
 IF TG_OP='DELETE' THEN aid:=OLD.appointment_id; ELSE aid:=NEW.appointment_id; END IF;
 IF TG_OP='UPDATE' AND NEW.appointment_id<>OLD.appointment_id THEN RAISE EXCEPTION 'Cannot reassign a note'; END IF;
 SELECT a.status,d.doctor_id INTO st,doc FROM appointments a JOIN time_slots s ON s.id=a.slot_id JOIN doctor_schedules d ON d.id=s.schedule_id WHERE a.id=aid;
 IF st<>'planned' THEN RAISE EXCEPTION 'Only a planned appointment note may be edited'; END IF;
 IF TG_OP<>'DELETE' AND NEW.author_doctor_id<>doc THEN RAISE EXCEPTION 'Note author must be appointment doctor'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER note_guard BEFORE INSERT OR UPDATE OR DELETE ON medical_notes FOR EACH ROW EXECUTE FUNCTION protect_note();

CREATE FUNCTION append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only',TG_TABLE_NAME; END $$;
CREATE TRIGGER addenda_immutable BEFORE UPDATE OR DELETE ON note_addenda FOR EACH ROW EXECUTE FUNCTION append_only();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION append_only();

\ir episode_activity.sql
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['care_actions','study_results','medical_notes','note_addenda'] LOOP
  EXECUTE format('CREATE TRIGGER activity AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION medical_activity()',t);
 END LOOP;
END $$;


DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='clinic' AND tablename NOT IN ('audit_log','notifications','system_settings') LOOP
  EXECUTE format('CREATE CONSTRAINT TRIGGER validate_state AFTER INSERT OR UPDATE OR DELETE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_state()',t.tablename);
 END LOOP;
END $$;


CREATE TRIGGER schedule_guard BEFORE UPDATE ON doctor_schedules FOR EACH ROW EXECUTE FUNCTION protect_schedule();

CREATE FUNCTION protect_questionnaire() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE qid bigint;
BEGIN
 IF TG_TABLE_NAME='questions' THEN
  IF TG_OP='INSERT' THEN qid:=NEW.questionnaire_id; ELSE qid:=OLD.questionnaire_id; END IF;
 ELSE qid:=OLD.id;
 END IF;
 IF EXISTS(SELECT 1 FROM questionnaire_submissions WHERE questionnaire_id=qid) THEN
  IF TG_TABLE_NAME='questionnaires' AND TG_OP='UPDATE' THEN
   IF ROW(NEW.doctor_id,NEW.version,NEW.title) IS NOT DISTINCT FROM ROW(OLD.doctor_id,OLD.version,OLD.title) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Used questionnaire is immutable; publish a new version';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER questionnaire_guard BEFORE UPDATE OR DELETE ON questionnaires FOR EACH ROW EXECUTE FUNCTION protect_questionnaire();
CREATE TRIGGER question_guard BEFORE INSERT OR UPDATE OR DELETE ON questions FOR EACH ROW EXECUTE FUNCTION protect_questionnaire();

CREATE FUNCTION protect_hold() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep offer history'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.status<>'active' OR ROW(NEW.appointment_id,NEW.waitlist_entry_id) IS DISTINCT FROM ROW(OLD.appointment_id,OLD.waitlist_entry_id) THEN
   RAISE EXCEPTION 'Offer history is immutable';
  END IF;
  IF NEW.status='confirmed' AND OLD.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Offer expired'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hold_guard BEFORE UPDATE OR DELETE ON slot_holds FOR EACH ROW EXECUTE FUNCTION protect_hold();

CREATE FUNCTION prevent_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'TRUNCATE is disabled; recreate the test database explicitly'; END $$;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='clinic' LOOP
  EXECUTE format('CREATE TRIGGER prevent_truncate BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION prevent_truncate()',t.tablename);
 END LOOP;
END $$;
