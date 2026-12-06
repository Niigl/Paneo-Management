// src/Pages/Vault/Vault.jsx
// Secrets aus OpenBao/Vault (KV v2), nur lesend. Die Liste lädt nur die Pfade;
// Werte werden erst beim Öffnen eines Secrets geholt und sind standardmäßig verdeckt.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { gsap } from "gsap";
import PageHeader from "../../Layout/PageHeader";
import { vaultService } from "../../Services/vaultService";
import CreateSecretDrawer from "./CreateSecretDrawer";

const MASK = "••••••••••••";

function errorText(e, fallback) {
    const m = e?.message ?? "";
    if (/403/.test(m)) return "Keine Berechtigung – der Vault ist nur für Administratoren sichtbar.";
    return m && !/^\s*</.test(m) ? m : fallback;
}

const splitPath = (p) => {
    const i = p.lastIndexOf("/");
    return i === -1 ? { folder: "", name: p } : { folder: p.slice(0, i), name: p.slice(i + 1) };
};

const isPlain = (v) => ["string", "number", "boolean"].includes(typeof v) || v == null;
const asText = (v) => (isPlain(v) ? String(v ?? "") : JSON.stringify(v, null, 2));

export default function Vault() {
    const [paths, setPaths] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [collapsed, setCollapsed] = useState({}); // folder -> true
    const [creating, setCreating] = useState(null); // { folder } wenn das Panel offen ist
    const [editing, setEditing] = useState(null); // { path, data }
    const [deleting, setDeleting] = useState(null); // path
    const [notice, setNotice] = useState(null);
    const [detailVersion, setDetailVersion] = useState(0); // erzwingt Neuladen nach Überschreiben
    const [searchParams, setSearchParams] = useSearchParams();
    const selected = searchParams.get("path");
    const rootRef = useRef(null);

    const load = useCallback(() => {
        return vaultService
            .collectPaths()
            .then((data) => {
                setPaths([...data].sort((a, b) => a.localeCompare(b, "de")));
                setError(null);
            })
            .catch((e) => setError(errorText(e, "Die Secret-Pfade konnten nicht geladen werden.")))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const loaded = paths !== null;
    useLayoutEffect(() => {
        if (!loaded) return;
        const ctx = gsap.context(() => {
            gsap.fromTo(".vault-reveal", { y: 16, opacity: 0 }, {
                y: 0, opacity: 1, duration: 0.5, ease: "power3.out", stagger: 0.08,
            });
        }, rootRef);
        return () => ctx.revert();
    }, [loaded]);

    function refresh() {
        setLoading(true);
        load();
    }

    const select = (p) => setSearchParams(p ? { path: p } : {}, { replace: true });

    async function onSaved(path, mode) {
        setCreating(null);
        setEditing(null);
        const verb = { created: "angelegt", overwritten: "überschrieben", updated: "gespeichert" }[mode];
        setNotice({ type: "success", text: `Secret „${path}“ wurde ${verb}.` });
        await load();
        setDetailVersion((v) => v + 1);
        select(path);
    }

    async function onDeleted(path, permanent) {
        setDeleting(null);
        setNotice({
            type: "success",
            text: permanent
                ? `Secret „${path}“ wurde endgültig gelöscht.`
                : `Die aktuelle Version von „${path}“ wurde gelöscht. Ältere Versionen bleiben in OpenBao erhalten.`,
        });
        await load();
        if (permanent) select(null);
        else setDetailVersion((v) => v + 1);
    }

    // nach Ordner gruppiert, gefiltert
    const groups = useMemo(() => {
        const q = query.trim().toLowerCase();
        const m = new Map();
        for (const p of paths ?? []) {
            if (q && !p.toLowerCase().includes(q)) continue;
            const { folder } = splitPath(p);
            if (!m.has(folder)) m.set(folder, []);
            m.get(folder).push(p);
        }
        return [...m.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b, "de")));
    }, [paths, query]);

    const folderCount = useMemo(() => new Set((paths ?? []).map((p) => splitPath(p).folder).filter(Boolean)).size, [paths]);
    const visibleCount = groups.reduce((n, [, items]) => n + items.length, 0);

    return (
        <section ref={rootRef}>
            <PageHeader
                eyebrow="Infrastruktur"
                title="Vault"
                description=""
                actions={
                    <>
                    <button
                        type="button"
                        onClick={refresh}
                        disabled={loading}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 bg-bg px-4 py-2.5 text-sm font-medium transition-colors hover:border-fg/25 disabled:opacity-60"
                    >
                        <Svg className={loading ? "animate-spin" : ""}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></Svg>
                        Aktualisieren
                    </button>
                    <button
                        type="button"
                        onClick={() => setCreating({ folder: selected?.includes("/") ? selected.slice(0, selected.lastIndexOf("/")) : "" })}
                        disabled={!loaded}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                        <Svg><path d="M12 5v14M5 12h14" /></Svg>
                        Neues Secret
                    </button>
                    </>
                }
            />

            {notice && (
                <div
                    role={notice.type === "error" ? "alert" : "status"}
                    className={`mb-6 flex items-start gap-3 rounded-button border px-4 py-3 text-sm ${notice.type === "error" ? "border-danger/30 bg-danger/10 text-danger" : "border-success/30 bg-success/10 text-success"}`}
                >
                    <p className="flex-1">{notice.text}</p>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Schließen" className="cursor-pointer opacity-70 hover:opacity-100">
                        <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>
                    </button>
                </div>
            )}

            {error && (
                <div role="alert" className="mb-6 rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div>
            )}

            {!loaded ? (
                !error && <Skeleton />
            ) : (
                <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">

                    {/* Liste */}
                    <div className="vault-reveal flex min-w-0 flex-col overflow-hidden rounded-card border border-fg/10 bg-bg lg:max-h-[calc(100vh-14rem)]">
                        <div className="space-y-3 border-b border-fg/10 p-4">
                            <div className="flex items-baseline justify-between">
                                <p className="text-sm font-semibold">Secrets</p>
                                <p className="text-xs text-muted">
                                    {paths.length} Secret{paths.length === 1 ? "" : "s"}{folderCount > 0 && ` · ${folderCount} Ordner`}
                                </p>
                            </div>
                            <div className="relative">
                                <Svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder="Pfad suchen"
                                    className="w-full rounded-button border border-fg/10 bg-bg py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
                                />
                            </div>
                        </div>

                        {paths.length === 0 ? (
                            <Empty
                                title="Keine Secrets"
                                text="Im konfigurierten KV-Mount liegen noch keine Secrets."
                                action={
                                    <button
                                        type="button"
                                        onClick={() => setCreating({ folder: "" })}
                                        className="mt-2 cursor-pointer rounded-button border border-fg/10 px-4 py-2 text-sm font-medium transition-colors hover:border-fg/25"
                                    >
                                        Erstes Secret anlegen
                                    </button>
                                }
                            />
                        ) : visibleCount === 0 ? (
                            <Empty title="Keine Treffer" text={`Kein Pfad enthält „${query}“.`} />
                        ) : (
                            <ul className="min-h-0 flex-1 overflow-y-auto p-2">
                                {groups.map(([folder, items]) => {
                                    const isCollapsed = collapsed[folder] && !query;
                                    return (
                                        <li key={folder || "/"} className="mb-1">
                                            {folder && (
                                                <button
                                                    type="button"
                                                    onClick={() => setCollapsed((c) => ({ ...c, [folder]: !c[folder] }))}
                                                    aria-expanded={!isCollapsed}
                                                    className="flex w-full cursor-pointer items-center gap-2 rounded-button px-2 py-1.5 text-left text-xs font-medium text-muted transition-colors hover:text-fg"
                                                >
                                                    <Svg size={14} className={`shrink-0 transition-transform ${isCollapsed ? "" : "rotate-90"}`}><path d="m9 6 6 6-6 6" /></Svg>
                                                    <Svg size={14} className="shrink-0"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></Svg>
                                                    <span className="min-w-0 flex-1 truncate font-mono">{folder}/</span>
                                                    <span className="tabular-nums">{items.length}</span>
                                                </button>
                                            )}
                                            {!isCollapsed && (
                                                <ul className={folder ? "ml-4 border-l border-fg/10 pl-2" : ""}>
                                                    {items.map((p) => {
                                                        const active = p === selected;
                                                        return (
                                                            <li key={p}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => select(p)}
                                                                    aria-current={active ? "true" : undefined}
                                                                    title={p}
                                                                    className={
                                                                        "flex w-full cursor-pointer items-center gap-2.5 rounded-button px-2 py-2 text-left text-sm transition-colors " +
                                                                        (active ? "bg-accent/10 text-accent" : "hover:bg-fg/[0.04]")
                                                                    }
                                                                >
                                                                    <KeyIcon className={`shrink-0 ${active ? "" : "text-muted"}`} />
                                                                    <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{splitPath(p).name}</span>
                                                                </button>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    {/* Details */}
                    <div className="vault-reveal min-w-0">
                        {selected ? (
                            <SecretDetail
                                key={`${selected}#${detailVersion}`}
                                path={selected}
                                onClose={() => select(null)}
                                onEdit={(data) => setEditing({ path: selected, data })}
                                onDelete={() => setDeleting(selected)}
                            />
                        ) : (
                            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 rounded-card border border-dashed border-fg/15 p-8 text-center">
                                <span className="grid h-12 w-12 place-items-center rounded-full bg-surface text-muted"><KeyIcon size={20} /></span>
                                <p className="text-sm font-medium">Kein Secret ausgewählt</p>
                                <p className="max-w-sm text-sm text-muted">Wähle links ein Secret, um seine Schlüssel zu sehen.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {creating && (
                <CreateSecretDrawer
                    existingPaths={paths ?? []}
                    initialFolder={creating.folder}
                    onClose={() => setCreating(null)}
                    onSaved={onSaved}
                />
            )}
            {editing && (
                <CreateSecretDrawer
                    existingPaths={paths ?? []}
                    editPath={editing.path}
                    initialData={editing.data}
                    onClose={() => setEditing(null)}
                    onSaved={onSaved}
                />
            )}
            {deleting && (
                <DeleteDialog path={deleting} onCancel={() => setDeleting(null)} onDeleted={onDeleted} />
            )}
        </section>
    );
}

/* ---------- Detail ---------- */

function SecretDetail({ path, onClose, onEdit, onDelete }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [noVersion, setNoVersion] = useState(false); // 404: aktuelle Version gelöscht
    const [revealed, setRevealed] = useState({}); // key -> true
    const [copied, setCopied] = useState(null);

    useEffect(() => {
        let cancelled = false;
        vaultService.getSecret(path)
            .then((d) => !cancelled && setData(d ?? {}))
            .catch((e) => {
                if (cancelled) return;
                if (/404/.test(e?.message)) setNoVersion(true);
                else setError(errorText(e, "Das Secret konnte nicht geladen werden."));
            });
        return () => { cancelled = true; };
    }, [path]);

    // Werte nach 60 s automatisch wieder verdecken
    useEffect(() => {
        if (!Object.keys(revealed).length) return;
        const id = setTimeout(() => setRevealed({}), 60000);
        return () => clearTimeout(id);
    }, [revealed]);

    const entries = data ? Object.entries(data) : [];
    const allRevealed = entries.length > 0 && entries.every(([k]) => revealed[k]);
    const { folder, name } = splitPath(path);

    async function copy(key, value) {
        try {
            await navigator.clipboard.writeText(asText(value));
            setCopied(key);
            setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
        } catch { /* Zwischenablage nicht verfügbar */ }
    }

    return (
        <div className="overflow-hidden rounded-card border border-fg/10 bg-bg">
            <header className="flex items-start gap-3 border-b border-fg/10 p-5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-button bg-accent/10 text-accent"><KeyIcon size={20} /></span>
                <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs text-muted">{folder ? `${folder}/` : "/"}</p>
                    <h2 className="truncate font-mono text-lg font-semibold">{name}</h2>
                    {data && <p className="mt-0.5 text-xs text-muted">{entries.length} Schlüssel</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    {entries.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setRevealed(allRevealed ? {} : Object.fromEntries(entries.map(([k]) => [k, true])))}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-button border border-fg/10 px-3 py-1.5 text-xs font-medium transition-colors hover:border-fg/25"
                        >
                            <EyeIcon off={allRevealed} /> {allRevealed ? "Alle verdecken" : "Alle anzeigen"}
                        </button>
                    )}
                    {data && (
                        <button
                            type="button"
                            onClick={() => onEdit(data)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-button border border-fg/10 px-3 py-1.5 text-xs font-medium transition-colors hover:border-fg/25"
                        >
                            <Svg size={14}><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></Svg>
                            Bearbeiten
                        </button>
                    )}
                    {(data || noVersion) && (
                        <button
                            type="button"
                            onClick={onDelete}
                            aria-label="Secret löschen"
                            title="Secret löschen"
                            className="grid h-8 w-8 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                        >
                            <TrashIcon />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Schließen"
                        className="grid h-8 w-8 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
                    >
                        <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>
                    </button>
                </div>
            </header>

            {noVersion ? (
                <div className="m-5 rounded-button border border-warning/40 bg-warning/10 p-4 text-sm">
                    <p className="font-medium text-warning">Keine aktive Version</p>
                    <p className="mt-1 text-muted">
                        Die aktuelle Version dieses Secrets wurde gelöscht. Ältere Versionen liegen noch in OpenBao und können dort
                        wiederhergestellt werden. Über den Papierkorb oben kannst du das Secret endgültig entfernen.
                    </p>
                </div>
            ) : error ? (
                <p role="alert" className="m-5 rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p>
            ) : !data ? (
                <div className="animate-pulse space-y-3 p-5">
                    {[0, 1, 2].map((i) => <div key={i} className="h-10 rounded-button bg-fg/[0.06]" />)}
                </div>
            ) : entries.length === 0 ? (
                <p className="p-5 text-sm text-muted">Dieses Secret enthält keine Schlüssel.</p>
            ) : (
                <ul className="divide-y divide-fg/5">
                    {entries.map(([key, value]) => {
                        const shown = revealed[key];
                        const text = asText(value);
                        const multiline = !isPlain(value) || text.includes("\n");
                        return (
                            <li key={key} className="grid gap-2 px-5 py-3 sm:grid-cols-[minmax(8rem,14rem)_1fr_auto] sm:items-start sm:gap-4">
                                <span className="truncate pt-1.5 font-mono text-sm font-medium" title={key}>{key}</span>
                                <div className="min-w-0">
                                    {shown ? (
                                        multiline ? (
                                            <pre className="max-h-64 overflow-auto rounded-button bg-surface/70 px-3 py-2 font-mono text-xs leading-relaxed">{text}</pre>
                                        ) : (
                                            <code className="block break-all rounded-button bg-surface/70 px-3 py-1.5 font-mono text-sm">{text || <span className="text-muted">(leer)</span>}</code>
                                        )
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setRevealed((r) => ({ ...r, [key]: true }))}
                                            className="block w-full cursor-pointer rounded-button bg-surface/70 px-3 py-1.5 text-left font-mono text-sm tracking-widest text-muted transition-colors hover:bg-surface"
                                            title="Klicken zum Anzeigen"
                                        >
                                            {MASK}
                                            {multiline && <span className="ml-2 text-[11px] tracking-normal">({isPlain(value) ? "mehrzeilig" : "Objekt"})</span>}
                                        </button>
                                    )}
                                </div>
                                <div className="flex gap-1 sm:pt-0.5">
                                    <IconButton
                                        label={shown ? "Verdecken" : "Anzeigen"}
                                        onClick={() => setRevealed((r) => ({ ...r, [key]: !r[key] }))}
                                    >
                                        <EyeIcon off={shown} />
                                    </IconButton>
                                    <IconButton label={copied === key ? "Kopiert" : "Kopieren"} onClick={() => copy(key, value)} active={copied === key}>
                                        {copied === key
                                            ? <Svg><path d="m5 12 5 5 9-10" /></Svg>
                                            : <Svg><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Svg>}
                                    </IconButton>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            {data && entries.length > 0 && (
                <p className="border-t border-fg/10 px-5 py-3 text-xs text-muted">
                    Aufgedeckte Werte werden nach 60 Sekunden automatisch wieder verdeckt.
                </p>
            )}
        </div>
    );
}

/* ---------- Löschen ---------- */

function DeleteDialog({ path, onCancel, onDeleted }) {
    const [permanent, setPermanent] = useState(true);
    const [confirmText, setConfirmText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const { name } = splitPath(path);
    const canDelete = !permanent || confirmText.trim() === name;

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && !busy && onCancel();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [busy, onCancel]);

    async function onConfirm(e) {
        e.preventDefault();
        if (!canDelete) return;
        setBusy(true);
        setError(null);
        try {
            await vaultService.deleteSecret(path, permanent);
            onDeleted(path, permanent);
        } catch (err) {
            setError(/404/.test(err?.message ?? "") ? "Das Secret existiert nicht mehr." : errorText(err, "Das Secret konnte nicht gelöscht werden."));
            setBusy(false);
        }
    }

    const option = (value, title, text) => (
        <label
            className={
                "flex cursor-pointer gap-3 rounded-button border p-3 transition-colors " +
                (permanent === value ? (value ? "border-danger/50 bg-danger/[0.06]" : "border-accent bg-accent/[0.06]") : "border-fg/10 hover:border-fg/25")
            }
        >
            <input type="radio" name="delete-mode" checked={permanent === value} onChange={() => setPermanent(value)} className="sr-only" />
            <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${permanent === value ? (value ? "border-danger" : "border-accent") : "border-fg/25"}`}>
                {permanent === value && <span className={`h-2 w-2 rounded-full ${value ? "bg-danger" : "bg-accent"}`} />}
            </span>
            <span>
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted">{text}</span>
            </span>
        </label>
    );

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Secret löschen">
            <div className="absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={() => !busy && onCancel()} />
            <form onSubmit={onConfirm} className="relative w-full max-w-md rounded-card border border-fg/10 bg-bg p-6 shadow-2xl">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-danger/10 text-danger"><TrashIcon size={18} /></span>
                <h2 className="mt-4 text-lg font-semibold tracking-tight">Secret löschen?</h2>
                <p className="mt-1 break-all font-mono text-sm text-muted">{path}</p>

                <div className="mt-4 space-y-2">
                    {option(true, "Endgültig löschen", "Entfernt das Secret mit allen Versionen. Kann nicht rückgängig gemacht werden.")}
                    {option(false, "Nur aktuelle Version löschen", "Ältere Versionen bleiben erhalten und können in OpenBao wiederhergestellt werden.")}
                </div>

                {permanent && (
                    <div className="mt-4">
                        <label htmlFor="delete-confirm" className="text-xs text-muted">
                            Zur Bestätigung <span className="font-mono font-medium text-fg">{name}</span> eingeben
                        </label>
                        <input
                            id="delete-confirm"
                            autoFocus
                            autoComplete="off"
                            spellCheck={false}
                            value={confirmText}
                            onChange={(e) => setConfirmText(e.target.value)}
                            className="mt-1.5 w-full rounded-button border border-fg/10 bg-bg px-3 py-2 font-mono text-sm outline-none transition focus:border-danger focus:ring-4 focus:ring-danger/15"
                        />
                    </div>
                )}

                {error && <p role="alert" className="mt-4 rounded-button border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

                <div className="mt-6 flex justify-end gap-2">
                    <button type="button" onClick={onCancel} disabled={busy} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
                        Abbrechen
                    </button>
                    <button
                        type="submit"
                        disabled={!canDelete || busy}
                        className="cursor-pointer rounded-button bg-danger px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {busy ? "Wird gelöscht…" : permanent ? "Endgültig löschen" : "Version löschen"}
                    </button>
                </div>
            </form>
        </div>
    );
}

function TrashIcon({ size = 16 }) {
    return <Svg size={size}><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>;
}

/* ---------- Bausteine ---------- */

function IconButton({ label, onClick, active, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            className={`grid h-8 w-8 cursor-pointer place-items-center rounded-button transition-colors ${active ? "bg-success/10 text-success" : "text-muted hover:bg-fg/[0.06] hover:text-fg"}`}
        >
            {children}
        </button>
    );
}

function Empty({ title, text, action }) {
    return (
        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <p className="text-sm font-medium">{title}</p>
            <p className="text-sm text-muted">{text}</p>
            {action}
        </div>
    );
}

function Skeleton() {
    return (
        <div className="grid animate-pulse gap-6 lg:grid-cols-[22rem_1fr]" aria-busy="true" aria-label="Lädt">
            <div className="h-96 rounded-card bg-fg/[0.06]" />
            <div className="h-64 rounded-card bg-fg/[0.06]" />
        </div>
    );
}

function Svg({ size = 16, className = "", children }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
            {children}
        </svg>
    );
}

function KeyIcon({ size = 16, className = "" }) {
    return <Svg size={size} className={className}><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5M14 9l2 2" /></Svg>;
}

function EyeIcon({ off }) {
    return (
        <Svg>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {off && <path d="M3 3l18 18" />}
        </Svg>
    );
}
