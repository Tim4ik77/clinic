CREATE OR REPLACE FUNCTION medical_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE eid bigint; obj jsonb;
BEGIN
 obj:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 CASE TG_TABLE_NAME
 WHEN 'care_actions' THEN eid:=(obj->>'episode_id')::bigint;
 WHEN 'study_results' THEN SELECT episode_id INTO eid FROM care_actions WHERE id=(obj->>'care_action_id')::bigint;
 WHEN 'medical_notes' THEN SELECT episode_id INTO eid FROM episode_appointments WHERE appointment_id=(obj->>'appointment_id')::bigint;
 WHEN 'note_addenda' THEN SELECT a.episode_id INTO eid FROM medical_notes n JOIN episode_appointments a ON a.appointment_id=n.appointment_id WHERE n.id=(obj->>'medical_note_id')::bigint;
 END CASE;
 UPDATE episodes SET last_activity_at=clock_timestamp() WHERE id=eid;
 INSERT INTO audit_log(action,entity_type,entity_id) VALUES(TG_OP,TG_TABLE_NAME,(obj->>'id')::bigint);
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION protect_episode_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE aid bigint;
BEGIN
 IF TG_OP='UPDATE' AND NEW.appointment_id<>OLD.appointment_id THEN
  RAISE EXCEPTION 'Cannot reassign appointment identifier';
 END IF;
 aid:=CASE WHEN TG_OP='DELETE' THEN OLD.appointment_id ELSE NEW.appointment_id END;
 IF EXISTS(SELECT FROM appointments WHERE id=aid AND status NOT IN ('planned','held'))
    OR EXISTS(SELECT FROM medical_notes WHERE appointment_id=aid) THEN
  RAISE EXCEPTION 'Cannot change episode after note or terminal appointment';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER guard_episode_link BEFORE INSERT OR UPDATE OR DELETE ON episode_appointments
 FOR EACH ROW EXECUTE FUNCTION protect_episode_link();
