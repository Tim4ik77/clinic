import DateInput from '../../components/DateInput.jsx';
import { useEffect, useState } from 'react';
import { api, query } from '../../api.js';
import { addDays, fmtDate, humanWait, plural } from '../../lib.js';
import { Card, EmptyState, ErrorText, Field, PageHeader, Pagination, Spinner, Stat, Table, Tabs, pageSlice } from '../../components/ui.jsx';

const WEEKDAY = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });

const QUOTA_TYPES = {
  self: { label: 'Самостоятельно', tone: 'primary' },
  referral: { label: 'Направление', tone: 'blue' },
  followup: { label: 'Повторный', tone: 'amber' },
};
const QUOTA_ORDER = Object.keys(QUOTA_TYPES);

function weekday(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '' : WEEKDAY.format(date);
}

function quotaTone(percent) {
  if (percent >= 100) return 'full';
  if (percent >= 80) return 'high';
  return '';
}

import { useLive } from '../../live.js';

const reports = [
  ['totals','Приёмы'],
  ['duration','Продолжительность приёма'],
  ['specialties','Записи по специальностям'],
  ['doctors','Загрузка врачей'],
  ['waitlist','Лист ожидания'],
  ['quotas','Квоты по расписаниям'],
];

export default function AdminAnalytics() {
  const [doctors,setDoctors] = useState([]);
  const [specialties,setSpecialties] = useState([]);
  const [error,setError] = useState('');
  const [revision,refresh] = useState(0);
  useLive(() => refresh(n => n + 1));
  useEffect(() => {
    api('/catalog/doctors').then(setDoctors).catch(err => setError(err.message));
    api('/catalog/specialties').then(setSpecialties).catch(err => setError(err.message));
  }, [revision]);
  return <div className="page-grid">
    <PageHeader title="Аналитика поликлиники" />
    <ErrorText>{error}</ErrorText>
    {reports.map(([block,title]) => (
      <section key={block} id={'report-' + block} className="report-section" aria-label={title}>
        <Report {...{block,title,doctors,specialties,revision}} />
      </section>
    ))}
  </div>;
}

function duration(seconds) {
  const total = Math.round(seconds);
  return Math.floor(total/60) + ' мин ' + (total%60) + ' с';
}

function DurationTable({ rows }) {
  if (!rows.length) return <EmptyState title="Нет завершённых приёмов с замером времени" />;
  const count = rows.reduce((n,r) => n+r.visits,0);
  const sum = rows.reduce((n,r) => n+Number(r.seconds),0);
  return <>
    <p>Среднее по выборке <strong>{duration(sum/count)}</strong></p>
    <Table head={['Врач','Приёмов','Среднее время']}>
      {rows.map(r => <tr key={r.doctorId}><td>{r.doctorName}</td><td>{r.visits}</td><td>{duration(r.meanSeconds)}</td></tr>)}
    </Table>
  </>;
}

function QueueTable({ data }) {
  if (!data.queues.length) return <EmptyState title="В этом периоде заявок нет" />;
  const rate = row => row.attempts ? Math.round(100*row.confirmed/row.attempts)+'%' : '—';
  return <div className="queue-report">
    {data.queues.map(row => <details key={row.specialtyId}>
      <summary>{row.name} <span>Заявок {row.total} / Ожидают {row.waiting} / Предложений {row.attempts} / Принято {rate(row)}</span></summary>
      <div className="queue-status">
        {[['Ожидают',row.waiting],['Предложено',row.offered],['Подтвердили',row.accepted],['Отменили',row.cancelled],
          ['Истекли',row.expired],['До первого предложения',row.firstOfferMinutes == null ? '—' : humanWait(row.firstOfferMinutes)]]
          .map(([label,value]) => <div key={label}>{label}<strong>{value}</strong></div>)}
      </div>
      {row.attempts > 0 && <Table head={['Врач','Заявок','Предложений','Активны','Принято','Отказ','Истекли','Доля принятых']}>
        {data.offers.filter(o => o.specialtyId===row.specialtyId).map(o => <tr key={o.doctorId}>
          <td>{o.doctorName}</td><td>{o.requests}</td><td>{o.attempts}</td><td>{o.active}</td>
          <td>{o.confirmed}</td><td>{o.declined}</td><td>{o.expired}</td><td>{rate(o)}</td></tr>)}
      </Table>}
    </details>)}
  </div>;
}

function Report({ block,title,doctors,specialties,revision }) {
  const [from,setFrom] = useState(addDays(-30));
  const [to,setTo] = useState(addDays(30));
  const [doctorId,setDoctorId] = useState('');
  const [specialtyId,setSpecialtyId] = useState('');
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [quotaType,setQuotaType] = useState('');
  const [quotaPage,setQuotaPage] = useState(1);
  const quotaPageSize = 12;
  useEffect(() => {
    setQuotaPage(1);
    setData(null);
  }, [from,to,doctorId,specialtyId]);
  useEffect(() => {
    let current = true;
    if (!from || !to || from>to) { setError('Проверьте границы периода'); return; }
    setError('');
    api('/analytics/overview'+query({ block,from,to,doctorId,specialtyId }))
      .then(result => { if (current) setData(result); })
      .catch(err => { if (current) setError(err.message); });
    return () => { current=false; };
  },[from,to,doctorId,specialtyId,block,revision]);
  const maxLoad = data?.doctors?.reduce((max, doctor) => Math.max(max, Number(doctor.loadPercent) || 0), 1) || 1;
  const today = addDays(0);
  const quotaRows = (data?.quotas || []).filter((row) => !quotaType || row.bookingType === quotaType);
  const quotaTotals = quotaRows.reduce((acc, row) => {
    const limit = Number(row.slotLimit) || 0;
    const occupied = Number(row.occupied) || 0;
    acc.limit += limit;
    acc.occupied += occupied;
    acc.held += Number(row.held) || 0;
    acc.free += Math.max(0, limit - occupied);
    return acc;
  }, { limit: 0, occupied: 0, held: 0, free: 0 });

  const quotaGroups = [];
  const groupsBySchedule = new Map();
  for (const row of quotaRows) {
    let group = groupsBySchedule.get(row.scheduleId);
    if (!group) {
      group = {
        scheduleId: row.scheduleId,
        workDate: row.workDate,
        doctorName: row.doctorName,
        released: row.released,
        types: [],
        limit: 0,
        occupied: 0,
        held: 0,
        free: 0,
      };
      groupsBySchedule.set(row.scheduleId, group);
      quotaGroups.push(group);
    }
    const limit = Number(row.slotLimit) || 0;
    const occupied = Number(row.occupied) || 0;
    group.types.push(row);
    group.limit += limit;
    group.occupied += occupied;
    group.held += Number(row.held) || 0;
    group.free += Math.max(0, limit - occupied);
  }
  quotaGroups.sort((a, b) => a.workDate.localeCompare(b.workDate) || a.doctorName.localeCompare(b.doctorName, 'ru'));
  for (const group of quotaGroups) {
    group.types.sort((a, b) => QUOTA_ORDER.indexOf(a.bookingType) - QUOTA_ORDER.indexOf(b.bookingType));
  }


  const scope = [
    from && to ? fmtDate(from) + ' – ' + fmtDate(to) : 'Укажите период',
    doctors.find(d => String(d.doctorId) === doctorId)?.fullName,
    specialties.find(s => String(s.id) === specialtyId)?.name,
  ].filter(Boolean).join(', ');

  return <Card className="report" title={title}>
    <details className="report-options">
      <summary>Фильтры <span>{scope}</span></summary>
      <div className="quick-period">
      {[['Сегодня',0],['7 дней',6],['30 дней',29]].map(([label,days]) =>
        <button key={label} type="button" className="button small ghost" onClick={() => {setFrom(addDays(-days));setTo(addDays(0));}}>{label}</button>)}
      <button type="button" className="link-button" onClick={() => {
        setFrom(addDays(-30)); setTo(addDays(30)); setDoctorId(''); setSpecialtyId(''); setQuotaType('');
      }}>Сбросить</button>
    </div>
    <div className="analytics-filter">
        <div className="filter-bar">
          <Field label="С даты"><DateInput type="date" value={from} onChange={(event) => { setFrom(event.target.value); setQuotaPage(1); }} /></Field>
          <Field label="По дату"><DateInput type="date" value={to} onChange={(event) => { setTo(event.target.value); setQuotaPage(1); }} /></Field>
          <Field label="Врач"><select value={doctorId} onChange={e => setDoctorId(e.target.value)}>
            <option value="">Все врачи</option>
            {doctors.map(d => <option key={d.doctorId} value={d.doctorId}>{d.fullName}</option>)}
          </select></Field>
          <Field label="Специальность"><select value={specialtyId} onChange={e => setSpecialtyId(e.target.value)}>
            <option value="">Все специальности</option>
            {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></Field>
        </div>
    </div>
    </details>
    <ErrorText>{error}</ErrorText>
    {!data && !error && <Spinner />}
    {data && block==='duration' && <DurationTable rows={data.duration} />}
    {data && block==='waitlist' && <QueueTable data={data} />}
    {data?.totals && (
          <div className="stats-row analytics-totals">
            <Stat label="Всего записей" value={data.totals.total} hint={`${data.totals.patients || 0} ${plural(data.totals.patients || 0, 'уникальный пациент', 'уникальных пациента', 'уникальных пациентов')}`} />
            <Stat label="Завершено" value={data.totals.completed} hint={`Запланировано: ${data.totals.planned || 0}`} />
            <Stat label="Неявки" value={`${data.totals.noShowRate ?? 0}%`} hint={`${data.totals.noShow || 0} ${plural(data.totals.noShow || 0, 'случай', 'случая', 'случаев')}`} tone="red" />
            <Stat label="Отмены" value={`${data.totals.cancelRate ?? 0}%`} hint={`${data.totals.cancelled || 0} ${plural(data.totals.cancelled || 0, 'запись', 'записи', 'записей')}`} tone="amber" />
            <Stat label="Среднее ожидание" value={humanWait(data.totals.meanWaitMinutes)} />
            <Stat label="Активные резервы" value={data.activeHolds} />
          </div>

    )}
    {data?.doctors && <>
              {(!data.doctors || data.doctors.length === 0) && <EmptyState title="За этот период у выбранных врачей нет приёмов" />}
              <div className="load-list">
                {(data.doctors || []).map((doctor) => (
                  <div className="load-row" key={doctor.doctorId}>
                    <div className="load-label">
                      <strong>{doctor.doctorName || `Врач №${doctor.doctorId}`}</strong>
                      <span>{doctor.occupied} / {doctor.slots} {plural(doctor.slots, 'слот', 'слота', 'слотов')}, неявки {doctor.noShow}</span>
                    </div>
                    <div className="load-bar">
                      <span style={{ width: `${Math.min(100, (Number(doctor.loadPercent) || 0) / maxLoad * 100)}%` }} />
                    </div>
                    <b>{doctor.loadPercent ?? 0}%</b>
                  </div>
                ))}
              </div>
    </>}
    {data?.bySpecialty && <>
            {(!data.bySpecialty || data.bySpecialty.length === 0) && <EmptyState title="Данных за период нет" />}
            {data.bySpecialty?.length > 0 && (
              <Table head={['Специальность', 'Всего', 'Завершено', 'Неявки', 'Отменено']}>
                {data.bySpecialty.map((row) => (
                  <tr key={row.specialtyId}>
                    <td>{row.specialtyName}</td>
                    <td>{row.total}</td>
                    <td>{row.completed}</td>
                    <td>{row.noShow}</td>
                    <td>{row.cancelled}</td>
                  </tr>
                ))}
              </Table>
            )}
    </>}
    {data?.quotas && <>
              <Tabs
                value={quotaType}
                onChange={(value) => { setQuotaType(value); setQuotaPage(1); }}
                items={[
                  { value: '', label: 'Все' },
                  { value: 'self', label: 'Самостоятельно' },
                  { value: 'referral', label: 'Направление' },
                  { value: 'followup', label: 'Повторный' },
                ]}
              />
            {(!data.quotas || data.quotas.length === 0) && <EmptyState title="Квот за период нет" />}
            {data.quotas?.length > 0 && (
              <>
                <div className="quota-summary">
                  <div><small>Лимит</small><strong>{quotaTotals.limit}</strong></div>
                  <div><small>Занято</small><strong>{quotaTotals.occupied}</strong></div>
                  <div><small>Свободно</small><strong>{quotaTotals.free}</strong></div>
                  <div><small>В брони</small><strong>{quotaTotals.held}</strong></div>
                  <div>
                    <small>Заполнено</small>
                    <strong>{quotaTotals.limit ? `${Math.round(100 * quotaTotals.occupied / quotaTotals.limit)}%` : '—'}</strong>
                  </div>
                </div>

                {quotaRows.length === 0 ? (
                  <EmptyState title="Квот этого типа нет">Выберите другой тип записи или период.</EmptyState>
                ) : (
                  <>
                    <Table head={['Дата', 'Врач', 'Квоты по типам', 'Свободно', 'Бронь']} compact>
                      {pageSlice(quotaGroups, quotaPage, quotaPageSize).map((group) => {
                        const percent = group.limit ? Math.round(100 * group.occupied / group.limit) : 0;
                        return (
                          <tr key={group.scheduleId}>
                            <td>
                              <strong>{fmtDate(group.workDate)}</strong>
                              <small className="cell-sub">{weekday(group.workDate)}</small>
                            </td>
                            <td>
                              {group.doctorName}
                              {group.released && group.workDate >= today && (
                                <small className="cell-sub" title="После release_at квота не ограничивает запись: доступны все свободные слоты">
                                  общий пул
                                </small>
                              )}
                            </td>
                            <td>
                              <div className="quota-lines">
                                {group.types.map((row) => {
                                  const limit = Number(row.slotLimit) || 0;
                                  const occupied = Number(row.occupied) || 0;
                                  const rowPercent = limit ? Math.round(100 * occupied / limit) : 0;
                                  const type = QUOTA_TYPES[row.bookingType] || { label: row.bookingType, tone: 'gray' };
                                  return (
                                    <div
                                      className="quota-line"
                                      key={row.bookingType}
                                      title={`${type.label}: занято ${occupied} из ${limit}`}
                                    >
                                      <span className="quota-line-label">
                                        <i className={`quota-dot ${type.tone}`} />
                                        {type.label}
                                      </span>
                                      <div className="quota-bar">
                                        <span className={quotaTone(rowPercent)} style={{ width: `${Math.min(100, rowPercent)}%` }} />
                                      </div>
                                      <b>{occupied} / {limit}</b>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                            <td>
                              <strong>{group.free}</strong>
                              <small className="cell-sub">{percent}% занято</small>
                            </td>
                            <td>{group.held}</td>
                          </tr>
                        );
                      })}
                    </Table>
                    <Pagination total={quotaGroups.length} page={quotaPage} pageSize={quotaPageSize} onChange={setQuotaPage} />
                  </>
                )}
              </>
            )}
    </>}
  </Card>;
}
