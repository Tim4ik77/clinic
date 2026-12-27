import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/manrope';
import '@fontsource-variable/lora';
import './styles.css';
import './entry.css';

import PatientDashboard from './pages/patient/PatientDashboard.jsx';
import PatientBooking from './pages/patient/PatientBooking.jsx';
import PatientAppointments from './pages/patient/PatientAppointments.jsx';
import PatientWaitlist from './pages/patient/PatientWaitlist.jsx';
import PatientDirections from './pages/patient/PatientDirections.jsx';
import PatientEpisodes from './pages/patient/PatientEpisodes.jsx';

const routes = {
  patient: [
    { key: 'dashboard', label: 'Обзор', icon: 'home', component: PatientDashboard },
    { key: 'booking', label: 'Записаться на приём', icon: 'calendar-plus', component: PatientBooking },
    { key: 'appointments', label: 'Мои записи', icon: 'calendar', component: PatientAppointments },
    { key: 'directions', label: 'Мои направления', icon: 'file-text', component: PatientDirections },
    { key: 'waitlist', label: 'Лист ожидания', icon: 'clock', component: PatientWaitlist },
    { key: 'episodes', label: 'Медицинская карта', icon: 'medical-record', component: PatientEpisodes },
  ],
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App routes={routes} />
  </StrictMode>,
);
