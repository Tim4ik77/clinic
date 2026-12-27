\set ON_ERROR_STOP on
SET search_path=clinic,public;
BEGIN;
CALL decline_hold(1,3);
DO $$
DECLARE next_hold bigint;
BEGIN
 IF (SELECT status FROM waitlist_entries WHERE id=1)<>'waiting' OR offer_slot(3,1) IS NOT NULL THEN
   RAISE EXCEPTION 'Decline must preserve queue position and skip the declined time';
 END IF;
 INSERT INTO waitlist_entries(patient_id,specialty_id,booking_type,preferred_from,preferred_until)
 SELECT 4,1,'self',preferred_from,preferred_until FROM waitlist_entries WHERE id=1;
 next_hold:=offer_slot(3,1);
 IF next_hold IS NULL OR NOT EXISTS (SELECT FROM slot_holds h JOIN appointments a ON h.appointment_id=a.id
   WHERE h.id=next_hold AND a.patient_id=4) THEN RAISE EXCEPTION 'Slot not offered to next patient'; END IF;
 UPDATE slot_holds SET expires_at=now()-interval '1 second' WHERE id=next_hold;
 CALL expire_holds();
 IF (SELECT count(*) FROM waitlist_entries WHERE status='waiting')<>2 THEN RAISE EXCEPTION 'Lost queue entry'; END IF;
 next_hold:=offer_slot(4,1);
 IF next_hold IS NULL OR NOT EXISTS (SELECT FROM slot_holds WHERE id=next_hold AND waitlist_entry_id=1)
 THEN RAISE EXCEPTION 'First patient must receive next slot'; END IF;
END $$;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;
