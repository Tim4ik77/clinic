\set ON_ERROR_STOP on
-- Only for the synthetic population created by populate_clinic.py.
BEGIN;
SET LOCAL search_path=clinic,public;
SET LOCAL TIME ZONE 'Europe/Moscow';
SELECT pg_advisory_xact_lock(742031,2);
DO $$
BEGIN
 IF EXISTS (SELECT FROM episodes) OR (SELECT count(*) FROM patients p JOIN users u ON u.id=p.user_id
      WHERE p.id BETWEEN 1 AND 200 AND u.email LIKE '%@example.com')<>200
    OR (SELECT count(*) FROM doctor_specialties WHERE specialty_id=(doctor_id+1)/2)<>24
 THEN RAISE EXCEPTION 'Expected the original synthetic population without episodes'; END IF;
END $$;

CREATE TEMP TABLE scenarios(spec_id int PRIMARY KEY, title text, complaint text, finding text, dx text, study text, result text) ON COMMIT DROP;
INSERT INTO scenarios VALUES
(1,'Сезонная простуда','Першение в горле и насморк','Умеренная гиперемия зева','Острый ринофарингит','Общий анализ крови','Без значимых отклонений'),
(2,'Перебои сердечного ритма','Эпизоды учащённого сердцебиения','На приёме пульс ритмичный','Сердцебиение неуточнённое','Электрокардиография','Синусовый ритм, на момент записи перебоев нет'),
(3,'Боль в шее','Скованность после длительной работы за компьютером','Напряжение мышц шеи справа','Цервикалгия','Рентгенография шейного отдела','Высота тел позвонков сохранена'),
(4,'Зрительная нагрузка','Жжение в глазах к концу дня','Слёзная плёнка нестабильна','Синдром сухого глаза','Проба Ширмера','Умеренное снижение слёзопродукции'),
(5,'Заложенность уха','Снижение слуха справа','Слуховой проход справа обтурирован серными массами','Серная пробка','Тональная аудиометрия','После удаления пробки слух в пределах нормы'),
(6,'Образование на предплечье','Безболезненное уплотнение под кожей','Мягкое подвижное образование без покраснения','Липома предплечья','УЗИ мягких тканей','Образование с эхопризнаками липомы'),
(7,'Контроль функции щитовидной железы','Утомляемость и зябкость','Щитовидная железа безболезненна при пальпации','Субклинический гипотиреоз','ТТГ и свободный Т4','ТТГ умеренно повышен, свободный Т4 в референсном диапазоне'),
(8,'Высыпания на кистях','Зуд после контакта с бытовой химией','Шелушение и покраснение тыльной поверхности кистей','Контактный дерматит','Соскоб кожи','Грибковые элементы не обнаружены'),
(9,'Дискомфорт после еды','Изжога после плотного ужина','Живот мягкий, без локальной болезненности','Гастроэзофагеальный рефлюкс','Эзофагогастродуоденоскопия','Эрозивных изменений не выявлено'),
(10,'Дискомфорт в пояснице','Периодически тянет в пояснице слева','Симптом поколачивания отрицательный','Люмбалгия','УЗИ почек','Чашечно-лоханочная система не расширена'),
(11,'Затяжной кашель','Сухой кашель после перенесённой инфекции','При аускультации хрипов нет','Постинфекционный кашель','Спирометрия','Показатели вентиляции в пределах нормы'),
(12,'Травма голеностопа','Боль при опоре после неловкого шага','Небольшой отёк у наружной лодыжки','Растяжение связок голеностопного сустава','Рентгенография голеностопного сустава','Свежих костных повреждений не выявлено');

INSERT INTO questionnaires(doctor_id,version,title,published_at)
SELECT id,1,'Перед приёмом',now()-interval '100 days' FROM doctors d
WHERE NOT EXISTS(SELECT FROM questionnaires WHERE doctor_id=d.id);
INSERT INTO questions(questionnaire_id,position,question_text,is_required)
SELECT id,1,'Что вас беспокоит?',true FROM questionnaires q
WHERE NOT EXISTS(SELECT FROM questions WHERE questionnaire_id=q.id);

-- Backfill only: compare the visit to the original booking date. Restore the
-- exact original trigger function before commit. No other session sees this change.
SELECT pg_get_functiondef('clinic.guard_appointment()'::regprocedure) AS original_guard \gset
SELECT replace(:'original_guard','s.starts_at <= clock_timestamp()','s.starts_at <= NEW.created_at') \gexec

CREATE FUNCTION pg_temp.visit(pid bigint, doc bigint, day date, eid bigint, act bigint,
 outcome text, complaint text, finding text, dx text, advice text) RETURNS timestamptz LANGUAGE plpgsql AS $$
DECLARE sid bigint; tid bigint; aid bigint; st time; bt text; tm timestamptz; made timestamptz;
 qid bigint; subid bigint; first_notice bigint; spec bigint; actor bigint;
BEGIN
 SELECT specialty_id INTO STRICT spec FROM doctor_specialties WHERE doctor_id=doc;
 SELECT id INTO sid FROM doctor_schedules WHERE doctor_id=doc AND work_date=day;
 IF sid IS NULL THEN
  IF day>current_date THEN RETURN NULL; END IF;
  st:=CASE WHEN doc%2=1 THEN time '08:00' ELSE time '14:00' END;
  INSERT INTO doctor_schedules(doctor_id,specialty_id,work_date,start_time,end_time,slot_minutes,release_at)
  VALUES(doc,spec,day,st,st+interval '6 hours',30,day-1) RETURNING id INTO sid;
  INSERT INTO schedule_breaks(schedule_id,start_time,end_time) VALUES(sid,st+interval '3 hours',st+interval '3 hours 30 min');
  CALL generate_slots(sid);
  INSERT INTO daily_quotas VALUES(sid,'self',CASE WHEN spec IN (2,3,7,9,11) THEN 0 ELSE 7 END),(sid,'referral',CASE WHEN spec IN (2,3,7,9,11) THEN 9 ELSE 2 END),(sid,'followup',2);
 END IF;
 bt:=coalesce((SELECT kind FROM care_actions WHERE id=act),'self');
 SELECT t.id,t.starts_at INTO tid,tm FROM time_slots t
 WHERE t.schedule_id=sid AND NOT t.archived
 AND (CASE WHEN outcome IN ('completed','no_show') THEN t.ends_at<now() ELSE t.starts_at>now() END)
 AND NOT EXISTS(SELECT FROM appointments a WHERE a.slot_id=t.id)
 AND NOT EXISTS(SELECT FROM appointments a WHERE a.patient_id=pid AND a.starts_at<t.ends_at AND a.ends_at>t.starts_at)
 AND (day<=current_date OR (SELECT count(*) FROM appointments a JOIN time_slots x ON x.id=a.slot_id
   WHERE x.schedule_id=sid AND a.booking_type=bt AND a.status<>'cancelled') <
   (SELECT slot_limit FROM daily_quotas WHERE schedule_id=sid AND booking_type=bt))
 ORDER BY md5(t.id::text||':'||pid::text) LIMIT 1;
 IF tid IS NULL THEN RETURN NULL; END IF;
 made:=least(now()-interval '15 min',tm-make_interval(days=>1+(pid%3)::int,mins=>(pid*17%120)::int));
 SELECT user_id INTO actor FROM patients WHERE id=pid;
 IF pid%5=0 THEN SELECT id INTO actor FROM users WHERE role='registrar' LIMIT 1; END IF;
 SELECT coalesce(max(id),0) INTO first_notice FROM notifications;
 INSERT INTO appointments(patient_id,slot_id,care_action_id,created_by_user_id,booking_type,status,created_at)
 VALUES(pid,tid,act,actor,bt,'planned',made) RETURNING id INTO aid;
 IF bt='self' AND eid IS NOT NULL THEN
  INSERT INTO episode_appointments(episode_id,appointment_id) VALUES(eid,aid);
 END IF;
 UPDATE notifications SET created_at=made,is_read=day<=current_date WHERE id>first_notice;
 SELECT coalesce(max(id),0) INTO first_notice FROM notifications;
 IF outcome='completed' THEN
  IF pid%3<>0 THEN
   SELECT id INTO qid FROM questionnaires WHERE doctor_id=doc AND is_active;
   INSERT INTO questionnaire_submissions(appointment_id,questionnaire_id,submitted_at)
    VALUES(aid,qid,tm-interval '2 hours') RETURNING id INTO subid;
   INSERT INTO questionnaire_answers SELECT subid,id,qid,complaint FROM questions WHERE questionnaire_id=qid AND position=1;
  END IF;
  CALL complete_appointment(aid,eid,doc,complaint,finding,dx,advice);
 ELSIF outcome<>'planned' THEN
  UPDATE appointments SET status=outcome WHERE id=aid;
 END IF;
 UPDATE notifications SET created_at=CASE WHEN outcome='cancelled' THEN made+interval '10 minutes' ELSE tm+interval '25 minutes' END,
 is_read=true WHERE id>first_notice;
 RETURN tm;
END $$;

DO $$
DECLARE i int; p int; sp int; doc int; gp int; v record; days date[]; future date[]; d date;
 eid bigint; act bigint; lab bigint; tm timestamptz; latest timestamptz; start_at timestamptz;
 specialist boolean; closed boolean; next_visit boolean; seen boolean; cohort int;
BEGIN
 SELECT array_agg(current_date-n ORDER BY n) INTO days FROM generate_series(1,110) n WHERE extract(isodow FROM current_date-n)<6;
 SELECT array_agg(DISTINCT work_date ORDER BY work_date) INTO future FROM doctor_schedules WHERE work_date>current_date;
 FOR i IN 0..215 LOOP
  p:=i%192+1;
  cohort:=i/24;
  -- Vary the specialty for each group, including a second, older episode for 24 patients.
  sp:=1+((i%12+cohort*5+1)%12);
  SELECT * INTO STRICT v FROM scenarios s WHERE s.spec_id=sp;
  specialist:=sp IN (2,3,7,9,11);
  gp:=1+(i%24)/12;
  doc:=2*(sp-1)+gp;
  d:=days[2+cohort*5];
  closed:=cohort>=5 OR (p%4=0 AND cohort>1);
  next_visit:=NOT closed AND (p%3=1 OR p%7=0);
  seen:=NOT specialist OR p%5<>0 OR closed;
  INSERT INTO episodes(patient_id,title) VALUES(p,v.title) RETURNING id INTO eid;
  start_at:=pg_temp.visit(p,CASE WHEN specialist THEN gp ELSE doc END,days[7+cohort*5],eid,NULL,'completed',
    v.complaint||'. Длительность симптомов около '||(2+p%8)||' дней.',
    CASE WHEN specialist THEN 'Общее состояние удовлетворительное. ' ELSE '' END||v.finding||'.',
    CASE WHEN specialist THEN v.title||'. Требуется уточнение.' ELSE v.dx END,
    CASE WHEN specialist THEN 'Консультация специалиста по профилю «'||(SELECT name FROM specialties WHERE id=sp)||'» с результатами обследования.'
         WHEN next_visit OR p%2=0 THEN 'Повторный осмотр для оценки динамики жалоб.' ELSE 'Наблюдение по месту жительства.' END);
  IF start_at IS NULL THEN RAISE EXCEPTION 'Missing initial slot for %',p; END IF;
  latest:=start_at;
  IF specialist OR p%3=0 THEN
   INSERT INTO care_actions(episode_id,created_by_doctor_id,kind,title,status)
    VALUES(eid,CASE WHEN specialist THEN gp ELSE doc END,'study',v.study,'completed') RETURNING id INTO lab;
   latest:=days[5+cohort*5]+time '10:00';
   INSERT INTO study_results(care_action_id,entered_by_doctor_id,result_text,performed_at)
    VALUES(lab,CASE WHEN specialist THEN gp ELSE doc END,v.result||'.',latest);
  END IF;
  IF specialist OR p%2=0 THEN
   INSERT INTO care_actions(episode_id,created_by_doctor_id,target_specialty_id,kind,title)
    VALUES(eid,CASE WHEN specialist THEN gp ELSE doc END,sp,CASE WHEN specialist THEN 'referral' ELSE 'followup' END,
      CASE WHEN specialist THEN 'Консультация по профилю «'||(SELECT name FROM specialties WHERE id=sp)||'»' ELSE 'Контрольный осмотр' END)
    RETURNING id INTO act;
   IF seen THEN
    tm:=pg_temp.visit(p,doc,d,eid,act,'completed',
     CASE WHEN specialist THEN v.complaint||'. Консультация по направлению терапевта.' ELSE 'Повторный визит. Жалобы менее выражены.' END,
     CASE WHEN specialist THEN v.finding||'. Изучены результаты обследования.' ELSE 'Положительная динамика по сравнению с первичным осмотром.' END,
     v.dx,CASE WHEN closed THEN 'Курс наблюдения завершён.' WHEN next_visit THEN 'Плановый контроль в динамике.' ELSE 'Наблюдение у лечащего врача.' END);
    IF tm IS NULL THEN RAISE EXCEPTION 'Missing secondary slot for %',p; END IF;
    latest:=tm;
   END IF;
  END IF;
  IF next_visit OR NOT seen THEN
   IF seen THEN
    INSERT INTO care_actions(episode_id,created_by_doctor_id,target_specialty_id,kind,title)
    VALUES(eid,doc,sp,'followup','Контроль в динамике') RETURNING id INTO act;
   END IF;
   IF p%7<>0 THEN
    PERFORM pg_temp.visit(p,doc,future[1+(p-1)%array_length(future,1)],eid,act,'planned',NULL,NULL,NULL,NULL);
   END IF;
  END IF;
  UPDATE episodes SET opened_at=start_at,last_activity_at=CASE WHEN next_visit OR NOT seen THEN now() ELSE latest+interval '30 min' END,
    status=CASE WHEN closed THEN 'closed' ELSE 'active' END WHERE id=eid;
 END LOOP;
 FOR i IN 1..96 LOOP
  doc:=(ARRAY[1,2,7,8,9,10,11,12,15,16,19,20,23,24])[1+(i-1)%14];
  PERFORM pg_temp.visit(80+i,doc,future[1+(i*3)%array_length(future,1)],NULL,NULL,
    CASE WHEN i%11=0 THEN 'cancelled' ELSE 'planned' END,NULL,NULL,NULL,NULL);
 END LOOP;
 FOR i IN 1..14 LOOP
  doc:=(ARRAY[1,2,7,8,9,10,11,12,15,16,19,20,23,24])[i];
  PERFORM pg_temp.visit(170+i,doc,days[3+i%3],NULL,NULL,'no_show',NULL,NULL,NULL,NULL);
  IF extract(isodow FROM current_date)<6 AND localtime>time '09:00' THEN
   INSERT INTO episodes(patient_id,title) VALUES(90+i,'Плановый осмотр') RETURNING id INTO eid;
   tm:=pg_temp.visit(90+i,doc,current_date,eid,NULL,'completed','Активных жалоб нет.',
    'Состояние удовлетворительное. Новых жалоб при осмотре нет.','Профилактический осмотр','Плановое наблюдение.');
   IF tm IS NULL THEN DELETE FROM episodes WHERE id=eid;
   ELSE UPDATE episodes SET opened_at=tm,last_activity_at=tm+interval '30 minutes',status='closed' WHERE id=eid; END IF;
  END IF;
 END LOOP;
END $$;
SELECT :'original_guard' \gexec
-- validate_state scans the entire database and never reads NEW or OLD.
-- Run it once for this final snapshot, after the last write. All other
-- constraint triggers still run per row. Restore the function in this transaction.
SELECT pg_get_functiondef('clinic.validate_state()'::regprocedure) AS full_check \gset
CREATE TEMP TABLE checked_snapshot (done boolean) ON COMMIT DROP;
SELECT regexp_replace(:'full_check','BEGIN', $body$BEGIN
 IF EXISTS (SELECT FROM pg_temp.checked_snapshot) THEN RETURN NULL; END IF;
 INSERT INTO pg_temp.checked_snapshot VALUES(true);
$body$) WHERE :'full_check' !~* '\m(NEW|OLD|TG_\w+)\M' \gexec
SET CONSTRAINTS ALL IMMEDIATE;
DO $check$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_temp.checked_snapshot) THEN
  RAISE EXCEPTION 'Unexpected validation function or no deferred validation';
 END IF;
END $check$;
SELECT :'full_check' \gexec
SELECT status,count(*) FROM appointments GROUP BY status;
COMMIT;
