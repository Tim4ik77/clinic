import { useConnection } from './live.js';
import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { ConfirmProvider } from './components/ConfirmDialog.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';


function readRoute(defaultKey = 'dashboard') {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return hash || defaultKey;
}

function Shell({ routes }) {
  const { session, user, logout } = useAuth();
  useConnection(user);
  const [pageData, setPageData] = useState(null);
  const [route, setRoute] = useState(() => readRoute('dashboard'));

  useEffect(() => {
    const onHash = () => {
      const next = readRoute('dashboard');
      setPageData(data => data?.route === next ? data : null);
      setRoute(next);
    };
    const onUnauthorized = () => logout();
    window.addEventListener('hashchange', onHash);
    window.addEventListener('mis:unauthorized', onUnauthorized);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('mis:unauthorized', onUnauthorized);
    };
  }, [logout]);

  useEffect(() => {
    if (!user) { setPageData(null); return; }
    const nav = routes[user.role] || [];
    const current = readRoute('');
    if (nav.length > 0 && !nav.some((item) => item.key === current)) {
      window.location.hash = '#/';
      setRoute('dashboard');
    }
  }, [user?.role]);

  if (!session || !user) return <LoginPage />;
  if (user.mustChangePassword) return <ChangePasswordPage />;

  const nav = routes[user.role] || [];
  if (nav.length === 0) {
    return <LoginPage />;
  }

  function navigate(key, draft = null) {
    setPageData(draft ? { route: key, draft } : null);
    window.location.hash = key === 'dashboard' ? '#/' : `#/${key}`;
    setRoute(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const entry = nav.find((item) => item.key === route) || nav[0];
  const Page = entry.component;

  return (
    <Layout user={user} nav={nav} current={entry.key} navigate={navigate} logout={logout}>
      <Page navigate={navigate} draft={pageData?.route === route ? pageData.draft : null} />
    </Layout>
  );
}

export default function App({ routes }) {
  return (
    <AuthProvider>
      <ConfirmProvider>
        <Shell routes={routes} />
      </ConfirmProvider>
    </AuthProvider>
  );
}
