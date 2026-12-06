// Fullscreen preview for images, videos, audio and PDFs. ← / → switch files, Esc closes.
import { lazy, Suspense, useEffect, useState } from "react";
import { storageService } from "../../Services/storageService";
import { fileKind, formatDate, formatSize } from "./fileUtils";

// pdf.js is large: only loaded when a PDF is opened
const PdfViewer = lazy(() => import("./PdfViewer"));

export default function FilePreview({ files, index, onIndexChange, onClose }) {
    const file = files[index];
    const hasPrev = index > 0;
    const hasNext = index < files.length - 1;

    useEffect(() => {
        function onKey(e) {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowLeft" && hasPrev) onIndexChange(index - 1);
            else if (e.key === "ArrowRight" && hasNext) onIndexChange(index + 1);
        }
        window.addEventListener("keydown", onKey);
        // no page scrolling behind the overlay
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = overflow;
        };
    }, [index, hasPrev, hasNext, onIndexChange, onClose]);

    if (!file) return null;
    // ?v= changes after "Ersetzen", so the browser cache never shows the old version
    const url = `${storageService.viewUrl(file.key)}?v=${encodeURIComponent(file.lastModified ?? "")}`;

    return (
        <div role="dialog" aria-modal="true" aria-label={file.name} className="fixed inset-0 z-50 flex flex-col bg-black/90">
            {/* Top bar */}
            <div className="flex items-center gap-3 px-4 py-3 text-white sm:px-6">
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" title={file.name}>{file.name}</p>
                    <p className="text-xs opacity-70">
                        {formatSize(file.size)} · {formatDate(file.lastModified)}
                        {files.length > 1 && ` · ${index + 1} von ${files.length}`}
                    </p>
                </div>
                {/* PDFs are served as download; the viewer has its own download button */}
                {fileKind(file.name) !== "pdf" && (
                    <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg px-3 py-1.5 text-sm font-medium transition hover:bg-white/15 focus:outline-none focus:ring-4 focus:ring-primary-ring"
                    >
                        In neuem Tab
                    </a>
                )}
                <OverlayButton onClick={onClose} label="Schließen">
                    <path d="M6 6l12 12M18 6L6 18" />
                </OverlayButton>
            </div>

            {/* Media; clicking the empty area closes */}
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-16" onClick={onClose}>
                {/* key: remount per file, so a playing video stops and the error state resets */}
                <Media key={file.key} kind={fileKind(file.name)} url={url} name={file.name} />

                {hasPrev && (
                    <OverlayButton onClick={() => onIndexChange(index - 1)} label="Vorherige Datei" className="absolute left-2 top-1/2 -translate-y-1/2 sm:left-4">
                        <path d="M15 6l-6 6 6 6" />
                    </OverlayButton>
                )}
                {hasNext && (
                    <OverlayButton onClick={() => onIndexChange(index + 1)} label="Nächste Datei" className="absolute right-2 top-1/2 -translate-y-1/2 sm:right-4">
                        <path d="M9 6l6 6-6 6" />
                    </OverlayButton>
                )}
            </div>
        </div>
    );
}

function Media({ kind, url, name }) {
    const [failed, setFailed] = useState(false);
    const stop = (e) => e.stopPropagation();

    if (failed) {
        return (
            <p onClick={stop} className="rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger">
                Die Datei konnte nicht geladen werden.
            </p>
        );
    }

    if (kind === "pdf") {
        return (
            <div onClick={stop} className="flex h-full w-full justify-center">
                <Suspense fallback={<p className="self-center text-sm text-white/70">PDF-Ansicht wird geladen …</p>}>
                    <PdfViewer url={url} downloadUrl={url} name={name} />
                </Suspense>
            </div>
        );
    }
    if (kind === "image") {
        return (
            <img src={url} alt={name} onClick={stop} onError={() => setFailed(true)}
                className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />
        );
    }
    if (kind === "video") {
        return (
            <video src={url} controls autoPlay playsInline onClick={stop} onError={() => setFailed(true)}
                className="max-h-full max-w-full rounded-lg bg-black shadow-2xl" />
        );
    }
    return (
        <div onClick={stop} className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl bg-surface p-6 shadow-2xl">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-accent-warm text-accent-warm-strong">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" />
                </svg>
            </span>
            <p className="max-w-full truncate text-sm font-medium text-ink">{name}</p>
            <audio src={url} controls autoPlay onError={() => setFailed(true)} className="w-full" />
        </div>
    );
}

function OverlayButton({ onClick, label, className = "", children }) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            onClick={(e) => { e.stopPropagation(); onClick(); }}
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25 focus:outline-none focus:ring-4 focus:ring-primary-ring ${className}`}
        >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {children}
            </svg>
        </button>
    );
}
