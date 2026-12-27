SET search_path=clinic,public;
ALTER TABLE time_slots ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
DO $$
DECLARE old_key text;
BEGIN
 SELECT conname INTO old_key FROM pg_constraint WHERE conrelid='clinic.time_slots'::regclass
   AND contype='x' AND conname<>'active_slot_intervals';
 IF FOUND THEN
   EXECUTE format('ALTER TABLE time_slots DROP CONSTRAINT %I',old_key);
   ALTER TABLE time_slots ADD CONSTRAINT active_slot_intervals
     EXCLUDE USING gist(schedule_id WITH =, tstzrange(starts_at,ends_at,'[)') WITH &&) WHERE (NOT archived);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS offer_history ON slot_holds(waitlist_entry_id,appointment_id);
