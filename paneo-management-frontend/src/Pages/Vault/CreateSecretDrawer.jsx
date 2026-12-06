// src/Pages/Vault/CreateSecretDrawer.jsx
// Seitenpanel zum Anlegen und Bearbeiten eines Secrets (KV v2).
// Neue/geänderte Werte werden als Text gespeichert; unveränderte Werte gehen
// unverändert zurück, damit Zahlen oder Objekte ihren Typ behalten.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { vaultService } from "../../Services/vaultService";

const PATH_RE = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const KEY_RE = /^[A-Za-z0-9._-]+$/;

let rowId = 0;
const isPlain = (v) => ["string", "number", "boolean"].includes(typeof v) || v == null;
const asText = (v) => (isPlain(v) ? String(v ?? "") : JSON.stringify(v, null, 2));
const newRow = (key = "", value = "", orig) => ({
    id: ++rowId, key, value, shown: false, multiline: value.includes("\n"),
    hasOrig: orig !== undefined, orig, origKey: key, origText: value,
});

const normalizePath = (p) => p.trim().replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/");

// KEY=VALUE-Zeilen (.env) -> [[key, value]]
function parseEnv(text) {
    return text.split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => {
            const line = l.replace(/^export\s+/, "");
            const i = line.indexOf("=");
            if (i <= 0) return null;
            let value = line.slice(i + 1).trim();
            if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1).replace(/\\n/g, "\n");
            return [line.slice(0, i).trim(), value];
        })
        .filter(Boolean);
}

function errorText(e) {
    const m = e?.message ?? "";
    if (/403/.test(m)) return "Keine Berechtigung für diese Aktion.";
    if (/404/.test(m)) return "Das Secret existiert nicht mehr – es wurde inzwischen gelöscht.";
    return m && !/^\s*</.test(m) ? m : "Das Secret konnte nicht gespeichert werden.";
}

// editPath + initialData gesetzt -> Bearbeiten (PUT), sonst Anlegen (POST)
export default function CreateSecretDrawer({ existingPaths, initialFolder, editPath, initialData, onClose, onSaved }) {
    const editing = Boolean(editPath);
    const [path, setPath] = useState(editPath ?? (initialFolder ? `${initialFolder}/` : ""));
    const [rows, setRows] = useState(() => {
        const entries = Object.entries(initialData ?? {});
        return entries.length ? entries.map(([k, v]) => newRow(k, asText(v), v)) : [newRow()];
    });
    const [importOpen, setImportOpen] = useState(false);
    const [importText, setImportText] = useState("");
    const [overwrite, setOverwrite] = useState(false);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const rootRef = useRef(null);

    useLayoutEffect(() => {
        const ctx = gsap.context(() => {
            gsap.fromTo(".drawer-backdrop", { opacity: 0 }, { opacity: 1, duration: 0.25 });
            gsap.fromTo(".drawer-panel", { xPercent: 100 }, { xPercent: 0, duration: 0.4, ease: "power3.out" });
        }, rootRef);
        return () => ctx.revert();
    }, []);

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && !busy && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [busy, onClose]);

    const folders = useMemo(() => {
        const s = new Set();
        for (const p of existingPaths) {
            const parts = p.split("/");
            for (let i = 1; i < parts.length; i++) s.add(parts.slice(0, i).join("/") + "/");
        }
        return [...s].sort();
    }, [existingPaths]);

    const cleanPath = normalizePath(path);
    const exists = !editing && existingPaths.includes(cleanPath);
    const filled = rows.filter((r) => r.key.trim() || r.value);
    const keyCounts = filled.reduce((m, r) => m.set(r.key.trim(), (m.get(r.key.trim()) ?? 0) + 1), new Map());

    const rowProblem = (r) => {
        const k = r.key.trim();
        if (!k && !r.value) return null;
        if (!k) return "Schlüssel fehlt";
        if (!KEY_RE.test(k)) return "Nur Buchstaben, Ziffern, . _ -";
        if (keyCounts.get(k) > 1) return "Doppelt";
        return null;
    };

    const problems = {
        path: !cleanPath ? "Bitte einen Pfad angeben."
            : !PATH_RE.test(cleanPath) ? "Erlaubt sind Buchstaben, Ziffern, . _ - und / als Ordnertrenner."
                : null,
        rows: filled.length === 0 ? "Mindestens ein Schlüssel mit Wert ist nötig."
            : filled.some(rowProblem) ? "Bitte die markierten Schlüssel korrigieren." : null,
        overwrite: exists && !overwrite ? "Bestätige das Überschreiben oder wähle einen anderen Pfad." : null,
    };
    const valid = !Object.values(problems).some(Boolean);

    // Änderungen gegenüber dem geladenen Stand (nur beim Bearbeiten)
    const diff = (() => {
        if (!editing) return null;
        const origKeys = Object.keys(initialData ?? {});
        const nowKeys = new Set(filled.map((r) => r.key.trim()));
        const added = filled.filter((r) => !origKeys.includes(r.key.trim())).length;
        const changed = filled.filter((r) => origKeys.includes(r.key.trim()) && r.value !== asText(initialData[r.key.trim()])).length;
        const removed = origKeys.filter((k) => !nowKeys.has(k)).length;
        return { added, changed, removed, any: added + changed + removed > 0 };
    })();

    const update = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    const remove = (id) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : [newRow()]));

    function applyImport() {
        const pairs = parseEnv(importText);
        if (!pairs.length) return;
        setRows((rs) => {
            const kept = rs.filter((r) => r.key.trim() || r.value);
            const map = new Map(kept.map((r) => [r.key.trim(), r]));
            for (const [k, v] of pairs) {
                if (map.has(k)) map.set(k, { ...map.get(k), value: v, multiline: v.includes("\n") });
                else map.set(k, newRow(k, v));
            }
            return [...map.values()];
        });
        setImportText("");
        setImportOpen(false);
    }

    async function onSubmit(e) {
        e.preventDefault();
        setTouched(true);
        if (!valid) return;
        setBusy(true);
        setError(null);
        try {
            const data = Object.fromEntries(filled.map((r) => [
                r.key.trim(),
                r.hasOrig && r.value === r.origText ? r.orig : r.value,
            ]));
            if (editing) await vaultService.updateSecret(editPath, data);
            else await vaultService.createSecret(cleanPath, data);
            onSaved(editing ? editPath : cleanPath, editing ? "updated" : exists ? "overwritten" : "created");
        } catch (err) {
            setError(errorText(err));
            setBusy(false);
        }
    }

    const inputBase =
        "rounded-button border border-fg/10 bg-bg px-3 text-sm text-fg outline-none transition " +
        "placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15";

    return (
        <div ref={rootRef} className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={editing ? "Secret bearbeiten" : "Neues Secret"}>
            <div className="drawer-backdrop absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={() => !busy && onClose()} />

            <form onSubmit={onSubmit} autoComplete="off" className="drawer-panel relative flex h-full w-full max-w-xl flex-col border-l border-fg/10 bg-bg shadow-2xl">
                <header className="flex items-start justify-between gap-4 border-b border-fg/10 px-6 py-5">
                    <div>
                        <h2 className="text-lg font-semibold tracking-tight">{editing ? "Secret bearbeiten" : "Neues Secret"}</h2>
                        <p className="mt-1 text-sm text-muted">
                            {editing ? "Speichern legt in OpenBao eine neue Version an." : "Wird im KV-Speicher von OpenBao abgelegt."}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        aria-label="Schließen"
                        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
                    >
                        <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>
                    </button>
                </header>

                <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
                    {/* Pfad */}
                    {editing ? (
                    <section className="space-y-2">
                        <p className="text-sm font-semibold">Pfad</p>
                        <p className="rounded-button bg-surface/70 px-3 py-2.5 font-mono text-sm">{editPath}</p>
                        <p className="text-xs text-muted">
                            Der Pfad lässt sich nicht ändern. Lege dafür ein neues Secret an und lösche das alte.
                        </p>
                    </section>
                    ) : (
                    <section className="space-y-2">
                        <label htmlFor="secret-path" className="text-sm font-semibold">Pfad</label>
                        <input
                            id="secret-path"
                            autoFocus
                            list="secret-folders"
                            value={path}
                            onChange={(e) => { setPath(e.target.value); setOverwrite(false); }}
                            placeholder="z. B. app/database"
                            spellCheck={false}
                            className={`w-full py-2.5 font-mono ${inputBase}`}
                        />
                        <datalist id="secret-folders">
                            {folders.map((f) => <option key={f} value={f} />)}
                        </datalist>
                        <p className="text-xs text-muted">Ordner mit <code className="font-mono">/</code> trennen. Bestehende Ordner werden vorgeschlagen.</p>
                        {touched && problems.path && <p className="text-xs text-danger">{problems.path}</p>}

                        {exists && (
                            <div className="rounded-button border border-warning/40 bg-warning/10 p-3 text-sm">
                                <p className="font-medium text-warning">Unter diesem Pfad gibt es bereits ein Secret.</p>
                                <p className="mt-1 text-xs text-muted">
                                    Beim Speichern werden <span className="font-medium text-fg">alle bisherigen Schlüssel ersetzt</span> –
                                    Schlüssel, die du hier nicht einträgst, fehlen danach. OpenBao behält die alte Version im Verlauf.
                                </p>
                                <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs">
                                    <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} className="accent-[var(--warning)]" />
                                    Ja, bestehendes Secret überschreiben
                                </label>
                                {touched && problems.overwrite && <p className="mt-1 text-xs text-danger">{problems.overwrite}</p>}
                            </div>
                        )}
                    </section>
                    )}

                    {/* Schlüssel */}
                    <section className="space-y-3">
                        <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold">Schlüssel & Werte</p>
                            <button
                                type="button"
                                onClick={() => setImportOpen((o) => !o)}
                                className="cursor-pointer text-xs font-medium text-muted transition-colors hover:text-fg"
                            >
                                {importOpen ? "Import schließen" : "Aus .env einfügen"}
                            </button>
                        </div>

                        {importOpen && (
                            <div className="space-y-2 rounded-button border border-fg/10 p-3">
                                <textarea
                                    value={importText}
                                    onChange={(e) => setImportText(e.target.value)}
                                    rows={5}
                                    spellCheck={false}
                                    placeholder={"DB_USER=paneo\nDB_PASSWORD=…\n# Kommentare werden ignoriert"}
                                    className={`w-full resize-y py-2 font-mono text-xs ${inputBase}`}
                                />
                                <div className="flex items-center justify-between">
                                    <p className="text-xs text-muted">
                                        {parseEnv(importText).length} Einträge erkannt · bestehende Schlüssel werden aktualisiert
                                    </p>
                                    <button
                                        type="button"
                                        onClick={applyImport}
                                        disabled={!parseEnv(importText).length}
                                        className="cursor-pointer rounded-button border border-fg/10 px-3 py-1.5 text-xs font-medium transition-colors hover:border-fg/25 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        Übernehmen
                                    </button>
                                </div>
                            </div>
                        )}

                        <ul className="space-y-2">
                            {rows.map((r) => {
                                const problem = touched || r.key ? rowProblem(r) : null;
                                return (
                                    <li key={r.id} className="space-y-1">
                                        <div className="flex items-start gap-2">
                                            <input
                                                aria-label="Schlüssel"
                                                value={r.key}
                                                onChange={(e) => update(r.id, { key: e.target.value })}
                                                placeholder="Schlüssel"
                                                spellCheck={false}
                                                className={`w-40 shrink-0 py-2 font-mono ${inputBase} ${problem ? "border-danger/60" : ""}`}
                                            />
                                            {r.multiline ? (
                                                <textarea
                                                    aria-label={`Wert für ${r.key || "Schlüssel"}`}
                                                    value={r.value}
                                                    onChange={(e) => update(r.id, { value: e.target.value })}
                                                    rows={4}
                                                    spellCheck={false}
                                                    placeholder="Wert (mehrzeilig)"
                                                    className={`min-w-0 flex-1 resize-y py-2 font-mono text-xs ${inputBase} ${r.shown ? "" : "[-webkit-text-security:disc]"}`}
                                                />
                                            ) : (
                                                <input
                                                    aria-label={`Wert für ${r.key || "Schlüssel"}`}
                                                    type={r.shown ? "text" : "password"}
                                                    autoComplete="new-password"
                                                    value={r.value}
                                                    onChange={(e) => update(r.id, { value: e.target.value })}
                                                    placeholder="Wert"
                                                    spellCheck={false}
                                                    className={`min-w-0 flex-1 py-2 font-mono ${inputBase}`}
                                                />
                                            )}
                                            <RowButton label={r.shown ? "Wert verdecken" : "Wert anzeigen"} onClick={() => update(r.id, { shown: !r.shown })}>
                                                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
                                                {r.shown && <path d="M3 3l18 18" />}
                                            </RowButton>
                                            <RowButton
                                                label={r.multiline ? "Einzeilig" : "Mehrzeilig (z. B. Zertifikat)"}
                                                onClick={() => update(r.id, { multiline: !r.multiline })}
                                                active={r.multiline}
                                            >
                                                <path d="M4 6h16M4 12h16M4 18h10" />
                                            </RowButton>
                                            <RowButton label="Zeile entfernen" onClick={() => remove(r.id)} danger>
                                                <path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
                                            </RowButton>
                                        </div>
                                        {problem && <p className="pl-1 text-xs text-danger">{r.key.trim() || "Zeile"}: {problem}</p>}
                                    </li>
                                );
                            })}
                        </ul>

                        <button
                            type="button"
                            onClick={() => setRows((rs) => [...rs, newRow()])}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-button border border-dashed border-fg/20 px-3 py-2 text-sm text-muted transition-colors hover:border-fg/40 hover:text-fg"
                        >
                            <Svg><path d="M12 5v14M5 12h14" /></Svg>
                            Schlüssel hinzufügen
                        </button>
                        {touched && problems.rows && <p className="text-xs text-danger">{problems.rows}</p>}
                        <p className="text-xs text-muted">
                            {editing
                                ? "Entfernte Schlüssel fehlen nach dem Speichern. Neue und geänderte Werte werden als Text gespeichert."
                                : "Alle Werte werden als Text gespeichert."}
                        </p>
                    </section>

                    {error && (
                        <div role="alert" className="rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div>
                    )}
                </div>

                <footer className="flex items-center justify-between gap-2 border-t border-fg/10 px-6 py-4">
                    {diff ? (
                        <p className="text-xs text-muted">
                            {diff.any ? (
                                <>
                                    {diff.added > 0 && <span className="text-success">+{diff.added} neu </span>}
                                    {diff.changed > 0 && <span className="text-accent">· {diff.changed} geändert </span>}
                                    {diff.removed > 0 && <span className="text-danger">· {diff.removed} entfernt</span>}
                                </>
                            ) : "Keine Änderungen"}
                        </p>
                    ) : (
                        <p className="text-xs text-muted">
                            {filled.length} Schlüssel{cleanPath && <> unter <span className="font-mono text-fg">{cleanPath}</span></>}
                        </p>
                    )}
                    <div className="flex shrink-0 gap-2">
                        <button type="button" onClick={onClose} disabled={busy} className="cursor-pointer rounded-button px-4 py-2.5 text-sm font-medium text-muted hover:text-fg">
                            Abbrechen
                        </button>
                        <button
                            type="submit"
                            disabled={busy || (touched && !valid) || (diff && !diff.any)}
                            className={`cursor-pointer whitespace-nowrap rounded-button px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${exists ? "bg-warning text-[#0d1b2a]" : "bg-primary text-primary-fg"}`}
                        >
                            {busy ? "Wird gespeichert…" : editing ? "Änderungen speichern" : exists ? "Überschreiben" : "Secret anlegen"}
                        </button>
                    </div>
                </footer>
            </form>
        </div>
    );
}

function RowButton({ label, onClick, active, danger, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            className={
                "grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-button transition-colors " +
                (active ? "bg-accent/10 text-accent" : danger ? "text-muted hover:bg-danger/10 hover:text-danger" : "text-muted hover:bg-fg/[0.06] hover:text-fg")
            }
        >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {children}
            </svg>
        </button>
    );
}

function Svg({ children }) {
    return (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}
