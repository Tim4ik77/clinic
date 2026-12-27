import DateInput from '../components/DateInput.jsx';
import { useRef, useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useAuth } from '../auth.jsx';
import { ErrorText, Field } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import clinicArt from '../assets/clinic.webp';
import clinicAvif from '../assets/clinic.avif';
import bannerAvif from '../assets/clinic-banner.avif';
import bannerWebp from '../assets/clinic-banner.webp';
import { api, staffPortal } from '../api.js';
import { today } from '../lib.js';

function PasswordField({ id, label, placeholder, autoComplete, value, onChange, minLength }) {
  const [visible, setVisible] = useState(false);
  const target = id === 'repeat' ? 'подтверждение пароля' : 'пароль';
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="entry-input">
        <Icon name="lock" size={20} />
        <input id={id} name={id} type={visible ? 'text' : 'password'}
          placeholder={placeholder} autoComplete={autoComplete} value={value}
          onChange={event => onChange(event.target.value)} minLength={minLength} required />
        <button type="button" className="icon-button" aria-label={`${visible ? 'Скрыть' : 'Показать'} ${target}`}
          aria-pressed={visible} onClick={() => setVisible(v => !v)}>
          <Icon name={visible ? 'eye-off' : 'eye'} size={20} />
        </button>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const { login, register } = useAuth();
  const confirm = useConfirm();
  const policyInput = useRef(null);
  const [duplicate, setDuplicate] = useState(false);
  const [tab, setTab] = useState('login');
  const [registrationToken, setRegistrationToken] = useState('');
  const profileStep = Boolean(registrationToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    identifier: '',
    repeat: '',
    password: '',
    fullName: '',
    birthDate: '',
    omsNumber: '',
  });

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || duplicate) return;
    setError('');
    setBusy(true);
    try {
      if (profileStep) {
        await register({
          registrationToken,
          fullName: form.fullName.trim(),
          birthDate: form.birthDate,
          omsNumber: form.omsNumber,
        });
        return;
      }
      const email = form.identifier.trim();
      if (tab === 'register' && form.password !== form.repeat) throw new Error('Пароли не совпадают');
      const data = tab === 'login'
        ? await login(email, form.password)
        : await api('/auth/register/start', {
            method: 'POST', anonymous: true, body: { email, password: form.password },
          });
      if (data.registrationToken) {
        setRegistrationToken(data.registrationToken);
        setTab('register');
        setForm(current => ({ ...current, password: '', repeat: '' }));
      }
    } catch (err) {
      if (profileStep && err.code === 'OMS_REGISTERED') {
        setDuplicate(true);
        return;
      }
      if (profileStep && err.status === 401) changeMode();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const registering = tab === 'register';

  async function cancelRegistration() {
    if (!await confirm({
      title: 'Отменить регистрацию?',
      message: 'Введённые данные будут удалены. Эту почту можно будет использовать снова.',
      confirmLabel: 'Отменить регистрацию',
      cancelLabel: 'Вернуться',
    })) return;
    setBusy(true);
    try {
      await api('/auth/register/cancel', { method: 'POST', anonymous: true, body: { registrationToken } });
      changeMode();
      setTab('register');
    } catch (err) {
      if (err.status === 401) changeMode();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function changeMode() {
    setDuplicate(false);
    setRegistrationToken('');
    setTab(registering ? 'login' : 'register');
    setError('');
    setForm(current => ({ ...current, password: '', repeat: '', fullName: '', birthDate: '', omsNumber: '' }));
  }

  return (
    <main className={staffPortal ? "entry staff-entry" : "entry"}>
      <section className="entry-panel">
        <div className="wordmark"><img src="/favicon.svg" alt="" width="40" height="40" />Поликлиника</div>
        <div className="entry-content">
          <h1>{staffPortal ? 'Вход сотрудника' : registering ? 'Регистрация пациента' : 'Кабинет пациента'}</h1>
          <p>{staffPortal ? 'Используйте логин и пароль, которые выдал администратор.'
            : registering ? profileStep ? 'Шаг 2 из 2. Заполните данные пациента.' : 'Шаг 1 из 2. Укажите почту и придумайте пароль.'
            : 'Войдите, чтобы записаться на приём или посмотреть назначения врача.'}</p>
          <form onSubmit={submit} className="entry-form">
            {registering && <progress className="registration-progress" value={profileStep ? 2 : 1} max="2" aria-label="Шаг регистрации" />}
            {!profileStep && <>
            <label htmlFor={staffPortal ? 'login' : 'email'}>{staffPortal ? 'Логин' : 'Электронная почта'}
              <span className="entry-input">
                <Icon name={staffPortal ? 'user' : 'mail'} size={20} />
                <input id={staffPortal ? 'login' : 'email'} name={staffPortal ? 'login' : 'email'}
                  type={staffPortal ? 'text' : 'email'} placeholder={staffPortal ? 'Введите логин' : 'mail@example.com'}
                  autoComplete={registering ? 'email' : 'username'} autoCapitalize="none" spellCheck={false}
                  value={form.identifier} onChange={e => update('identifier', e.target.value)} maxLength={staffPortal ? 64 : 254} required />
              </span>
            </label>
            <PasswordField key={tab} id="password" label="Пароль"
              placeholder={registering ? 'Не менее 8 символов' : 'Введите пароль'}
              autoComplete={registering ? 'new-password' : 'current-password'}
              value={form.password} onChange={value => update('password', value)}
              minLength={registering ? 8 : undefined} />
            {registering && (
              <PasswordField id="repeat" label="Повторите пароль" placeholder="Введите пароль ещё раз"
                autoComplete="new-password" value={form.repeat} onChange={value => update('repeat', value)} />
            )}
            </>}
            {profileStep && !duplicate && <>
              <Field label="Фамилия, имя и отчество">
                <input value={form.fullName} onChange={e => update('fullName', e.target.value)} autoComplete="name" required />
              </Field>
              <Field label="Дата рождения">
                <DateInput type="date" value={form.birthDate} max={today()} onChange={e => update('birthDate', e.target.value)} required />
              </Field>
              <Field label="Номер полиса ОМС">
                <input ref={policyInput} value={form.omsNumber} placeholder="16 цифр" inputMode="numeric" pattern="[0-9]{16}"
                  onChange={e => update('omsNumber', e.target.value.replace(/\D/g, '').slice(0, 16))} required />
              </Field>
            </>}
            {duplicate && <div className="entry-policy" role="alert">
              <strong>Полис ОМС уже зарегистрирован</strong>
              <p>Если у вас уже есть кабинет, войдите в него. Если вы не помните данные для входа, обратитесь в регистратуру.</p>
              <button type="button" className="button primary block" disabled={busy}
                onClick={() => { changeMode(); update('identifier', ''); }}>Войти</button>
              <button type="button" className="button ghost block" disabled={busy} onClick={() => {
                setDuplicate(false);
                setError('');
                requestAnimationFrame(() => { policyInput.current?.focus(); policyInput.current?.select(); });
              }}>Исправить номер полиса</button>
            </div>}
            <ErrorText>{error}</ErrorText>
            {!duplicate && <button type="submit" className="button primary block" disabled={busy}>
              {busy ? 'Подождите…' : registering ? profileStep ? 'Завершить регистрацию' : 'Далее' : 'Войти'}
              {!busy && <Icon name="arrow-right" size={20} />}
            </button>}
            {profileStep && <div className="entry-resume">
              {!duplicate && <button type="button" className="link-button" disabled={busy} onClick={changeMode}>Завершить позже</button>}
              <button type="button" className="link-button danger" disabled={busy} onClick={cancelRegistration}>Отменить регистрацию</button>
            </div>}
          </form>
          {!staffPortal && !profileStep && <div className="entry-switch">
            {registering ? 'Уже есть аккаунт?' : 'Впервые здесь?'}{' '}
            <button type="button" className="link-button" disabled={busy} onClick={changeMode}>
              {registering ? 'Войти' : 'Зарегистрироваться'}
            </button>
          </div>}
        </div>
        <a className="entry-foot" href={staffPortal ? '/' : '/staff/'}>
          <Icon name={staffPortal ? 'user' : 'stethoscope'} size={18} />
          {staffPortal ? 'Кабинет пациента' : 'Вход для сотрудников'}
          <Icon name="arrow-right" size={16} />
        </a>
      </section>
      <picture className="entry-art" aria-hidden="true">
        <source media="(max-width: 820px)" type="image/avif" srcSet={bannerAvif} />
        <source media="(max-width: 820px)" type="image/webp" srcSet={bannerWebp} />
        <source type="image/avif" srcSet={clinicAvif} />
        <img src={clinicArt} alt="" width="1122" height="1402" fetchPriority="high" />
      </picture>
    </main>
  );
}
