\set ON_ERROR_STOP on
SET search_path = clinic, public;

UPDATE users u
   SET display_name = d.full_name
  FROM doctors d
 WHERE d.user_id = u.id AND u.display_name IS NULL;
