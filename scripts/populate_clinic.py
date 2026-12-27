"""Generate SQL for an empty clinic schema and a private CSV. Requires bcrypt."""
import csv
import datetime
import secrets
import sys
from pathlib import Path

import bcrypt

rng = secrets.SystemRandom()
surnames = "Смирнов Иванов Кузнецов Соколов Попов Лебедев Козлов Новиков Морозов Петров Волков Соловьёв Васильев Зайцев Павлов Семёнов Голубев Виноградов Богданов Воробьёв Фёдоров Михайлов Беляев Тарасов Белов Комаров Орлов Макаров Андреев Ковалёв Ильин Гусев Титов Данилов Захаров Жуков Яковлев Крылов Никитин Киселёв Климов Власов Миронов Жданов Егоров Мельников Романов Громов Осипов Королёв".split()
names = ["Иван Михаил Артём Павел Александр Максим Илья Сергей Денис Роман Дмитрий Андрей Николай Олег Алексей Кирилл Тимофей Виктор Владимир Антон".split(),
         "Екатерина Дарья Ирина Анастасия Мария Анна Елена София Ксения Валерия Алина Наталья Ольга Полина Татьяна Юлия Вероника Светлана Виктория Александра".split()]
roots = "Иван Александр Максим Роман Олег Серге Владимир Дмитри Павл Алексе Андре Никола Виктор Антон Михайл".split()
specialties = ["Терапия", "Кардиология", "Неврология", "Офтальмология", "Оториноларингология",
               "Хирургия", "Эндокринология", "Дерматология", "Гастроэнтерология",
               "Урология", "Пульмонология", "Травматология и ортопедия"]
letters = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
                   "a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch - y - e yu ya".split()))


def identity():
    female = rng.randrange(2)
    surname = rng.choice(surnames) + ("а" if female else "")
    name = rng.choice(names[female])
    root = rng.choice(roots)
    suffix = ("евич", "евна") if root.endswith(("е", "и", "а")) else ("ович", "овна")
    login = "".join(letters[ch] for ch in (surname + name[0] + root[0]).lower())
    return f"{surname} {name} {root}{suffix[female]}", login


def generate():
    sys.stdout.reconfigure(encoding="utf-8")
    print("""BEGIN;
SET search_path=clinic,public;
SET TIME ZONE 'Europe/Moscow';
DO $$ BEGIN IF EXISTS (SELECT FROM users) THEN RAISE EXCEPTION 'Expected empty database'; END IF; END $$;
ALTER TABLE users ALTER COLUMN id RESTART WITH 1001;""")
    for i, specialty in enumerate(specialties):
        print(f"INSERT INTO specialties(name,self_booking_allowed) VALUES ('{specialty}',{i in (0,3,4,5,7,9,11)});")
    used = set()
    roles = ["admin", "registrar"] + ["doctor"] * 24 + ["patient"] * 200
    labels = dict(admin="Администратор", registrar="Регистратор", doctor="Врач", patient="Пациент")
    with Path(sys.argv[1]).open("x", encoding="utf-8-sig", newline="") as file:
        csvfile = csv.writer(file, delimiter=";")
        csvfile.writerow(["Роль", "ФИО", "Специальность", "Логин или почта", "Пароль"])
        for i, role in enumerate(roles):
            full, login = identity()
            while full in used or login in used:
                full, login = identity()
            used.update([full, login])
            password = secrets.token_urlsafe(12)
            hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(10, prefix=b"2a")).decode()
            specialty = ""
            if role == "patient":
                login += "@example.com"
                birth = datetime.date.today() - datetime.timedelta(days=rng.randint(6600, 30900))
                oms = rng.randrange(10**15, 10**16)
                print(f"SELECT register_patient('{login}','{hashed}','{full}','{birth}','{oms}');")
            else:
                print(f"INSERT INTO users(login,display_name,role,password_hash) VALUES ('{login}','{full}','{role}','{hashed}');")
                if role == "doctor":
                    specialty = specialties[(i-2)//2]
                    print(f"INSERT INTO doctors(user_id,full_name) SELECT id,'{full}' FROM users WHERE login='{login}';")
                    print(f"INSERT INTO doctor_specialties SELECT d.id,s.id FROM doctors d,specialties s WHERE d.full_name='{full}' AND s.name='{specialty}';")
            csvfile.writerow([labels[role], full, specialty, login, password])
    print("""
DO $$
DECLARE r record; sid bigint; shift_start time;
BEGIN
 FOR r IN SELECT ds.*,s.self_booking_allowed,current_date+n AS workday
          FROM doctor_specialties ds JOIN specialties s ON s.id=ds.specialty_id
          CROSS JOIN generate_series(1,14) n
          WHERE extract(isodow FROM current_date+n)<=5
 LOOP
   shift_start := CASE WHEN r.doctor_id%2=1 THEN time '08:00' ELSE time '14:00' END;
   INSERT INTO doctor_schedules(doctor_id,specialty_id,work_date,start_time,end_time,slot_minutes,release_at)
    VALUES(r.doctor_id,r.specialty_id,r.workday,shift_start,shift_start+interval '6 hours',30,r.workday-1)
    RETURNING id INTO sid;
   INSERT INTO schedule_breaks(schedule_id,start_time,end_time)
    VALUES(sid,shift_start+interval '3 hours',shift_start+interval '3 hours 30 minutes');
   CALL generate_slots(sid);
   INSERT INTO daily_quotas VALUES (sid,'self',CASE WHEN r.self_booking_allowed THEN 7 ELSE 0 END),
    (sid,'referral',CASE WHEN r.self_booking_allowed THEN 2 ELSE 9 END),(sid,'followup',2);
 END LOOP;
END $$;
COMMIT;
ANALYZE;
""")


if __name__ == "__main__":
    generate()
