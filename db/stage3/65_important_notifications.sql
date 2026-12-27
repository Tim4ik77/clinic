SET search_path=clinic,public;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS appointment_id bigint REFERENCES appointments(id);
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS care_action_id bigint REFERENCES care_actions(id);
CREATE INDEX IF NOT EXISTS notification_appointment ON notifications(user_id,appointment_id,id DESC)
 WHERE appointment_id IS NOT NULL;

CREATE OR REPLACE VIEW important_notifications AS
SELECT n.*, h.expires_at
FROM notifications n
LEFT JOIN slot_holds h ON n.kind='waitlist_offer' AND h.appointment_id=n.appointment_id
WHERE n.archived_at IS NULL AND CASE
 WHEN n.kind='waitlist_offer' THEN h.status='active' AND h.expires_at>now()
   AND EXISTS (SELECT FROM appointments a WHERE a.id=n.appointment_id AND a.status='held')
 WHEN n.kind='care_action' THEN n.care_action_id IS NULL OR EXISTS (
   SELECT FROM care_actions c WHERE c.id=n.care_action_id AND c.status='assigned')
 WHEN n.kind IN ('appointment_moved','staff_booking') THEN EXISTS (
   SELECT FROM appointments a WHERE a.id=n.appointment_id AND a.status='planned' AND a.ends_at>now())
   AND NOT EXISTS (SELECT FROM notifications newer WHERE newer.user_id=n.user_id
     AND newer.appointment_id=n.appointment_id AND newer.id>n.id)
 WHEN n.kind IN ('appointment_cancelled','missed_visit') THEN true
 -- Old appointment events used a single kind for every status.
 WHEN n.kind='appointment' THEN n.title IN ('Запись отменена','Отмечена неявка','Запись изменена','Приём перенесён')
 ELSE false
END;

CREATE OR REPLACE FUNCTION appointment_effects() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    info record;
    when_text text;
BEGIN
    IF NEW.care_action_id IS NOT NULL THEN
        UPDATE care_actions
           SET status = CASE
                   WHEN NEW.status IN ('cancelled', 'no_show') THEN 'assigned'
                   WHEN NEW.status = 'completed' THEN 'completed'
                   ELSE 'booked'
               END
         WHERE id = NEW.care_action_id;
    END IF;
    IF TG_OP='INSERT' AND NEW.care_action_id IS NOT NULL THEN
     INSERT INTO episode_appointments(episode_id,appointment_id)
     SELECT episode_id,NEW.id FROM care_actions WHERE id=NEW.care_action_id;
 END IF;
 UPDATE episodes SET last_activity_at=clock_timestamp()
 WHERE id=(SELECT episode_id FROM episode_appointments WHERE appointment_id=NEW.id);

    SELECT p.user_id AS patient_user_id,
           p.full_name AS patient_name,
           d.user_id AS doctor_user_id,
           d.full_name AS doctor_name,
           s.name AS specialty_name,
           t.starts_at
      INTO info
      FROM patients p
      JOIN time_slots t ON t.id = NEW.slot_id
      JOIN doctor_schedules ds ON ds.id = t.schedule_id
      JOIN doctors d ON d.id = ds.doctor_id
      JOIN specialties s ON s.id = ds.specialty_id
     WHERE p.id = NEW.patient_id;

    when_text := to_char(info.starts_at AT TIME ZONE 'Europe/Moscow', 'DD.MM.YYYY, HH24:MI');

    IF TG_OP='INSERT' THEN
        IF NEW.status='planned' AND NEW.created_by_user_id IS DISTINCT FROM info.patient_user_id THEN
            INSERT INTO notifications(user_id,kind,title,message,link,appointment_id)
            VALUES (info.patient_user_id,'staff_booking','Вас записали на приём',
                    format('%s, %s. %s',info.specialty_name,info.doctor_name,when_text),'appointments',NEW.id);
        END IF;
    ELSIF NEW.slot_id <> OLD.slot_id THEN
        INSERT INTO notifications(user_id,kind,title,message,link,appointment_id)
        VALUES (info.patient_user_id,'appointment_moved','Приём перенесён',
                format('%s, %s. %s',info.specialty_name,info.doctor_name,when_text),'appointments',NEW.id),
               (info.doctor_user_id,'appointment_moved','Приём перенесён',
                format('%s. %s',info.patient_name,when_text),'dashboard',NEW.id);
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status='cancelled' AND OLD.status <> 'held' THEN
            INSERT INTO notifications(user_id,kind,title,message,link,appointment_id)
            VALUES (info.patient_user_id,'appointment_cancelled','Запись отменена',
                    format('%s, %s. %s',info.specialty_name,info.doctor_name,when_text),'appointments',NEW.id),
                   (info.doctor_user_id,'appointment_cancelled','Запись отменена',
                    format('%s. %s',info.patient_name,when_text),'dashboard',NEW.id);
        ELSIF NEW.status='no_show' THEN
            INSERT INTO notifications(user_id,kind,title,message,link,appointment_id)
            VALUES (info.patient_user_id,'missed_visit','Отмечена неявка',
                    format('%s, %s. %s',info.specialty_name,info.doctor_name,when_text),'appointments',NEW.id);
        END IF;
    END IF;
    RETURN NULL;
END $$;
