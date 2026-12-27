CREATE OR REPLACE VIEW appointment_details AS
SELECT
    a.id,
    a.patient_id,
    p.user_id                         AS patient_user_id,
    p.full_name                       AS patient_name,
    p.birth_date,
    p.oms_number,
    a.slot_id,
    t.schedule_id,
    t.starts_at,
    t.ends_at,
    ds.doctor_id,
    d.user_id                         AS doctor_user_id,
    d.full_name                       AS doctor_name,
    ds.specialty_id,
    s.name                            AS specialty_name,
    a.booking_type,
    a.status,
    ea.episode_id,
    a.care_action_id,
    a.created_by_user_id,
    a.created_at,
    n.id                              AS medical_note_id,
    qs.id                             AS questionnaire_submission_id
FROM appointments a
LEFT JOIN episode_appointments ea ON ea.appointment_id = a.id
JOIN patients p              ON p.id = a.patient_id
JOIN time_slots t            ON t.id = a.slot_id
JOIN doctor_schedules ds     ON ds.id = t.schedule_id
JOIN doctors d               ON d.id = ds.doctor_id
JOIN specialties s           ON s.id = ds.specialty_id
LEFT JOIN medical_notes n    ON n.appointment_id = a.id
LEFT JOIN questionnaire_submissions qs ON qs.appointment_id = a.id;

CREATE OR REPLACE VIEW episode_details AS
SELECT e.id, e.patient_id, p.full_name AS patient_name, e.title, e.status,
       e.opened_at, e.last_activity_at,
       (SELECT count(*) FROM episode_appointments ea WHERE ea.episode_id = e.id) AS appointment_count,
       (SELECT count(*) FROM care_actions c WHERE c.episode_id = e.id AND c.status IN ('assigned', 'booked')) AS open_action_count,
       (SELECT count(*) FROM episode_appointments ea JOIN appointments a ON a.id = ea.appointment_id WHERE ea.episode_id = e.id AND a.status IN ('planned', 'held') AND a.ends_at > clock_timestamp()) AS future_appointment_count
FROM episodes e
JOIN patients p ON p.id = e.patient_id;
