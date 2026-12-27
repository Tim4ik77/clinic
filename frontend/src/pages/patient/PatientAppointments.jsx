import { useLive } from '../../live.js';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AppointmentsTable from '../../components/AppointmentsTable.jsx';
import { fmtDateTime } from '../../lib.js';
import { Card, PageHeader, ErrorText, Notice, Spinner, Tabs } from '../../components/ui.jsx';

export default function PatientAppointments({ navigate, draft }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [tab, setTab] = useState(draft?.tab || 'upcoming');
  useEffect(() => {
    if (draft) setTab(draft.tab || 'upcoming');
  }, [draft]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useLive(load);
  async function load() {
    setLoading(true);
    try {
      setItems(await api('/appointments'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = items
    .filter((item) => {
      if (tab === 'upcoming') return item.status === 'planned' && new Date(item.startsAt) > new Date();
      if (tab === 'past') return new Date(item.startsAt) <= new Date() || item.status !== 'planned';
      return true;
    })
    .sort((a, b) => (tab === 'upcoming' ? 1 : -1) * (new Date(a.startsAt) - new Date(b.startsAt)));

  return (
    <div className="page-grid">
      <PageHeader title="Мои записи"
        description="Здесь можно перенести приём, отменить запись или заполнить анкету."
        actions={<button type="button" className="button primary" onClick={() => navigate('booking')}>Записаться на приём</button>}
      />
      <Card>
        {draft?.appointmentId && items.some(item => item.appointmentId === draft.appointmentId && item.status === 'planned' && item.startsAt === draft.startsAt) && (
          <Notice tone="success">Вы записаны на {fmtDateTime(draft.startsAt)}. Врач — {draft.doctorName}</Notice>
        )}
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'upcoming', label: 'Предстоящие' },
            { value: 'past', label: 'История' },
            { value: 'all', label: 'Все' },
          ]}
        />
        <ErrorText>{error}</ErrorText>
        {loading ? <Spinner /> : (
          <AppointmentsTable user={user} items={filtered} onChanged={load} showPatient={false} emptyText="Записей в этой категории нет" />
        )}
      </Card>
    </div>
  );
}
