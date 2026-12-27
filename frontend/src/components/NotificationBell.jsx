import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useLive } from '../live.js';
import { fmtDateTime, relativeTime } from '../lib.js';
import Icon from './Icon.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

const icons = {
  appointment_cancelled: 'calendar-cancel', missed_visit: 'no-show',
  appointment_moved: 'calendar', staff_booking: 'calendar-plus',
  waitlist_offer: 'clock', care_action: 'file-text',
};
const destinations = {
  appointments: 'Мои записи', dashboard: 'Расписание', waitlist: 'Ответить на предложение',
  directions: 'Мои направления', episodes: 'Медицинская карта',
};

function presentation(item) {
  const cancelled = item.kind === 'appointment_cancelled' || item.title === 'Запись отменена';
  const missed = item.kind === 'missed_visit' || item.title === 'Отмечена неявка';
  const message = item.message
    .replace(/^(Запись отменена|Запись перенесена|Отмечена неявка|Вам назначено):\s*/, '')
    .replace(' отменил(а) запись на ', '. ')
    .replace('. Откройте эпизод, чтобы записаться.', '');
  const schedule = item.kind !== 'care_action' && message.match(/^(.*?)[.,] (\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2})\.?$/);
  return {
    message: schedule ? schedule[1] : message,
    appointmentTime: schedule ? schedule[2] : null,
    title: cancelled ? 'Запись отменена' : item.title,
    icon: cancelled ? 'calendar-cancel' : missed ? 'no-show' : icons[item.kind] || 'calendar',
    past: cancelled || missed,
  };
}

export default function NotificationBell({ navigate, role }) {
  const [open, setOpen] = useState(false);
  const [archive, setArchive] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const panel = useRef(null);
  const trigger = useRef(null);
  const sequence = useRef(0);

  async function refresh() {
    const current = ++sequence.current;
    try {
      const [count, rows] = await Promise.all([
        api('/notifications/unread-count'),
        open && api(archive ? '/notifications?archived=true' : '/notifications'),
      ]);
      if (current !== sequence.current) return;
      setUnread(count.count);
      if (open) setItems(rows);
      setError('');
    } catch (err) {
      if (current === sequence.current) setError(err.message);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }

  useLive(refresh, false, true);
  useEffect(() => {
    if (open) {
      setItems([]);
      setLoading(true);
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); sequence.current++; };
  }, [open, archive]);

  function showArchive(next) {
    sequence.current++;
    setItems([]);
    setLoading(true);
    setArchive(next);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open || busy) return;
    function outside(event) {
      if (!panel.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, busy]);

  async function act(action, item) {
    if (busy) return;
    setBusy(true);
    try {
      const remove = action === 'delete' || action === 'clear';
      if (remove && !await confirm({
        icon: item ? 'trash' : 'clear-archive',
        title: item ? 'Удалить уведомление?' : 'Очистить архив?',
        message: item ? item.message : 'Все уведомления из архива будут удалены.',
        confirmLabel: 'Удалить',
      })) return;
      const path = action === 'clear' ? 'archived' : action === 'delete' ? item.id
        : item ? item.id + '/' + action : action;
      await api('/notifications/' + path, { method: remove ? 'DELETE' : 'POST' });
      await refresh();
      return true;
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function follow(item, past) {
    if (!item.read && !await act('read', item)) return;
    close();
    navigate(item.link, past && item.link === 'appointments' ? { tab: 'past' } : null);
  }

  return (
    <div className="bell" ref={panel}>
      <button type="button" className={`bell-button ${unread ? 'has-unread' : ''}`} ref={trigger}
        onClick={() => { showArchive(false); setOpen(!open); }} aria-expanded={open}
        aria-label={`Уведомления${unread ? ', новых ' + unread : ''}`}>
        <Icon name="bell" size={18} />
        <span className="bell-label">Уведомления</span>
        {unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && <section className="bell-panel" aria-label="Уведомления">
        <div className="bell-head">
          <strong>{archive ? 'Архив' : 'Уведомления'}</strong>
          <button type="button" className="icon-button" aria-label="Закрыть уведомления" onClick={close}>
            <Icon name="close" size={17} />
          </button>
        </div>
        {error && <div role="alert" className="alert alert-error">{error}</div>}
        <div className="bell-list" key={String(archive)}>
          {loading && <div className="bell-empty">Загрузка…</div>}
          {!loading && !error && !items.length && <div className="bell-empty">
            <strong>{archive ? 'Архив пуст' : 'Новых событий нет'}</strong>
            {!archive && <span>{role === 'doctor' ? 'Здесь появятся отмены и переносы приёмов.'
              : 'Здесь появятся изменения записей, назначения и предложения из листа ожидания.'}</span>}
          </div>}
          {items.map(item => {
            const { icon, title, message, appointmentTime, past } = presentation(item);
            const offer = !archive && item.kind === 'waitlist_offer';
            return <article key={item.id} className={`bell-item ${!archive && !item.read ? 'unread' : ''}`} aria-label={!archive && !item.read ? 'Новое уведомление' : undefined}>
              <Icon name={icon} size={20} />
              <div>
                <div className="bell-title">
                  <strong>{title || 'Уведомление'}</strong>
                  <time dateTime={item.createdAt} title={fmtDateTime(item.createdAt)}>{relativeTime(item.createdAt)}</time>
                </div>
                <p>{message}</p>
                {appointmentTime && <span className="bell-appointment">{appointmentTime}</span>}
                {offer && <strong className="bell-deadline">Ответьте до {fmtDateTime(item.expiresAt)}</strong>}
                <div className="bell-item-actions">
                  {archive ? <>
                    <button className="link-button" disabled={busy} onClick={() => act('restore', item)}>Вернуть</button>
                    <button className="link-button danger" disabled={busy} onClick={() => act('delete', item)}>Удалить</button>
                  </> : <>
                    <button className="link-button" disabled={busy} onClick={() => follow(item, past)}>
                      {destinations[item.link] || 'Открыть'} <Icon name="arrow-right" size={14} />
                    </button>
                    {!offer && <button className="link-button quiet" disabled={busy} onClick={() => act('archive', item)}>В архив</button>}
                  </>}
                </div>
              </div>
            </article>;
          })}
        </div>
        <div className="bell-foot">
          <button className="link-button" disabled={busy} onClick={() => showArchive(!archive)}>
            {archive ? 'Назад' : 'Архив'}
          </button>
          {!archive && unread > 0 && <button className="link-button" disabled={busy}
            onClick={() => act('read-all')}>Отметить все прочитанными</button>}
          {archive && items.length > 0 && <button className="link-button danger" disabled={busy}
            onClick={() => act('clear')}>Очистить архив</button>}
        </div>
      </section>}
    </div>
  );
}
