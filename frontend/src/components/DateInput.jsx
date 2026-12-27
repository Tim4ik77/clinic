import { useLayoutEffect, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { ru } from 'react-day-picker/locale';
import { isoDate, today } from '../lib.js';
import Icon from './Icon.jsx';
import './DateInput.css';

const asDay = value => value ? new Date(value.slice(0, 10) + 'T12:00:00') : undefined;

function Calendar({ anchor, label, value, type, min, max, onPick, onClose }) {
  const panel = useRef(null);
  const timed = type === 'datetime-local';
  const [day, setDay] = useState(value?.slice(0, 10) || '');
  const [time, setTime] = useState(value?.slice(11, 16) || '');
  const selected = asDay(day);
  const lower = asDay(min);
  const upper = asDay(max);
  const year = new Date().getFullYear();

  useLayoutEffect(() => {
    const dialog = panel.current;
    function place() {
      const rect = anchor.current.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - dialog.offsetWidth - 8));
      const height = dialog.offsetHeight;
      const below = rect.bottom + 5;
      const top = below + height <= innerHeight - 8 ? below : rect.top - height - 5;
      dialog.style.left = left + 'px';
      dialog.style.top = Math.max(8, top < 8 ? (innerHeight - height) / 2 : top) + 'px';
    }
    dialog.showModal();
    place();
    dialog.querySelector('.rdp-day_button[tabindex="0"]')?.focus({ preventScroll: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      dialog.close();
    };
  }, [anchor]);

  function choose(date) {
    if (timed) setDay(isoDate(date));
    else onPick(isoDate(date));
  }

  return (
    <dialog ref={panel} className="date-popup" role="dialog" aria-label={label}
      onCancel={onClose} onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault();
      }}
      onClick={e => {
        if (e.target !== panel.current) return;
        const rect = panel.current.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose();
      }}>
      <DayPicker locale={ru} mode="single" required fixedWeeks weekStartsOn={1}
        selected={selected} onSelect={choose} defaultMonth={selected || lower || new Date()}
        captionLayout="dropdown" navLayout="around"
        startMonth={lower || new Date(year - 125, 0)} endMonth={upper || new Date(year + 100, 11)}
        disabled={[...(lower ? [{ before: lower }] : []), ...(upper ? [{ after: upper }] : [])]} />
      {timed && <label className="date-time">Время
        <input type="time" value={time} onChange={event => setTime(event.target.value)} />
      </label>}
      <div className="date-footer">
        <button type="button" className="link-button" disabled={Boolean((min && today() < min) || (max && today() > max))}
          onClick={() => choose(new Date())}>Сегодня</button>
        <button type="button" className="link-button" onClick={onClose}>Закрыть</button>
        {timed && <button type="button" className="button small primary" disabled={!day || !time}
          onClick={() => onPick(day + 'T' + time)}>Выбрать</button>}
      </div>
    </dialog>
  );
}

export default function DateInput({ label, onPick, ...props }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  return (
    <div className="date-input" ref={anchor}>
      <input {...props} onKeyDown={event => {
        if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }
      }} />
      <button type="button" className="date-trigger" aria-label={`Открыть календарь: ${label}`}
        aria-haspopup="dialog" aria-expanded={open} disabled={props.disabled} onClick={() => setOpen(true)}>
        <Icon name="calendar" size={19} />
      </button>
      {open && <Calendar anchor={anchor} label={label} {...props} onClose={() => setOpen(false)}
        onPick={value => {
          props.onChange({ target: { value } });
          onPick?.(value);
          setOpen(false);
        }} />}
    </div>
  );
}
