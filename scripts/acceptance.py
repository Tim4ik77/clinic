"""Run through acceptance.sh on a temporary database."""
import datetime
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import secrets
from smoke import PASSWORD, login, request

registration_password = secrets.token_hex(16)

def call(token, path, body=None, method=None):
    status, data = request(method or ("POST" if body else "GET"), "/api/"+path, token, body)
    assert status == 200, (path, status, data)
    return data

admin = login("admin")[0]
patient = login("patient1")[0]
slots = call(patient,"catalog/slots?specialtyId=2&bookingType=referral&careActionId=1&moveId=2")
assert slots
assert call(patient,"appointments/2/move",dict(slotId=slots[-1]["slotId"]))["appointmentId"] == 2
old = login("registrar")[0]
for path, fields in [
    ("auth/login", {"login":"patient1"}),
    ("auth/login", {"login":"patient1@example.com"}),
    ("auth/patient/login", {"email":"admin@example.com"}),
]:
    assert request("POST","/api/"+path,body={**fields,"password":PASSWORD})[0]==401
assert request("POST","/api/auth/patient/login",body={"email":"admin","password":PASSWORD})[0]==400
profile=dict(email="New.Test@example.com", fullName="Test Patient",birthDate="1990-01-01",omsNumber="6612345678901234")
status, invalid = request("POST", "/api/auth/register", body=dict(profile, password=registration_password, birthDate="2999-01-01"))
assert status == 400 and invalid["error"] == "Дата рождения должна быть в прошлом"
registered=call(None,"auth/register",dict(**profile,password=registration_password))
assert registered["user"]["email"]=="new.test@example.com"
assert request("POST","/api/auth/register",body=dict(profile,email="new.test@EXAMPLE.COM",omsNumber="6612345678901235",password=registration_password))[0]==409
assert request("POST","/api/auth/register",body=dict(profile,email="no-address",password=registration_password))[0]==400
credentials = dict(email="Resume.Test@example.com", password=secrets.token_hex(16))
start = call(None, "auth/register/start", credentials)
assert "token" not in start and "user" not in start
assert request("GET", "/api/auth/me", start["registrationToken"])[0] == 401
assert request("POST", "/api/auth/register/start", body=dict(credentials,email=credentials["email"].lower()))[0] == 409
assert request("POST", "/api/auth/register/start", body=dict(credentials,email="invalid"))[0] == 400
assert request("POST", "/api/auth/patient/login", body=dict(credentials,password=secrets.token_hex(16)))[0] == 401
resume = call(None, "auth/patient/login", credentials)
assert "token" not in resume and "user" not in resume
details = dict(registrationToken=resume["registrationToken"],fullName="Resume Patient",
               birthDate="1993-03-03",omsNumber=profile["omsNumber"])
code, conflict = request("POST", "/api/auth/register/complete", body=details)
assert code == 409 and conflict["code"] == "OMS_REGISTERED" and "email" not in conflict
details["omsNumber"] = "6612345678901299"
done = call(None, "auth/register/complete", details)
assert done["user"]["patientId"] and done["user"]["email"] == credentials["email"].lower()
assert request("POST", "/api/auth/register/complete",body=details)[0] == 401
assert call(None, "auth/patient/login", credentials)["user"]["patientId"] == done["user"]["patientId"]
cancel_path = "/api/auth/register/cancel"
assert request("POST", cancel_path, body=start)[0] == 401
assert request("POST", cancel_path, body={"registrationToken": done["token"]})[0] == 401
assert call(None, "auth/patient/login", credentials)["user"]["patientId"] == done["user"]["patientId"]
cancel_creds = dict(credentials, email="cancel.me@example.com")
pending = call(None, "auth/register/start", cancel_creds)
call(None, "auth/register/cancel", pending)
assert request("POST", "/api/auth/patient/login", body=cancel_creds)[0] == 401
replacement = call(None, "auth/register/start", cancel_creds)
assert request("POST", cancel_path, body=pending)[0] == 401
call(None, "auth/register/cancel", replacement)
print("Two-step registration and cancellation passed")
created=call(old,"patients",dict(profile,email="from.staff@example.com",omsNumber="6612345678901236"))
first=call(None,"auth/patient/login",dict(email="FROM.STAFF@example.com", password=created["temporaryPassword"]))
assert first["user"]["mustChangePassword"]
call(first["token"],"auth/password",dict(currentPassword=created["temporaryPassword"],newPassword=secrets.token_hex(16)))
created=call(admin,"admin/users",dict(profile,role="patient",email="from.admin@example.com",omsNumber="6612345678901237"))
call(admin,"admin/users/"+str(created["userId"]),dict(email="changed@example.com"),"PATCH")
assert call(None,"auth/patient/login",dict(email="changed@example.com",password=created["temporaryPassword"]))["user"]["userId"]==created["userId"]
print("Patient email, portal isolation, registration, temporary password and email change passed")
call(admin,"admin/users/4",dict(role="admin"),"PATCH")
assert request("GET","/api/auth/me",old)[0] == 401
call(admin,"admin/users/4",dict(role="registrar"),"PATCH")
day = (datetime.date.today()+datetime.timedelta(days=15)).isoformat()
form = dict(doctorId=1,specialtyId=1,workDate=day,startTime="09:00",endTime="11:00",
            slotMinutes=30,breaks=[],selfQuota=4,referralQuota=0,followupQuota=0)
schedule = "schedules/"+str(call(admin,"schedules",form)["scheduleId"])
slot = call(admin,schedule+"/slots")[0]["slotId"]
visit = "appointments/"+str(call(patient,"appointments",dict(slotId=slot,bookingType="self"))["appointmentId"])
form.update(slotMinutes=60,selfQuota=2)
assert request("PUT","/api/"+schedule,admin,form)[0]==409
call(patient,visit+"/cancel",method="POST")
call(admin,schedule,form,"PUT")
slots = call(admin,schedule+"/slots")
assert len(slots)==2 and call(patient,visit)["status"]=="cancelled"
assert len(call(admin,"analytics/overview?doctorId=1&specialtyId=1")["doctors"])==1
print("Moves, roles, schedule history and analytics passed",flush=True)
# Only one of the schedule's doctors can have an active visit. Exercise FIFO
# on a single time interval, first declining and then accepting the offer.
doctor=login("doctor1")[0]
other=login("doctor2")[0]
first,second=[login(f"patient{n}")[0] for n in (6,7)]
slot_row=slots[-1]
appointment=call(patient,"appointments",dict(slotId=slot_row["slotId"],bookingType="self"))
entry=dict(specialtyId=1,bookingType="self",preferredFrom=slot_row["startsAt"],preferredUntil=slot_row["endsAt"])
for token in (first,second): call(token,"waitlist",entry)
call(patient,f"appointments/{appointment['appointmentId']}/cancel",method="POST")
hold=call(first,"waitlist/offers")[0]
assert not call(second,"waitlist/offers")
def inbox(token):
    rows = call(token,"notifications")
    assert call(token,"notifications/unread-count")["count"] == sum(not row["read"] for row in rows)
    assert not any(row["kind"] in ("appointment_new","questionnaire") for row in rows)
    return rows

assert inbox(first)[0]["kind"] == "waitlist_offer" and inbox(first)[0]["expiresAt"]
cancelled = next(row for row in inbox(doctor) if row["kind"]=="appointment_cancelled")
event_path = f"notifications/{cancelled['id']}"
call(doctor,event_path+"/archive",method="POST")
assert not any(row["id"]==cancelled["id"] for row in inbox(doctor))
assert any(row["id"]==cancelled["id"] for row in call(doctor,"notifications?archived=true"))
call(doctor,event_path+"/restore",method="POST")
assert any(row["id"]==cancelled["id"] for row in inbox(doctor))
call(doctor,"notifications/read-all",method="POST")
assert all(row["read"] for row in inbox(doctor))
call(first,f"waitlist/holds/{hold['holdId']}/decline",method="POST")
assert not any(row["kind"]=="waitlist_offer" for row in inbox(first))
hold=call(second,"waitlist/offers")[0]
assert inbox(second)[0]["kind"] == "waitlist_offer"
call(second,f"waitlist/holds/{hold['holdId']}/confirm",method="POST")
assert not any(row["kind"]=="waitlist_offer" for row in inbox(second))
path=f"appointments/{hold['appointmentId']}"
assert request("POST","/api/"+path+"/start",other)[0]==403
session=call(doctor,path+"/start",method="POST")
assert call(doctor,path+"/start",method="POST")["startedAt"]==session["startedAt"]
assert request("POST","/api/"+path+"/cancel",second)[0]==409
draft=dict(complaints="fatigue",examination="exam",diagnosis="diagnosis",recommendations="follow up")
initial = session["revision"]
saved = call(doctor,f"{path}/draft?revision={initial}",draft)["revision"]
assert request("POST",f"/api/{path}/discard?revision={saved}",other)[0]==403
assert request("POST",f"/api/{path}/discard?revision={initial}",doctor)[0]==409
assert call(doctor,"appointments/active")["revision"]==saved
call(doctor,f"{path}/discard?revision={saved}",method="POST")
assert not call(doctor,"appointments/active")
planned = call(doctor,path)
assert planned["status"]=="planned" and not planned.get("visitStartedAt")
reopened = call(doctor,path+"/start",method="POST")
assert reopened["draft"]=="{}"
assert request("POST",f"/api/{path}/discard?revision={saved}",doctor)[0]==409
assert request("POST",f"/api/{path}/draft?revision={initial}",doctor,draft)[0]==409
revision = call(doctor,f"{path}/draft?revision={reopened['revision']}",draft)["revision"]
assert call(doctor,"appointments/active")["revision"]==revision
assert request("POST","/api/appointments/3/start",doctor)[0]==409
assert request("POST","/api/"+path+"/no-show",doctor)[0]==409
assert request("POST","/api/"+path+"/move",second,dict(slotId=slots[0]["slotId"]))[0]==409
completed=call(doctor,f"{path}/complete?revision={revision}",draft)
assert request("POST",f"/api/{path}/discard?revision={revision}",doctor)[0]==409
assert completed["status"]=="completed" and completed["episodeId"] is None
assert not call(doctor,"appointments/active")
assert call(admin,"analytics/overview?block=duration&doctorId=1")["duration"][0]["visits"]==1
queue=call(admin,"analytics/overview?block=waitlist&doctorId=1")
assert queue["waitlist"]["confirmed"]>=1 and queue["waitlist"]["attempts"]>=2
assert any(a["kind"]=="followup" for a in call(patient,"catalog/directions"))
previous = call(doctor,"questionnaires/doctor/1")
choices=["Cold, dry air","Exercise","Other"]
call(doctor,"questionnaires/doctor/1",dict(title="Conditions",questions=[
    dict(key="q1",text="Triggers",type="multiple_choice",options=choices,required=True),
    dict(key="q2",text="Details",type="text",dependsOnKey="q1",dependsOnValue=choices[0])]))
assert call(doctor,"questionnaires/doctor/1")["questions"][0]["options"]==choices
versions_path = "questionnaires/doctor/1/versions"
versions = call(doctor, versions_path)
assert len(versions) >= 2 and versions[0]["active"] and not versions[1]["active"]
assert call(doctor, versions_path+"/"+str(versions[1]["version"]))["questions"] == previous["questions"]
assert request("GET", "/api/questionnaires/doctor/2/versions", doctor)[0] == 403
assert request("GET", "/api/questionnaires/doctor/2/versions/1", doctor)[0] == 403
assert request("GET", "/api/"+versions_path, patient)[0] == 403
for version in versions:
    results = call(doctor, "questionnaires/doctor/1/submissions?page=1&version="+str(version["version"]))
    assert len(results) == min(15, version["answerCount"])
    assert all(row["version"] == version["version"] for row in results)
old_version = versions[1]["version"]
activate = f"{versions_path}/{old_version}/activate"
assert request("POST", "/api/"+activate, patient)[0] == 403
assert request("POST", "/api/questionnaires/doctor/2/versions/1/activate", doctor)[0] == 403
assert request("POST", "/api/"+versions_path+"/99999/activate", doctor)[0] == 404
for _ in range(2):
    assert call(doctor, activate, method="POST") == previous
assert call(doctor, "questionnaires/doctor/1") == previous
after = call(doctor, versions_path)
assert [v["version"] for v in after if v["active"]] == [old_version]
assert [{**v,"active":False} for v in after] == [{**v,"active":False} for v in versions]
call(doctor, f"{versions_path}/{versions[0]['version']}/activate", method="POST")
assert call(doctor, versions_path) == versions
print("Questionnaire history passed")
print("Queue, active visit, draft, duration, questionnaire and directions passed",flush=True)
users = 200
with ThreadPoolExecutor(12) as pool:
    tokens = list(pool.map(lambda i: login("load"+str(i+1))[0],range(users)))

def wave(title, operation):
    barrier = threading.Barrier(users,timeout=20)
    def timed(i):
        barrier.wait()
        start = time.perf_counter()
        status = operation(i)[0]
        return status, time.perf_counter()-start
    with ThreadPoolExecutor(users) as pool:
        results = list(pool.map(timed,range(users)))
    counts = Counter(code for code,_ in results)
    p95 = sorted(t for _,t in results)[189]
    print(title, counts, "p95", round(p95,3),flush=True)
    assert p95 <= 3
    return counts

paths=["appointments","catalog/slots?specialtyId=1","catalog/specialties","catalog/doctors"]
assert wave("Read",lambda i: request("GET","/api/"+paths[i%4],tokens[i]))[200]==users
slot=slots[0]["slotId"]
counts=wave("Booking",lambda i: request("POST","/api/appointments",tokens[i],dict(slotId=slot,bookingType="self")))
assert counts[200]==1 and counts[409]+counts[400]==199
assert sum(s["appointmentId"] is not None for s in call(admin,schedule+"/slots")) == 2
start=time.perf_counter()
call(admin,"analytics/overview")
elapsed=time.perf_counter()-start
print("Report seconds",round(elapsed,3))
assert elapsed<5
