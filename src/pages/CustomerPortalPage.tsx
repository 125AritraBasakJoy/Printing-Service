import React, { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  Files,
  File as FileIcon,
  Copy,
  Check,
  Trash2,
  Eye,
  ShieldCheck,
  KeyRound,
  X,
  Download,
  Flame,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import { AuthConfig, Bundle, DocumentItem, UploadMode, User } from '../types/print';
import { api } from '../services/api';
import { copyText } from '../utils/clipboard';
import { DocumentViewer, formatBytes } from '../components/DocumentViewer';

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

const EXPIRATION_OPTIONS = [
  { value: 1, label: '1 hour' },
  { value: 24, label: '24 hours' },
  { value: 72, label: '3 days' },
  { value: 168, label: '7 days' },
];

interface CustomerPortalPageProps {
  user: User | null;
  authConfig: AuthConfig | null;
  authLoading?: boolean;
  authError?: string | null;
  onRetryAuth?: () => void;
  onAuthenticated: (user: User) => void;
  onGoToStore: () => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const CustomerPortalPage: React.FC<CustomerPortalPageProps> = ({
  user,
  authConfig,
  authLoading = false,
  authError = null,
  onRetryAuth,
  onAuthenticated,
  onGoToStore,
  onNotify,
}) => {
  const [uploadMode, setUploadMode] = useState<UploadMode>('single');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [allowDownload, setAllowDownload] = useState(true);
  const [autoDeleteAfterPrint, setAutoDeleteAfterPrint] = useState(false);
  const [expirationHours, setExpirationHours] = useState(24);
  const [expiryMenuOpen, setExpiryMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [loadingBundles, setLoadingBundles] = useState(false);
  const [latestKey, setLatestKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{ bundleId: string; doc: DocumentItem } | null>(
    null
  );

  const googleBtnRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const expiryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (expiryRef.current && !expiryRef.current.contains(e.target as Node)) {
        setExpiryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (user) {
      setLoadingBundles(true);
      api
        .getMyBundles()
        .then(setBundles)
        .catch((err) => onNotify(err.message, 'error'))
        .finally(() => setLoadingBundles(false));
    } else {
      setBundles([]);
    }
  }, [user, onNotify]);

  useEffect(() => {
    if (user || !authConfig?.googleEnabled || !authConfig.googleClientId) {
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
  }, [user, authConfig, onAuthenticated, onNotify]);

  const handleDevLogin = async () => {
    try {
      const loggedIn = await api.devLogin();
      onAuthenticated(loggedIn);
      onNotify(`Signed in as ${loggedIn.name}`, 'success');
    } catch (err: any) {
      onNotify(err.message || 'Login failed', 'error');
    }
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    if (uploadMode === 'single') {
      setSelectedFiles([incoming[0]]);
    } else {
      setSelectedFiles((prev) => [...prev, ...incoming].slice(0, 20));
    }
  };

  const handleModeSwitch = (mode: UploadMode) => {
    setUploadMode(mode);
    if (mode === 'single' && selectedFiles.length > 1) {
      setSelectedFiles([selectedFiles[0]]);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      onNotify('Please select at least one document to upload.', 'error');
      return;
    }

    setUploading(true);
    try {
      const { accessKey, bundle } = await api.uploadBundle({
        files: selectedFiles,
        uploadType: uploadMode,
        title: title.trim() || undefined,
        allowDownload,
        autoDeleteAfterPrint,
        expirationHours,
      });
      setLatestKey(accessKey);
      setBundles((prev) => [bundle, ...prev]);
      setSelectedFiles([]);
      setTitle('');
      onNotify(`Uploaded! Your store key is ${accessKey}`, 'success');
    } catch (err: any) {
      onNotify(err.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 2000);
      onNotify('Copied to clipboard', 'info');
    } else {
      onNotify('Could not copy automatically. Please copy manually.', 'error');
    }
  };

  const handleToggleDownload = async (bundle: Bundle) => {
    try {
      const updated = await api.updateBundle(bundle.id, {
        allowDownload: !bundle.allowDownload,
      });
      setBundles((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  const handleDeleteBundle = async (bundleId: string) => {
    try {
      await api.deleteBundle(bundleId);
      setBundles((prev) => prev.filter((b) => b.id !== bundleId));
      if (previewTarget?.bundleId === bundleId) {
        setPreviewTarget(null);
      }
      onNotify('Bundle permanently deleted.', 'info');
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 shadow-sm space-y-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Private Document Portal
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Sign in with Google to upload your documents. Only you can view your files, and only the shopkeeper you share your unique key with can print them.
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

            {authConfig?.googleEnabled && <div ref={googleBtnRef} data-testid="google-signin-btn" />}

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
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Are you a shopkeeper? Go to /store →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8 overflow-x-hidden">
      {latestKey && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4" />
              <span>Upload Complete — Share this key with the shopkeeper</span>
            </div>
            <div className="text-2xl font-bold font-mono tracking-wider text-zinc-900 dark:text-zinc-100">
              {latestKey}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy(latestKey, `banner-${latestKey}`)}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              {copiedKey === `banner-${latestKey}` ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Copy Key</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleCopy(`${window.location.origin}/store?key=${latestKey}`, `link-${latestKey}`)
              }
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Store Link</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        <form
          onSubmit={handleUpload}
          className="lg:col-span-5 min-w-0 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Upload Documents
            </h2>
            <div className="flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleModeSwitch('single')}
                className={`px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all ${
                  uploadMode === 'single'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <FileIcon className="w-3.5 h-3.5" />
                <span>Single</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('bundle')}
                className={`px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all ${
                  uploadMode === 'bundle'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Files className="w-3.5 h-3.5" />
                <span>Bundle</span>
              </button>
            </div>
          </div>

          <div
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 dark:hover:border-indigo-400 bg-zinc-50/60 dark:bg-zinc-950/40 p-6 text-center transition-colors space-y-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Choose document files"
              multiple={uploadMode === 'bundle'}
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <UploadCloud className="w-8 h-8 text-indigo-600 dark:text-indigo-400 mx-auto" />
            <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              {uploadMode === 'single'
                ? 'Click to select 1 document'
                : 'Click to select multiple documents (up to 20)'}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              PDF, PNG, JPG, WEBP, TXT · Max 50 MB each
            </div>
          </div>

          {selectedFiles.length > 0 && (
            <ul className="space-y-2 max-h-40 overflow-y-auto">
              {selectedFiles.map((file, idx) => (
                <li
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-zinc-800/80 text-xs"
                >
                  <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                    {file.name} ({formatBytes(file.size)})
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() =>
                      setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-zinc-400 hover:text-rose-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div>
            <label
              htmlFor="bundle-title"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Label (optional)
            </label>
            <input
              id="bundle-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={uploadMode === 'single' ? 'e.g. Passport Copy' : 'e.g. Tax Documents'}
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <span className="flex items-center gap-2">
                <Download className="w-3.5 h-3.5 text-zinc-400" />
                <span>Allow shopkeeper to download</span>
              </span>
              <input
                type="checkbox"
                checked={allowDownload}
                onChange={(e) => setAllowDownload(e.target.checked)}
                className="rounded accent-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <span className="flex items-center gap-2">
                <Flame className="w-3.5 h-3.5 text-zinc-400" />
                <span>Auto-delete after shopkeeper prints</span>
              </span>
              <input
                type="checkbox"
                checked={autoDeleteAfterPrint}
                onChange={(e) => setAutoDeleteAfterPrint(e.target.checked)}
                className="rounded accent-indigo-600"
              />
            </label>

            <div className="flex items-center justify-between text-xs text-zinc-700 dark:text-zinc-300 pt-1">
              <span>Key expires after</span>
              <div ref={expiryRef} className="relative">
                <button
                  type="button"
                  aria-label="Key expiration"
                  aria-haspopup="listbox"
                  aria-expanded={expiryMenuOpen}
                  onClick={() => setExpiryMenuOpen((prev) => !prev)}
                  className="inline-flex items-center justify-between gap-2 min-w-[116px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
                >
                  <span>
                    {EXPIRATION_OPTIONS.find((opt) => opt.value === expirationHours)?.label}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                      expiryMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {expiryMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Key expiration options"
                    className="absolute right-0 bottom-full mb-1.5 w-36 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-1 z-30"
                  >
                    {EXPIRATION_OPTIONS.map((opt) => {
                      const isSelected = opt.value === expirationHours;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setExpirationHours(opt.value);
                            setExpiryMenuOpen(false);
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between transition-colors ${
                            isSelected
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                              : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={uploading}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-xs"
          >
            {uploading
              ? 'Uploading...'
              : uploadMode === 'single'
              ? 'Upload Document & Get Key'
              : 'Upload Bundle & Get Key'}
          </button>
        </form>

        <div className="lg:col-span-7 min-w-0 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Your Uploaded Documents ({bundles.length})
            </h2>
          </div>

          {loadingBundles ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-xs text-zinc-500">
              Loading your documents...
            </div>
          ) : bundles.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              You have not uploaded any documents yet. Upload a single file or bundle on the left to generate a store key.
            </div>
          ) : (
            <div className="space-y-3">
              {bundles.map((bundle) => (
                <div
                  key={bundle.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {bundle.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          {bundle.uploadType}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                            bundle.status === 'wiped'
                              ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                              : bundle.status === 'printed'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {bundle.status}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">
                          {bundle.accessKey}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(bundle.accessKey, bundle.id)}
                          aria-label={`Copy key ${bundle.accessKey}`}
                          className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                        >
                          {copiedKey === bundle.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>Copy</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleDownload(bundle)}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        {bundle.allowDownload ? 'Download: On' : 'Download: Off'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${bundle.title}`}
                        onClick={() => handleDeleteBundle(bundle.id)}
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-rose-600 hover:border-rose-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {bundle.status !== 'wiped' && (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                      {bundle.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between text-xs py-1"
                        >
                          <span className="truncate text-zinc-700 dark:text-zinc-300">
                            {doc.originalName}{' '}
                            <span className="text-zinc-400 font-mono">
                              ({formatBytes(doc.fileSize)})
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewTarget({ bundleId: bundle.id, doc })}
                            className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 shrink-0 ml-2"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {previewTarget && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Previewing: {previewTarget.doc.originalName}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  Close Preview
                </button>
              </div>
              <DocumentViewer
                doc={previewTarget.doc}
                viewUrl={api.getOwnerFileUrl(previewTarget.bundleId, previewTarget.doc.id)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
