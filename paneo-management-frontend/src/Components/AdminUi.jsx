// src/Components/AdminUi.jsx
// Gemeinsame Bausteine der Verwaltungsseiten (Worker, Devices).
import { useEffect, useState } from "react";
import { daysUntil, formatDateTime } from "../utils/format";

// Ab wann ein Zertifikat als "läuft bald ab" markiert wird
const CERT_WARN_DAYS = 14;

export function CertInfo({ notAfter }) {
    if (!notAfter) return <span className="text-muted">–</span>;
    const days = daysUntil(notAfter);
    const tone = days < 0 ? "text-danger" : days <= CERT_WARN_DAYS ? "text-warning" : "text-muted";
    return (
        <div className={tone} title={formatDateTime(notAfter)}>
            <p className="text-sm">{new Date(notAfter).toLocaleDateString("de-DE")}</p>
            <p className="text-xs">{days < 0 ? "abgelaufen" : `noch ${days} Tag${days === 1 ? "" : "e"}`}</p>
        </div>
    );
}

export function Fingerprint({ value }) {
    const [copied, setCopied] = useState(false);
    if (!value) return <span className="text-muted">–</span>;

    async function copy() {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch { /* Zwischenablage nicht verfügbar */ }
    }

    return (
        <div className="flex min-w-0 items-center gap-1">
            <code className="min-w-0 flex-1 truncate font-mono text-xs" title={value}>{value}</code>
            <button
                type="button"
                onClick={copy}
                aria-label="Fingerprint kopieren"
                title={copied ? "Kopiert" : "Kopieren"}
                className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded text-muted transition-colors hover:text-fg"
            >
                {copied ? <CheckIcon size={14} /> : <CopyIcon />}
            </button>
        </div>
    );
}

export function IconButton({ label, onClick, disabled, danger, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            title={label}
            className={
                "grid h-8 w-8 cursor-pointer place-items-center rounded-button border border-fg/10 transition-colors disabled:opacity-60 " +
                (danger ? "text-muted hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
                    : "text-muted hover:border-success/40 hover:bg-success/10 hover:text-success")
            }
        >
            {children}
        </button>
    );
}

export function Banner({ type, children, onClose }) {
    const tone = type === "success"
        ? "border-success/30 bg-success/10 text-success"
        : "border-danger/30 bg-danger/10 text-danger";
    return (
        <div role={type === "error" ? "alert" : "status"} className={`mb-6 flex items-start gap-3 rounded-button border px-4 py-3 text-sm ${tone}`}>
            <p className="flex-1">{children}</p>
            {onClose && (
                <button type="button" onClick={onClose} aria-label="Schließen" className="cursor-pointer opacity-70 hover:opacity-100">
                    <XIcon />
                </button>
            )}
        </div>
    );
}

export function Dialog({ title, children, onCancel }) {
    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && onCancel();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onCancel]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
            <div className="absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={onCancel} />
            <div className="relative w-full max-w-md rounded-card border border-fg/10 bg-bg p-6 shadow-2xl">
                <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
                {children}
            </div>
        </div>
    );
}

/* ---------- Icons ---------- */

export function Svg({ size = 16, className = "", children }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
            {children}
        </svg>
    );
}
export function ServerIcon() {
    return <Svg size={18}><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></Svg>;
}
export function RefreshIcon({ className }) {
    return <Svg className={className}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></Svg>;
}
export function SearchIcon({ className }) {
    return <Svg className={className}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>;
}
export function CheckIcon({ size }) {
    return <Svg size={size}><path d="m5 12 5 5 9-10" /></Svg>;
}
export function XIcon() {
    return <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>;
}
export function CopyIcon() {
    return <Svg size={14}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Svg>;
}
export function TrashIcon() {
    return <Svg><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Svg>;
}