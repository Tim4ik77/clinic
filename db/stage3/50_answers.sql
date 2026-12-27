SET search_path=clinic,public;
CREATE OR REPLACE FUNCTION check_choice_answer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE q questions; selected jsonb;
BEGIN
 SELECT * INTO STRICT q FROM questions WHERE id=NEW.question_id;
 IF q.question_type IN ('single_choice','multiple_choice') THEN
   selected := CASE WHEN q.question_type='single_choice' THEN jsonb_build_array(NEW.answer_text)
                    ELSE NEW.answer_text::jsonb END;
   IF jsonb_typeof(selected)<>'array' OR jsonb_array_length(selected)=0
      OR q.options IS NULL OR NOT q.options @> selected THEN
     RAISE EXCEPTION 'Invalid questionnaire option';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER choice_answer_guard BEFORE INSERT OR UPDATE ON questionnaire_answers
 FOR EACH ROW EXECUTE FUNCTION check_choice_answer();
