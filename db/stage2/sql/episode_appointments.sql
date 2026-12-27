CREATE TABLE episode_appointments (
 episode_id bigint NOT NULL REFERENCES episodes(id),
 appointment_id bigint NOT NULL UNIQUE REFERENCES appointments(id),
 PRIMARY KEY (episode_id, appointment_id)
);
