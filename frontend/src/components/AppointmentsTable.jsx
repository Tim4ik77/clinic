import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { bookingLabel, fmtDate, fmtDateTime, fmtTime } from '../lib.js';
import { Badge, EmptyState, ErrorText, Pagination, Table, pageSlice } from './ui.jsx';
import { MoveAppointmentModal, NotesModal } from './AppointmentModals.jsx';
import QuestionnaireModal from './QuestionnaireModal.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

function AppointmentActions({ actions, context }) {
  return (
    <div className="row-actions appointment-actions" role="group" aria-label={context}>
      {actions.map(action => (
        <button type="button" key={action.label} disabled={action.disabled}
          className={action.danger ? 'danger' : undefined} onClick={action.run}>
          {action.label}
        </button>
      ))}
    </div>
  );
}

export default function AppointmentsTable({ user, onStart, starting, activeId, items, onChanged, showPatient = true, emptyText = 'Записей нет' }) {
  const [modal, setModal] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);
  const confirm = useConfirm();
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [items.length]);

  const isPatient = user.role === 'patient';
  const isDoctor = user.role === 'doctor';
  const isStaff = user.role === 'registrar' || user.role === 'admin';

  async function cancel(appointment) {
    const confirmed = await confirm({
      icon: 'calendar-cancel',
      title: 'Отмена записи',
      message: 'Отменить запись на приём?',
      detail: fmtDateTime(appointment.startsAt),
      confirmLabel: 'Отменить запись',
    });
    if (!confirmed) return;
    setBusyId(appointment.appointmentId);
    setError('');
    try {
      await api(`/appointments/${appointment.appointmentId}/cancel`, { method: 'POST' });
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function noShow(appointment) {
    const confirmed = await confirm({
      icon: 'no-show',
      title: 'Отметка о неявке',
      message: 'Отметить неявку пациента?',
      detail: 'Приём будет закрыт как несостоявшийся, а слот станет свободным.',
      confirmLabel: 'Отметить неявку',
    });
    if (!confirmed) return;
    setBusyId(appointment.appointmentId);
    setError('');
    try {
      await api(`/appointments/${appointment.appointmentId}/no-show`, { method: 'POST' });
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function changed() {
    setModal(null);
    onChanged?.();
  }

  if (items.length === 0) return <EmptyState title={emptyText} />;

  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Table className={`appointments-table appointments-${user.role}`} head={[
        'Дата и время',
        ...(showPatient ? ['Пациент'] : []),
        ...(!isDoctor ? ['Врач'] : []),
        'Специальность',
        'Тип',
        'Статус',
        'Действия',
      ]}>
        {pageSlice(items, page, pageSize).map((appointment) => {
          const inProgress = appointment.status === 'planned' && Boolean(appointment.visitStartedAt);
          const planned = appointment.status === 'planned' && !inProgress;
          const busy = busyId === appointment.appointmentId;
          const actions = [];
          const open = type => () => setModal({ type, appointment });
          if (isDoctor && onStart && (planned || inProgress)) {
            actions.push({
              label: inProgress ? 'Продолжить приём' : 'Начать приём',
              run: () => onStart(appointment.appointmentId),
              disabled: starting || Boolean(activeId && activeId !== appointment.appointmentId),
            });
          }
          if (isPatient && planned) {
            actions.push({ label: 'Опросник', run: open('questionnaire') });
          }
          if ((isPatient || isStaff) && planned) {
            actions.push({ label: 'Перенести', run: open('move') });
            actions.push({ label: 'Отменить', run: () => cancel(appointment), disabled: busy, danger: true });
          }
          if ((isStaff || (isDoctor && onStart)) && planned) {
            actions.push({ label: 'Неявка', run: () => noShow(appointment), disabled: busy, danger: true });
          }
          if ((isPatient || isDoctor) && appointment.status === 'completed') {
            actions.push({ label: isDoctor ? 'Медзапись' : 'Заключение', run: open('notes') });
          }
          return (
            <tr key={appointment.appointmentId}>
              <td>
                <strong>{fmtDate(appointment.startsAt)}</strong>
                <small className="cell-sub">{fmtTime(appointment.startsAt)}–{fmtTime(appointment.endsAt)}</small>
              </td>
              {showPatient && (
                <td>
                  {appointment.patientName}
                  <small className="cell-sub">{appointment.birthDate && fmtDate(appointment.birthDate)}</small>
                </td>
              )}
              {!isDoctor && <td>{appointment.doctorName}</td>}
              <td>{appointment.specialtyName}</td>
              <td>{bookingLabel(appointment.bookingType)}</td>
              <td className="appointment-status">
                {inProgress ? <span className="badge current-visit">Идёт приём</span> : <Badge value={appointment.status} />}
              </td>
              <td>
                {actions.length > 0 && <AppointmentActions actions={actions} context={fmtDateTime(appointment.startsAt)} />}
              </td>
            </tr>
          );
        })}
      </Table>
      <Pagination total={items.length} page={page} pageSize={pageSize} onChange={setPage} />

      {modal?.type === 'notes' && (
        <NotesModal appointmentId={modal.appointment.appointmentId} user={user} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'move' && (
        <MoveAppointmentModal
          appointment={modal.appointment}
          user={user}
          onClose={() => setModal(null)}
          onMoved={changed}
        />
      )}
      {modal?.type === 'questionnaire' && (
        <QuestionnaireModal
          appointmentId={modal.appointment.appointmentId}
          readOnly={!isPatient}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
