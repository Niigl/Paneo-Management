// src/Pages/Schedules/Schedules.jsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import PageHeader from "../../Layout/PageHeader";
import { schedulesService } from "../../Services/schedulesService";
import { workerService } from "../../Services/workerService";
import { deviceService } from "../../Services/devicesService";
import { storageService } from "../../Services/storageService";
import ScheduleDrawer from "./ScheduleDrawer";
import FileThumb from "./FileThumb";
import { ScreenPreview } from "./ContentEditor";
import { describeContent, normalizeContent } from "./contentModel";
import {
    addDays, apiErrorText, baseName, countdown, dateKey, dayLabel, parseServerDate, startOfDay, timeOf,
} from "./scheduleUtils";
import {
    describe, isFinished, nextOccurrence, normalizeRecurring, onScreenIds, occurrences, schedulePayload,
} from "./recurrence";

const WEEKDAY_HEADS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const TABS = [
    { key: "upcoming", label: "Anstehend" },
    { key: "series", label: "Serien" },
    { key: "past", label: "Vergangen" },
];

const matches = (s, q) =>
    !q || [s.scheduleName, s.scheduleDescription, s.workerName, ...(s.devices?.map((d) => d.deviceName) ?? []), ...(s.fileKeys ?? [])]
        .some((v) => v?.toLowerCase().includes(q));

export default function Schedules() {
    const [schedules, setSchedules] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [workers, setWorkers] = useState([]);
    const [devices, setDevices] = useState([]);
    const [devicesError, setDevicesError] = useState(null);
    const [files, setFiles] = useState([]);
    const [filesError, setFilesError] = useState(null);
    const [notice, setNotice] = useState(null); // { type, text }
    const [tab, setTab] = useState("upcoming");
    const [query, setQuery] = useState("");
    const [selectedDay, setSelectedDay] = useState(null); // "YYYY-MM-DD"
    const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const [drawer, setDrawer] = useState(null); // { schedule?, initialDate? }
    const [detailId, setDetailId] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [busyId, setBusyId] = useState(null);
    const [now, setNow] = useState(() => Date.now());
    const rootRef = useRef(null);

    const loadSchedules = useCallback(() => {
        return schedulesService
            .collectSchedules()
            .then((data) => {
                setSchedules(data.map((s) => ({
                    ...s,
                    date: parseServerDate(s.scheduleDate),
                    recurring: normalizeRecurring(s.recurring),
                    content: normalizeContent(s.content),
                })));
                setError(null);
            })
            .catch((e) => setError(apiErrorText(e, "Zeitpläne konnten nicht geladen werden.")))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadSchedules();
        workerService.collectWorkers()
            .then((ws) => setWorkers(ws.filter((w) => w.status === "Registered")))
            .catch(() => setWorkers([]));
        deviceService.collectDevices()
            .then(setDevices)
            .catch((e) => setDevicesError(
                /403/.test(e?.message) ? "Geräte können nur von Administratoren geladen werden." : apiErrorText(e, "Geräte konnten nicht geladen werden.")));
        storageService.collectFiles()
            .then(setFiles)
            .catch((e) => setFilesError(
                /403/.test(e?.message) ? "Dateien können nur von Administratoren geladen werden." : apiErrorText(e, "Dateien konnten nicht geladen werden.")));
    }, [loadSchedules]);

    // Countdown & "anstehend/vergangen" aktuell halten
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(id);
    }, []);

    const loaded = schedules !== null;
    useLayoutEffect(() => {
        if (!loaded) return;
        const ctx = gsap.context(() => {
            gsap.fromTo(".sched-reveal", { y: 16, opacity: 0 }, {
                y: 0, opacity: 1, duration: 0.5, ease: "power3.out", stagger: 0.06,
            });
        }, rootRef);
        return () => ctx.revert();
    }, [loaded]);

    function refresh() {
        setLoading(true);
        loadSchedules();
    }

    // Jeder Zeitplan mit seinem nächsten Termin
    const withNext = useMemo(
        () => (schedules ?? []).map((s) => ({ s, next: nextOccurrence(s, now) })),
        [schedules, now]);

    // Einmalige, die gerade laufen: bleiben unter "Anstehend", bis sie abgelöst werden oder enden
    const running = useMemo(() => onScreenIds(schedules ?? [], now), [schedules, now]);

    const upcoming = useMemo(
        () => withNext.filter((e) => e.next || running.has(e.s.id))
            .map((e) => ({ s: e.s, at: e.next ?? e.s.date }))
            .sort((a, b) => a.at - b.at),
        [withNext, running]);

    const series = useMemo(
        () => withNext.filter((e) => e.s.recurring)
            .map((e) => ({ s: e.s, at: e.next ?? e.s.date }))
            .sort((a, b) => a.s.scheduleName.localeCompare(b.s.scheduleName, "de")),
        [withNext]);

    const past = useMemo(
        () => (schedules ?? []).filter((s) => isFinished(s, now) && !running.has(s.id))
            .map((s) => ({ s, at: s.recurring?.endDate ?? s.date }))
            .sort((a, b) => b.at - a.at),
        [schedules, now, running]);

    const next = upcoming.find((e) => !running.has(e.s.id));

    const stats = useMemo(() => {
        const from = new Date(now);
        const endToday = addDays(startOfDay(from), 1);
        const endWeek = addDays(startOfDay(from), 7);
        const active = (schedules ?? []).filter((s) => !s.recurring || s.recurring.isActive);
        const count = (to) => active.reduce((n, s) => n + occurrences(s, from, to, 1000).length, 0);
        return {
            today: count(endToday),
            week: count(endWeek),
            activeSeries: (schedules ?? []).filter((s) => s.recurring?.isActive && !isFinished(s, now)).length,
        };
    }, [schedules, now]);

    // Termine im angezeigten Kalendermonat (inkl. Rand-Tage)
    const countsByDay = useMemo(() => {
        const offset = (month.getDay() + 6) % 7;
        const from = addDays(month, -offset);
        const to = addDays(from, 42);
        const m = {};
        for (const s of schedules ?? []) {
            if (s.recurring && !s.recurring.isActive) continue;
            for (const d of occurrences(s, from, to, 1500)) {
                const k = dateKey(d);
                m[k] = (m[k] ?? 0) + 1;
            }
        }
        return m;
    }, [schedules, month]);

    // Einträge der aktuellen Ansicht: [{ s, at, more? }]
    const entries = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (selectedDay) {
            const from = new Date(`${selectedDay}T00:00`);
            const to = new Date(`${selectedDay}T23:59:59`);
            return (schedules ?? [])
                .filter((s) => (!s.recurring || s.recurring.isActive) && matches(s, q))
                .map((s) => ({ s, list: occurrences(s, from, to, 100) }))
                .filter((e) => e.list.length)
                .map((e) => ({ s: e.s, at: e.list[0], more: e.list.length - 1 }))
                .sort((a, b) => a.at - b.at);
        }
        const source = tab === "upcoming" ? upcoming : tab === "series" ? series : past;
        return source.filter((e) => matches(e.s, q));
    }, [schedules, selectedDay, tab, upcoming, series, past, query]);

    const groups = useMemo(() => {
        if (tab === "series" && !selectedDay) return entries.length ? [["series", entries]] : [];
        const g = new Map();
        for (const e of entries) {
            const k = dateKey(e.at);
            if (!g.has(k)) g.set(k, []);
            g.get(k).push(e);
        }
        return [...g.entries()];
    }, [entries, tab, selectedDay]);

    const detail = schedules?.find((s) => s.id === detailId) ?? null;
    const counts = { upcoming: upcoming.length, series: series.length, past: past.length };

    function onSaved(body, edited) {
        setDrawer(null);
        setNotice({ type: "success", text: `Zeitplan „${body.scheduleName}“ wurde ${edited ? "gespeichert" : "erstellt"}.` });
        if (!edited) setTab(body.recurring ? "series" : "upcoming");
        refresh();
    }

    async function toggleActive(s) {
        const nextActive = !s.recurring.isActive;
        setBusyId(s.id);
        setNotice(null);
        try {
            await schedulesService.updateSchedule(s.id, schedulePayload(s, { isActive: nextActive }));
            setNotice({ type: "success", text: `„${s.scheduleName}“ wurde ${nextActive ? "fortgesetzt" : "pausiert"}.` });
            await loadSchedules();
        } catch (e) {
            setNotice({ type: "error", text: apiErrorText(e, "Status konnte nicht geändert werden.") });
        } finally {
            setBusyId(null);
        }
    }

    async function remove(s) {
        setBusyId(s.id);
        setNotice(null);
        try {
            await schedulesService.deleteSchedule(s.id);
            setNotice({ type: "success", text: `„${s.scheduleName}“ wurde gelöscht.` });
            setConfirmDelete(null);
            setDetailId(null);
            await loadSchedules();
        } catch (e) {
            setNotice({ type: "error", text: apiErrorText(e, "Zeitplan konnte nicht gelöscht werden.") });
            setConfirmDelete(null);
        } finally {
            setBusyId(null);
        }
    }

    const actions = {
        open: (s) => setDetailId(s.id),
        edit: (s) => { setDetailId(null); setDrawer({ schedule: s }); },
        remove: (s) => setConfirmDelete(s),
        toggle: toggleActive,
    };

    return (
        <section ref={rootRef}>
            <PageHeader
                eyebrow="Planung"
                title="Zeitpläne"
                description="Plane einmalige und wiederkehrende Ausführungen deiner Worker."
                actions={
                    <>
                        <button
                            type="button"
                            onClick={refresh}
                            disabled={loading}
                            aria-label="Aktualisieren"
                            title="Aktualisieren"
                            className="grid h-10 w-10 cursor-pointer place-items-center rounded-button border border-fg/10 bg-bg text-muted transition-colors hover:border-fg/25 hover:text-fg disabled:opacity-60"
                        >
                            <Svg className={loading ? "animate-spin" : ""}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></Svg>
                        </button>
                        <button
                            type="button"
                            onClick={() => setDrawer({})}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
                        >
                            <Svg><path d="M12 5v14M5 12h14" /></Svg>
                            Neuer Zeitplan
                        </button>
                    </>
                }
            />

            {notice && (
                <div
                    role={notice.type === "error" ? "alert" : "status"}
                    className={`mb-6 flex items-start gap-3 rounded-button border px-4 py-3 text-sm ${notice.type === "error"
                        ? "border-danger/30 bg-danger/10 text-danger" : "border-success/30 bg-success/10 text-success"}`}
                >
                    <p className="flex-1">{notice.text}</p>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Schließen" className="cursor-pointer opacity-70 hover:opacity-100">
                        <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>
                    </button>
                </div>
            )}

            {error ? (
                <div role="alert" className="rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div>
            ) : !loaded ? (
                <Skeleton />
            ) : (
                <div className="space-y-6">

                    {/* Nächste Ausführung + Kennzahlen */}
                    <div className="grid gap-4 lg:grid-cols-3">
                        <NextUp entry={next} now={now} onOpen={() => next && setDetailId(next.s.id)} onCreate={() => setDrawer({})} />
                        <div className="grid grid-cols-3 gap-4 lg:grid-cols-1 lg:grid-rows-3">
                            <Stat label="Termine heute" value={stats.today} />
                            <Stat label="Nächste 7 Tage" value={stats.week >= 1000 ? "999+" : stats.week} />
                            <Stat label="Aktive Serien" value={stats.activeSeries} />
                        </div>
                    </div>

                    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">

                        {/* Liste */}
                        <div className="sched-reveal min-w-0 overflow-hidden rounded-card border border-fg/10 bg-bg">
                            <div className="flex flex-col gap-3 border-b border-fg/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                                {selectedDay ? (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedDay(null)}
                                        className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-full bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent"
                                    >
                                        {dayLabel(new Date(`${selectedDay}T00:00`))}
                                        <Svg size={14}><path d="M6 6l12 12M18 6 6 18" /></Svg>
                                    </button>
                                ) : (
                                    <div className="flex gap-1">
                                        {TABS.map((t) => (
                                            <TabButton key={t.key} active={tab === t.key} onClick={() => setTab(t.key)} count={counts[t.key]}>
                                                {t.label}
                                            </TabButton>
                                        ))}
                                    </div>
                                )}
                                <div className="relative sm:w-60">
                                    <Svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>
                                    <input
                                        type="search"
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                        placeholder="Name, Worker oder Gerät"
                                        className="w-full rounded-button border border-fg/10 bg-bg py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
                                    />
                                </div>
                            </div>

                            {groups.length === 0 ? (
                                <Empty
                                    title={schedules.length === 0 ? "Noch keine Zeitpläne" : "Nichts gefunden"}
                                    text={schedules.length === 0
                                        ? "Erstelle deinen ersten Zeitplan, um Geräte automatisch anzusteuern."
                                        : selectedDay ? "An diesem Tag ist nichts geplant."
                                            : tab === "series" ? "Es gibt noch keine wiederkehrenden Zeitpläne." : "Passe Suche oder Ansicht an."}
                                    action={(schedules.length === 0 || selectedDay || tab === "series") && (
                                        <button
                                            type="button"
                                            onClick={() => setDrawer({ initialDate: selectedDay ?? undefined })}
                                            className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 px-4 py-2 text-sm font-medium transition-colors hover:border-fg/25"
                                        >
                                            <Svg><path d="M12 5v14M5 12h14" /></Svg>
                                            Zeitplan erstellen
                                        </button>
                                    )}
                                />
                            ) : (
                                <div className="divide-y divide-fg/5">
                                    {groups.map(([key, items]) => (
                                        <div key={key} className="px-4 py-4">
                                            {key !== "series" && (
                                                <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
                                                    {dayLabel(items[0].at)}
                                                    <span className="h-px flex-1 bg-fg/10" />
                                                    <span className="tabular-nums normal-case tracking-normal">{items.length}</span>
                                                </p>
                                            )}
                                            <ul className="space-y-1">
                                                {items.map((e) => (
                                                    <ScheduleItem
                                                        running={running.has(e.s.id)}
                                                        key={`${e.s.id}-${e.at.getTime()}`}
                                                        entry={e}
                                                        now={now}
                                                        mode={selectedDay ? "day" : tab}
                                                        busy={busyId === e.s.id}
                                                        actions={actions}
                                                    />
                                                ))}
                                            </ul>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Kalender */}
                        <div className="sched-reveal">
                            <MiniCalendar
                                month={month}
                                onMonth={setMonth}
                                countsByDay={countsByDay}
                                selected={selectedDay}
                                onSelect={(k) => setSelectedDay((cur) => (cur === k ? null : k))}
                            />
                        </div>
                    </div>
                </div>
            )}

            {drawer && (
                <ScheduleDrawer
                    schedule={drawer.schedule}
                    workers={workers}
                    devices={devices}
                    devicesError={devicesError}
                    files={files}
                    filesError={filesError}
                    initialDate={drawer.initialDate}
                    onClose={() => setDrawer(null)}
                    onSaved={onSaved}
                />
            )}
            {detail && !confirmDelete && (
                <DetailDialog schedule={detail} running={running.has(detail.id)} now={now} busy={busyId === detail.id} actions={actions} onClose={() => setDetailId(null)} />
            )}
            {confirmDelete && (
                <ConfirmDelete
                    schedule={confirmDelete}
                    busy={busyId === confirmDelete.id}
                    onCancel={() => setConfirmDelete(null)}
                    onConfirm={() => remove(confirmDelete)}
                />
            )}
        </section>
    );
}

/* ---------- Bausteine ---------- */

function NextUp({ entry, now, onOpen, onCreate }) {
    const s = entry?.s;
    return (
        <div className="sched-reveal relative overflow-hidden rounded-card bg-[#0d1b2a] p-6 text-white lg:col-span-2">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#5aa9e6]/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-[#34c47c]/10 blur-3xl" />

            <div className="relative flex h-full flex-col gap-5">
                <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-white/60">
                    <Svg size={14}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>
                    Nächste Ausführung
                </p>

                {s ? (
                    <>
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <div className="min-w-0">
                                <h2 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{s.scheduleName}</h2>
                                {s.scheduleDescription && <p className="mt-1 truncate text-sm text-white/60">{s.scheduleDescription}</p>}
                            </div>
                            <div className="text-right">
                                <p className="text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl">{timeOf(entry.at)}</p>
                                <p className="text-sm text-white/60">{dayLabel(entry.at)}</p>
                            </div>
                        </div>
                        <div className="mt-auto flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5aa9e6]/20 px-3 py-1 text-xs font-medium text-[#9ccdf2]">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#5aa9e6]" />
                                {countdown(entry.at, now)}
                            </span>
                            {s.recurring && <Chip dark><RepeatIcon size={12} /> {describe(s.recurring, s.date)}</Chip>}
                            <Chip dark><ServerIcon size={12} /> {s.workerName}</Chip>
                            <Chip dark><DeviceIcon size={12} /> {s.devices?.length ?? 0} Geräte</Chip>
                            {s.fileKeys?.length > 0 && <Chip dark><FileIcon size={12} /> {s.fileKeys.length} Dateien</Chip>}
                            <button
                                type="button"
                                onClick={onOpen}
                                className="ml-auto cursor-pointer text-xs font-medium text-white/70 transition-colors hover:text-white"
                            >
                                Details →
                            </button>
                        </div>
                    </>
                ) : (
                    <div className="flex flex-1 flex-col items-start justify-center gap-3">
                        <p className="text-xl font-semibold">Nichts geplant</p>
                        <p className="text-sm text-white/60">Es steht aktuell keine Ausführung an.</p>
                        <button
                            type="button"
                            onClick={onCreate}
                            className="cursor-pointer rounded-button bg-white px-4 py-2 text-sm font-medium text-[#0d1b2a] transition-colors hover:bg-white/90"
                        >
                            Zeitplan erstellen
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function StatusBadge({ s, now, running }) {
    if (running) return <Badge tone="accent">Läuft</Badge>;
    if (s.recurring && !s.recurring.isActive) return <Badge tone="warning">Pausiert</Badge>;
    if (isFinished(s, now)) return <Badge tone="muted">{s.recurring ? "Beendet" : "Ausgeführt"}</Badge>;
    return null;
}

function ScheduleItem({ entry, now, mode, busy, actions, running }) {
    const { s, at, more } = entry;
    const devices = s.devices ?? [];
    const dim = mode === "past" || (s.recurring && !s.recurring.isActive);
    const next = mode === "series" ? nextOccurrence(s, now) : null;

    return (
        <li className={`group relative flex items-center gap-2 rounded-button transition-colors hover:bg-fg/[0.03] ${dim ? "opacity-70" : ""}`}>
            <button
                type="button"
                onClick={() => actions.open(s)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 px-2 py-2.5 text-left"
            >
                <span className="w-14 shrink-0 text-right">
                    {mode === "series" ? (
                        <span className="grid h-10 w-10 place-items-center justify-self-end rounded-button bg-accent/10 text-accent ml-auto">
                            <RepeatIcon />
                        </span>
                    ) : (
                        <>
                            <span className="block text-base font-semibold tabular-nums">{timeOf(at)}</span>
                            {more > 0 && <span className="block text-[11px] text-muted">+{more}×</span>}
                        </>
                    )}
                </span>
                {mode !== "series" && <span className={`h-10 w-1 shrink-0 rounded-full ${dim ? "bg-fg/15" : "bg-accent"}`} />}
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{s.scheduleName}</span>
                        <StatusBadge s={s} now={now} running={running} />
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        {s.recurring && <Chip accent><RepeatIcon size={12} /> {describe(s.recurring, s.date)}</Chip>}
                        <Chip><ServerIcon size={12} /> {s.workerName}</Chip>
                        {devices.slice(0, 2).map((d) => <Chip key={d.id}><DeviceIcon size={12} /> {d.deviceName}</Chip>)}
                        {devices.length > 2 && <Chip>+{devices.length - 2}</Chip>}
                        {s.fileKeys?.length > 0 && (
                            <Chip><FileIcon size={12} /> {s.fileKeys.length === 1 ? baseName(s.fileKeys[0]) : `${s.fileKeys.length} Dateien`}</Chip>
                        )}
                    </span>
                    {mode === "series" && (
                        <span className="mt-1 block text-xs text-muted">
                            {next ? `Nächster Termin: ${dayLabel(next)}, ${timeOf(next)}` : s.recurring.isActive ? "Keine weiteren Termine" : "Pausiert – keine Ausführung"}
                        </span>
                    )}
                </span>
            </button>

            <div className="flex shrink-0 gap-1 pr-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {s.recurring && (
                    <IconButton
                        label={s.recurring.isActive ? "Pausieren" : "Fortsetzen"}
                        onClick={() => actions.toggle(s)}
                        disabled={busy}
                    >
                        {s.recurring.isActive ? <PauseIcon /> : <PlayIcon />}
                    </IconButton>
                )}
                <IconButton label="Bearbeiten" onClick={() => actions.edit(s)} disabled={busy}><EditIcon /></IconButton>
                <IconButton label="Löschen" onClick={() => actions.remove(s)} disabled={busy} danger><TrashIcon /></IconButton>
            </div>
        </li>
    );
}

function MiniCalendar({ month, onMonth, countsByDay, selected, onSelect }) {
    const days = useMemo(() => {
        const offset = (month.getDay() + 6) % 7; // Montag = 0
        const start = addDays(month, -offset);
        return Array.from({ length: 42 }, (_, i) => addDays(start, i));
    }, [month]);

    const todayKey = dateKey(new Date());
    const shift = (n) => onMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

    return (
        <div className="rounded-card border border-fg/10 bg-bg p-5">
            <div className="mb-4 flex items-center justify-between">
                <p className="text-sm font-semibold">
                    {month.toLocaleDateString("de-DE", { month: "long", year: "numeric" })}
                </p>
                <div className="flex gap-1">
                    <CalNav label="Vorheriger Monat" onClick={() => shift(-1)}><path d="m15 6-6 6 6 6" /></CalNav>
                    <CalNav label="Nächster Monat" onClick={() => shift(1)}><path d="m9 6 6 6-6 6" /></CalNav>
                </div>
            </div>
            <div className="grid grid-cols-7 gap-y-1 text-center">
                {WEEKDAY_HEADS.map((w) => (
                    <span key={w} className="pb-1 text-[11px] font-medium text-muted">{w}</span>
                ))}
                {days.map((d) => {
                    const k = dateKey(d);
                    const inMonth = d.getMonth() === month.getMonth();
                    const count = countsByDay[k] ?? 0;
                    const isSel = selected === k;
                    const isToday = k === todayKey;
                    return (
                        <button
                            key={k}
                            type="button"
                            onClick={() => onSelect(k)}
                            title={count ? `${count} Termin${count === 1 ? "" : "e"}` : undefined}
                            className={
                                "relative mx-auto grid h-9 w-9 cursor-pointer place-items-center rounded-full text-sm tabular-nums transition-colors " +
                                (isSel ? "bg-primary font-semibold text-primary-fg"
                                    : isToday ? "bg-accent/10 font-semibold text-accent"
                                        : inMonth ? "text-fg hover:bg-fg/[0.05]" : "text-muted/50 hover:bg-fg/[0.03]")
                            }
                        >
                            {d.getDate()}
                            {count > 0 && (
                                <span className="absolute bottom-1 flex gap-0.5">
                                    {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                                        <span key={i} className={`h-1 w-1 rounded-full ${isSel ? "bg-primary-fg" : "bg-accent"}`} />
                                    ))}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            <p className="mt-4 text-xs text-muted">Tag anklicken, um nur dessen Termine zu sehen – inklusive Wiederholungen.</p>
        </div>
    );
}

function CalNav({ label, onClick, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
        >
            <Svg>{children}</Svg>
        </button>
    );
}

function useEscape(onClose) {
    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
}

function Modal({ label, onClose, children, width = "max-w-md" }) {
    useEscape(onClose);
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={label}>
            <div className="absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={onClose} />
            <div className={`relative w-full ${width} rounded-card border border-fg/10 bg-bg p-6 shadow-2xl`}>{children}</div>
        </div>
    );
}

function DetailDialog({ schedule: s, now, busy, actions, onClose, running }) {
    const next = nextOccurrence(s, now);
    const upcoming = s.recurring && next
        ? occurrences(s, new Date(now), new Date(8640000000000000), 5)
        : [];
    const paused = s.recurring && !s.recurring.isActive;
    const finished = isFinished(s, now);

    return (
        <Modal label={s.scheduleName} onClose={onClose} width="max-w-lg">
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <div className="flex flex-wrap gap-2">
                        {running ? <Badge tone="accent">Läuft</Badge>
                            : paused ? <Badge tone="warning">Pausiert</Badge>
                            : finished ? <Badge tone="muted">{s.recurring ? "Beendet" : "Ausgeführt"}</Badge>
                                : next && <Badge tone="accent">{countdown(next, now)}</Badge>}
                        <Badge tone="muted">{s.recurring ? "Wiederkehrend" : "Einmalig"}</Badge>
                    </div>
                    <h2 className="mt-3 text-lg font-semibold tracking-tight">{s.scheduleName}</h2>
                    {s.scheduleDescription && <p className="mt-1 text-sm text-muted">{s.scheduleDescription}</p>}
                </div>
                <button type="button" onClick={onClose} aria-label="Schließen" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-fg/[0.05] hover:text-fg">
                    <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>
                </button>
            </div>

            <dl className="mt-5 space-y-3 rounded-button bg-surface/60 p-4 text-sm">
                <Row label={s.recurring ? "Start" : "Zeitpunkt"}>
                    {s.date.toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                </Row>
                {s.recurring && (
                    <>
                        <Row label="Wiederholung">{describe(s.recurring, s.date)}</Row>
                        <Row label="Endet">
                            {s.recurring.endDate ? s.recurring.endDate.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }) : "Nie"}
                        </Row>
                    </>
                )}
                <Row label="Worker">{s.workerName} <span className="text-muted">#{s.workerId}</span></Row>
            </dl>

            {upcoming.length > 0 && (
                <>
                    <p className="mb-2 mt-5 text-sm font-semibold">Nächste Termine</p>
                    <ul className="space-y-1 text-sm tabular-nums">
                        {upcoming.map((d) => (
                            <li key={d.getTime()} className="flex justify-between gap-4">
                                <span>{dayLabel(d)}</span>
                                <span className="text-muted">{timeOf(d)}</span>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <p className="mb-2 mt-5 text-sm font-semibold">Geräte ({s.devices?.length ?? 0})</p>
            <ul className="max-h-44 divide-y divide-fg/5 overflow-y-auto rounded-button border border-fg/10">
                {(s.devices ?? []).map((d) => (
                    <li key={d.id} className="flex items-center gap-3 px-3 py-2">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-button bg-surface text-muted"><DeviceIcon size={14} /></span>
                        <span className="min-w-0 flex-1 truncate text-sm">{d.deviceName}</span>
                        <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted">{d.deviceOS}</span>
                    </li>
                ))}
            </ul>

            <p className="mb-2 mt-5 text-sm font-semibold">Inhalt</p>
            <ScreenPreview content={s.content} />
            <p className="mt-2 text-xs text-muted">{describeContent(s.content)}</p>

            {s.fileKeys?.length > 0 && (
                <>
                    <p className="mb-2 mt-5 text-sm font-semibold">Dateien ({s.fileKeys.length})</p>
                    <ul className="max-h-44 divide-y divide-fg/5 overflow-y-auto rounded-button border border-fg/10">
                        {s.fileKeys.map((k) => (
                            <li key={k} className="flex items-center gap-3 px-3 py-2" title={k}>
                                <FileThumb fileKey={k} size="h-7 w-7" />
                                <span className="min-w-0 flex-1 truncate text-sm">{baseName(k)}</span>
                                {k.includes("/") && (
                                    <span className="max-w-32 shrink-0 truncate text-[11px] text-muted">{k.slice(0, k.lastIndexOf("/"))}</span>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    onClick={() => actions.remove(s)}
                    disabled={busy}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 px-3 py-2 text-sm font-medium text-muted transition-colors hover:border-danger/40 hover:bg-danger/10 hover:text-danger disabled:opacity-60"
                >
                    <TrashIcon /> Löschen
                </button>
                <span className="flex-1" />
                {s.recurring && (
                    <button
                        type="button"
                        onClick={() => actions.toggle(s)}
                        disabled={busy}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 px-3 py-2 text-sm font-medium transition-colors hover:border-fg/25 disabled:opacity-60"
                    >
                        {s.recurring.isActive ? <><PauseIcon /> Pausieren</> : <><PlayIcon /> Fortsetzen</>}
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => actions.edit(s)}
                    disabled={busy}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-button bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                    <EditIcon /> Bearbeiten
                </button>
            </div>
        </Modal>
    );
}

function ConfirmDelete({ schedule: s, busy, onCancel, onConfirm }) {
    return (
        <Modal label="Zeitplan löschen" onClose={() => !busy && onCancel()} width="max-w-sm">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-danger/10 text-danger"><TrashIcon size={18} /></span>
            <h2 className="mt-4 text-lg font-semibold tracking-tight">Zeitplan löschen?</h2>
            <p className="mt-2 text-sm text-muted">
                „<span className="text-fg">{s.scheduleName}</span>“ wird endgültig gelöscht
                {s.recurring ? " – inklusive aller zukünftigen Wiederholungen" : ""}. Das kann nicht rückgängig gemacht werden.
            </p>
            <div className="mt-6 flex justify-end gap-2">
                <button type="button" onClick={onCancel} disabled={busy} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
                    Abbrechen
                </button>
                <button
                    type="button"
                    onClick={onConfirm}
                    disabled={busy}
                    autoFocus
                    className="cursor-pointer rounded-button bg-danger px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                    {busy ? "Wird gelöscht…" : "Löschen"}
                </button>
            </div>
        </Modal>
    );
}

function Row({ label, children }) {
    return (
        <div className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 truncate text-right">{children}</dd>
        </div>
    );
}

function TabButton({ active, onClick, count, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={
                "inline-flex cursor-pointer items-center gap-2 rounded-button px-3 py-1.5 text-sm transition-colors " +
                (active ? "bg-fg/[0.07] font-medium text-fg" : "text-muted hover:text-fg")
            }
        >
            {children}
            <span className="tabular-nums text-xs text-muted">{count}</span>
        </button>
    );
}

function Stat({ label, value }) {
    return (
        <div className="sched-reveal flex flex-col justify-between gap-1 rounded-card border border-fg/10 bg-bg px-4 py-3 lg:flex-row lg:items-center lg:px-5">
            <p className="text-xs text-muted sm:text-sm">{label}</p>
            <p className="text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
        </div>
    );
}

function Badge({ tone, children }) {
    const tones = {
        accent: "bg-accent/15 text-accent",
        warning: "bg-warning/15 text-warning",
        muted: "bg-muted/15 text-muted",
    };
    return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

function Chip({ children, dark, accent }) {
    return (
        <span className={
            "inline-flex max-w-52 items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] " +
            (dark ? "bg-white/10 text-white/80" : accent ? "bg-accent/10 text-accent" : "bg-surface text-muted")
        }>
            {children}
        </span>
    );
}

function IconButton({ label, onClick, disabled, danger, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            title={label}
            className={
                "grid h-8 w-8 cursor-pointer place-items-center rounded-button text-muted transition-colors disabled:opacity-50 " +
                (danger ? "hover:bg-danger/10 hover:text-danger" : "hover:bg-fg/[0.06] hover:text-fg")
            }
        >
            {children}
        </button>
    );
}

function Empty({ title, text, action }) {
    return (
        <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-surface text-muted">
                <Svg size={18}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></Svg>
            </span>
            <p className="text-sm font-medium">{title}</p>
            <p className="max-w-sm text-sm text-muted">{text}</p>
            {action}
        </div>
    );
}

function Skeleton() {
    return (
        <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Lädt">
            <div className="grid gap-4 lg:grid-cols-3">
                <div className="h-48 rounded-card bg-fg/[0.06] lg:col-span-2" />
                <div className="h-48 rounded-card bg-fg/[0.06]" />
            </div>
            <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
                <div className="h-80 rounded-card bg-fg/[0.06]" />
                <div className="h-80 rounded-card bg-fg/[0.06]" />
            </div>
        </div>
    );
}

/* ---------- Icons ---------- */

function Svg({ size = 16, className = "", children }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
            {children}
        </svg>
    );
}
function ServerIcon({ size = 16 }) {
    return <Svg size={size}><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></Svg>;
}
function DeviceIcon({ size = 16 }) {
    return <Svg size={size}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Svg>;
}
function FileIcon({ size = 16 }) {
    return <Svg size={size}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" /><path d="M14 3v5h5" /></Svg>;
}
function RepeatIcon({ size = 16 }) {
    return <Svg size={size}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></Svg>;
}
function EditIcon() {
    return <Svg><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></Svg>;
}
function TrashIcon({ size = 16 }) {
    return <Svg size={size}><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>;
}
function PauseIcon() {
    return <Svg><path d="M9 5v14M15 5v14" /></Svg>;
}
function PlayIcon() {
    return <Svg><path d="M7 5v14l11-7L7 5Z" /></Svg>;
}
