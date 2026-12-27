import DateInput from './DateInput.jsx';
import { useLive } from '../live.js';
import { useEffect, useState } from 'react';
import { api, query } from '../api.js';
import { addDays, bookingLabel, fmtDate, fmtDateTime, fmtDayLong, fmtTime, today } from '../lib.js';
import { Badge, Definition, EmptyState, ErrorText, Field, Modal, Notice, Spinner } from './ui.jsx';

export function NotesModal({ appointmentId, user, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setData(await api(`/appointments/${appointmentId}/notes`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [appointmentId]);

  async function addAddendum(noteId) {
    if (!content.trim()) return;
    setBusy(true);
    try {
      await api(`/appointments/notes/${noteId}/addenda`, { method: 'POST', body: { content } });
      setContent('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Медицинская запись по приёму №${appointmentId}`} onClose={onClose} wide footer={
      <button type="button" className="button ghost" onClick={onClose}>Закрыть</button>
    }>
      {!data && !error && <Spinner />}
      <ErrorText>{error}</ErrorText>
      {data && (
        <>
          <Definition items={[
            { label: 'Пациент', value: data.appointment.patientName },
            { label: 'Врач', value: data.appointment.doctorName },
            { label: 'Дата приёма', value: fmtDateTime(data.appointment.startsAt) },
            { label: 'Статус', value: <Badge value={data.appointment.status} /> },
          ]} />
          {data.notes.length === 0 && (
            <EmptyState title="Медицинская запись ещё не создана">
              Она появится после завершения приёма врачом.
            </EmptyState>
          )}
          {data.notes.map((note) => (
            <div className="note-card" key={note.id}>
              <div className="linked-episode note-episode">
                <small>Эпизод заболевания</small>
                <strong>{note.episodeId ? note.episodeTitle : 'Без эпизода'}</strong>
                {note.episodeId && <span>Открыт {fmtDate(note.episodeOpenedAt)}</span>}
              </div>
              <div className="note-head">
                <strong>Заключение врача</strong>
                <span className="muted">{note.authorName}</span>
              </div>
              <div className="note-grid">
                <div><span>Жалобы</span><p>{note.complaints}</p></div>
                <div><span>Осмотр</span><p>{note.examination}</p></div>
                <div><span>Диагноз</span><p>{note.diagnosis}</p></div>
                <div><span>Рекомендации</span><p>{note.recommendations}</p></div>
              </div>

              <div className="addenda">
                <strong>Дополнения</strong>
                {(note.addenda || []).length === 0 && <p className="muted small">Дополнений нет</p>}
                {(note.addenda || []).map((item) => (
                  <div className="addendum" key={item.id}>
                    <span>{item.content}</span>
                    <small>{item.authorName}, {fmtDateTime(item.createdAt)}</small>
                  </div>
                ))}
                {user.role === 'doctor' && (
                  <div className="addendum-form">
                    <textarea
                      rows={2}
                      value={content}
                      onChange={(event) => setContent(event.target.value)}
                      placeholder="Добавить уточнение к записи"
                    />
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy || !content.trim()}
                      onClick={() => addAddendum(note.id)}
                    >
                      Добавить
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

export function MoveAppointmentModal({ appointment, onClose, onMoved }) {
  const [slots, setSlots] = useState([]);
  const [refresh, setRefresh] = useState(0);
  useLive(() => setRefresh(n => n+1), true);
  const [slotId, setSlotId] = useState('');
  const [from, setFrom] = useState(today());
  const [until, setUntil] = useState(addDays(60));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api(`/catalog/slots${query({
          specialtyId: appointment.specialtyId,
          moveId: appointment.appointmentId,
          bookingType: appointment.bookingType,
          careActionId: appointment.careActionId || undefined,
          patientId: appointment.patientId,
          from: `${from}T00:00:00+03:00`,
          until: `${until}T23:59:00+03:00`,
        })}`);
        if (!cancelled) {
          setSlots(result);
          setSlotId(old => result.some(item => String(item.slotId) === String(old)) ? old : '');
          setError('');
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [appointment.specialtyId, appointment.bookingType, appointment.careActionId, appointment.patientId, from, until, refresh]);

  async function submit() {
    if (!slotId) {
      setError('Выберите новый слот');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/appointments/${appointment.appointmentId}/move`, {
        method: 'POST',
        body: { slotId: Number(slotId) },
      });
      onMoved?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Перенос записи" onClose={onClose} wide footer={
      <div className="form-actions">
        <button type="button" className="button primary" onClick={submit} disabled={busy || !slotId}>
          {busy ? 'Переносим…' : 'Перенести запись'}
        </button>
        <button type="button" className="button ghost" onClick={onClose}>Отмена</button>
      </div>
    }>
      <Notice>
        Текущий приём: <b>{fmtDateTime(appointment.startsAt)}</b>, {appointment.doctorName}, {bookingLabel(appointment.bookingType)}.
        После переноса старый слот попадёт в лист ожидания.
      </Notice>
      <div className="form-row two">
        <Field label="С даты">
          <DateInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="По дату">
          <DateInput type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
        </Field>
      </div>
      <ErrorText>{error}</ErrorText>
      {loading && <Spinner />}
      {!loading && slots.length === 0 && <EmptyState title="Свободных слотов нет" />}
      <div className="slot-grid">
        {slots.map((slot) => (
          <button
            type="button"
            key={slot.slotId}
            className={String(slotId) === String(slot.slotId) ? 'slot active' : 'slot'}
            onClick={() => setSlotId(slot.slotId)}
          >
            <strong>{fmtDayLong(slot.startsAt)}, {fmtTime(slot.startsAt)}</strong>
            <span>{slot.doctorName}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
