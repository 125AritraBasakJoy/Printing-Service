import React from 'react';
import { Printer, Moon, Sun, LogOut, Store, UploadCloud } from 'lucide-react';
import { User } from '../types/print';

export type AppRoute = 'login' | 'portal' | 'store';

interface NavbarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user: User | null;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  route,
  onNavigate,
  theme,
  onToggleTheme,
  user,
  onLogout,
}) => {
  return (
    <header className="no-print sticky top-0 z-40 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('portal')}
          className="flex items-center gap-2 text-left group focus:outline-none shrink-0"
        >
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shadow-indigo-500/25 group-hover:scale-105 transition-transform">
            <Printer className="w-4 h-4" />
          </div>
          <div>
            <span className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100 block leading-tight">
              PrintDrop
            </span>
            <span className="hidden sm:block text-[11px] text-zinc-500 dark:text-zinc-400 leading-none">
              Private Key-Based Printing
            </span>
          </div>
        </button>

        <nav className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200/70 dark:border-zinc-800 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('portal')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-all ${
              route === 'portal' || route === 'login'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5 shrink-0" />
            <span>{user ? 'My Portal' : 'Sign In'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-all ${
              route === 'store'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span>Store</span>
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user && (
            <div className="flex items-center gap-2 pl-2 border-l border-zinc-200 dark:border-zinc-800">
              <div className="hidden sm:block text-right">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
                  {user.name}
                </div>
                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight">
                  {user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
