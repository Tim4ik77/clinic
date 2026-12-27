import DateInput from '../../components/DateInput.jsx';
import { useLive } from '../../live.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { addDays, fmtDate, fmtTime, toDateTimeInput, toIsoOffset, today } from '../../lib.js';
import {
  Badge, Card, EmptyState, ErrorText, Field, Modal, Notice, PageHeader, Pagination, Spinner, Table, pageSlice,
} from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { useConfirm } from '../../components/ConfirmDialog.jsx';

const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const WEEKDAYS = [0, 1, 2, 3, 4];
function toggle(list, value) {
  return list.includes(value) ? list.filter(item => item !== value) : [...list, value];
}

const EMPTY = {
  doctorId: '',
  specialtyId: '',
  workDate: today(),
  startTime: '09:00',
  endTime: '12:00',
  slotMinutes: 30,
  releaseAt: '',
  breaks: [],
  selfQuota: 0,
  referralQuota: 0,
  followupQuota: 0,
};

function minutes(value) {
  if (!value) return 0;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function countSlots(form) {
  const start = minutes(form.startTime);
  const end = minutes(form.endTime);
  const step = Number(form.slotMinutes) || 30;
  if (!form.startTime || !form.endTime || end <= start || step < 5) return 0;
  let count = 0;
  for (let t = start; t + step <= end; t += step) {
    const overlap = (form.breaks || []).some((br) => br.start && br.end
      && t < minutes(br.end) && t + step > minutes(br.start));
    if (!overlap) count += 1;
  }
  return count;
}

export default function AdminSchedules() {
  const confirm = useConfirm();
  const [schedules, setSchedules] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [doctorSpecialties, setDoctorSpecialties] = useState([]);
  const [from, setFrom] = useState(addDays(-7));
  const [to, setTo] = useState(addDays(60));
  const [doctorFilter, setDoctorFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [modalError, setModalError] = useState('');
  const [slotsFor, setSlotsFor] = useState(null);
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [quotasFor, setQuotasFor] = useState(null);
  const [quotaForm, setQuotaForm] = useState({ selfQuota: 0, referralQuota: 0, followupQuota: 0 });

  const [repeat, setRepeat] = useState(false);
  const [until, setUntil] = useState('');
  const [week, setWeek] = useState(WEEKDAYS);
  const [excluded, setExcluded] = useState([]);
  const [availability, setAvailability] = useState(null);
  const series = formOpen && !editing && repeat;
  const start = form.workDate;
  const span = (Date.parse(until) - Date.parse(start)) / 86400000 + 1;
  const rangeError = !start || !until ? 'Укажите обе даты'
    : start < today() ? 'Выберите начало периода с сегодняшнего дня или позже'
    : span < 1 ? 'Дата окончания раньше начала периода'
    : span > 93 ? 'Выберите период до 93 дней' : '';
  const lookup = series && !rangeError && form.doctorId
    ? query({ doctorId: form.doctorId, from: start, to: until }) : '';

  useEffect(() => {
    if (!lookup) return;
    let active = true;
    setAvailability(null);
    api('/schedules' + lookup).then(rows => {
      if (active) setAvailability({ lookup, busy: new Set(rows.map(row => row.workDate)) });
    }).catch(err => {
      if (active) setAvailability({ lookup, error: err.message });
    });
    return () => { active = false; };
  }, [lookup, schedules]);

  useEffect(() => { setExcluded([]); }, [lookup]);

  const occupied = availability?.lookup === lookup ? availability.busy : null;
  const days = [];
  if (series && !rangeError) {
    for (let i = 0; i < span; i++) {
      const date = new Date(Date.parse(start) + i * 86400000);
      if (week.includes((date.getUTCDay() + 6) % 7)) days.push(date.toISOString().slice(0, 10));
    }
  }
  const dates = days.filter(day => !occupied?.has(day) && !excluded.includes(day));
  const loadId = useRef(0);
  const firstLoad = useRef(true);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [schedules.length, doctorFilter, from, to]);

  useLive(() => load({ quiet: true }));

  async function load({ quiet = false } = {}) {
    const id = ++loadId.current;
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const [list, doctorList] = await Promise.all([
        api(`/schedules${query({
          from,
          to,
          doctorId: doctorFilter || undefined,
        })}`),
        api('/catalog/doctors'),
      ]);
      if (id !== loadId.current) return;
      setSchedules(list);
      setDoctors(doctorList);
      setError('');
    } catch (err) {
      if (id === loadId.current) setError(err.message);
    } finally {
      if (id === loadId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    load({ quiet: !firstLoad.current });
    firstLoad.current = false;
  }, [from, to, doctorFilter]);

  useEffect(() => {
    if (!formOpen || !form.doctorId) {
      setDoctorSpecialties([]);
      return;
    }
    let active = true;
    setDoctorSpecialties([]);
    api(`/catalog/doctors/${form.doctorId}/specialties`)
      .then((result) => {
        if (!active) return;
        setDoctorSpecialties(result);
        if (result.length > 0 && !result.some((item) => String(item.id) === String(form.specialtyId))) {
          setForm((current) => ({ ...current, specialtyId: String(result[0].id) }));
        }
      })
      .catch(err => { if (active) setModalError(err.message); });
    return () => { active = false; };
  }, [formOpen, form.doctorId]);

  const slotCount = useMemo(() => countSlots(form), [form]);
  const quotaSum = Number(form.selfQuota) + Number(form.referralQuota) + Number(form.followupQuota);

  function openCreate() {
    setEditing(null);
    setRepeat(false);
    setUntil(addDays(27));
    setWeek(WEEKDAYS);
    setForm({ ...EMPTY, doctorId: doctorFilter, workDate: today(), selfQuota: countSlots(EMPTY) });
    setModalError('');
    setFormOpen(true);
  }

  async function openEdit(row) {
    setModalError('');
    try {
      const details = await api(`/schedules/${row.scheduleId}`);
      setEditing(details);
      setForm({
        doctorId: String(details.doctorId),
        specialtyId: String(details.specialtyId),
        workDate: details.workDate,
        startTime: details.startTime?.slice(0, 5) || '09:00',
        endTime: details.endTime?.slice(0, 5) || '12:00',
        slotMinutes: details.slotMinutes,
        releaseAt: toDateTimeInput(details.releaseAt),
        breaks: (details.breaks || []).map((item) => ({ start: item.start?.slice(0, 5), end: item.end?.slice(0, 5) })),
        selfQuota: quotaOf(details, 'self'),
        referralQuota: quotaOf(details, 'referral'),
        followupQuota: quotaOf(details, 'followup'),
      });
      setFormOpen(true);
    } catch (err) {
      setError(err.message);
    }
  }

  function quotaOf(row, type) {
    return row.quotas?.find((item) => item.bookingType === type)?.slotLimit || 0;
  }

  function update(key, value) {
    if (key === 'workDate' && value && value > until) {
      setUntil(new Date(Date.parse(value) + 27 * 86400000).toISOString().slice(0, 10));
    }
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateBreak(index, key, value) {
    setForm((current) => ({
      ...current,
      breaks: current.breaks.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setModalError('');
    if (slotCount > 0 && quotaSum !== slotCount) {
      setModalError(`Сумма квот (${quotaSum}) должна равняться числу слотов (${slotCount}).`);
      return;
    }
    if (series && (!occupied || !dates.length)) return;
    setBusy(true);
    try {
      const body = {
        doctorId: Number(form.doctorId),
        specialtyId: Number(form.specialtyId),
        workDate: form.workDate,
        startTime: form.startTime,
        endTime: form.endTime,
        slotMinutes: Number(form.slotMinutes),
        releaseAt: form.releaseAt ? toIsoOffset(form.releaseAt) : null,
        breaks: form.breaks.filter((item) => item.start && item.end),
        selfQuota: Number(form.selfQuota),
        referralQuota: Number(form.referralQuota),
        followupQuota: Number(form.followupQuota),
      };
      if (editing) {
        await api(`/schedules/${editing.scheduleId}`, { method: 'PUT', body });
        setNotice('Расписание изменено');
      } else if (series) {
        const result = await api('/schedules/series', { method: 'POST', body: { template: body, dates } });
        const skipped = days.filter(day => occupied.has(day)).length + result.skipped.length;
        setNotice(`Создано смен — ${result.created}. Слотов — ${result.created * slotCount}.`
          + (skipped ? ` Уже были в расписании — ${skipped}.` : ''));
        setDoctorFilter(form.doctorId);
        setFrom(start);
        setTo(until);
        setPage(1);
      } else {
        await api('/schedules', { method: 'POST', body });
        setNotice('Расписание создано, слоты сгенерированы');
      }
      setFormOpen(false);
      if (!series || (doctorFilter === form.doctorId && from === start && to === until)) {
        await load({ quiet: true });
      }
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(row) {
    const confirmed = await confirm({
      icon: 'trash',
      title: 'Удаление расписания',
      message: `Удалить расписание на ${row.workDate}?`,
      detail: 'Вместе с расписанием будут удалены его свободные слоты. При наличии записей удаление недоступно.',
      confirmLabel: 'Удалить расписание',
    });
    if (!confirmed) return;
    try {
      await api(`/schedules/${row.scheduleId}`, { method: 'DELETE' });
      setNotice('Расписание удалено');
      await load({ quiet: true });
    } catch (err) {
      setError(err.message);
    }
  }

  async function openSlots(row) {
    setSlotsFor(row);
    setSlotsLoading(true);
    try {
      setSlots(await api(`/schedules/${row.scheduleId}/slots`));
    } catch (err) {
      setError(err.message);
    } finally {
      setSlotsLoading(false);
    }
  }

  function openQuotas(row) {
    setQuotasFor(row);
    setQuotaForm({
      selfQuota: quotaOf(row, 'self'),
      referralQuota: quotaOf(row, 'referral'),
      followupQuota: quotaOf(row, 'followup'),
    });
  }

  async function saveQuotas(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api(`/schedules/${quotasFor.scheduleId}/quotas`, {
        method: 'PUT',
        body: {
          selfQuota: Number(quotaForm.selfQuota),
          referralQuota: Number(quotaForm.referralQuota),
          followupQuota: Number(quotaForm.followupQuota),
        },
      });
      setQuotasFor(null);
      setNotice('Квоты обновлены');
      await load({ quiet: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Администрирование"
        title="Расписания врачей"
        actions={(
          <button type="button" className="button primary" onClick={openCreate}>
            <Icon name="plus" size={16} />
            Новое расписание
          </button>
        )}
      />

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <Card
        title="Расписания"
      >
        <div className="filter-bar">
          <Field label="С даты"><DateInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="По дату"><DateInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Field label="Врач">
            <select value={doctorFilter} onChange={(event) => setDoctorFilter(event.target.value)}>
              <option value="">Все врачи</option>
              {doctors.map((doctor) => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}
            </select>
          </Field>
        </div>

        {loading ? <Spinner /> : schedules.length === 0 ? <EmptyState title="Расписаний за период нет" icon="calendar" /> : (
          <>
          <Table head={['Дата', 'Врач', 'Специальность', 'Рабочий день', 'Занято мест', 'Квоты', 'Действия']}>
            {pageSlice(schedules, page, pageSize).map((row) => (
              <tr key={row.scheduleId}>
                <td>{fmtDate(row.workDate)}</td>
                <td>{row.doctorName}</td>
                <td>{row.specialtyName}</td>
                <td>{row.startTime?.slice(0, 5)}–{row.endTime?.slice(0, 5)} ({row.slotMinutes} мин)</td>
                <td>
                  <strong>{row.occupied} / {row.slotCount}</strong>

                </td>
                <td>
                  <dl className="quota-breakdown">
                    <dt>Самозапись</dt><dd>{quotaOf(row, 'self')}</dd>
                    <dt>По направлению</dt><dd>{quotaOf(row, 'referral')}</dd>
                    <dt>Повторные</dt><dd>{quotaOf(row, 'followup')}</dd>
                  </dl>
                </td>
                <td>
                  <div className="row-actions">
                    <details className="action-list">
                      <summary>Управление</summary>
                      <button type="button" className="link-button" onClick={() => openSlots(row)}>Время приёма</button>
                      <button type="button" className="link-button" onClick={() => openQuotas(row)}>Настроить квоты</button>
                      <button type="button" className="link-button" onClick={() => openEdit(row)}>Изменить график</button>
                      <button type="button" className="link-button danger" onClick={() => remove(row)}>Удалить расписание</button>
                    </details>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
          <Pagination total={schedules.length} page={page} pageSize={pageSize} onChange={setPage} />
          </>
        )}
        {refreshing && !loading && <p className="section-note">Обновляем данные…</p>}
      </Card>

      {formOpen && (
        <Modal title={editing ? 'Изменение расписания' : 'Новое расписание'} onClose={() => !busy && setFormOpen(false)} wide footer={
          <div className="form-actions">
            <button type="submit" form="schedule-form" className="button primary" disabled={busy || (series && (!occupied || !dates.length))}>
              {busy ? 'Сохраняем…' : editing ? 'Сохранить' : 'Создать расписание'}
            </button>
            <button type="button" className="button ghost" disabled={busy} onClick={() => setFormOpen(false)}>Отмена</button>
          </div>
        }>
          <form id="schedule-form" className="form-grid" onSubmit={submit}>
            {!editing && <div className="schedule-options" role="group" aria-label="Повторение">
              {[false, true].map(mode => (
                <button type="button" key={String(mode)} aria-pressed={repeat === mode}
                  onClick={() => { setRepeat(mode); setModalError(''); }}>
                  {mode ? 'На период' : 'Один день'}
                </button>
              ))}
            </div>}
            <div className={series ? 'form-row two' : 'form-row three'}>
              <Field label="Врач" required>
                <select value={form.doctorId} onChange={(event) => update('doctorId', event.target.value)} required>
                  <option value="">Выберите…</option>
                  {doctors.map((doctor) => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}
                </select>
              </Field>
              <Field label="Специальность" required>
                <select value={form.specialtyId} onChange={(event) => update('specialtyId', event.target.value)} required>
                  <option value="">Выберите…</option>
                  {doctorSpecialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
              {!series && <Field label="Дата" required>
                <DateInput type="date" value={start} onChange={event => update('workDate', event.target.value)} required />
              </Field>}
            </div>
            {series && <>
              <div className="form-row two">
                <Field label="С" required>
                  <DateInput type="date" min={today()} value={start} onChange={event => update('workDate', event.target.value)} required />
                </Field>
                <Field label="По включительно" required>
                  <DateInput type="date" min={start} value={until} onChange={event => setUntil(event.target.value)} required />
                </Field>
              </div>
              <div className="schedule-options weekdays" role="group" aria-label="Рабочие дни недели">
                {WEEK.map((day, i) => <button key={day} type="button" aria-pressed={week.includes(i)}
                  onClick={() => setWeek(toggle(week, i))}>{day}</button>)}
              </div>
              <div aria-live="polite" className="schedule-preview">
                {rangeError || (!days.length ? 'Выберите дни недели в этом периоде'
                  : !lookup ? 'Выберите врача для проверки дат'
                  : !occupied ? availability?.error || 'Проверяем даты…'
                  : <>
                    <strong>Новых смен — {dates.length}. Всего слотов — {dates.length * slotCount}.</strong>
                    {days.some(day => occupied.has(day)) && <p>Пропустим занятые даты — {days.filter(day => occupied.has(day)).map(fmtDate).join(', ')}</p>}
                    <details>
                      <summary>Посмотреть или исключить даты</summary>
                      <div className="series-dates">
                        {days.map(day => <label key={day}>
                          <input type="checkbox" disabled={occupied.has(day)} checked={dates.includes(day)}
                            onChange={() => setExcluded(toggle(excluded, day))} />
                          {fmtDate(day)}
                        </label>)}
                      </div>
                    </details>
                  </>)}
              </div>
            </>}
            <div className="form-row four">
              <Field label="Начало" required>
                <input type="time" value={form.startTime} onChange={(event) => update('startTime', event.target.value)} required />
              </Field>
              <Field label="Конец" required>
                <input type="time" value={form.endTime} onChange={(event) => update('endTime', event.target.value)} required />
              </Field>
              <Field label="Длительность, мин" required>
                <input
                  type="number"
                  min="5"
                  max="240"
                  value={form.slotMinutes}
                  onChange={(event) => update('slotMinutes', event.target.value)}
                  required
                />
              </Field>
              <Field label={series ? 'Открыть все слоты' : 'Слоты открываются'} hint={series ? 'Если пусто, за день до каждой смены' : undefined}>
                <DateInput type="datetime-local" value={form.releaseAt} onChange={(event) => update('releaseAt', event.target.value)} />
              </Field>
            </div>

            <div className="card inset">
              <div className="card-head">
                <strong>Перерывы</strong>
                <button type="button" className="link-button" onClick={() => update('breaks', [...form.breaks, { start: '', end: '' }])}>
                  + Добавить перерыв
                </button>
              </div>
              {form.breaks.length === 0 && <p className="muted small">Перерывов нет</p>}
              {form.breaks.map((item, index) => (
                <div className="form-row three" key={index}>
                  <Field label="С">
                    <input type="time" required value={item.start} onChange={(event) => updateBreak(index, 'start', event.target.value)} />
                  </Field>
                  <Field label="По">
                    <input type="time" required value={item.end} onChange={(event) => updateBreak(index, 'end', event.target.value)} />
                  </Field>
                  <div className="field">
                    <span className="field-label">&nbsp;</span>
                    <button
                      type="button"
                      className="button small ghost"
                      onClick={() => update('breaks', form.breaks.filter((_, i) => i !== index))}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <Notice tone={slotCount > 0 && quotaSum === slotCount ? 'success' : 'warn'}>
              Слотов за день — <b>{slotCount}</b>. Распределено по квотам — <b>{quotaSum}</b>.
              {quotaSum !== slotCount && slotCount >= Number(form.referralQuota) + Number(form.followupQuota) &&
                <button type="button" className="link-button" onClick={() => update('selfQuota',
                  slotCount - Number(form.referralQuota) - Number(form.followupQuota))} style={{ marginInlineStart: 8 }}>Пересчитать самозапись</button>}
            </Notice>

            <div className="form-row three">
              <Field label="Квота самостоятельной записи" required>
                <input type="number" min="0" value={form.selfQuota} onChange={(event) => update('selfQuota', event.target.value)} required />
              </Field>
              <Field label="Квота по направлениям" required>
                <input type="number" min="0" value={form.referralQuota} onChange={(event) => update('referralQuota', event.target.value)} required />
              </Field>
              <Field label="Квота повторных приёмов" required>
                <input type="number" min="0" value={form.followupQuota} onChange={(event) => update('followupQuota', event.target.value)} required />
              </Field>
            </div>

            <ErrorText>{modalError}</ErrorText>
          </form>
        </Modal>
      )}

      {slotsFor && (
        <Modal title={`Слоты для врача ${slotsFor.doctorName}, ${fmtDate(slotsFor.workDate)}`} onClose={() => setSlotsFor(null)} wide footer={
          <button type="button" className="button ghost" onClick={() => setSlotsFor(null)}>Закрыть</button>
        }>
          {slotsLoading ? <Spinner /> : slots.length === 0 ? <EmptyState title="Слотов нет" /> : (
            <Table head={['Время', 'Статус', 'Пациент', 'Запись']} compact>
              {slots.map((slot) => (
                <tr key={slot.slotId}>
                  <td>{fmtTime(slot.startsAt)}–{fmtTime(slot.endsAt)}</td>
                  <td>{slot.appointmentId ? <Badge value={slot.status} /> : <Badge value="accepted">Свободен</Badge>}</td>
                  <td>{slot.patientName || '—'}</td>
                  <td>{slot.appointmentId ? `№${slot.appointmentId}` : '—'}</td>
                </tr>
              ))}
            </Table>
          )}
        </Modal>
      )}

      {quotasFor && (
        <Modal title={`Квоты для врача ${quotasFor.doctorName}, ${fmtDate(quotasFor.workDate)}`} onClose={() => setQuotasFor(null)} footer={
          <div className="form-actions">
            <button type="submit" form="quota-form" className="button primary" disabled={busy}>Сохранить</button>
            <button type="button" className="button ghost" onClick={() => setQuotasFor(null)}>Отмена</button>
          </div>
        }>
          <form id="quota-form" className="form-grid" onSubmit={saveQuotas}>
            <p className="muted">Сумма квот должна равняться числу слотов: <b>{quotasFor.slotCount}</b>.</p>
            <div className="form-row three">
              <Field label="Самостоятельная" required>
                <input type="number" min="0" value={quotaForm.selfQuota} onChange={(event) => setQuotaForm((current) => ({ ...current, selfQuota: event.target.value }))} required />
              </Field>
              <Field label="По направлениям" required>
                <input type="number" min="0" value={quotaForm.referralQuota} onChange={(event) => setQuotaForm((current) => ({ ...current, referralQuota: event.target.value }))} required />
              </Field>
              <Field label="Повторные" required>
                <input type="number" min="0" value={quotaForm.followupQuota} onChange={(event) => setQuotaForm((current) => ({ ...current, followupQuota: event.target.value }))} required />
              </Field>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
