import DateInput from './DateInput.jsx';
import { useLive } from '../live.js';
import { useEffect, useMemo, useState } from 'react';
import { api, query } from '../api.js';
import { addDays, bookingLabel, fmtDayLong, fmtTime, plural, today } from '../lib.js';
import { EmptyState, ErrorText, Field, Notice } from './ui.jsx';
import Icon from './Icon.jsx';

export function PatientPicker({ value, onChange, placeholder = 'ФИО, почта или полис ОМС' }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(null);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await api(`/patients${query({ search })}`);
        if (current) setItems(result.slice(0, 20));
      } catch {
        if (current) setItems([]);
      } finally {
        if (current) setLoading(false);
      }
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [search, open]);

  const selected = picked?.patientId === value ? picked : null;

  return (
    <div className="patient-picker">
      <input
        value={selected ? `${selected.fullName}, полис ${selected.omsNumber}` : search}
        placeholder={placeholder}
        onFocus={event => {
          if (selected) event.target.select();
          setOpen(true);
        }}
        onKeyDown={event => {
          if (open && event.key === 'Escape') {
            event.stopPropagation();
            setOpen(false);
          }
        }}
        onChange={(event) => {
          setSearch(event.target.value);
          setLoading(true);
          setItems([]);
          setOpen(true);
          if (value) onChange(null);
        }}
      />
      {open && (
        <div className="picker-panel">
          {selected && <button type="button" className="picker-close" onClick={() => { onChange(null); setPicked(null); }}>Снять выбор пациента</button>}
          {loading && <div className="picker-row muted">Поиск…</div>}
          {!loading && items.length === 0 && <div className="picker-row muted">Ничего не найдено</div>}
          {!loading && items.map((item) => (
            <button
              type="button"
              key={item.patientId}
              className="picker-row"
              onClick={() => {
                setPicked(item);
                onChange(item.patientId, item);
                setSearch('');
                setOpen(false);
              }}
            >
              <strong>{item.fullName}</strong>
              <span>{item.birthDate}, полис {item.omsNumber}, {item.email}</span>
            </button>
          ))}
          <button type="button" className="picker-close" onClick={() => setOpen(false)}>Закрыть</button>
        </div>
      )}
    </div>
  );
}

function dayKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function BookingForm({ user, direction, staffMode = false, defaultPatientId = null, onWaitlist, onBooked }) {
  const [patientId, setPatientId] = useState(defaultPatientId);
  const [patientName, setPatientName] = useState('');
  const [specialties, setSpecialties] = useState([]);
  const [specialtyId, setSpecialtyId] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [bookingType, setBookingType] = useState(direction?.kind || 'self');
  const [careActions, setCareActions] = useState([]);
  const [careActionId, setCareActionId] = useState('');
  const [from, setFrom] = useState(today());
  const [until, setUntil] = useState(addDays(29));
  const [refresh, setRefresh] = useState(0);
  useLive(() => setRefresh(n => n+1), true);
  const [slots, setSlots] = useState([]);
  const [slotId, setSlotId] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [slotView, setSlotView] = useState('list');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const start = new Date();
    return new Date(start.getFullYear(), start.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState('');

  const effectivePatientId = staffMode ? patientId : user.patientId;

  useEffect(() => {
    api('/catalog/specialties')
      .then((result) => {
        setSpecialties(result);
        if (result.length > 0) {
          const preferred = result.find((item) => item.selfBookingAllowed) || result[0];
          setSpecialtyId(String(direction?.targetSpecialtyId || preferred.id));
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    setDoctorId('');
    setCareActionId('');
    setDoctors([]);
    if (!specialtyId) return;
    let active = true;
    api(`/catalog/doctors?specialtyId=${specialtyId}`)
      .then(result => { if (active) setDoctors(result); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [specialtyId]);

  useEffect(() => {
    setCareActionId('');
    if (bookingType === 'self' || !effectivePatientId || !specialtyId) {
      setCareActions([]);
      return;
    }
    let active = true;
    setCareActions([]);
    api(`/catalog/care-actions${query({ patientId: effectivePatientId, kind: bookingType, specialtyId })}`)
      .then(result => {
        if (!active) return;
        setCareActions(result);
        if (direction && String(direction.targetSpecialtyId) === specialtyId && direction.kind === bookingType) {
          if (result.some(item => item.actionId === direction.actionId)) setCareActionId(String(direction.actionId));
          else setError('Направление больше недоступно. Проверьте раздел «Мои направления».');
        } else if (result.length === 1) setCareActionId(String(result[0].actionId));
      })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [bookingType, effectivePatientId, specialtyId]);

  useEffect(() => {
    setSlotId('');
    setSlots([]);
  }, [specialtyId, bookingType, careActionId, doctorId, from, until, effectivePatientId]);

  useEffect(() => {
    setError('');
    setLoadingSlots(false);
    if (!specialtyId || !from || !until || from > until) return undefined;
    if ((bookingType !== 'self' && !careActionId) || !effectivePatientId) return undefined;
    let cancelled = false;
    setLoadingSlots(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api(`/catalog/slots${query({
          specialtyId,
          bookingType,
          doctorId: doctorId || undefined,
          careActionId: bookingType === 'self' ? undefined : careActionId,
          patientId: effectivePatientId || undefined,
          from: `${from}T00:00:00+03:00`,
          until: `${until}T23:59:00+03:00`,
        })}`);
        if (!cancelled) {
          setSlots(result);
          setSlotId(old => result.some(item => String(item.slotId) === String(old)) ? old : '');
        }
      } catch (err) {
        if (!cancelled) {
          setSlots([]);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [specialtyId, bookingType, careActionId, doctorId, from, until, effectivePatientId, staffMode, refresh]);

  const specialty = specialties.find((item) => String(item.id) === String(specialtyId));
  const selectedSlot = slots.find((item) => String(item.slotId) === String(slotId));
  const slotDays = useMemo(() => {
    const counts = new Map();
    slots.forEach((slot) => {
      const key = dayKey(slot.startsAt);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [slots]);

  useEffect(() => {
    if (selectedDay && !slotDays.has(selectedDay)) setSelectedDay('');
  }, [slotDays, selectedDay]);

  useEffect(() => {
    const date = new Date(`${from}T00:00:00`);
    if (!Number.isNaN(date.getTime())) setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1));
  }, [from]);

  const visibleSlots = slotView === 'calendar' && selectedDay
    ? slots.filter((slot) => dayKey(slot.startsAt) === selectedDay)
    : slots;
  const grouped = new Map();
  for (const slot of visibleSlots) {
    const day = fmtDayLong(slot.startsAt);
    if (!grouped.has(day)) grouped.set(day, new Map());
    const doctors = grouped.get(day);
    const key = slot.doctorId ?? slot.doctorName;
    if (!doctors.has(key)) doctors.set(key, []);
    doctors.get(key).push(slot);
  }

  const firstOfMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const monthOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const calendarCells = [
    ...Array.from({ length: monthOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  function shiftMonth(delta) {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  function chooseDay(day) {
    const key = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    setSelectedDay(key);
    setSlotId('');
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!selectedSlot) {
      setError('Выберите время приёма');
      return;
    }
    if (staffMode && !effectivePatientId) {
      setError('Выберите пациента');
      return;
    }
    setBusy(true);
    try {
      const appointment = await api('/appointments', {
        method: 'POST',
        body: {
          patientId: effectivePatientId,
          slotId: selectedSlot.slotId,
          bookingType,
          careActionId: bookingType === 'self' ? null : Number(careActionId),
        },
      });
      setNotice(`Пациент записан: ${fmtDayLong(appointment.startsAt)}, ${fmtTime(appointment.startsAt)} — ${appointment.doctorName}`);
      setSlotId('');
      setSlots((current) => current.filter((item) => item.slotId !== selectedSlot.slotId));
      onBooked?.(appointment);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="booking-form" onSubmit={submit}>
      {staffMode && (
        <Field label="Пациент" required>
          <PatientPicker value={patientId} onChange={(id, item) => {
            setPatientId(id);
            setPatientName(item?.fullName || '');
          }} />
        </Field>
      )}

      <h3 className="book-step"><span>1</span>Специалист</h3>
      <div className="form-row three">
        <Field label="Специальность" required>
          <select value={specialtyId} onChange={event => {
            const id = event.target.value;
            setSpecialtyId(id);
            if (bookingType === 'self' && specialties.some(s => String(s.id) === id && !s.selfBookingAllowed)) {
              setBookingType('referral');
            }
          }} required>
            <option value="">Выберите…</option>
            {specialties.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Тип записи" required>
          <select value={bookingType} onChange={(event) => setBookingType(event.target.value)}>
            <option value="self" disabled={specialty && !specialty.selfBookingAllowed}>Самостоятельно</option>
            <option value="referral">По направлению</option>
            <option value="followup">Повторный приём</option>
          </select>
        </Field>
        <Field label="Врач">
          <select value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
            <option value="">Любой врач</option>
            {doctors.map((item) => (
              <option key={item.doctorId} value={item.doctorId}>{item.fullName}</option>
            ))}
          </select>
        </Field>
      </div>

      {specialty && bookingType === 'self' && !specialty.selfBookingAllowed && (
        <Notice tone="warn">Для этой специальности самостоятельная запись недоступна — нужно направление врача.</Notice>
      )}

      {bookingType !== 'self' && (
        <Field label={bookingType === 'followup' ? 'Назначение повторного приёма' : 'Направление'} required>
          <select value={careActionId} onChange={(event) => setCareActionId(event.target.value)} required>
            <option value="">Выберите назначение</option>
            {careActions.map((item) => (
              <option key={item.actionId} value={item.actionId}>
                {item.title}, {item.episodeTitle}
              </option>
            ))}
          </select>
        </Field>
      )}
      {bookingType !== 'self' && careActions.length === 0 && effectivePatientId && specialtyId && (
        <Notice tone="warn">
          Нет подходящего назначения. Проверьте тип записи или выберите другую специальность.
        </Notice>
      )}

      {effectivePatientId && specialty && (bookingType === 'self' ? specialty.selfBookingAllowed : careActionId) && <>
      <h3 className="book-step"><span>2</span>Дата и время</h3>
      <div className="date-filter">
        <div className="quick-period">
          {[7, 14, 30].map(days => (
            <button type="button" key={days}
              className={from === today() && until === addDays(days - 1) ? 'button small primary' : 'button small ghost'}
              onClick={() => { setFrom(today()); setUntil(addDays(days - 1)); }}>
              {days === 7 ? 'Неделя' : days + ' дней'}
            </button>
          ))}
        </div>
      <div className="form-row two">
        <Field label="С даты">
          <DateInput type="date" required min={today()} value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="По дату">
          <DateInput type="date" required min={from} value={until} onChange={(event) => setUntil(event.target.value)} />
        </Field>
      </div>

      </div>
      {from && until && from > until && <ErrorText>Конец периода должен быть не раньше начала.</ErrorText>}
      <div className="slot-block">
        <div className="slot-head">
          <strong>Свободное время</strong>
          <div className="slot-view-toggle" aria-label="Вид выбора слотов">
            <button
              type="button"
              className={slotView === 'list' ? 'active' : ''}
              onClick={() => setSlotView('list')}
            >Список</button>
            <button
              type="button"
              className={slotView === 'calendar' ? 'active' : ''}
              onClick={() => setSlotView('calendar')}
            >Календарь</button>
          </div>
          {loadingSlots && <span className="muted">Загрузка…</span>}
        </div>
        {!loadingSlots && from && until && from <= until && !error && slots.length === 0 && (
          <EmptyState title="На эти даты нет свободного времени">
            Попробуйте другие даты или выберите другого врача.
            {onWaitlist && <button className="link-button" type="button" onClick={() => onWaitlist({ specialtyId, bookingType, careActionId, from, until })}>Встать в лист ожидания <Icon name="arrow-right" size={15} /></button>}
          </EmptyState>
        )}
        {slotView === 'calendar' && (
          <div className="slot-calendar">
            <div className="calendar-head">
              <button type="button" className="icon-button" onClick={() => shiftMonth(-1)} aria-label="Предыдущий месяц">
                <Icon name="chevron-right" size={17} className="flip" />
              </button>
              <strong>{new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(firstOfMonth)}</strong>
              <button type="button" className="icon-button" onClick={() => shiftMonth(1)} aria-label="Следующий месяц">
                <Icon name="chevron-right" size={17} />
              </button>
            </div>
            <div className="calendar-grid">
              {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((label) => (
                <span key={label} className="calendar-weekday">{label}</span>
              ))}
              {calendarCells.map((day, index) => {
                if (day === null) return <span key={`empty-${index}`} className="calendar-cell empty" />;
                const key = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const count = slotDays.get(key) || 0;
                const classes = ['calendar-cell'];
                if (count > 0) classes.push('has-slots');
                if (selectedDay === key) classes.push('selected');
                return (
                  <button
                    type="button"
                    key={key}
                    className={classes.join(' ')}
                    disabled={count === 0}
                    title={count ? `${count} ${plural(count, 'свободный слот', 'свободных слота', 'свободных слотов')}` : 'На эти даты нет свободного времени'}
                    onClick={() => chooseDay(day)}
                  >
                    <span>{day}</span>
                    {count > 0 && <small>{count}</small>}
                  </button>
                );
              })}
            </div>
            <div className="calendar-selection">
              <strong>
                {selectedDay
                  ? fmtDayLong(new Date(`${selectedDay}T12:00:00`))
                  : 'Выберите день со свободными слотами'}
              </strong>
              {selectedDay && (
                <button type="button" className="link-button" onClick={() => { setSelectedDay(''); setSlotId(''); }}>
                  Показать все дни
                </button>
              )}
            </div>
          </div>
        )}
        {Array.from(grouped, ([day, doctors]) => (
          <section key={day} className="slot-day">
            <h4 className="slot-day-title">{day}</h4>
            {Array.from(doctors, ([id, times]) => (
              <div key={id} className="doctor-times">
                <strong>{times[0].doctorName}</strong>
                <div className="slot-grid">
                  {times.map(slot => (
                    <button
                      type="button"
                      key={slot.slotId}
                      className={String(slotId) === String(slot.slotId) ? 'slot active' : 'slot'}
                      aria-label={`${day}, ${fmtTime(slot.startsAt)}, ${slot.doctorName}`}
                      aria-pressed={String(slotId) === String(slot.slotId)}
                      onClick={() => {
                        setError('');
                        setSlotId(slot.slotId);
                      }}
                    >
                      <strong>{fmtTime(slot.startsAt)}</strong>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>

      {selectedSlot && (
        <div className="booking-confirm">
          <div aria-live="polite">
            <h3 className="book-step"><span>3</span>Подтверждение записи</h3>
            {patientName && <p className="booking-patient">{patientName}</p>}
            <strong>{fmtDayLong(selectedSlot.startsAt)}, {fmtTime(selectedSlot.startsAt)}–{fmtTime(selectedSlot.endsAt)}</strong>
            <p>{specialty.name}, {selectedSlot.doctorName}, {bookingLabel(bookingType)}</p>
          </div>
          <button type="button" className="icon-button clear-slot" aria-label="Снять выбор времени" disabled={busy} onClick={() => setSlotId('')}>
            <Icon name="close" size={18} />
          </button>
          <ErrorText>{error}</ErrorText>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Записываем…' : staffMode ? 'Записать пациента' : 'Подтвердить запись'}
          </button>
        </div>
      )}
      </>}
      {!selectedSlot && <ErrorText>{error}</ErrorText>}
      <Notice tone="success">{notice}</Notice>
    </form>
  );
}
