import DateInput from '../../components/DateInput.jsx';
import { useLive } from '../../live.js';
import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Visit from '../../components/Visit.jsx';
import AppointmentsTable from '../../components/AppointmentsTable.jsx';
import BookingForm from '../../components/BookingForm.jsx';
import { Card, ErrorText, Field, Modal, Notice, PageHeader, Spinner, Stat, Tabs } from '../../components/ui.jsx';
import { addDays, fmtDate, fmtDateTime, fmtDayLong, plural, today } from '../../lib.js';
import Icon from '../../components/Icon.jsx';

export default function DoctorAppointments() {
  const { user } = useAuth();
  const [visit, setVisit] = useState(null);
  const [active, setActive] = useState(null);
  const [starting, setStarting] = useState(false);
  async function start(id) {
    setStarting(true);
    try {
      const session = await api('/appointments/' + id + '/start', { method:'POST' });
      setVisit(session);
      setActive(session);
      window.scrollTo(0,0);
    } catch (error) { setError(error.message); }
    finally { setStarting(false); }
  }
  const [bookingOpen, setBookingOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [items, setItems] = useState([]);
  const [daily, setDaily] = useState([]);
  const [tab, setTab] = useState(null);
  const [from, setFrom] = useState(addDays(-30));
  const [to, setTo] = useState(addDays(90));
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const firstLoad = useRef(true);

  useLive(() => load({ quiet: true }));
  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const day = today();
      const fetchPeriod = (start, end) => api('/appointments' + query({
        from: start + 'T00:00:00+03:00',
        to: end + 'T23:59:59+03:00',
      }));
      const [result, todayRows] = await Promise.all([
        fetchPeriod(from, to),
        from <= day && day <= to ? null : fetchPeriod(day, day),
      ]);
      setDaily(todayRows ?? result.filter(item => item.startsAt.slice(0, 10) === day));
      setItems(result);
      setActive(await api('/appointments/active'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load({ quiet: !firstLoad.current });
    firstLoad.current = false;
  }, [from, to]);

  if (visit) return <Visit session={visit} user={user} onExit={outcome => {
    setVisit(null);
    if (outcome !== 'paused') setActive(null);
    if (outcome === 'completed') setConfirmation('Приём завершён. Заключение сохранено.');
    if (outcome === 'discarded') setConfirmation('Черновик удалён. Запись пациента осталась в расписании.');
    load({ quiet: true });
    window.scrollTo(0,0);
  }} />;

  const now = new Date();
  const todayStart = new Date(`${today()}T00:00:00`);
  const todayEnd = new Date(`${today()}T23:59:59`);
  const selectedTab = tab ?? (daily.some(item => item.startsAt.slice(0, 10) === today() && item.status !== 'cancelled')
    ? 'today' : 'upcoming');
  const filtered = (selectedTab === 'today' ? daily : items)
    .filter((item) => {
      const starts = new Date(item.startsAt);
      if (selectedTab === 'today') return starts >= todayStart && starts <= todayEnd && ['planned', 'completed', 'no_show', 'held'].includes(item.status);
      if (selectedTab === 'upcoming') return starts > now && item.status === 'planned';
      if (selectedTab === 'past') return starts < todayStart || ['completed', 'no_show', 'cancelled'].includes(item.status);
      return true;
    })
    .sort((a, b) => {
      const diff = new Date(a.startsAt) - new Date(b.startsAt);
      return selectedTab === 'past' ? -diff : diff;
    });

  const plannedToday = daily.filter((item) => {
    const starts = new Date(item.startsAt);
    return item.status === 'planned' && starts >= todayStart && starts <= todayEnd;
  }).length;
  const completedToday = daily.filter((item) => {
    const starts = new Date(item.startsAt);
    return item.status === 'completed' && starts >= todayStart && starts <= todayEnd;
  }).length;
  const next = items
    .filter((item) => item.status === 'planned' && new Date(item.startsAt) >= now)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];

  return (
    <div className="page-grid doctor-schedule">
      <PageHeader
        eyebrow="Рабочий день врача"
        title="Рабочий день"
        actions={(
          <button type="button" className="button primary" onClick={() => { setConfirmation(''); setBookingOpen(true); }}>
            <Icon name="calendar-plus" size={18} />
            Записать пациента
          </button>
        )}
      />

      {active?.appointment && <div className="visit-bar">
        <strong>{active.appointment.patientName}</strong>
        <span>Начало {fmtDateTime(active.startedAt)}</span>
        <button className="button primary" disabled={starting} onClick={() => start(active.appointmentId)}>Продолжить приём</button>
      </div>}

      <div className="stats-row">
        <Stat label="Сегодня в плане" value={plannedToday} hint="Ожидают приёма" />
        <Stat label="Завершено сегодня" value={completedToday} hint="Приёмы закрыты" tone="green" />
        <Stat label="За период" value={items.length} hint={`${fmtDate(from)} — ${fmtDate(to)}`} />
        <Stat label="Следующий приём" value={next ? fmtDateTime(next.startsAt).slice(11) : '—'} hint={next ? `${fmtDayLong(next.startsAt)}, ${next.patientName}` : 'Нет запланированных'} />
      </div>


      <Notice tone="success">{confirmation}</Notice>
      {bookingOpen && (
        <Modal title="Записать пациента" onClose={() => setBookingOpen(false)} wide>
          <BookingForm user={user} staffMode onBooked={visit => {
            setConfirmation(`Пациент записан на ${new Date(visit.startsAt).toLocaleString('ru-RU', {dateStyle: 'long', timeStyle: 'short'})}. Врач — ${visit.doctorName}`);
            setBookingOpen(false);
            load({ quiet: true });
          }} />
        </Modal>
      )}

      <Card
        title="Расписание приёмов"

        actions={<span className="section-note">
          {filtered.length} {plural(filtered.length, 'запись', 'записи', 'записей')}
        </span>}
      >
        <div className="filter-bar">
          <Tabs
            value={selectedTab}
            onChange={setTab}
            items={[
              { value: 'today', label: 'Сегодня' },
              { value: 'upcoming', label: 'Будущие' },
              { value: 'past', label: 'Прошедшие' },
              { value: 'all', label: 'Все' },
            ]}
          />
          <div className="schedule-dates" aria-hidden={selectedTab === 'today'}>
            <Field label="С"><DateInput type="date" value={from} onChange={event => setFrom(event.target.value)} /></Field>
            <Field label="По"><DateInput type="date" value={to} onChange={event => setTo(event.target.value)} /></Field>
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        {loading ? <Spinner /> : (
          <>
            {refreshing && <p className="section-note">Обновляем данные…</p>}
            <AppointmentsTable onStart={start} starting={starting} activeId={active?.appointmentId} user={user} items={filtered} onChanged={() => load({ quiet: true })} showPatient emptyText="Приёмов в этой категории нет" />
          </>
        )}
      </Card>
    </div>
  );
}
