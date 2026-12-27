import NotificationBell from './NotificationBell.jsx';
import { useEffect, useRef, useState } from 'react';
import { flashKey } from '../api.js';
import { roleLabel } from '../lib.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import { ErrorText, Field, Modal } from './ui.jsx';

const mobileLabels = {
  directions: 'Направл.', booking: 'Запись', appointments: 'Приёмы', waitlist: 'Очередь', episodes: 'Карта',
  users: 'Люди', schedules: 'График', audit: 'Журнал', questionnaires: 'Анкеты',
};

export default function Layout({ user, nav, current, navigate, logout, children }) {
  const { changePassword } = useAuth();
  const mobileNav = nav.slice(0, 3);
  const sidebarRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('mis:sidebar-collapsed') === '1');
  const toggleLabel = collapsed ? 'Развернуть меню' : 'Свернуть меню';
  const [now, setNow] = useState(() => new Date());
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);
  const accountButton = useRef(null);
  const closeAccount = () => {
    setUserMenuOpen(false);
    accountButton.current?.focus({ preventScroll: true });
  };
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', repeatPassword: '' });
  const [flash, setFlash] = useState(() => {
    const message = sessionStorage.getItem(flashKey);
    if (message) sessionStorage.removeItem(flashKey);
    return message || '';
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const handler = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) setUserMenuOpen(false);
    };
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeAccount();
    };
    document.addEventListener('focusin', handler);
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('focusin', handler);
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', escape);
    };
  }, [userMenuOpen]);

  async function submitPassword(event) {
    event.preventDefault();
    setPasswordError('');
    if (passwordForm.newPassword !== passwordForm.repeatPassword) {
      setPasswordError('Новый пароль и подтверждение не совпадают');
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordOpen(false);
      setPasswordForm({ currentPassword: '', newPassword: '', repeatPassword: '' });
      setFlash('Пароль изменён. Остальные сессии завершены.');
    } catch (err) {
      setPasswordError(err.message);
    } finally {
      setPasswordBusy(false);
    }
  }

  useEffect(() => {
    if (!menuOpen) return;
    const trigger = document.activeElement;
    const mobile = window.matchMedia('(max-width: 920px)');
    const onResize = () => setMenuOpen(false);
    mobile.addEventListener('change', onResize);
    sidebarRef.current?.querySelector('.nav-item.active')?.focus();
    const close = event => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', close);
    return () => {
      mobile.removeEventListener('change', onResize);
      window.removeEventListener('keydown', close);
      trigger?.focus({ preventScroll: true });
    };
  }, [menuOpen]);

  function toggleSidebar() {
    if (window.matchMedia('(max-width: 920px)').matches) {
      setMenuOpen((value) => !value);
      return;
    }
    setCollapsed((value) => {
      const next = !value;
      localStorage.setItem('mis:sidebar-collapsed', next ? '1' : '0');
      return next;
    });
  }

  return (
    <div className="app-shell">
      {menuOpen && <button type="button" tabIndex={-1} className="sidebar-scrim" aria-label="Закрыть меню" onClick={() => setMenuOpen(false)} />}
      <aside id="sidebar" ref={sidebarRef} className={`sidebar ${menuOpen ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-head">
          <button type="button" className="brand" aria-label="Поликлиника, главная" onClick={() => { navigate(nav[0].key); setMenuOpen(false); }}>
            <img src="/favicon.svg" width="36" height="36" alt="" />
            <span className="brand-copy"><strong>Поликлиника</strong></span>
          </button>
          <button type="button" className="sidebar-toggle" onClick={toggleSidebar}
            aria-label={toggleLabel} title={toggleLabel} aria-expanded={!collapsed} aria-controls="sidebar">
            <Icon name="chevron-right" className={collapsed ? '' : 'flip'} size={18} />
          </button>
          {menuOpen && <button type="button" className="drawer-close" aria-label="Закрыть разделы" onClick={() => setMenuOpen(false)}><Icon name="close" size={18}/></button>}
        </div>
        <div className="nav-caption">{roleLabel(user.role)}</div>
        <nav className="nav" aria-label="Основная навигация">
          {nav.map((item) => (
            <button
              key={item.key}
              type="button"
              className={current === item.key ? 'nav-item active' : 'nav-item'}
              aria-current={current === item.key ? 'page' : undefined}
              title={item.label} aria-label={item.label}
              onClick={() => {
                navigate(item.key);
                setMenuOpen(false);
              }}
            >
              <Icon name={item.icon || 'home'} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-user" ref={userMenuRef}>
          <button
            type="button"
            className="sidebar-user-button"
            ref={accountButton}
            aria-controls={userMenuOpen ? 'account-panel' : undefined}
            onClick={() => setUserMenuOpen((value) => !value)}
            aria-expanded={userMenuOpen}
            aria-label="Меню пользователя"
            title={user.fullName}
          >
            <Icon name="settings" size={20} className="account-settings" />
            <span className="sidebar-user-text">
              <strong>{user.fullName}</strong>
              <span>{roleLabel(user.role)}</span>
            </span>
            <Icon name={userMenuOpen ? "chevron-down" : "chevron-up"} size={18} className="sidebar-user-caret" />
          </button>
          {userMenuOpen && (
            <section id="account-panel" className="user-menu" aria-label="Учётная запись">
              <div className="account-identifier">
                <span>{user.role === 'patient' ? 'Электронная почта' : 'Логин'}</span>
                <strong>{user.role === 'patient' ? user.email : user.login}</strong>
              </div>
              <button type="button" title="Сменить пароль" aria-label="Сменить пароль" onClick={() => {
                closeAccount();
                setMenuOpen(false);
                setPasswordError('');
                setPasswordForm({ currentPassword: '', newPassword: '', repeatPassword: '' });
                setPasswordOpen(true);
              }}>
                <Icon name="lock" size={18} />
                <span>Сменить пароль</span>
              </button>
              <button type="button" className="danger" title="Выйти из аккаунта" aria-label="Выйти из аккаунта" onClick={logout}>
                <Icon name="logout" size={18} />
                <span>Выйти из аккаунта</span>
              </button>
            </section>
          )}
        </div>
      </aside>

      <div className="main" inert={menuOpen}>
        <header className="topbar">
          <b className="mobile-wordmark">Поликлиника</b>
          <span className="topbar-date">
            {`${new Intl.DateTimeFormat('ru-RU', {
              weekday: 'short', day: '2-digit', month: 'long',
            }).format(now)}, ${new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(now)}`}
          </span>
          {['doctor', 'patient'].includes(user.role) && <NotificationBell navigate={navigate} role={user.role} />}
        </header>
        <main className="page">
          {flash && (
            <div className="alert alert-warn flash-alert">
              <Icon name="alert" size={17} />
              <span>{flash}</span>
              <button type="button" className="icon-button" onClick={() => setFlash('')} aria-label="Скрыть">
                <Icon name="close" size={15} />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      <nav inert={menuOpen} className="mobile-nav" aria-label="Разделы кабинета">
        {mobileNav.map(item => (
          <button type="button" key={item.key}
            aria-current={current === item.key ? 'page' : undefined}
            onClick={() => navigate(item.key)}>
            <Icon name={item.icon} size={21} />
            {user.role === 'doctor' && item.key === 'dashboard' ? 'Приёмы' : mobileLabels[item.key] || item.label}
          </button>
        ))}
        <button type="button" onClick={toggleSidebar} aria-controls="sidebar" aria-expanded={menuOpen}
          aria-current={mobileNav.some(item => item.key === current) ? undefined : 'page'}>
          <Icon name="menu" size={21} />
          Меню
        </button>
      </nav>
      {passwordOpen && (
        <Modal
          title="Смена пароля"
          onClose={() => setPasswordOpen(false)}
          footer={(
            <div className="form-actions">
              <button type="submit" form="password-form" className="button primary" disabled={passwordBusy}>
                {passwordBusy ? 'Сохраняем…' : 'Сменить пароль'}
              </button>
              <button type="button" className="button ghost" onClick={() => setPasswordOpen(false)}>
                Отмена
              </button>
            </div>
          )}
        >
          <form id="password-form" className="form-grid" onSubmit={submitPassword}>
            <p className="section-note">
              После смены пароля все остальные сессии этой учётной записи завершатся.
            </p>
            <Field label="Текущий пароль" required>
              <input
                type="password"
                value={passwordForm.currentPassword}
                onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="Новый пароль" hint="не менее 8 символов" required>
              <input
                type="password"
                value={passwordForm.newPassword}
                onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <Field label="Повторите новый пароль" required>
              <input
                type="password"
                value={passwordForm.repeatPassword}
                onChange={(event) => setPasswordForm((current) => ({ ...current, repeatPassword: event.target.value }))}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <ErrorText>{passwordError}</ErrorText>
          </form>
        </Modal>
      )}
    </div>
  );
}
