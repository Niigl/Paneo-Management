import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { storageService } from "../../Services/storageService";
import PageHeader from "../../Layout/PageHeader";
import FilePreview from "./FilePreview";
import { canPreview, extension, fileKind, formatDate, formatSize, listFolder } from "./fileUtils";

const COLUMNS = [
    { key: "name", label: "Name" },
    { key: "size", label: "Größe" },
    { key: "lastModified", label: "Geändert" },
];

export default function FileExplorer() {
    const [files, setFiles] = useState(null);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null);
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState({ by: "name", dir: 1 });
    const [busy, setBusy] = useState(null); // text while an upload/replace/delete runs
    const [dragging, setDragging] = useState(false);
    const [previewKey, setPreviewKey] = useState(null);

    // current folder lives in the URL (?path=a/b/), so back/forward and reload work
    const [params, setParams] = useSearchParams();
    const path = params.get("path") ?? "";

    const uploadInput = useRef(null);
    const replaceInput = useRef(null);
    const replaceKey = useRef(null);
    const dragDepth = useRef(0);

    const loadFiles = useCallback(() => {
        return storageService
            .collectFiles()
            .then(setFiles)
            .catch((e) => setError(e.message));
    }, []);

    useEffect(() => {
        loadFiles();
    }, [loadFiles]);

    function openFolder(folderPath) {
        setSearch("");
        setParams(folderPath ? { path: folderPath } : {});
    }

    // Runs an action with a busy text, reloads the list and reports the result.
    async function run(busyText, action, doneText) {
        setError(null);
        setNotice(null);
        setBusy(busyText);
        try {
            await action();
            setNotice(doneText);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(null);
            await loadFiles();
        }
    }

    function uploadFiles(list) {
        const selected = [...list];
        if (selected.length === 0) return;
        const label = selected.length === 1 ? `"${selected[0].name}"` : `${selected.length} Dateien`;
        run(
            `${label} wird hochgeladen …`,
            async () => {
                for (const file of selected) await storageService.uploadFile(file);
            },
            `${label} hochgeladen.`
        );
    }

    function startReplace(file) {
        replaceKey.current = file.key;
        replaceInput.current.click();
    }

    function replaceFile(e) {
        const file = e.target.files?.[0];
        const key = replaceKey.current;
        e.target.value = "";
        if (!file || !key) return;
        run(`"${key}" wird ersetzt …`, () => storageService.reupload(key, file), `"${key}" ersetzt.`);
    }

    function renameFile(file) {
        const current = file.key.slice(file.key.lastIndexOf("/") + 1);
        let name = window.prompt("Neuer Dateiname:", current)?.trim();
        if (!name || name === current) return;
        // The extension stays; add it if it was left out.
        const ext = current.includes(".") ? current.slice(current.lastIndexOf(".")) : "";
        if (!name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
        run(`"${current}" wird umbenannt …`, () => storageService.renameFile(file.key, name), `Umbenannt in "${name}".`);
    }

    function deleteFile(file) {
        if (!window.confirm(`Datei "${file.name}" wirklich löschen?`)) return;
        run(`"${file.name}" wird gelöscht …`, () => storageService.deleteFile(file.key), `"${file.name}" gelöscht.`);
    }

    // Drag & drop: dragenter/leave fire for every child, so count the depth
    function onDragEnter(e) {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
    }
    function onDragLeave() {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
    }
    function onDrop(e) {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        uploadFiles(e.dataTransfer.files);
    }

    function toggleSort(by) {
        setSort((s) => ({ by, dir: s.by === by ? -s.dir : 1 }));
    }

    const view = useMemo(() => {
        if (!files) return { folders: [], files: [] };

        const q = search.trim().toLowerCase();
        const result = q
            // search: flat over all files, the full key is the name
            ? { folders: [], files: files.filter((f) => f.key.toLowerCase().includes(q)).map((f) => ({ ...f, name: f.key })) }
            : listFolder(files, path);

        const compare = (a, b) => {
            const va = sort.by === "lastModified" ? new Date(a.lastModified ?? 0).getTime() : a[sort.by];
            const vb = sort.by === "lastModified" ? new Date(b.lastModified ?? 0).getTime() : b[sort.by];
            const r = typeof va === "string" ? va.localeCompare(vb, "de", { numeric: true }) : (va ?? 0) - (vb ?? 0);
            return r * sort.dir;
        };
        return { folders: [...result.folders].sort(compare), files: [...result.files].sort(compare) };
    }, [files, path, search, sort]);

    const totalSize = useMemo(() => (files ?? []).reduce((sum, f) => sum + (f.size ?? 0), 0), [files]);
    // the preview steps through the media files of the current view, in list order
    const previewable = useMemo(() => view.files.filter((f) => canPreview(f.name)), [view]);
    const previewIndex = previewable.findIndex((f) => f.key === previewKey);
    const closePreview = useCallback(() => setPreviewKey(null), []);
    const changePreview = useCallback((i) => setPreviewKey(previewable[i]?.key ?? null), [previewable]);

    const crumbs = path.split("/").filter(Boolean);
    const empty = view.folders.length === 0 && view.files.length === 0;

    return (
        <section>
            <PageHeader
                title="Dateien"
                description={files ? `${files.length} Dateien · ${formatSize(totalSize)}` : "Dateien im Storage verwalten."}
                actions={
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Dateien suchen"
                            aria-label="Dateien suchen"
                            className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint outline-none transition focus:border-primary focus:ring-4 focus:ring-primary-tint sm:w-64"
                        />
                        <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => uploadInput.current.click()}
                            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary shadow-sm transition hover:bg-primary-hover focus:outline-none focus:ring-4 focus:ring-primary-ring disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <UploadIcon />
                            Hochladen
                        </button>
                    </div>
                }
            />

            <input ref={uploadInput} type="file" multiple hidden onChange={(e) => { uploadFiles(e.target.files); e.target.value = ""; }} />
            <input ref={replaceInput} type="file" hidden onChange={replaceFile} />

            {/* Breadcrumb */}
            <nav aria-label="Ordner" className="mb-4 flex flex-wrap items-center gap-1 text-sm">
                <CrumbButton active={!path && !search} onClick={() => openFolder("")}>Alle Dateien</CrumbButton>
                {crumbs.map((name, i) => (
                    <span key={i} className="flex items-center gap-1">
                        <span className="text-ink-faint">/</span>
                        <CrumbButton
                            active={i === crumbs.length - 1 && !search}
                            onClick={() => openFolder(`${crumbs.slice(0, i + 1).join("/")}/`)}
                        >
                            {name}
                        </CrumbButton>
                    </span>
                ))}
                {search && <span className="ml-2 text-ink-muted">· Suchergebnisse für „{search}"</span>}
            </nav>

            {busy && <Banner className="bg-primary-tint text-primary">{busy}</Banner>}
            {notice && !busy && <Banner className="bg-surface text-ink-body border border-line" onClose={() => setNotice(null)}>{notice}</Banner>}
            {error && <Banner role="alert" className="bg-danger-bg text-danger" onClose={() => setError(null)}>{error}</Banner>}

            <div
                onDragEnter={onDragEnter}
                onDragOver={(e) => e.preventDefault()}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                className={
                    "relative overflow-hidden rounded-2xl border bg-surface shadow-sm transition " +
                    (dragging ? "border-primary ring-4 ring-primary-tint" : "border-line")
                }
            >
                {/* Column header */}
                <div className="hidden grid-cols-[minmax(0,1fr)_7rem_11rem_17rem] gap-4 border-b border-line bg-surface-subtle px-6 py-2.5 text-xs uppercase tracking-wider text-ink-muted md:grid">
                    {COLUMNS.map((c) => (
                        <button
                            key={c.key}
                            type="button"
                            onClick={() => toggleSort(c.key)}
                            className={`flex items-center gap-1 text-left uppercase tracking-wider transition hover:text-ink ${c.key === "name" ? "" : "justify-end"}`}
                        >
                            {c.label}
                            {sort.by === c.key && <span aria-hidden="true">{sort.dir === 1 ? "▲" : "▼"}</span>}
                        </button>
                    ))}
                    <span className="sr-only">Aktionen</span>
                </div>

                {!files && !error ? (
                    <p className="p-6 text-sm text-ink-muted">Loading...</p>
                ) : empty ? (
                    <EmptyState searching={!!search} onUpload={() => uploadInput.current.click()} />
                ) : (
                    <ul className="divide-y divide-line">
                        {path && !search && (
                            <Row onOpen={() => openFolder(parentOf(path))} icon={<KindIcon kind="up" />} name=".." meta="Übergeordneter Ordner" />
                        )}
                        {view.folders.map((f) => (
                            <Row
                                key={f.path}
                                onOpen={() => openFolder(f.path)}
                                icon={<KindIcon kind="folder" />}
                                name={f.name}
                                meta={`${f.count} ${f.count === 1 ? "Datei" : "Dateien"}`}
                                size={formatSize(f.size)}
                                date={formatDate(f.lastModified)}
                            />
                        ))}
                        {view.files.map((f) => (
                            <Row
                                key={f.key}
                                onOpen={canPreview(f.name) ? () => setPreviewKey(f.key) : undefined}
                                icon={<KindIcon kind={fileKind(f.name)} label={extension(f.name)} />}
                                name={f.name}
                                meta={`${formatSize(f.size)} · ${formatDate(f.lastModified)}`}
                                size={formatSize(f.size)}
                                date={formatDate(f.lastModified)}
                                actions={
                                    <>
                                        <ActionButton disabled={!!busy} onClick={() => renameFile(f)} label={`${f.name} umbenennen`}>
                                            Umbenennen
                                        </ActionButton>
                                        <ActionButton disabled={!!busy} onClick={() => startReplace(f)} label={`${f.name} ersetzen`}>
                                            Ersetzen
                                        </ActionButton>
                                        <ActionButton disabled={!!busy} danger onClick={() => deleteFile(f)} label={`${f.name} löschen`}>
                                            Löschen
                                        </ActionButton>
                                    </>
                                }
                            />
                        ))}
                    </ul>
                )}

                {dragging && (
                    <div className="pointer-events-none absolute inset-0 grid place-items-center bg-surface/85">
                        <div className="flex flex-col items-center gap-2 text-primary">
                            <UploadIcon size={32} />
                            <p className="text-sm font-semibold">Dateien hier ablegen zum Hochladen</p>
                        </div>
                    </div>
                )}
            </div>

            <p className="mt-3 text-xs text-ink-faint">
                Tipp: Dateien einfach in die Liste ziehen. Bilder, Videos und Audio öffnen sich per Klick in der Vorschau.
                Neue Dateien werden im Hauptordner mit einem eindeutigen Namen gespeichert.
            </p>

            {previewIndex !== -1 && (
                <FilePreview files={previewable} index={previewIndex} onIndexChange={changePreview} onClose={closePreview} />
            )}
        </section>
    );
}

function parentOf(path) {
    const parts = path.split("/").filter(Boolean);
    parts.pop();
    return parts.length ? `${parts.join("/")}/` : "";
}

function Row({ icon, name, meta, size, date, actions, onOpen }) {
    const nameEl = onOpen ? (
        <button type="button" onClick={onOpen} className="truncate text-left text-sm font-medium text-ink hover:text-primary focus:outline-none focus:underline">
            {name}
        </button>
    ) : (
        <p className="truncate text-sm font-medium text-ink" title={name}>{name}</p>
    );

    return (
        <li
            onDoubleClick={onOpen}
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 transition hover:bg-surface-subtle sm:px-6 md:grid-cols-[minmax(0,1fr)_7rem_11rem_17rem] ${onOpen ? "cursor-pointer" : ""}`}
        >
            <div className="flex min-w-0 items-center gap-3">
                {icon}
                <div className="flex min-w-0 flex-col">
                    {nameEl}
                    {/* on small screens size/date are shown here instead of in columns */}
                    {meta && <p className="truncate text-xs text-ink-muted md:hidden">{meta}</p>}
                </div>
            </div>
            <span className="hidden text-right text-sm text-ink-muted md:block">{size ?? ""}</span>
            <span className="hidden text-right text-sm text-ink-muted md:block">{date ?? ""}</span>
            <div className="flex justify-end gap-1">{actions}</div>
        </li>
    );
}

function ActionButton({ children, onClick, label, danger, disabled }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            className={
                "rounded-lg px-2 py-1 text-sm transition focus:outline-none focus:ring-4 focus:ring-primary-ring disabled:cursor-not-allowed disabled:opacity-50 " +
                (danger ? "text-danger hover:bg-danger-bg" : "text-ink-muted hover:bg-surface-subtle hover:text-ink")
            }
        >
            {children}
        </button>
    );
}

function CrumbButton({ children, onClick, active }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-current={active ? "page" : undefined}
            className={
                "rounded-lg px-2 py-1 transition focus:outline-none focus:ring-4 focus:ring-primary-ring " +
                (active ? "font-semibold text-ink" : "text-ink-muted hover:bg-surface hover:text-ink")
            }
        >
            {children}
        </button>
    );
}

function Banner({ children, className, onClose, role }) {
    return (
        <div role={role} className={`mb-4 flex items-start justify-between gap-4 rounded-lg px-3 py-2 text-sm ${className}`}>
            <span className="min-w-0 break-words">{children}</span>
            {onClose && (
                <button type="button" onClick={onClose} aria-label="Schließen" className="shrink-0 opacity-70 transition hover:opacity-100">
                    ✕
                </button>
            )}
        </div>
    );
}

function EmptyState({ searching, onUpload }) {
    return (
        <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-primary-tint text-primary">
                <UploadIcon size={22} />
            </span>
            <p className="text-sm font-medium text-ink">{searching ? "Keine Dateien gefunden." : "Dieser Ordner ist leer."}</p>
            {!searching && (
                <>
                    <p className="text-sm text-ink-muted">Ziehe Dateien hierher oder lade sie über den Button hoch.</p>
                    <button
                        type="button"
                        onClick={onUpload}
                        className="mt-1 rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-body shadow-sm transition hover:bg-surface-subtle focus:outline-none focus:ring-4 focus:ring-line"
                    >
                        Dateien auswählen
                    </button>
                </>
            )}
        </div>
    );
}

// ---------- Icons ----------

const KIND_STYLE = {
    folder: "bg-primary-tint text-primary",
    up: "bg-surface-subtle text-ink-muted",
    image: "bg-accent-warm text-accent-warm-strong",
    video: "bg-accent-warm text-accent-warm-strong",
    audio: "bg-accent-warm text-accent-warm-strong",
    pdf: "bg-danger-bg text-danger",
};

function KindIcon({ kind, label }) {
    const style = KIND_STYLE[kind] ?? "bg-surface-subtle text-ink-muted";
    return (
        <span className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-lg ${style}`}>
            <Svg size={18}>
                {kind === "folder" && <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />}
                {kind === "up" && <><path d="M12 19V6" /><path d="M6 11l6-6 6 6" /></>}
                {kind === "image" && <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M21 16l-5-5-8 8" /></>}
                {kind === "video" && <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="M16 10l5-3v10l-5-3" /></>}
                {kind === "audio" && <><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>}
                {kind === "archive" && <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M12 3v2M12 7v2M12 11v2" /><rect x="10.5" y="14" width="3" height="4" rx="1" /></>}
                {kind === "code" && <><path d="M8 8l-4 4 4 4" /><path d="M16 8l4 4-4 4" /></>}
                {["pdf", "sheet", "doc", "file"].includes(kind) && <><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" /><path d="M14 3v5h5" />{kind !== "file" && <path d="M8.5 13h7M8.5 16.5h5" />}</>}
            </Svg>
            {label && kind === "file" && (
                <span className="absolute -bottom-1 -right-1 rounded bg-surface px-1 text-[9px] font-bold leading-tight text-ink-muted ring-1 ring-line">
                    {label.slice(0, 4)}
                </span>
            )}
        </span>
    );
}

function UploadIcon({ size = 16 }) {
    return (
        <Svg size={size}>
            <path d="M12 16V4" />
            <path d="M7 9l5-5 5 5" />
            <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </Svg>
    );
}

function Svg({ size, children }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}
