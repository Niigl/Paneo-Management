// src/Pages/Schedules/Schedules.jsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import PageHeader from "../../Layout/PageHeader";
import { schedulesService } from "../../Services/schedulesService";
import { workerService } from "../../Services/workerService";
import { deviceService } from "../../Services/devicesService";
import CreateScheduleDrawer from "./CreateScheduleDrawer";
import {
    addDays, apiErrorText, countdown, dateKey, dayLabel, parseServerDate, startOfDay, timeOf,
} from "./scheduleUtils";

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

export default function Schedules() {
    const [schedules, setSchedules] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [workers, setWorkers] = useState([]);
    const [devices, setDevices] = useState([]);
    const [devicesError, setDevicesError] = useState(null);
    const [notice, setNotice] = useState(null);
    const [tab, setTab] = useState("upcoming"); // upcoming | past
    const [query, setQuery] = useState("");
    const [selectedDay, setSelectedDay] = useState(null); // "YYYY-MM-DD"
    const [drawer, setDrawer] = useState(null); // { initialDate }
    const [detail, setDetail] = useState(null);
    const [now, setNow] = useState(() => Date.now());
    const rootRef = useRef(null);

    const loadSchedules = useCallback(() => {
        return schedulesService
            .collectSchedules()
            .then((data) => {
                setSchedules(
                    data
                        .map((s) => ({ ...s, date: parseServerDate(s.scheduleDate) }))
                        .sort((a, b) => a.date - b.date));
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

    const upcoming = useMemo(() => (schedules ?? []).filter((s) => s.date >= now), [schedules, now]);
    const past = useMemo(() => (schedules ?? []).filter((s) => s.date < now).reverse(), [schedules, now]);
    const next = upcoming[0];

    const stats = useMemo(() => {
        const today = startOfDay(new Date(now));
        const tomorrow = addDays(today, 1);
        const weekEnd = addDays(today, 7);
        return {
            today: upcoming.filter((s) => s.date < tomorrow).length,
            week: upcoming.filter((s) => s.date < weekEnd).length,
            devices: new Set(upcoming.flatMap((s) => s.devices?.map((d) => d.id) ?? [])).size,
        };
    }, [upcoming, now]);

    const countsByDay = useMemo(() => {
        const m = {};
        for (const s of schedules ?? []) {
            const k = dateKey(s.date);
            m[k] = (m[k] ?? 0) + 1;
        }
        return m;
    }, [schedules]);

    const list = useMemo(() => {
        const q = query.trim().toLowerCase();
        const source = selectedDay ? (schedules ?? []) : tab === "upcoming" ? upcoming : past;
        return source.filter((s) =>
            (!selectedDay || dateKey(s.date) === selectedDay) &&
            (!q || [s.scheduleName, s.scheduleDescription, s.workerName, ...(s.devices?.map((d) => d.deviceName) ?? [])]
                .some((v) => v?.toLowerCase().includes(q))));
    }, [schedules, upcoming, past, tab, query, selectedDay]);

    const groups = useMemo(() => {
        const g = new Map();
        for (const s of list) {
            const k = dateKey(s.date);
            if (!g.has(k)) g.set(k, []);
            g.get(k).push(s);
        }
        return [...g.entries()];
    }, [list]);

    function onCreated(body) {
        setDrawer(null);
        setNotice(`Zeitplan „${body.scheduleName}“ wurde erstellt.`);
        setTab("upcoming");
        refresh();
    }

    return (
        <section ref={rootRef}>
            <PageHeader
                eyebrow="Planung"
                title="Zeitpläne"
                description="Plane, wann deine Worker welche Geräte ansteuern."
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
                <div role="status" className="mb-6 flex items-start gap-3 rounded-button border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
                    <p className="flex-1">{notice}</p>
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
                        <NextUp schedule={next} now={now} onOpen={() => next && setDetail(next)} onCreate={() => setDrawer({})} />
                        <div className="grid grid-cols-3 gap-4 lg:grid-cols-1 lg:grid-rows-3">
                            <Stat label="Heute" value={stats.today} />
                            <Stat label="Nächste 7 Tage" value={stats.week} />
                            <Stat label="Geräte eingeplant" value={stats.devices} />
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
                                        <TabButton active={tab === "upcoming"} onClick={() => setTab("upcoming")} count={upcoming.length}>Anstehend</TabButton>
                                        <TabButton active={tab === "past"} onClick={() => setTab("past")} count={past.length}>Vergangen</TabButton>
                                    </div>
                                )}
                                <div className="relative sm:w-64">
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
                                        : selectedDay ? "An diesem Tag ist nichts geplant." : "Passe Suche oder Ansicht an."}
                                    action={(schedules.length === 0 || selectedDay) && (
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
                                            <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
                                                {dayLabel(items[0].date)}
                                                <span className="h-px flex-1 bg-fg/10" />
                                                <span className="tabular-nums normal-case tracking-normal">{items.length}</span>
                                            </p>
                                            <ul className="space-y-1">
                                                {items.map((s) => (
                                                    <ScheduleItem key={s.id} schedule={s} past={s.date < now} onOpen={() => setDetail(s)} />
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
                                countsByDay={countsByDay}
                                selected={selectedDay}
                                onSelect={(k) => setSelectedDay((cur) => (cur === k ? null : k))}
                            />
                        </div>
                    </div>
                </div>
            )}

            {drawer && (
                <CreateScheduleDrawer
                    workers={workers}
                    devices={devices}
                    devicesError={devicesError}
                    initialDate={drawer.initialDate}
                    onClose={() => setDrawer(null)}
                    onCreated={onCreated}
                />
            )}
            {detail && <DetailDialog schedule={detail} now={now} onClose={() => setDetail(null)} />}
        </section>
    );
}

/* ---------- Bausteine ---------- */

function NextUp({ schedule: s, now, onOpen, onCreate }) {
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
                                <p className="text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl">{timeOf(s.date)}</p>
                                <p className="text-sm text-white/60">{dayLabel(s.date)}</p>
                            </div>
                        </div>
                        <div className="mt-auto flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5aa9e6]/20 px-3 py-1 text-xs font-medium text-[#9ccdf2]">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#5aa9e6]" />
                                {countdown(s.date, now)}
                            </span>
                            <Chip dark><ServerIcon size={12} /> {s.workerName}</Chip>
                            <Chip dark><DeviceIcon size={12} /> {s.devices?.length ?? 0} Geräte</Chip>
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

function ScheduleItem({ schedule: s, past, onOpen }) {
    const devices = s.devices ?? [];
    return (
        <li>
            <button
                type="button"
                onClick={onOpen}
                className={`group flex w-full cursor-pointer items-center gap-4 rounded-button px-2 py-2.5 text-left transition-colors hover:bg-fg/[0.03] ${past ? "opacity-60" : ""}`}
            >
                <span className="w-14 shrink-0 text-right">
                    <span className="block text-base font-semibold tabular-nums">{timeOf(s.date)}</span>
                </span>
                <span className={`h-10 w-1 shrink-0 rounded-full ${past ? "bg-fg/15" : "bg-accent"}`} />
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.scheduleName}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Chip><ServerIcon size={12} /> {s.workerName}</Chip>
                        {devices.slice(0, 2).map((d) => <Chip key={d.id}><DeviceIcon size={12} /> {d.deviceName}</Chip>)}
                        {devices.length > 2 && <Chip>+{devices.length - 2}</Chip>}
                    </span>
                </span>
                <Svg className="shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100"><path d="m9 6 6 6-6 6" /></Svg>
            </button>
        </li>
    );
}

function MiniCalendar({ countsByDay, selected, onSelect }) {
    const [month, setMonth] = useState(() => {
        const d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), 1);
    });

    const days = useMemo(() => {
        const first = new Date(month);
        const offset = (first.getDay() + 6) % 7; // Montag = 0
        const start = addDays(first, -offset);
        return Array.from({ length: 42 }, (_, i) => addDays(start, i));
    }, [month]);

    const todayKey = dateKey(new Date());
    const shift = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));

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
                {WEEKDAYS.map((w) => (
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
                            title={count ? `${count} Zeitplan${count === 1 ? "" : "e"}` : undefined}
                            className={
                                "relative mx-auto grid h-9 w-9 cursor-pointer place-items-center rounded-full text-sm tabular-nums transition-colors " +
                                (isSel ? "bg-primary font-semibold text-primary-fg"
                                    : isToday ? "bg-accent/10 font-semibold text-accent"
                                        : inMonth ? "text-fg hover:bg-fg/[0.05]" : "text-muted/50 hover:bg-fg/[0.03]")
                            }
                        >
                            {d.getDate()}
                            {count > 0 && (
                                <span className={`absolute bottom-1 h-1 w-1 rounded-full ${isSel ? "bg-primary-fg" : "bg-accent"}`} />
                            )}
                        </button>
                    );
                })}
            </div>
            <p className="mt-4 text-xs text-muted">Tag anklicken, um nur dessen Zeitpläne zu sehen.</p>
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

function DetailDialog({ schedule: s, now, onClose }) {
    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const isPast = s.date < now;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={s.scheduleName}>
            <div className="absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={onClose} />
            <div className="relative w-full max-w-md rounded-card border border-fg/10 bg-bg p-6 shadow-2xl">
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${isPast ? "bg-muted/15 text-muted" : "bg-accent/15 text-accent"}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${isPast ? "bg-muted" : "bg-accent"}`} />
                            {isPast ? "Vergangen" : countdown(s.date, now)}
                        </span>
                        <h2 className="mt-3 text-lg font-semibold tracking-tight">{s.scheduleName}</h2>
                        {s.scheduleDescription && <p className="mt-1 text-sm text-muted">{s.scheduleDescription}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label="Schließen" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-fg/[0.05] hover:text-fg">
                        <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>
                    </button>
                </div>

                <dl className="mt-5 space-y-3 rounded-button bg-surface/60 p-4 text-sm">
                    <div className="flex justify-between gap-4">
                        <dt className="text-muted">Zeitpunkt</dt>
                        <dd className="text-right">
                            {s.date.toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                        <dt className="text-muted">Worker</dt>
                        <dd className="truncate">{s.workerName} <span className="text-muted">#{s.workerId}</span></dd>
                    </div>
                </dl>

                <p className="mb-2 mt-5 text-sm font-semibold">Geräte ({s.devices?.length ?? 0})</p>
                <ul className="max-h-56 divide-y divide-fg/5 overflow-y-auto rounded-button border border-fg/10">
                    {(s.devices ?? []).map((d) => (
                        <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-button bg-surface text-muted"><DeviceIcon /></span>
                            <span className="min-w-0 flex-1 truncate text-sm">{d.deviceName}</span>
                            <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted">{d.deviceOS}</span>
                        </li>
                    ))}
                </ul>
            </div>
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

function Chip({ children, dark }) {
    return (
        <span className={
            "inline-flex max-w-40 items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] " +
            (dark ? "bg-white/10 text-white/80" : "bg-surface text-muted")
        }>
            {children}
        </span>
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
