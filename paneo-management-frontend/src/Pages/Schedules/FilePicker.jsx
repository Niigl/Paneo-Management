// src/Pages/Schedules/FilePicker.jsx
// Auswahl von S3-Dateien (Keys) für einen Zeitplan.
import { useMemo, useState } from "react";
import { storageService } from "../../Services/storageService";
import { extension, fileKind, formatSize } from "../FileExplorer/fileUtils";
import { baseName } from "./scheduleUtils";

const KIND_FILTERS = [
    { key: "all", label: "Alle" },
    { key: "image", label: "Bilder" },
    { key: "video", label: "Videos" },
    { key: "audio", label: "Audio" },
    { key: "other", label: "Sonstige" },
];

const KIND_STYLE = {
    image: "bg-accent/15 text-accent",
    video: "bg-danger/15 text-danger",
    audio: "bg-success/15 text-success",
    pdf: "bg-danger/15 text-danger",
};

const folderOf = (key) => (key.includes("/") ? key.slice(0, key.lastIndexOf("/")) : "");
const kindGroup = (key) => {
    const k = fileKind(key);
    return ["image", "video", "audio"].includes(k) ? k : "other";
};

// Kleines Vorschaubild bzw. Typ-Badge für einen Key
export function FileThumb({ fileKey, size = "h-10 w-10", missing }) {
    const [failed, setFailed] = useState(false);
    const kind = fileKind(fileKey);

    if (!missing && kind === "image" && !failed) {
        return (
            <img
                src={storageService.viewUrl(fileKey)}
                alt=""
                loading="lazy"
                onError={() => setFailed(true)}
                className={`${size} shrink-0 rounded-button bg-surface object-cover`}
            />
        );
    }
    return (
        <span className={`${size} grid shrink-0 place-items-center rounded-button text-[10px] font-semibold ${missing ? "bg-warning/15 text-warning" : KIND_STYLE[kind] ?? "bg-surface text-muted"}`}>
            {missing ? "?" : extension(fileKey).slice(0, 4) || "FILE"}
        </span>
    );
}

export default function FilePicker({ files, error, value, onChange }) {
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState("all");
    const [onlySelected, setOnlySelected] = useState(false);

    // Ordner-Platzhalter ("a/b/") ausblenden
    const all = useMemo(() => files.filter((f) => f.key && !f.key.endsWith("/")), [files]);
    const known = useMemo(() => new Set(all.map((f) => f.key)), [all]);
    const missing = value.filter((k) => !known.has(k));

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return all
            .filter((f) =>
                (kind === "all" || kindGroup(f.key) === kind) &&
                (!onlySelected || value.includes(f.key)) &&
                (!q || f.key.toLowerCase().includes(q)))
            .sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified));
    }, [all, kind, onlySelected, query, value]);

    const toggle = (key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);

    if (error) {
        return <p className="rounded-button bg-surface/60 px-3 py-2.5 text-sm text-muted">{error}</p>;
    }

    return (
        <div className="space-y-3">
            {(value.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                    {value.map((k) => {
                        const isMissing = !known.has(k);
                        return (
                            <span
                                key={k}
                                title={isMissing ? `${k} – nicht mehr im Speicher` : k}
                                className={`inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pl-2.5 pr-1 text-xs ${isMissing ? "bg-warning/15 text-warning" : "bg-accent/10 text-accent"}`}
                            >
                                <span className="truncate">{baseName(k)}</span>
                                <button
                                    type="button"
                                    onClick={() => toggle(k)}
                                    aria-label={`${baseName(k)} entfernen`}
                                    className="grid h-4 w-4 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-fg/10"
                                >
                                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                                </button>
                            </span>
                        );
                    })}
                </div>
            )}
            {missing.length > 0 && (
                <p className="text-xs text-warning">
                    {missing.length === 1 ? "Eine Datei ist" : `${missing.length} Dateien sind`} nicht mehr im Speicher – entferne sie, sonst lehnt der Server das Speichern ab.
                </p>
            )}

            {all.length === 0 ? (
                <p className="rounded-button bg-surface/60 px-3 py-2.5 text-sm text-muted">
                    Noch keine Dateien hochgeladen. Lade sie unter „Dateien“ hoch.
                </p>
            ) : (
                <div className="overflow-hidden rounded-button border border-fg/10">
                    <div className="space-y-2 border-b border-fg/10 p-2">
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Dateien durchsuchen"
                            className="w-full bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted/70"
                        />
                        <div className="flex flex-wrap items-center gap-1">
                            {KIND_FILTERS.map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    onClick={() => setKind(f.key)}
                                    className={
                                        "cursor-pointer rounded-full px-2.5 py-0.5 text-xs transition-colors " +
                                        (kind === f.key ? "bg-fg/[0.08] font-medium text-fg" : "text-muted hover:text-fg")
                                    }
                                >
                                    {f.label}
                                </button>
                            ))}
                            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                                <input
                                    type="checkbox"
                                    checked={onlySelected}
                                    onChange={(e) => setOnlySelected(e.target.checked)}
                                    className="accent-[var(--accent)]"
                                />
                                Nur ausgewählte
                            </label>
                        </div>
                    </div>

                    <ul className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto p-1">
                        {visible.map((f) => {
                            const checked = value.includes(f.key);
                            const folder = folderOf(f.key);
                            return (
                                <li key={f.key}>
                                    <label
                                        title={f.key}
                                        className={
                                            "flex cursor-pointer items-center gap-3 rounded-button border p-2 transition-colors " +
                                            (checked ? "border-accent bg-accent/[0.06]" : "border-transparent hover:bg-fg/[0.03]")
                                        }
                                    >
                                        <input type="checkbox" checked={checked} onChange={() => toggle(f.key)} className="sr-only" />
                                        <FileThumb fileKey={f.key} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm">{baseName(f.key)}</span>
                                            <span className="block truncate text-[11px] text-muted">
                                                {folder ? `${folder} · ` : ""}{formatSize(f.size)}
                                            </span>
                                        </span>
                                        <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors ${checked ? "border-accent bg-accent text-bg" : "border-fg/25"}`}>
                                            {checked && (
                                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
                                            )}
                                        </span>
                                    </label>
                                </li>
                            );
                        })}
                        {visible.length === 0 && (
                            <li className="col-span-full px-3 py-6 text-center text-sm text-muted">Keine Treffer</li>
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
}
