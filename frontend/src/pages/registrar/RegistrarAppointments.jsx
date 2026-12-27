import DateInput from '../../components/DateInput.jsx';
import { useLive } from '../../live.js';
import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import BookingForm from '../../components/BookingForm.jsx';
import AppointmentsTable from '../../components/AppointmentsTable.jsx';
import { Card, ErrorText, Field, Modal, Notice, PageHeader, Spinner, Stat } from '../../components/ui.jsx';
import { addDays, today } from '../../lib.js';
import Icon from '../../components/Icon.jsx';

export default function RegistrarAppointments() {
  const { user } = useAuth();
  const [bookingOpen, setBookingOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [search, setSearch] = useState('');
  const [todayItems, setTodayItems] = useState([]);
  const [items, setItems] = useState([]);
  const [waiting, setWaiting] = useState([]);
  const [from, setFrom] = useState(addDays(-7));
  const [to, setTo] = useState(addDays(60));
  const [status, setStatus] = useState('');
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
      const [appointments, waitlist, daily] = await Promise.all([
        api(`/appointments${query({
          from: `${from}T00:00:00+03:00`,
          to: `${to}T23:59:59+03:00`,
          status,
        })}`),
        api('/waitlist?status=waiting'),
        api('/appointments' + query({ from: day + 'T00:00:00+03:00', to: day + 'T23:59:59+03:00' })),
      ]);
      setTodayItems(daily);
      setItems(appointments);
      setWaiting(waitlist);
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
  }, [from, to, status]);

  const words = search.toLowerCase().trim().split(/\s+/);
  const filtered = !search.trim() ? items : items.filter(item => [item.patientName, item.doctorName].some(name =>
    name && words.every(word => name.toLowerCase().includes(word))));
  const plannedToday = todayItems.filter((item) => item.status === 'planned').length;
  const completedToday = todayItems.filter((item) => item.status === 'completed').length;

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Регистратура"
        title="Записи пациентов"

        actions={(
          <button type="button" className="button primary" onClick={() => { setConfirmation(''); setBookingOpen(true); }}>
            <Icon name="calendar-plus" size={18} />
            Записать пациента
          </button>
        )}
      />

      <div className="stats-row">
        <Stat label="Записей на сегодня" value={todayItems.length} hint={new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long' }).format(new Date())} />
        <Stat label="Ожидают приёма" value={plannedToday} hint="Запланированы" />
        <Stat label="Завершено" value={completedToday} hint="Приём состоялся" tone="green" />
        <Stat label="Лист ожидания" value={waiting.length} hint="Ожидают свободного времени" tone={waiting.length ? 'amber' : ''} />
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
        title="Журнал записей"

        actions={<span className="section-note">Найдено: {filtered.length}</span>}
      >
        <div className="filter-bar journal-filters">
          <Field label="Пациент или врач">
            <input type="search" placeholder="Поиск по ФИО" value={search} onChange={event => setSearch(event.target.value)} />
          </Field>
          <Field label="С даты"><DateInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="По дату"><DateInput type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Field label="Статус">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Все</option>
              <option value="planned">Запланированные</option>
              <option value="completed">Завершённые</option>
              <option value="cancelled">Отменённые</option>
              <option value="no_show">Неявки</option>
            </select>
          </Field>
        </div>
        <ErrorText>{error}</ErrorText>
        {loading ? <Spinner /> : (
          <>
            {refreshing && <p className="section-note">Обновляем данные…</p>}
            <AppointmentsTable user={user} items={filtered} onChanged={() => load({ quiet: true })} emptyText={search.trim() ? 'Нет совпадений. Проверьте ФИО или измените период.' : 'Записей за период нет'} />
          </>
        )}
      </Card>
    </div>
  );
}
