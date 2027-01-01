import React, { useCallback, useEffect, useState } from 'react';
import { Navbar, AppRoute } from './components/Navbar';
import { LoginPage } from './pages/LoginPage';
import { CustomerPortalPage } from './pages/CustomerPortalPage';
import { StorePage } from './pages/StorePage';
import { AuthConfig, User } from './types/print';
import { api } from './services/api';

function parseLocation(): { route: AppRoute; storeKey: string } {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (path.startsWith('/store')) {
    const pathKey = window.location.pathname.split('/store/')[1]?.trim() || '';
    const queryKey = params.get('key')?.trim() || '';
    return { route: 'store', storeKey: pathKey || queryKey };
  }
  if (path.startsWith('/login')) {
    return { route: 'login', storeKey: '' };
  }
  return { route: 'portal', storeKey: '' };
}

export default function App() {
  const initial = parseLocation();
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [storeKey, setStoreKey] = useState<string>(initial.storeKey);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('printdrop_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [user, setUser] = useState<User | null>(null);
  const [userChecked, setUserChecked] = useState<boolean>(false);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'info' | 'success' | 'error' } | null>(
    null
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('printdrop_theme', theme);
  }, [theme]);

  const loadAuthConfig = useCallback(() => {
    setAuthLoading(true);
    setAuthError(null);
    api
      .getAuthConfig()
      .then((cfg) => {
        setAuthConfig(cfg);
      })
      .catch(() => {
        setAuthError('Cannot reach backend API on port 5000. Start the server with npm run dev.');
      })
      .finally(() => {
        setAuthLoading(false);
      });
  }, []);

  useEffect(() => {
    loadAuthConfig();
    api
      .getCurrentUser()
      .then(setUser)
      .catch(() => {})
      .finally(() => setUserChecked(true));

    const onPopState = () => {
      const next = parseLocation();
      setRoute(next.route);
      setStoreKey(next.storeKey);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [loadAuthConfig]);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    const targetPath =
      nextRoute === 'store' ? '/store' : nextRoute === 'login' ? '/login' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, []);

  useEffect(() => {
    if (!userChecked) return;
    if (route === 'portal' && !user) {
      navigate('login');
    } else if (route === 'login' && user) {
      navigate('portal');
    }
  }, [userChecked, route, user, navigate]);

  const showToast = useCallback((msg: string, type: 'info' | 'success' | 'error' = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const handleAuthenticated = useCallback(
    (loggedInUser: User) => {
      setUser(loggedInUser);
      navigate('portal');
    },
    [navigate]
  );

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    navigate('login');
    showToast('Signed out', 'info');
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {toast && (
        <div className="no-print fixed bottom-5 right-5 z-50">
          <div
            className={`px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold text-white ${
              toast.type === 'error'
                ? 'bg-rose-600'
                : toast.type === 'success'
                ? 'bg-emerald-600'
                : 'bg-zinc-900 dark:bg-zinc-800'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}

      <Navbar
        route={route}
        onNavigate={(next) => navigate(next === 'portal' && !user ? 'login' : next)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        user={user}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {route === 'store' ? (
          <StorePage initialKey={storeKey} onNotify={showToast} />
        ) : route === 'login' || !user ? (
          <LoginPage
            authConfig={authConfig}
            authLoading={authLoading}
            authError={authError}
            onRetryAuth={loadAuthConfig}
            onAuthenticated={handleAuthenticated}
            onGoToStore={() => navigate('store')}
            onNotify={showToast}
          />
        ) : (
          <CustomerPortalPage user={user} onNotify={showToast} />
        )}
      </main>

      <footer className="no-print border-t border-zinc-200/80 dark:border-zinc-800/80 py-5 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
        PrintDrop Monolith · Zero-Footprint Key-Based Printing
      </footer>
    </div>
  );
}
