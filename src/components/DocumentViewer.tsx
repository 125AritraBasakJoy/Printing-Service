import React from 'react';
import { FileText, Download, Printer } from 'lucide-react';
import { DocumentItem } from '../types/print';

interface DocumentViewerProps {
  doc: DocumentItem;
  viewUrl: string;
  downloadUrl?: string;
  allowDownload?: boolean;
  onPrint?: () => void;
  iframeRef?: React.RefObject<HTMLIFrameElement | null>;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  doc,
  viewUrl,
  downloadUrl,
  allowDownload = false,
  onPrint,
  iframeRef,
}) => {
  const isImage = doc.mimeType.startsWith('image/');
  const isPdf = doc.mimeType === 'application/pdf' || doc.originalName.toLowerCase().endsWith('.pdf');
  const frameSrc = isPdf && !viewUrl.includes('#') ? `${viewUrl}#view=FitH&navpanes=0` : viewUrl;

  return (
    <div className="printable-frame-wrapper rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden shadow-xs">
      <div className="no-print px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/70 dark:bg-zinc-900/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {doc.originalName}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
              {formatBytes(doc.fileSize)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {allowDownload && downloadUrl && (
            <a
              href={downloadUrl}
              download={doc.originalName}
              className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
          )}
          {onPrint && (
            <button
              type="button"
              onClick={onPrint}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          )}
        </div>
      </div>

      <div
        className={`printable-frame-wrapper bg-zinc-100/70 dark:bg-zinc-950/70 p-2 sm:p-4 overflow-hidden ${
          isImage ? 'min-h-[300px] sm:min-h-[460px] flex items-center justify-center' : ''
        }`}
      >
        {isImage ? (
          <img
            src={viewUrl}
            alt={doc.originalName}
            className="printable-image max-h-[65vh] sm:max-h-[600px] w-auto max-w-full rounded-lg shadow-sm object-contain bg-white"
          />
        ) : (
          <iframe
            ref={iframeRef}
            title={doc.originalName}
            src={frameSrc}
            className="block w-full h-[480px] sm:h-[620px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white"
          />
        )}
      </div>
    </div>
  );
};
