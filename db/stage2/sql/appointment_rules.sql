SET search_path=clinic,public;
CREATE OR REPLACE FUNCTION guard_appointment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s record; a record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep appointment history; cancel instead'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.status IN ('completed','no_show','cancelled') THEN RAISE EXCEPTION 'Terminal appointment is immutable'; END IF;
  IF ROW(NEW.patient_id,NEW.booking_type,NEW.care_action_id,NEW.created_by_user_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.patient_id,OLD.booking_type,OLD.care_action_id,OLD.created_by_user_id,OLD.created_at)
  THEN RAISE EXCEPTION 'Immutable appointment fields'; END IF;
  IF NEW.status='held' AND OLD.status<>'held' THEN RAISE EXCEPTION 'Cannot return to held'; END IF;
  IF OLD.status='held' AND NEW.status NOT IN ('held','planned','cancelled') THEN RAISE EXCEPTION 'Invalid hold transition'; END IF;
 ELSE
  IF NEW.status NOT IN ('planned','held') THEN RAISE EXCEPTION 'New appointment must be planned or held'; END IF;
 END IF;
 SELECT t.*,d.specialty_id INTO STRICT s FROM time_slots t JOIN doctor_schedules d ON d.id=t.schedule_id WHERE t.id=NEW.slot_id;
 NEW.starts_at := s.starts_at; NEW.ends_at := s.ends_at;
 IF s.archived THEN RAISE EXCEPTION 'Slot archived'; END IF;
 IF TG_OP='UPDATE' AND NEW.slot_id<>OLD.slot_id AND (
   OLD.status<>'planned' OR NEW.status<>'planned' OR
   EXISTS(SELECT 1 FROM time_slots t JOIN doctor_schedules d ON d.id=t.schedule_id
          WHERE t.id=OLD.slot_id AND d.specialty_id<>s.specialty_id)
 ) THEN RAISE EXCEPTION 'Invalid appointment move'; END IF;
 IF (TG_OP='INSERT' OR OLD.slot_id<>NEW.slot_id) AND s.starts_at <= clock_timestamp() THEN RAISE EXCEPTION 'Slot is in the past'; END IF;
 IF NEW.booking_type='self' THEN
  IF NOT (SELECT self_booking_allowed FROM specialties WHERE id=s.specialty_id) THEN RAISE EXCEPTION 'Referral required'; END IF;
 ELSE
  SELECT c.*,e.patient_id INTO STRICT a FROM care_actions c JOIN episodes e ON e.id=c.episode_id WHERE c.id=NEW.care_action_id;
  IF a.patient_id<>NEW.patient_id OR a.kind<>NEW.booking_type OR a.target_specialty_id<>s.specialty_id THEN RAISE EXCEPTION 'Invalid referral patient, kind or specialty'; END IF;
  IF TG_OP='INSERT' AND a.status<>'assigned' THEN RAISE EXCEPTION 'Action is not available'; END IF;
 END IF;
 IF NEW.status='completed' AND NOT EXISTS(SELECT 1 FROM medical_notes WHERE appointment_id=NEW.id) THEN
  RAISE EXCEPTION 'Completion requires a medical note';
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION validate_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM patients p JOIN users u ON u.id=p.user_id WHERE u.role<>'patient' OR p.birth_date>current_date)
 OR EXISTS(SELECT 1 FROM doctors d JOIN users u ON u.id=d.user_id WHERE u.role<>'doctor' AND
  (u.role='patient' OR EXISTS(SELECT FROM doctor_schedules ds WHERE ds.doctor_id=d.id AND ds.work_date>=current_date))) THEN RAISE EXCEPTION 'Invalid profile role or birth date'; END IF;
 IF EXISTS(SELECT 1 FROM time_slots t JOIN doctor_schedules d ON d.id=t.schedule_id WHERE NOT t.archived AND (
  (t.starts_at AT TIME ZONE 'Europe/Moscow')::date<>d.work_date OR
  (t.ends_at AT TIME ZONE 'Europe/Moscow')::date<>d.work_date OR
  (t.starts_at AT TIME ZONE 'Europe/Moscow')::time<d.start_time OR
  (t.ends_at AT TIME ZONE 'Europe/Moscow')::time>d.end_time OR
  t.ends_at-t.starts_at<>make_interval(mins=>d.slot_minutes))) THEN RAISE EXCEPTION 'Slot outside schedule or invalid duration'; END IF;
 IF EXISTS(SELECT 1 FROM schedule_breaks b JOIN doctor_schedules d ON d.id=b.schedule_id
  WHERE b.start_time<d.start_time OR b.end_time>d.end_time)
 OR EXISTS(SELECT 1 FROM schedule_breaks b JOIN time_slots t ON t.schedule_id=b.schedule_id JOIN doctor_schedules d ON d.id=b.schedule_id
  WHERE NOT t.archived AND tstzrange(t.starts_at,t.ends_at,'[)') && tstzrange((d.work_date+b.start_time) AT TIME ZONE 'Europe/Moscow',(d.work_date+b.end_time) AT TIME ZONE 'Europe/Moscow','[)'))
 THEN RAISE EXCEPTION 'Invalid break or slot overlaps break'; END IF;
 IF EXISTS(SELECT 1 FROM appointments a JOIN time_slots t ON t.id=a.slot_id WHERE (t.archived AND a.status<>'cancelled') OR a.starts_at<>t.starts_at OR a.ends_at<>t.ends_at) THEN RAISE EXCEPTION 'Cannot change a slot with appointment history'; END IF;
 IF EXISTS(SELECT 1 FROM doctor_schedules d WHERE
   (SELECT count(*) FROM daily_quotas q WHERE q.schedule_id=d.id)<>3 OR
   (SELECT sum(slot_limit) FROM daily_quotas q WHERE q.schedule_id=d.id)<>(SELECT count(*) FROM time_slots t WHERE t.schedule_id=d.id AND NOT t.archived))
 THEN RAISE EXCEPTION 'Three quotas must sum to schedule slot count'; END IF;
 IF EXISTS(SELECT 1 FROM daily_quotas q JOIN doctor_schedules d ON d.id=q.schedule_id WHERE d.release_at>clock_timestamp() AND
  q.slot_limit < (SELECT count(*) FROM appointments a JOIN time_slots t ON t.id=a.slot_id WHERE t.schedule_id=d.id AND a.booking_type=q.booking_type AND a.status<>'cancelled'))
 THEN RAISE EXCEPTION 'Daily quota exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM appointments a WHERE a.status='held' AND NOT EXISTS(SELECT 1 FROM slot_holds h WHERE h.appointment_id=a.id AND h.status='active'))
 OR EXISTS(SELECT 1 FROM slot_holds h JOIN appointments a ON a.id=h.appointment_id JOIN waitlist_entries w ON w.id=h.waitlist_entry_id JOIN time_slots t ON t.id=a.slot_id JOIN doctor_schedules d ON d.id=t.schedule_id WHERE
  a.patient_id<>w.patient_id OR a.booking_type<>w.booking_type OR a.care_action_id IS DISTINCT FROM w.care_action_id OR d.specialty_id<>w.specialty_id OR (h.status='active' AND (a.starts_at<w.preferred_from OR a.ends_at>w.preferred_until)) OR
  (h.status='active' AND (a.status<>'held' OR w.status<>'offered')) OR
  (h.status IN ('expired','declined') AND a.status<>'cancelled') OR
  (h.status='confirmed' AND a.status='held')) THEN RAISE EXCEPTION 'Hold and appointment mismatch'; END IF;
 IF TG_TABLE_NAME IN ('episodes','care_actions','episode_appointments','appointments') AND EXISTS (
  SELECT 1 FROM appointments a
  LEFT JOIN episode_appointments ea ON ea.appointment_id=a.id
  LEFT JOIN episodes e ON e.id=ea.episode_id
  LEFT JOIN care_actions c ON c.id=a.care_action_id
  WHERE e.patient_id<>a.patient_id OR (a.care_action_id IS NOT NULL AND c.episode_id IS DISTINCT FROM ea.episode_id)
 ) THEN RAISE EXCEPTION 'Episode does not match appointment patient or referral'; END IF;
 IF EXISTS(SELECT 1 FROM medical_notes n JOIN appointments a ON a.id=n.appointment_id JOIN time_slots t ON t.id=a.slot_id JOIN doctor_schedules d ON d.id=t.schedule_id WHERE n.author_doctor_id<>d.doctor_id)
 OR EXISTS(SELECT 1 FROM note_addenda n JOIN medical_notes m ON m.id=n.medical_note_id JOIN appointments a ON a.id=m.appointment_id WHERE a.status<>'completed') THEN RAISE EXCEPTION 'Invalid medical note or addendum'; END IF;
 IF EXISTS(SELECT 1 FROM study_results r JOIN care_actions c ON c.id=r.care_action_id WHERE c.kind<>'study') THEN RAISE EXCEPTION 'Results require a study action'; END IF;
 IF EXISTS(SELECT 1 FROM questionnaire_submissions q JOIN questionnaires f ON f.id=q.questionnaire_id JOIN appointments a ON a.id=q.appointment_id JOIN time_slots t ON t.id=a.slot_id JOIN doctor_schedules d ON d.id=t.schedule_id WHERE f.doctor_id<>d.doctor_id) THEN RAISE EXCEPTION 'Questionnaire belongs to another doctor'; END IF;
 IF EXISTS(SELECT 1 FROM appointments a JOIN care_actions c ON c.id=a.care_action_id JOIN time_slots t ON t.id=a.slot_id JOIN doctor_schedules d ON d.id=t.schedule_id
 WHERE a.booking_type<>c.kind OR c.target_specialty_id<>d.specialty_id OR
 (a.status IN ('held','planned') AND c.status<>'booked') OR (a.status='completed' AND c.status<>'completed')) THEN RAISE EXCEPTION 'Action does not match appointment'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION protect_schedule() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM appointments a JOIN time_slots t ON t.id=a.slot_id WHERE t.schedule_id=OLD.id AND (a.status<>'cancelled' OR NEW.doctor_id<>OLD.doctor_id OR NEW.specialty_id<>OLD.specialty_id OR NEW.work_date<>OLD.work_date)) AND
 ROW(NEW.doctor_id,NEW.specialty_id,NEW.work_date,NEW.start_time,NEW.end_time,NEW.slot_minutes)
 IS DISTINCT FROM ROW(OLD.doctor_id,OLD.specialty_id,OLD.work_date,OLD.start_time,OLD.end_time,OLD.slot_minutes)
 THEN RAISE EXCEPTION 'Schedule with appointment history is immutable; create another day'; END IF;
 RETURN NEW;
END $$;
