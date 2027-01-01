import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  KeyRound,
  Printer,
  CheckCircle2,
  FileText,
  ArrowLeft,
  ShieldAlert,
  ChevronRight,
} from 'lucide-react';
import { Bundle } from '../types/print';
import { api } from '../services/api';
import { DocumentViewer, formatBytes } from '../components/DocumentViewer';

interface StorePageProps {
  initialKey?: string;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const StorePage: React.FC<StorePageProps> = ({ initialKey = '', onNotify }) => {
  const [keyInput, setKeyInput] = useState(initialKey);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [printedDocIds, setPrintedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [completing, setCompleting] = useState(false);
  const errorMsgState = useState<string | null>(null);
  const errorMsg = errorMsgState[0];
  const setErrorMsg = errorMsgState[1];
  const storeRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.gsap-store-enter',
        { y: 16, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }
      );
    }, storeRef);
    return () => ctx.revert();
  }, [bundle?.id]);

  const loadByKey = async (rawKey: string) => {
    const trimmed = rawKey.trim().toUpperCase();
    if (!trimmed) {
      setErrorMsg('Please enter the customer key.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const fetched = await api.getStoreBundle(trimmed);
      setBundle(fetched);
      setSelectedDocId(fetched.documents[0]?.id || null);
      setPrintedDocIds([]);
      window.history.replaceState(null, '', `/store?key=${encodeURIComponent(fetched.accessKey)}`);
    } catch (err: any) {
      setBundle(null);
      setSelectedDocId(null);
      setPrintedDocIds([]);
      setErrorMsg(err.message || 'Key not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialKey) {
      loadByKey(initialKey);
    }
  }, [initialKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadByKey(keyInput);
  };

  const activeDoc = bundle
    ? bundle.documents.find((d) => d.id === selectedDocId) || bundle.documents[0] || null
    : null;

  const activeIndex =
    bundle && activeDoc ? bundle.documents.findIndex((d) => d.id === activeDoc.id) : -1;
  const hasNextDoc =
    bundle !== null && activeIndex >= 0 && activeIndex < bundle.documents.length - 1;

  const handlePrint = () => {
    if (activeDoc && !printedDocIds.includes(activeDoc.id)) {
      setPrintedDocIds((prev) => [...prev, activeDoc.id]);
    }
    const isImage = activeDoc?.mimeType.startsWith('image/');
    if (!isImage && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
      iframeRef.current.contentWindow.print();
      return;
    }
    window.print();
  };

  const handleNextDoc = () => {
    setSelectedDocId(bundle!.documents[activeIndex + 1].id);
  };

  const handleMarkPrinted = async () => {
    setCompleting(true);
    try {
      const res = await api.markStorePrinted(bundle!.accessKey);
      setBundle(res.bundle);
      if (res.wiped) {
        onNotify('Print completed. Files were auto-wiped per owner policy.', 'success');
      } else {
        onNotify('Print job marked as completed.', 'success');
      }
    } catch (err: any) {
      onNotify(err.message || 'Failed to complete print job', 'error');
    } finally {
      setCompleting(false);
    }
  };

  const handleReset = () => {
    setBundle(null);
    setSelectedDocId(null);
    setPrintedDocIds([]);
    setKeyInput('');
    setErrorMsg(null);
    window.history.replaceState(null, '', '/store');
  };

  if (!bundle) {
    return (
      <div ref={storeRef} className="max-w-md mx-auto px-4 py-16">
        <div className="gsap-store-enter rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Store Print Terminal
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Enter the unique key provided by the customer to view and print their documents.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="text"
              aria-label="Customer Print Key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
              placeholder="e.g. K7M9-P2X4"
              className="w-full px-4 py-3 text-center text-base font-mono font-bold tracking-widest uppercase rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {errorMsg && (
              <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-xs"
            >
              {loading ? 'Looking up key...' : 'Open Documents'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={storeRef}
      className="gsap-store-enter max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6 overflow-x-hidden"
    >
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Enter another key"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                {bundle.title}
              </h1>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                {bundle.accessKey}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {bundle.documents.length} document{bundle.documents.length === 1 ? '' : 's'} · Status:{' '}
              <span className="font-semibold uppercase">{bundle.status}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {bundle.status !== 'wiped' && (
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{bundle.documents.length > 1 ? 'Print Current' : 'Print'}</span>
            </button>
          )}
          {hasNextDoc && bundle.status !== 'wiped' && (
            <button
              type="button"
              onClick={handleNextDoc}
              className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 hover:bg-zinc-50 dark:hover:bg-zinc-700"
            >
              <span>Next File</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          {bundle.status === 'active' ? (
            <div className="relative group">
              <button
                type="button"
                disabled={completing}
                onClick={handleMarkPrinted}
                title={
                  bundle.autoDeleteAfterPrint
                    ? 'Complete print & permanently wipe files from server'
                    : 'Mark this print job as completed'
                }
                className="px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-950 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{completing ? 'Completing...' : 'Complete Print'}</span>
              </button>
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-0 top-full mt-2 w-56 rounded-xl bg-zinc-900 dark:bg-zinc-800 text-white text-[11px] px-3 py-2 shadow-lg z-30"
              >
                {bundle.autoDeleteAfterPrint
                  ? 'Marks job complete and permanently deletes files from the server.'
                  : 'Marks this print job as completed for the customer.'}
              </div>
            </div>
          ) : bundle.status === 'printed' ? (
            <span className="px-3 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Completed</span>
            </span>
          ) : null}
        </div>
      </div>

      {bundle.status === 'wiped' ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Printed & Auto-Wiped
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              These files were permanently erased from the server after printing.
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            Enter Another Key
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="no-print lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Files in this Key
              </span>
              {bundle.documents.length > 1 && (
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  {printedDocIds.length}/{bundle.documents.length} printed
                </span>
              )}
            </div>
            {bundle.documents.map((doc) => {
              const isPrinted = printedDocIds.includes(doc.id);
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 transition-colors ${
                    activeDoc?.id === doc.id
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                      : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{doc.originalName}</div>
                    <div className="text-[10px] font-mono opacity-75">{formatBytes(doc.fileSize)}</div>
                  </div>
                  {isPrinted && (
                    <CheckCircle2
                      aria-label={`Printed ${doc.originalName}`}
                      className="w-4 h-4 text-emerald-500 shrink-0"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 min-w-0">
            {activeDoc && (
              <DocumentViewer
                doc={activeDoc}
                viewUrl={api.getStoreFileUrl(bundle.accessKey, activeDoc.id, false)}
                downloadUrl={api.getStoreFileUrl(bundle.accessKey, activeDoc.id, true)}
                allowDownload={bundle.allowDownload}
                onPrint={handlePrint}
                iframeRef={iframeRef}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
