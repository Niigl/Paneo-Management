// src/Pages/Schedules/ContentEditor.jsx
// Vollbild-Editor für den Inhalt eines Zeitplans: Layout wählen, Dateien per Klick oder
// Drag & Drop auf Bereiche des Monitors legen, je Bereich „Einzeln“ oder „Diashow“.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { storageService } from "../../Services/storageService";
import { formatSize } from "../FileExplorer/fileUtils";
import FileThumb from "./FileThumb";
import PdfPage from "./PdfPage";
import { baseName } from "./scheduleUtils";
import {
    LAYOUTS, MAX_ITEMS, MEDIA_LABEL, addToZone, applyLayout, contentProblems, findDividers, formatPercent,
    formatSeconds, isCustomized, mediaKind, moveDivider, screenOptions, slideshowLength, zoneLabel,
} from "./contentModel";

const DRAG_TYPE = "application/x-paneo-file";
const FIT_CLASS = { Contain: "object-contain", Cover: "object-cover", Stretch: "object-fill" };
const FITS = [
    { key: "Contain", label: "Einpassen" },
    { key: "Cover", label: "Füllen" },
    { key: "Stretch", label: "Strecken" },
];
const KIND_FILTERS = [
    { key: "all", label: "Alle" },
    { key: "image", label: "Bilder" },
    { key: "video", label: "Videos" },
    { key: "pdf", label: "PDF" },
];
const ratioKey = (s) => (s.width / s.height).toFixed(2);

export default function ContentEditor({ content, devices, files, filesError, onChange, onClose }) {
    const [selected, setSelected] = useState(0);
    const [playing, setPlaying] = useState(false);
    const screens = useMemo(() => screenOptions(devices), [devices]);
    const [screenId, setScreenId] = useState(() => screens[0].id);
    const screen = screens.find((s) => s.id === screenId) ?? screens[0];
    const mixedRatios = new Set(screens.filter((s) => !s.generic).map(ratioKey)).size > 1;

    const media = useMemo(() => files.filter((f) => f.key && !f.key.endsWith("/") && mediaKind(f.key)), [files]);
    const known = useMemo(() => new Set(files.map((f) => f.key)), [files]);
    const problems = contentProblems(content, filesError ? null : known);

    const zoneIndex = Math.min(selected, content.zones.length - 1);
    const customized = isCustomized(content);
    const zone = content.zones[zoneIndex];

    const rootRef = useRef(null);
    useLayoutEffect(() => {
        const ctx = gsap.context(() => {
            gsap.fromTo(".editor-panel", { opacity: 0, scale: 0.98 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power2.out" });
        }, rootRef);
        return () => ctx.revert();
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [onClose]);

    const setZone = (i, patch) =>
        onChange({ ...content, zones: content.zones.map((z, j) => (j === i ? { ...z, ...(typeof patch === "function" ? patch(z) : patch) } : z)) });

    const addFile = (i, key) => setZone(i, (z) => addToZone(z, key));

    const setItem = (id, patch) =>
        setZone(zoneIndex, (z) => ({ items: z.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));

    const removeItem = (id) => setZone(zoneIndex, (z) => ({ items: z.items.filter((it) => it.id !== id) }));

    const moveItem = (from, to) =>
        setZone(zoneIndex, (z) => {
            if (to < 0 || to >= z.items.length || from === to) return {};
            const items = [...z.items];
            const [it] = items.splice(from, 1);
            items.splice(to, 0, it);
            return { items };
        });

    const setMode = (mode) =>
        setZone(zoneIndex, (z) => ({
            mode,
            items: mode === "Slideshow"
                ? z.items.map((it) => ({ ...it, durationSeconds: it.durationSeconds ?? (mediaKind(it.fileKey) === "video" ? null : 10) }))
                : z.items,
        }));

    return (
        <div ref={rootRef} className="fixed inset-0 z-[60] flex bg-[#0d1b2a]/60 p-0 backdrop-blur-sm lg:p-6" role="dialog" aria-modal="true" aria-label="Inhalt gestalten">
            <div className="editor-panel flex min-h-0 w-full flex-col overflow-hidden bg-bg shadow-2xl lg:rounded-card">
                {/* Kopfzeile */}
                <header className="flex flex-wrap items-center gap-3 border-b border-fg/10 px-5 py-3">
                    <div className="mr-auto min-w-0">
                        <h2 className="text-base font-semibold tracking-tight">Inhalt gestalten</h2>
                        <p className="text-xs text-muted">Lege fest, was auf dem Monitor wo und wie lange angezeigt wird.</p>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-muted">
                        Vorschau für
                        <select
                            value={screen.id}
                            onChange={(e) => setScreenId(e.target.value)}
                            className="max-w-64 rounded-button border border-fg/10 bg-bg px-2 py-1.5 text-xs text-fg outline-none focus:border-accent"
                        >
                            {screens.map((s) => (
                                <option key={s.id} value={s.id}>{s.label} ({s.detail})</option>
                            ))}
                        </select>
                    </label>
                    <button
                        type="button"
                        onClick={() => setPlaying((p) => !p)}
                        className={
                            "inline-flex cursor-pointer items-center gap-1.5 rounded-button border px-3 py-1.5 text-xs font-medium transition-colors " +
                            (playing ? "border-accent bg-accent/10 text-accent" : "border-fg/10 text-muted hover:border-fg/25 hover:text-fg")
                        }
                    >
                        {playing ? <StopIcon /> : <PlayIcon />} {playing ? "Vorschau stoppen" : "Vorschau abspielen"}
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="cursor-pointer rounded-button bg-primary px-4 py-1.5 text-sm font-medium text-primary-fg hover:opacity-90"
                    >
                        Fertig
                    </button>
                </header>

                <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[11rem_1fr] md:overflow-hidden xl:grid-cols-[11rem_1fr_24rem]">
                    {/* Layouts */}
                    <aside className="border-b border-fg/10 p-3 md:overflow-y-auto md:border-b-0 md:border-r">
                        <p className="mb-2 px-1 text-[11px] font-medium uppercase tracking-wider text-muted">Layout</p>
                        <div className="grid grid-cols-4 gap-2 md:grid-cols-1">
                            {LAYOUTS.map((l) => {
                                const active = l.key === content.layout;
                                return (
                                    <button
                                        key={l.key}
                                        type="button"
                                        onClick={() => {
                                            onChange(applyLayout(content, l.key));
                                            setSelected((s) => Math.min(s, l.zones.length - 1));
                                        }}
                                        className={
                                            "cursor-pointer rounded-button border p-2 text-left transition-colors " +
                                            (active ? "border-accent bg-accent/[0.06]" : "border-fg/10 hover:border-fg/25")
                                        }
                                    >
                                        <span className="relative block aspect-video w-full rounded-sm bg-fg/[0.06]">
                                            {l.zones.map((z, i) => (
                                                <span
                                                    key={i}
                                                    className={`absolute rounded-[2px] border ${active ? "border-accent/60 bg-accent/25" : "border-fg/15 bg-fg/10"}`}
                                                    style={{ left: `calc(${z.x}% + 2px)`, top: `calc(${z.y}% + 2px)`, width: `calc(${z.width}% - 4px)`, height: `calc(${z.height}% - 4px)` }}
                                                />
                                            ))}
                                        </span>
                                        <span className={`mt-1.5 block truncate text-[11px] ${active ? "font-medium text-accent" : "text-muted"}`}>
                                            {l.label}{active && customized ? " · angepasst" : ""}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        {customized && (
                            <button
                                type="button"
                                onClick={() => onChange(applyLayout(content, content.layout))}
                                className="mt-3 w-full cursor-pointer rounded-button border border-fg/10 px-2 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-fg/25 hover:text-fg"
                            >
                                Aufteilung zurücksetzen
                            </button>
                        )}
                        <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted">
                            Beim Layoutwechsel bleiben die Dateien erhalten und überzählige landen im letzten Bereich.
                        </p>
                    </aside>

                    {/* Monitor */}
                    <section className="flex min-h-[22rem] min-w-0 flex-col bg-surface/40 p-4 md:min-h-0">
                        <Monitor
                            screen={screen}
                            content={content}
                            selected={zoneIndex}
                            playing={playing}
                            problems={problems}
                            onSelect={setSelected}
                            onDropFile={addFile}
                            onZones={(zones) => onChange({ ...content, zones })}
                        />
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted">
                            <span>{screen.detail}</span>
                            {mixedRatios && (
                                <span className="text-warning">Die Geräte haben unterschiedliche Seitenverhältnisse – der Inhalt wird je Display skaliert.</span>
                            )}
                            {problems.count > 0
                                ? <span className="text-danger">{problems.count === 1 ? "1 Problem" : `${problems.count} Probleme`}</span>
                                : <span className="text-success">Bereit</span>}
                        </div>
                    </section>

                    {/* Bereich + Dateien */}
                    <aside className="flex min-h-0 flex-col border-t border-fg/10 md:col-span-2 xl:col-span-1 xl:border-l xl:border-t-0">
                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                            <ZonePanel
                                zone={zone}
                                index={zoneIndex}
                                problems={problems.zones[zoneIndex]}
                                known={filesError ? null : known}
                                onMode={setMode}
                                onItem={setItem}
                                onRemove={removeItem}
                                onMove={moveItem}
                            />
                            <Library
                                files={media}
                                error={filesError}
                                target={zoneLabel(zoneIndex)}
                                full={zone.items.length >= MAX_ITEMS}
                                onAdd={(key) => addFile(zoneIndex, key)}
                            />
                        </div>
                    </aside>
                </div>
            </div>
        </div>
    );
}

// --- Monitor mit Bereichen ---------------------------------------------------------------

function Monitor({ screen, content, selected, playing, problems, onSelect, onDropFile, onZones }) {
    const boxRef = useRef(null);
    const screenRef = useRef(null);
    const [box, setBox] = useState({ width: 0, height: 0 });
    const [dragOver, setDragOver] = useState(null);

    useEffect(() => {
        const el = boxRef.current;
        const ro = new ResizeObserver(([e]) => setBox({ width: e.contentRect.width, height: e.contentRect.height }));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const bezel = 12;
    const ratio = screen.width / screen.height;
    const availW = Math.max(0, box.width - 2 * bezel);
    const availH = Math.max(0, box.height - 2 * bezel - 18); // Platz für den Standfuß
    const w = Math.min(availW, availH * ratio);
    const h = w / ratio;

    return (
        <div ref={boxRef} className="relative grid min-h-0 flex-1 place-items-center">
            {w > 0 && (
                <div className="flex flex-col items-center">
                    <div className="rounded-xl bg-[#0d1b2a] shadow-xl" style={{ padding: bezel }}>
                        <div ref={screenRef} className="relative overflow-hidden bg-black" style={{ width: w, height: h }}>
                            {content.zones.map((z, i) => {
                                const isSel = i === selected;
                                const hasProblem = problems.zones[i]?.length > 0;
                                return (
                                    <button
                                        key={z.id}
                                        type="button"
                                        onClick={() => onSelect(i)}
                                        onDragOver={(e) => {
                                            if (e.dataTransfer.types.includes(DRAG_TYPE)) {
                                                e.preventDefault();
                                                e.dataTransfer.dropEffect = "copy";
                                                setDragOver(i);
                                            }
                                        }}
                                        onDragLeave={() => setDragOver((d) => (d === i ? null : d))}
                                        onDrop={(e) => {
                                            const key = e.dataTransfer.getData(DRAG_TYPE);
                                            setDragOver(null);
                                            if (key) {
                                                e.preventDefault();
                                                onDropFile(i, key);
                                                onSelect(i);
                                            }
                                        }}
                                        aria-label={`${zoneLabel(i)} auswählen`}
                                        aria-pressed={isSel}
                                        className="group absolute cursor-pointer overflow-hidden text-left"
                                        style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.width}%`, height: `${z.height}%` }}
                                    >
                                        <ZonePlayer zone={z} playing={playing} />
                                        <span
                                            className={
                                                "pointer-events-none absolute inset-0 transition-colors " +
                                                (dragOver === i
                                                    ? "bg-accent/30 ring-4 ring-inset ring-accent"
                                                    : isSel
                                                        ? "ring-2 ring-inset ring-accent"
                                                        : "ring-1 ring-inset ring-white/20 group-hover:ring-white/50")
                                            }
                                        />
                                        <span className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1">
                                            <span className={`grid h-5 min-w-5 place-items-center rounded px-1 text-[10px] font-semibold ${isSel ? "bg-accent text-bg" : "bg-black/60 text-white"}`}>{i + 1}</span>
                                            {z.items.length > 0 && (
                                                <span className="rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                                                    {z.mode === "Slideshow" ? `Diashow · ${z.items.length}` : "Einzeln"}
                                                </span>
                                            )}
                                            {hasProblem && <span className="grid h-5 w-5 place-items-center rounded bg-danger text-[11px] font-bold text-white">!</span>}
                                        </span>
                                    </button>
                                );
                            })}
                            <Dividers zones={content.zones} screenRef={screenRef} onZones={onZones} />
                        </div>
                    </div>
                    <div className="h-3 w-16 bg-[#0d1b2a]/80" />
                    <div className="h-1.5 w-32 rounded-full bg-[#0d1b2a]/80" />
                </div>
            )}
        </div>
    );
}

// Ziehbare Trennlinien zwischen den Bereichen (Maus/Touch, Pfeiltasten: 1 %, mit Umschalt 5 %)
function Dividers({ zones, screenRef, onZones }) {
    const dividers = findDividers(zones);
    const [drag, setDrag] = useState(null); // { divider, zones } – Stand beim Drag-Start

    // Sicherheitsnetz: Ziehen endet auch, wenn das Loslassen außerhalb ankommt
    useEffect(() => {
        if (!drag) return;
        const end = () => setDrag(null);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        return () => {
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
        };
    }, [drag]);

    const pointerPos = (e, orientation) => {
        const r = screenRef.current.getBoundingClientRect();
        return orientation === "v" ? ((e.clientX - r.left) / r.width) * 100 : ((e.clientY - r.top) / r.height) * 100;
    };

    return dividers.map((d) => {
        const v = d.orientation === "v";
        const active = drag?.divider.id === d.id;
        const P = v ? "x" : "y";
        const S = v ? "width" : "height";
        const left = zones[d.before[0]][S];
        const right = zones[d.after[0]][P] + zones[d.after[0]][S] - d.pos;
        const style = v
            ? { left: `${d.pos}%`, top: `${d.start}%`, height: `${d.end - d.start}%`, width: 14, marginLeft: -7 }
            : { top: `${d.pos}%`, left: `${d.start}%`, width: `${d.end - d.start}%`, height: 14, marginTop: -7 };

        return (
            <div
                key={d.id}
                role="separator"
                tabIndex={0}
                aria-orientation={v ? "vertical" : "horizontal"}
                aria-label={v ? "Senkrechte Trennlinie verschieben" : "Waagrechte Trennlinie verschieben"}
                aria-valuemin={Math.round(d.min)}
                aria-valuemax={Math.round(d.max)}
                aria-valuenow={Math.round(d.pos)}
                title="Ziehen, um die Aufteilung zu ändern"
                onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag({ divider: d, zones });
                }}
                onPointerMove={(e) => {
                    if (!active) return;
                    onZones(moveDivider(drag.zones, drag.divider, pointerPos(e, d.orientation)));
                }}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
                onLostPointerCapture={() => setDrag(null)}
                onKeyDown={(e) => {
                    const step = (e.shiftKey ? 5 : 1) * ({ ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key] ?? 0);
                    if (!step) return;
                    e.preventDefault();
                    onZones(moveDivider(zones, d, d.pos + step));
                }}
                className={`group/div absolute z-10 touch-none outline-none ${v ? "cursor-col-resize" : "cursor-row-resize"}`}
                style={style}
            >
                <span
                    className={
                        "pointer-events-none absolute transition-colors " +
                        (v ? "inset-y-0 left-1/2 w-0.5 -translate-x-1/2 " : "inset-x-0 top-1/2 h-0.5 -translate-y-1/2 ") +
                        (active ? "bg-accent" : "bg-transparent group-hover/div:bg-accent/80 group-focus-visible/div:bg-accent")
                    }
                />
                <span
                    className={
                        "pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow transition-colors " +
                        (v ? "h-8 w-1.5 " : "h-1.5 w-8 ") +
                        (active ? "bg-accent" : "bg-white/70 group-hover/div:bg-accent group-focus-visible/div:bg-accent")
                    }
                />
                {active && (
                    <span className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-accent px-2 py-1 text-[11px] font-medium tabular-nums text-bg shadow-lg">
                        {formatPercent(left)} {v ? "|" : "/"} {formatPercent(right)}
                    </span>
                )}
            </div>
        );
    });
}

// Kleine, statische Monitor-Vorschau (Drawer, Detailansicht)
export function ScreenPreview({ content, width = 16, height = 9, className = "" }) {
    return (
        <div className={`rounded-lg bg-[#0d1b2a] p-1.5 ${className}`}>
            <div className="relative w-full overflow-hidden bg-black" style={{ aspectRatio: `${width} / ${height}` }}>
                {content.zones.map((z) => (
                    <span
                        key={z.id}
                        className="absolute overflow-hidden ring-1 ring-inset ring-white/15"
                        style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.width}%`, height: `${z.height}%` }}
                    >
                        <ZonePlayer zone={z} playing={false} compact />
                    </span>
                ))}
            </div>
        </div>
    );
}

// Zeigt den Inhalt einer Zone; mit playing läuft die Diashow (Videos bis zum Ende bzw. Dauer, PDF-Seiten blättern)
// Neuer key bei Änderungen -> Wiedergabe startet von vorn
export function ZonePlayer({ zone, playing, compact }) {
    const itemsKey = zone.items.map((i) => `${i.id}:${i.durationSeconds}:${i.pdfPageSeconds}`).join("|");
    return <ZonePlayback key={`${playing}|${zone.mode}|${itemsKey}`} zone={zone} playing={playing} compact={compact} />;
}

function ZonePlayback({ zone, playing, compact }) {
    const [index, setIndex] = useState(0);
    const [page, setPage] = useState(1);
    const items = zone.items;
    const item = items[Math.min(index, items.length - 1)];

    const next = useCallback(() => {
        setPage(1);
        setIndex((i) => (items.length ? (i + 1) % items.length : 0));
    }, [items.length]);

    // Nächstes Element nach Ablauf der Dauer (Videos ohne Dauer: onEnded)
    useEffect(() => {
        if (!playing || zone.mode !== "Slideshow" || !item || items.length < 2) return;
        if (!item.durationSeconds) return;
        const t = setTimeout(next, item.durationSeconds * 1000);
        return () => clearTimeout(t);
    }, [playing, zone.mode, item, items.length, next]);

    // PDF-Seiten blättern
    useEffect(() => {
        if (!playing || !item?.pdfPageSeconds || mediaKind(item.fileKey) !== "pdf") return;
        const t = setInterval(() => setPage((p) => p + 1), item.pdfPageSeconds * 1000);
        return () => clearInterval(t);
    }, [playing, item]);

    if (!item) {
        return (
            <span className="grid h-full w-full place-items-center border border-dashed border-white/25 bg-white/[0.04] p-2 text-center text-[11px] text-white/60">
                {compact ? "leer" : "Datei hierher ziehen oder rechts hinzufügen"}
            </span>
        );
    }

    const singleVideoEnds = zone.mode === "Slideshow" && items.length > 1 && !item.durationSeconds;
    return (
        <span className="block h-full w-full">
            <MediaView
                key={`${item.id}-${playing}`}
                item={item}
                playing={playing}
                page={page}
                loop={!singleVideoEnds}
                onEnded={singleVideoEnds ? next : undefined}
            />
            {playing && zone.mode === "Slideshow" && items.length > 1 && (
                <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] tabular-nums text-white">
                    {index + 1}/{items.length}
                </span>
            )}
        </span>
    );
}

function MediaView({ item, playing, page, loop, onEnded }) {
    const kind = mediaKind(item.fileKey);
    const url = storageService.viewUrl(item.fileKey);
    const fit = FIT_CLASS[item.fit] ?? FIT_CLASS.Contain;
    const [failed, setFailed] = useState(false);

    // Nicht ladbare Datei in der laufenden Diashow überspringen, sonst bleibt sie hängen
    useEffect(() => {
        if (!(failed || !kind) || !playing || !onEnded) return;
        const t = setTimeout(onEnded, 2000);
        return () => clearTimeout(t);
    }, [failed, kind, playing, onEnded]);

    if (failed || !kind) {
        return <span className="grid h-full w-full place-items-center text-[11px] text-warning">{baseName(item.fileKey)} – nicht verfügbar</span>;
    }
    if (kind === "image") {
        return <img src={url} alt="" draggable={false} onError={() => setFailed(true)} className={`h-full w-full ${fit}`} />;
    }
    if (kind === "video") {
        return (
            <video
                src={playing ? url : `${url}#t=0.1`}
                muted
                playsInline
                autoPlay={playing}
                loop={playing && loop}
                preload="metadata"
                onEnded={onEnded}
                onError={() => setFailed(true)}
                className={`h-full w-full ${fit}`}
            />
        );
    }
    return <PdfPage url={url} page={page} fit={item.fit} />;
}

// --- Bereich bearbeiten --------------------------------------------------------------------

function ZonePanel({ zone, index, problems, known, onMode, onItem, onRemove, onMove }) {
    const [dragFrom, setDragFrom] = useState(null);
    const { seconds, openEnded } = slideshowLength(zone);
    const slideshow = zone.mode === "Slideshow";

    return (
        <section>
            <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{zoneLabel(index)}</h3>
                <span className="text-xs text-muted">
                    {zone.items.length === 0 ? "leer" : zone.items.length === 1 ? "1 Datei" : `${zone.items.length} Dateien`}
                </span>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-button bg-surface/70 p-1">
                {[
                    { key: "Single", label: "Einzeln", hint: "Eine Datei, bleibt stehen" },
                    { key: "Slideshow", label: "Diashow", hint: "Mehrere Dateien im Wechsel" },
                ].map((m) => (
                    <button
                        key={m.key}
                        type="button"
                        title={m.hint}
                        onClick={() => onMode(m.key)}
                        className={
                            "cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium transition-colors " +
                            (zone.mode === m.key ? "bg-bg text-fg shadow-sm" : "text-muted hover:text-fg")
                        }
                    >
                        {m.label}
                    </button>
                ))}
            </div>
            <p className="mt-2 text-xs text-muted">
                {slideshow
                    ? <>Die Dateien laufen nacheinander in Schleife – Bilder, Videos und PDFs gemischt.{zone.items.length > 0 && <> Ein Durchlauf: <span className="text-fg">{formatSeconds(seconds)}{openEnded && " + Videolänge"}</span>.</>}</>
                    : "Die Datei bleibt stehen, bis der Inhalt endet. Videos laufen in Schleife."}
            </p>

            {zone.items.length > 0 && (
                <ol className="mt-3 space-y-2">
                    {zone.items.map((it, i) => {
                        const kind = mediaKind(it.fileKey);
                        const missing = known && !known.has(it.fileKey);
                        return (
                            <li
                                key={it.id}
                                draggable
                                onDragStart={(e) => {
                                    setDragFrom(i);
                                    e.dataTransfer.effectAllowed = "move";
                                }}
                                onDragOver={(e) => dragFrom !== null && e.preventDefault()}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    if (dragFrom !== null) onMove(dragFrom, i);
                                    setDragFrom(null);
                                }}
                                onDragEnd={() => setDragFrom(null)}
                                className={`rounded-button border p-2 transition-colors ${dragFrom === i ? "border-accent opacity-60" : "border-fg/10"}`}
                            >
                                <div className="flex items-center gap-2">
                                    <span className="cursor-grab text-muted" title="Ziehen zum Sortieren"><GripIcon /></span>
                                    {slideshow && <span className="w-4 text-center text-[11px] tabular-nums text-muted">{i + 1}</span>}
                                    <FileThumb fileKey={it.fileKey} size="h-9 w-9" missing={missing} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm" title={it.fileKey}>{baseName(it.fileKey)}</span>
                                        <span className={`block text-[11px] ${missing ? "text-warning" : "text-muted"}`}>
                                            {missing ? "nicht mehr im Speicher" : MEDIA_LABEL[kind] ?? "nicht anzeigbar"}
                                        </span>
                                    </span>
                                    {slideshow && (
                                        <span className="flex flex-col">
                                            <IconButton label="Nach oben" disabled={i === 0} onClick={() => onMove(i, i - 1)}><ChevronIcon up /></IconButton>
                                            <IconButton label="Nach unten" disabled={i === zone.items.length - 1} onClick={() => onMove(i, i + 1)}><ChevronIcon /></IconButton>
                                        </span>
                                    )}
                                    <IconButton label="Entfernen" danger onClick={() => onRemove(it.id)}><TrashIcon /></IconButton>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 pl-6 text-xs">
                                    {slideshow && (
                                        kind === "video" ? (
                                            <label className="flex items-center gap-1.5 text-muted">
                                                <select
                                                    value={it.durationSeconds == null ? "end" : "fixed"}
                                                    onChange={(e) => onItem(it.id, { durationSeconds: e.target.value === "end" ? null : 30 })}
                                                    className={SMALL_INPUT}
                                                >
                                                    <option value="end">Bis Videoende</option>
                                                    <option value="fixed">Feste Dauer</option>
                                                </select>
                                                {it.durationSeconds != null && <SecondsInput value={it.durationSeconds} onChange={(v) => onItem(it.id, { durationSeconds: v })} />}
                                            </label>
                                        ) : (
                                            <label className="flex items-center gap-1.5 text-muted">
                                                Dauer
                                                <SecondsInput value={it.durationSeconds} onChange={(v) => onItem(it.id, { durationSeconds: v })} />
                                            </label>
                                        )
                                    )}
                                    <select
                                        aria-label="Darstellung"
                                        value={it.fit}
                                        onChange={(e) => onItem(it.id, { fit: e.target.value })}
                                        className={SMALL_INPUT}
                                    >
                                        {FITS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                                    </select>
                                    {kind === "pdf" && (
                                        <label className="flex items-center gap-1.5 text-muted">
                                            <input
                                                type="checkbox"
                                                checked={it.pdfPageSeconds != null}
                                                onChange={(e) => onItem(it.id, { pdfPageSeconds: e.target.checked ? 5 : null })}
                                                className="accent-[var(--accent)]"
                                            />
                                            Seiten blättern
                                            {it.pdfPageSeconds != null && (
                                                <><span>alle</span> <SecondsInput value={it.pdfPageSeconds} max={3600} onChange={(v) => onItem(it.id, { pdfPageSeconds: v })} /></>
                                            )}
                                        </label>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}

            {problems?.length > 0 && (
                <ul className="mt-3 space-y-1 rounded-button border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                    {problems.map((p) => <li key={p}>{p}</li>)}
                </ul>
            )}
        </section>
    );
}

const SMALL_INPUT =
    "rounded-md border border-fg/10 bg-bg px-1.5 py-1 text-xs text-fg outline-none focus:border-accent";

function SecondsInput({ value, onChange, max = 86400 }) {
    return (
        <span className="inline-flex items-center gap-1">
            <input
                type="number"
                min={1}
                max={max}
                value={value ?? ""}
                onChange={(e) => onChange(e.target.value === "" ? null : Math.round(Number(e.target.value)))}
                className={`w-16 text-right tabular-nums ${SMALL_INPUT}`}
            />
            <span className="text-muted">s</span>
        </span>
    );
}

// --- Dateibibliothek -----------------------------------------------------------------------

function Library({ files, error, target, full, onAdd }) {
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState("all");

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return files
            .filter((f) => (kind === "all" || mediaKind(f.key) === kind) && (!q || f.key.toLowerCase().includes(q)))
            .sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified));
    }, [files, kind, query]);

    return (
        <section className="border-t border-fg/10 pt-4">
            <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">Dateien</h3>
                <span className="text-[11px] text-muted">Klicken oder auf den Monitor ziehen</span>
            </div>
            {error ? (
                <p className="rounded-button bg-surface/60 px-3 py-2.5 text-sm text-muted">{error}</p>
            ) : files.length === 0 ? (
                <p className="rounded-button bg-surface/60 px-3 py-2.5 text-sm text-muted">
                    Noch keine Bilder, Videos oder PDFs vorhanden. Lade sie unter „Dateien“ hoch.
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
                        <div className="flex flex-wrap gap-1">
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
                        </div>
                    </div>
                    <ul className="max-h-80 space-y-0.5 overflow-y-auto p-1">
                        {visible.map((f) => (
                            <li
                                key={f.key}
                                draggable
                                onDragStart={(e) => {
                                    e.dataTransfer.setData(DRAG_TYPE, f.key);
                                    e.dataTransfer.effectAllowed = "copy";
                                }}
                                className="flex cursor-grab items-center gap-2 rounded-button p-1.5 hover:bg-fg/[0.03]"
                                title={f.key}
                            >
                                <FileThumb fileKey={f.key} size="h-9 w-9" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm">{baseName(f.key)}</span>
                                    <span className="block truncate text-[11px] text-muted">{MEDIA_LABEL[mediaKind(f.key)]} · {formatSize(f.size)}</span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onAdd(f.key)}
                                    disabled={full}
                                    title={`Zu ${target} hinzufügen`}
                                    aria-label={`${baseName(f.key)} zu ${target} hinzufügen`}
                                    className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md border border-fg/10 text-muted transition-colors hover:border-accent hover:bg-accent/10 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <PlusIcon />
                                </button>
                            </li>
                        ))}
                        {visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Keine Treffer</li>}
                    </ul>
                </div>
            )}
        </section>
    );
}

// --- Kleinteile ----------------------------------------------------------------------------

function IconButton({ label, onClick, disabled, danger, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            title={label}
            className={
                "grid h-6 w-6 cursor-pointer place-items-center rounded-md text-muted transition-colors disabled:cursor-default disabled:opacity-30 " +
                (danger ? "hover:bg-danger/10 hover:text-danger" : "hover:bg-fg/[0.06] hover:text-fg")
            }
        >
            {children}
        </button>
    );
}

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" };
const PlayIcon = () => <svg {...svg} width="12" height="12"><path d="M7 5v14l11-7z" fill="currentColor" /></svg>;
const StopIcon = () => <svg {...svg} width="12" height="12"><rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" /></svg>;
const PlusIcon = () => <svg {...svg} width="14" height="14"><path d="M12 5v14M5 12h14" /></svg>;
const TrashIcon = () => <svg {...svg} width="14" height="14"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>;
const GripIcon = () => <svg {...svg} width="12" height="12"><circle cx="9" cy="6" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="18" r="1" /></svg>;
const ChevronIcon = ({ up }) => <svg {...svg} width="12" height="12"><path d={up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} /></svg>;
