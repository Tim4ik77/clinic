import DateInput from './DateInput.jsx';
import { Children, cloneElement, useId, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { statusLabel, STATUS_TONES } from '../lib.js';

export function Spinner({ center = true }) {
  return (
    <div className={center ? 'spinner-wrap' : 'spinner-inline'}>
      <span className="spinner" aria-label="Загрузка" />
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="page-header">
      <div className="page-header-copy">
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </div>
  );
}

export function ErrorText({ children }) {
  if (!children) return null;
  return (
    <div className="alert alert-error" role="alert">
      <Icon name="alert" size={16} />
      <span>{children}</span>
    </div>
  );
}

export function Notice({ children, tone = 'info' }) {
  const [collapsed, setCollapsed] = useState(false);
  const [long, setLong] = useState(false);
  const textRef = useRef(null);

  useEffect(() => {
    const element = textRef.current;
    if (!element) return;
    const lineHeight = parseFloat(window.getComputedStyle(element).lineHeight) || 18;
    setLong(element.scrollHeight > lineHeight * 1.6);
  }, [children]);

  if (!children) return null;
  const icon = tone === 'success' ? 'check' : tone === 'warn' ? 'alert' : 'info';
  return (
    <div className={`alert alert-${tone} ${collapsed ? 'is-collapsed' : ''}`}>
      <Icon name={icon} size={16} />
      <span className="alert-text" ref={textRef}>{children}</span>
      {long && (
        <button
          type="button"
          className="icon-button alert-toggle"
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Развернуть сообщение' : 'Свернуть сообщение'}
          title={collapsed ? 'Развернуть' : 'Свернуть'}
        >
          <Icon name={collapsed ? 'chevron-down' : 'chevron-up'} size={14} />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'Пока пусто', icon = 'info', children }) {
  return (
    <div className="empty-state">
      {icon && <Icon name={icon} size={20} />}
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

export function Badge({ value, children }) {
  const tone = STATUS_TONES[value] || 'gray';
  return <span className={`badge badge-${tone}`}>{children || statusLabel(value)}</span>;
}

export function Card({ title, subtitle, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, required, children, className = '' }) {
  const id = useId();
  if (children?.type === DateInput) {
    return (
      <div className={`field ${className}`}>
        <label className="field-label" htmlFor={id}>{label}{required && <span className="required"> *</span>}</label>
        {cloneElement(children, { id, label })}
        {hint && <span className="field-hint">{hint}</span>}
      </div>
    );
  }
  return (
    <label className={`field ${className}`}>
      <span className="field-label">
        {label}
        {required && <span className="required"> *</span>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, wide = false, footer, className = '' }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    dialog.focus({ preventScroll: true });
    return () => previous?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const handler = (event) => {
      const dialog = dialogRef.current;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialog !== dialogs[dialogs.length - 1]) return;
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const focusable = [...dialog.querySelectorAll('button:enabled,input:enabled,select:enabled,textarea:enabled,a[href],summary')]
          .filter(el => el.getClientRects().length);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && [first, dialog].includes(document.activeElement)) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${className}`.trim()} role="dialog" ref={dialogRef} tabIndex={-1} aria-label={typeof title === 'string' ? title : undefined} aria-modal="true">
        <header className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" size={17} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Table({ head, children, compact = false, className = '' }) {
  return (
    <div className="table-wrap" data-wide={head.length >= 5 || undefined}>
      <table className={`table${compact ? ' compact' : ''} ${className}`.trim()}>
        <thead>
          <tr>{head.map((cell, index) => <th key={index}>{cell}</th>)}</tr>
        </thead>
        <tbody>
          {Children.map(children, row => row?.type === 'tr'
            ? cloneElement(row, {}, Children.toArray(row.props.children).map((cell, index) =>
              cloneElement(cell, { 'data-label': head[index] || '' })))
            : row)}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ total, page, pageSize, onChange }) {
  const pages = Math.max(1, Math.ceil((total || 0) / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pagination">
      <span className="section-note">
        {from}–{to} из {total}
      </span>
      <div className="pagination-controls">
        <button
          type="button"
          className="button ghost small"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          Назад
        </button>
        <span className="pagination-page">{page} / {pages}</span>
        <button
          type="button"
          className="button ghost small"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          Вперёд
        </button>
      </div>
    </div>
  );
}

export function pageSlice(items, page, pageSize) {
  return items.slice((page - 1) * pageSize, page * pageSize);
}

export function Stat({ label, value, hint, tone = '' }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function Tabs({ items, value, onChange }) {
  return (
    <div className="tabs">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          className={value === item.value ? 'tab active' : 'tab'}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Definition({ items }) {
  return (
    <dl className="definition">
      {items.filter(Boolean).map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
