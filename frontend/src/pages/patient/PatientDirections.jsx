import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useLive } from '../../live.js';
import { bookingLabel, fmtDateTime } from '../../lib.js';
import { Card, EmptyState, ErrorText, PageHeader, Spinner, Tabs } from '../../components/ui.jsx';

const labels = ['Доступны для записи', 'Записаны', 'Завершённые'];
function group(row) {
  if (row.status === 'booked') return 1;
  return row.status === 'assigned' && row.episodeStatus === 'active' ? 0 : 2;
}

export default function PatientDirections({ navigate }) {
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState(0);
  const [error, setError] = useState('');
  async function load() {
    try { setRows(await api('/catalog/directions')); setError(''); }
    catch (err) { setError(err.message); }
  }
  useLive(load);
  useEffect(() => { load(); }, []);
  const visible = rows?.filter(row => group(row) === tab) || [];
  return <div className="page-grid">
    <PageHeader title="Мои направления" description="Консультации и повторные приёмы, назначенные врачом" />
    <Card>
      <Tabs value={tab} onChange={setTab} items={labels.map((label, value) => ({ value,
        label: label + ' (' + (rows?.filter(row => group(row) === value).length || 0) + ')' }))} />
      <ErrorText>{error}</ErrorText>
      {!rows && !error && <Spinner />}
      {rows && !visible.length && <EmptyState title="В этом разделе пока нет направлений" />}
      <div className="direction-grid">
        {visible.map(row => <article key={row.actionId} className="direction">
          <span className="muted small">{row.targetSpecialtyName} / {bookingLabel(row.kind)}</span>
          <h3>{row.title}</h3>
          <div>{row.episodeTitle}</div>
          <span className="muted">Врач — {row.doctorName}</span>
          {row.startsAt && <strong>{fmtDateTime(row.startsAt)}</strong>}
          {tab === 0 && <button className="button primary" onClick={() => navigate('booking', row)}>Записаться</button>}
          {tab === 1 && <button className="button secondary" onClick={() => navigate(row.bookingStatus === 'held' ? 'waitlist' : 'appointments')}>
            {row.bookingStatus === 'held' ? 'Посмотреть предложение' : 'Мои записи'}</button>}
          {tab === 2 && <strong>{row.status === 'completed' ? 'Выполнено' : row.status === 'cancelled' ? 'Отменено' : 'Эпизод закрыт'}</strong>}
        </article>)}
      </div>
    </Card>
  </div>;
}
