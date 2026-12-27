import { useLive } from '../../live.js';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { fmtDateTime, fmtDayLong, fmtTime } from '../../lib.js';
import { Badge, Card, EmptyState, ErrorText, PageHeader, Spinner } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import EpisodeDetails from '../../components/EpisodeDetails.jsx';

export default function PatientDashboard({ navigate }) {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [offers, setOffers] = useState([]);
  const [episodes, setEpisodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [selectedEpisode, setSelectedEpisode] = useState(null);

  useLive(load);
  async function load() {
    setLoading(true);
    try {
      const [appts, ofs, eps] = await Promise.all([
        api('/appointments'),
        api('/waitlist/offers'),
        api(`/episodes/patient/${user.patientId}`),
      ]);
      setAppointments(appts);
      setOffers(ofs);
      setEpisodes(eps);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [user.patientId]);

  const upcoming = appointments
    .filter((item) => item.status === 'planned' && new Date(item.startsAt) > new Date())
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const next = upcoming[0];

  async function act(holdId, action) {
    setBusy(holdId);
    try {
      await api(`/waitlist/holds/${holdId}/${action}`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorText>{error}</ErrorText>;

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Личный кабинет"
        title={`Здравствуйте, ${user.fullName.split(' ').slice(1).join(' ') || user.fullName}`}
        actions={next && (
          <>
            <button type="button" className="button primary" onClick={() => navigate('booking')}>
              <Icon name="calendar-plus" size={16} />
              Записаться на приём
            </button>
          </>
        )}
      />

          {offers.length > 0 && (
            <Card title="Освободилось время для приёма">
              <div className="offer-list">
                {offers.map((offer) => (
                  <div className="offer-card" key={offer.holdId}>
                    <div>
                      <strong>{fmtDayLong(offer.startsAt)}, {fmtTime(offer.startsAt)}</strong>
                      <span>{offer.doctorName}, {offer.specialtyName}</span>
                      <small>Подтвердить до {fmtDateTime(offer.expiresAt)}</small>
                    </div>
                    <div className="row-actions">
                      <button type="button" className="button small primary" disabled={busy === offer.holdId} onClick={() => act(offer.holdId, 'confirm')}>
                        Подтвердить
                      </button>
                      <button type="button" className="button small ghost" disabled={busy === offer.holdId} onClick={() => act(offer.holdId, 'decline')}>
                        Отказаться
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

      <div className="dashboard-grid">
        <div className="dashboard-main">
          {!next ? (
            <section className="booking-invite">
              <div>
                <h3>Записаться к врачу</h3>
                <p>У вас пока нет предстоящих приёмов.</p>
                <button className="button primary" onClick={() => navigate('booking')}>
                  <Icon name="calendar-plus" size={18} /> Выбрать время
                </button>
              </div>
            </section>
          ) : (
            <Card title="Ближайший приём"
              actions={<button type="button" className="link-button" onClick={() => navigate('appointments')}>Перенести или отменить</button>}>
              <div className="next-appointment">
                <div className="next-date">
                  <strong>{new Date(next.startsAt).getDate()}</strong>
                  <span>{new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(new Date(next.startsAt))}</span>
                </div>
                <div className="next-info">
                  <h3>{next.doctorName}</h3>
                  <p>{next.specialtyName}, {fmtDayLong(next.startsAt)}, {fmtTime(next.startsAt)}–{fmtTime(next.endsAt)}</p>
                  <div className="next-meta">
                    <Badge value={next.status} />
                    <span className="chip">{next.bookingType === 'self' ? 'самостоятельная запись' : next.bookingType === 'referral' ? 'по направлению' : 'повторный приём'}</span>
                    {next.questionnaireSubmissionId
                      ? <span className="chip">опросник заполнен</span>
                      : null}
                  </div>
                </div>
              </div>
            </Card>
          )}

          {upcoming.length > 1 && <Card
            title="Другие записи"
            subtitle="Запланированные приёмы в порядке времени"
            actions={<button type="button" className="link-button" onClick={() => navigate('appointments')}>Открыть список</button>}
          >
            {upcoming.slice(1, 5).map((appointment) => (
              <div className="appointment-line" key={appointment.appointmentId}>
                <div className="date-tile">
                  <strong>{new Date(appointment.startsAt).getDate()}</strong>
                  <span>{new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(new Date(appointment.startsAt))}</span>
                </div>
                <div className="appointment-line-info">
                  <strong>{fmtTime(appointment.startsAt)}, {appointment.doctorName}</strong>
                  <span>{appointment.specialtyName}, кабинет уточняйте в регистратуре</span>
                </div>
                <Badge value={appointment.status} />
              </div>
            ))}
          </Card>}

        </div>
        <div className="dashboard-side">
          <Card
            title="История лечения"
            actions={<button type="button" className="link-button" onClick={() => navigate('episodes')}>Вся карта</button>}
          >
            {episodes.length === 0 && <EmptyState title="История пока пуста" icon="folder" />}
            {episodes.slice(0, 3).map((episode) => (
              <button
                type="button"
                className="appointment-line"
                key={episode.id}
                onClick={() => setSelectedEpisode(episode.id)}
              >
                <div className="appointment-line-info">
                  <strong>{episode.title}</strong>
                  <span>Открыт {fmtDateTime(episode.openedAt)}, приёмов: {episode.appointmentCount}, назначений: {episode.openActionCount}</span>
                </div>
                <Badge value={episode.status} />
                <Icon name="chevron-right" size={15} />
              </button>
            ))}
          </Card>
        </div>
      </div>
      {selectedEpisode && (
        <EpisodeDetails episodeId={selectedEpisode} user={user} onClose={() => setSelectedEpisode(null)} />
      )}
    </div>
  );
}
