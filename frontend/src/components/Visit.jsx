import { useState, useRef, useEffect } from 'react';
import Icon from './Icon.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { api } from '../api.js';
import { bookingLabel, fmtDate, fmtDateTime } from '../lib.js';
import { Badge, Card, EmptyState, ErrorText, Field } from './ui.jsx';
import EpisodeDetails from './EpisodeDetails.jsx';
import QuestionnaireModal from './QuestionnaireModal.jsx';

const fields = { complaints: 'Жалобы', examination: 'Результаты осмотра', diagnosis: 'Диагноз', recommendations: 'Рекомендации' };

function Timer({ session }) {
  const [offset] = useState(() => Date.now() - Date.parse(session.serverNow));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - offset - Date.parse(session.startedAt)) / 1000));
  return <strong className="visit-clock">{[Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60]
    .map(n => String(n).padStart(2,'0')).join(':')}</strong>;
}

export default function Visit({ session, user, onExit }) {
  const a = session.appointment;
  const path = '/appointments/' + a.appointmentId;
  const linked = a.bookingType !== 'self';
  const [form,setForm] = useState(() => {
    const draft = JSON.parse(session.draft);
    return { ...draft, episodeId: linked ? a.episodeId : (draft.episodeId ?? a.episodeId ?? '') };
  });
  const [action,setAction] = useState(null);
  const [loading,setLoading] = useState(true);
  const [episodes,setEpisodes] = useState([]);
  const currentId = Number(form.episodeId);
  const current = episodes.find(row => row.id === currentId);
  const orderedEpisodes = current ? [current, ...episodes.filter(row => row !== current)] : episodes;
  const [title,setTitle] = useState('');
  const [detail,setDetail] = useState(null);
  const [answers,setAnswers] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [saved,setSaved] = useState(true);
  const confirm = useConfirm();
  const discarding = useRef(false);
  const revision = useRef(session.revision);
  const pending = useRef(Promise.resolve());
  const timer = useRef();
  const latest = useRef(form);
  const stored = useRef(form);
  const birth = new Date(a.birthDate);
  const now = new Date();
  const age = now.getFullYear() - birth.getFullYear() -
    Number(now < new Date(now.getFullYear(), birth.getMonth(), birth.getDate()));

  async function load() {
    try {
      setEpisodes(await api('/episodes/patient/' + a.patientId));
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  function save() {
    clearTimeout(timer.current);
    if (discarding.current) return Promise.resolve();
    const snapshot = latest.current;
    pending.current = pending.current.catch(() => {}).then(async () => {
      if (stored.current === snapshot) return;
      const response = await api(path + '/draft?revision=' + revision.current, { method: 'POST', body: snapshot });
      revision.current = response.revision;
      stored.current = snapshot;
      if (latest.current === snapshot) setSaved(true);
    });
    return pending.current;
  }
  function change(key, value) {
    latest.current = { ...latest.current, [key]: value };
    setForm(latest.current);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save().catch(err => setError(err.message)), 450);
  }
  useEffect(() => {
    if (!linked) return;
    let active = true;
    api('/episodes/' + a.episodeId + '/actions')
      .then(rows => {
        if (active) setAction(rows.find(row => row.id === a.careActionId) || null);
      })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [linked, a.episodeId, a.careActionId]);

  useEffect(() => {
    load();
    return () => { save().catch(() => {}); };
  }, []);
  useEffect(() => {
    if (saved) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saved]);

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const row = await api('/episodes', { method:'POST', body:{ patientId:a.patientId, title:title.trim() } });
      change('episodeId',row.id);
      setTitle('');
      await load();
      setDetail(row.id);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function discard() {
    const accepted = await confirm({
      icon: 'discard-draft',
      title: 'Выйти без сохранения?',
      message: 'Черновик заключения будет удалён. Запись пациента останется в расписании.',
      detail: 'Созданные эпизоды и назначения сохранятся.',
      confirmLabel: 'Выйти без сохранения',
      cancelLabel: 'Вернуться к приёму',
    });
    if (!accepted) return;
    discarding.current = true;
    clearTimeout(timer.current);
    setBusy(true);
    setError('');
    try {
      // Wait for any draft already sent, without starting another autosave on exit.
      await pending.current.catch(() => {});
      await api(path + '/discard?revision=' + revision.current, { method: 'POST' });
      onExit('discarded');
    } catch (err) {
      discarding.current = false;
      setBusy(false);
      setError(err.message);
    }
  }

  async function leave(complete) {
    setBusy(true);
    setError('');
    try {
      await save();
      if (complete) await api(path + '/complete?revision=' + revision.current, {
        method:'POST', body:{
          ...form,
          episodeId: Number(form.episodeId) || null,
        },
      });
      onExit(complete ? 'completed' : 'paused');
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return <div className="page-grid">
    <div className="visit-bar">
      <button className="button ghost" disabled={busy} onClick={() => leave(false)}><Icon name="arrow-left" size={16} /> Рабочий день</button>
      <span>Приём с {fmtDateTime(session.startedAt)}</span>
      <Timer session={session} />
      <button type="button" className="button ghost discard-visit" disabled={busy} onClick={discard}>
        Отменить приём
      </button>
    </div>
    <ErrorText>{error}</ErrorText>
    <div className="visit-grid">
      <div className="page-grid">
        <Card title={a.patientName} subtitle={a.specialtyName}>
          <div className="visit-reason">
            <strong>{bookingLabel(a.bookingType)}</strong>
            {action && <>
              <span>{action.title}</span>
              <small>Автор назначения — {action.createdByDoctorName}</small>
            </>}
            {current && <button type="button" className="link-button" onClick={() => setDetail(current.id)}>
              Эпизод «{current.title}»
            </button>}
          </div>
          <div className="visit-id">
            <span>Дата рождения <b>{fmtDate(a.birthDate)}</b></span>
            <span>Возраст <b>{age}</b></span>
            <span>Полис ОМС <b>{a.omsNumber}</b></span>
            <button type="button" className="button secondary" onClick={() => setAnswers(true)}>Открыть опросник</button>
          </div>
        </Card>
        <Card title="Медицинская карта" subtitle="Приёмы, заключения и назначения по эпизодам">
          {!linked && <form className="search-row" onSubmit={create}>
            <input placeholder="Название нового эпизода" aria-label="Название эпизода" value={title} required
              onChange={event => setTitle(event.target.value)} />
            <button className="button secondary" disabled={busy || !title.trim()}>Создать</button>
          </form>}
          {loading && <span role="status">Загружаем эпизоды…</span>}
          {!loading && !episodes.length && !error && <EmptyState title="Эпизодов пока нет" />}
          <div className="episode-list">
            {orderedEpisodes.map(row => <button key={row.id} type="button" className="episode-card"
              aria-current={row === current ? 'true' : undefined} onClick={() => setDetail(row.id)}>
              <div>
                {row === current && <span className="episode-marker">Текущий эпизод</span>}
                <strong>{row.title}</strong>
                <span>Открыт {fmtDate(row.openedAt)}, приёмов {row.appointmentCount}</span>
              </div>
              <Badge value={row.status} />
            </button>)}
          </div>
        </Card>
      </div>
      <Card title="Заключение" subtitle={saved ? 'Черновик сохранён' : 'Сохраняем изменения…'}>
        <form className="form-grid" onSubmit={event => { event.preventDefault(); leave(true); }}>
          {linked ? (
            <div className="linked-episode">
              <small>Эпизод заболевания</small>
              <strong>{current?.title || (loading ? 'Загрузка…' : 'Название эпизода недоступно')}</strong>
              <span>Заключение сохранится в этом эпизоде.</span>
            </div>
          ) : <Field label="Эпизод заболевания">
            <select disabled={busy} value={form.episodeId} onChange={e => change('episodeId',e.target.value)}>
              <option value="">Без эпизода</option>
              {episodes.filter(row => row.status === 'active' || row.id===a.episodeId).map(row =>
                <option key={row.id} value={row.id}>{row.title}</option>)}
            </select>
          </Field>}
          {form.episodeId && <button type="button" className="link-button" onClick={() => setDetail(form.episodeId)}>Открыть эпизод и назначения</button>}
          {Object.entries(fields).map(([key,label]) => <Field label={label} key={key} required>
            <textarea required disabled={busy} rows={3} value={form[key] || ''} onChange={e => change(key,e.target.value)} />
          </Field>)}
          <button type="submit" className="button primary" disabled={busy}>Завершить приём</button>
        </form>
      </Card>
    </div>
    {answers && <QuestionnaireModal appointmentId={a.appointmentId} readOnly onClose={() => setAnswers(false)} />}
    {detail && <EpisodeDetails episodeId={detail} currentActionId={a.careActionId} user={user} onClose={() => { setDetail(null); load(); }} />}
  </div>;
}
