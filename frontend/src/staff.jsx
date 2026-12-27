import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/manrope';
import '@fontsource-variable/lora';
import './styles.css';
import './entry.css';

import DoctorAppointments from './pages/doctor/DoctorAppointments.jsx';
import DoctorPatients from './pages/doctor/DoctorPatients.jsx';
import DoctorQuestionnaires from './pages/doctor/DoctorQuestionnaires.jsx';
import RegistrarAppointments from './pages/registrar/RegistrarAppointments.jsx';
import RegistrarPatients from './pages/registrar/RegistrarPatients.jsx';
import RegistrarWaitlist from './pages/registrar/RegistrarWaitlist.jsx';
import AdminAnalytics from './pages/admin/AdminAnalytics.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import AdminSchedules from './pages/admin/AdminSchedules.jsx';
import AdminSettings from './pages/admin/AdminSettings.jsx';
import AdminAudit from './pages/admin/AdminAudit.jsx';


const routes = {
  doctor: [
    { key: 'dashboard', label: 'Рабочий день', icon: 'stethoscope', component: DoctorAppointments },
    { key: 'patients', label: 'Пациенты', icon: 'users', component: DoctorPatients },
    { key: 'questionnaires', label: 'Опросники', icon: 'clipboard', component: DoctorQuestionnaires },
  ],
  registrar: [
    { key: 'dashboard', label: 'Записи', icon: 'calendar', component: RegistrarAppointments },
    { key: 'patients', label: 'Пациенты', icon: 'users', component: RegistrarPatients },
    { key: 'waitlist', label: 'Лист ожидания', icon: 'clock', component: RegistrarWaitlist },
  ],
  admin: [
    { key: 'dashboard', label: 'Обзор', icon: 'chart', component: AdminAnalytics },
    { key: 'users', label: 'Пользователи', icon: 'users', component: AdminUsers },
    { key: 'schedules', label: 'Расписания', icon: 'calendar', component: AdminSchedules },
    { key: 'settings', label: 'Настройки', icon: 'settings', component: AdminSettings },
    { key: 'audit', label: 'Журнал действий', icon: 'history', component: AdminAudit },
  ],
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App routes={routes} />
  </StrictMode>,
);
