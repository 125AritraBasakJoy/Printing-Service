import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ShieldCheck, KeyRound, Flame, Sparkles, ArrowRight } from 'lucide-react';
import { AuthConfig, User } from '../types/print';
import { api } from '../services/api';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface LoginPageProps {
  authConfig: AuthConfig | null;
  authLoading?: boolean;
  authError?: string | null;
  onRetryAuth?: () => void;
  onAuthenticated: (user: User) => void;
  onGoToStore: () => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  authConfig,
  authLoading = false,
  authError = null,
  onRetryAuth,
  onAuthenticated,
  onGoToStore,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.gsap-hero',
        { y: 20, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.65, ease: 'power3.out' }
      );
      gsap.fromTo(
        '.gsap-feature',
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, stagger: 0.1, delay: 0.15, ease: 'power2.out' }
      );
      gsap.fromTo(
        '.gsap-login-card',
        { y: 24, opacity: 0, scale: 0.98 },
        { y: 0, opacity: 1, scale: 1, duration: 0.65, delay: 0.1, ease: 'power3.out' }
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (!authConfig?.googleEnabled || !authConfig.googleClientId) {
      return;
    }

    const initGoogleButton = () => {
      if (!googleBtnRef.current || !window.google?.accounts?.id) {
        return false;
      }
      window.google.accounts.id.initialize({
        client_id: authConfig.googleClientId!,
        callback: async (response) => {
          try {
            const loggedIn = await api.loginWithGoogle(response.credential);
            onAuthenticated(loggedIn);
            onNotify(`Signed in as ${loggedIn.name}`, 'success');
          } catch (err: any) {
            onNotify(err.message || 'Google login failed', 'error');
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 280,
      });
      return true;
    };

    if (initGoogleButton()) return;

    const timer = setInterval(() => {
      if (initGoogleButton()) {
        clearInterval(timer);
      }
    }, 150);
    return () => clearInterval(timer);
  }, [authConfig, onAuthenticated, onNotify]);

  const handleDevLogin = async () => {
    try {
      const loggedIn = await api.devLogin();
      onAuthenticated(loggedIn);
      onNotify(`Signed in as ${loggedIn.name}`, 'success');
    } catch (err: any) {
      onNotify(err.message || 'Login failed', 'error');
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16 overflow-hidden"
    >
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[300px] rounded-full bg-indigo-500/10 dark:bg-indigo-500/15 blur-3xl" />

      <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="gsap-hero space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Zero-Footprint Private Printing</span>
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100 leading-tight">
              Print anywhere without leaving your files behind.
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Upload a single document or a multi-file bundle, get a unique 8-character key, and let the print shop open only what you share.
            </p>
          </div>

          <div className="space-y-3">
            <div className="gsap-feature flex items-start gap-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-900/70 p-3.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  Key-Gated Store Access
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Shopkeepers only see the exact document or bundle matching your key at /store.
                </div>
              </div>
            </div>

            <div className="gsap-feature flex items-start gap-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-900/70 p-3.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  Auto-Wipe & Expiry
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Optionally erase files immediately after printing and set automatic key expiration.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="gsap-login-card rounded-3xl border border-zinc-200/90 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md p-6 sm:p-8 shadow-xl shadow-zinc-900/5 dark:shadow-black/30 space-y-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-md shadow-indigo-500/25">
              <ShieldCheck className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Sign in to Customer Portal
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Only you can access and manage your uploaded documents.
              </p>
            </div>

            <div className="space-y-3 flex flex-col items-center">
              {authLoading && (
                <div className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
                  Connecting to authentication service...
                </div>
              )}

              {authError && (
                <div className="w-full rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                  <div>{authError}</div>
                  {onRetryAuth && (
                    <button
                      type="button"
                      onClick={onRetryAuth}
                      className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                    >
                      Retry Connection
                    </button>
                  )}
                </div>
              )}

              {authConfig?.googleEnabled && (
                <div ref={googleBtnRef} data-testid="google-signin-btn" />
              )}

              {authConfig?.devLoginEnabled && (
                <div className="w-full space-y-2">
                  <button
                    type="button"
                    onClick={handleDevLogin}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 shadow-xs"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Continue with Local Demo Account</span>
                  </button>
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    Google OAuth is not configured yet (set <code className="font-mono">GOOGLE_CLIENT_ID</code> in <code className="font-mono">.env</code> to enable Google Sign-In).
                  </p>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={onGoToStore}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
              >
                <span>Are you a shopkeeper? Go to /store</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
