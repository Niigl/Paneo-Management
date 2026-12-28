// src/Pages/Schedules/ScheduleDrawer.jsx
// Seitenpanel zum Anlegen und Bearbeiten eines Zeitplans (inkl. Wiederholung).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { schedulesService } from "../../Services/schedulesService";
import ContentEditor, { ScreenPreview } from "./ContentEditor";
import {
    contentPayload, contentProblems, describeContent, emptyContent, normalizeContent, screenOptions,
} from "./contentModel";
import { addDays, apiErrorText, dateKey, timeOf, toOffsetIso } from "./scheduleUtils";
import {
    FREQUENCIES, WEEKDAYS, browserTimeZone, describe, occurrences, recurringPayload, weekdayKeyOf,
} from "./recurrence";

const NAME_MAX = 100;
const DESC_MAX = 500;
const INTERVAL_MAX = 1000;
const FAR_FUTURE = new Date(8640000000000000);

function presets() {
    const now = new Date();
    const today = dateKey(now);
    const tomorrow = dateKey(addDays(now, 1));
    const inOneHour = new Date(now.getTime() + 3600000);
    return [
        { label: "In 1 Std.", date: dateKey(inOneHour), time: `${String(inOneHour.getHours()).padStart(2, "0")}:00` },
        { label: "Heute 22:00", date: today, time: "22:00" },
        { label: "Morgen 08:00", date: tomorrow, time: "08:00" },
        { label: "Morgen 22:00", date: tomorrow, time: "22:00" },
    ];
}

// schedule: normalisierter Zeitplan (mit date, recurring) -> Bearbeiten; sonst Anlegen
export default function ScheduleDrawer({ schedule, workers, devices, devicesError, files, filesError, initialDate, onClose, onSaved }) {
    const editing = Boolean(schedule);
    const rec0 = schedule?.recurring;
    const origDate = schedule ? dateKey(schedule.date) : null;
    const origTime = schedule ? timeOf(schedule.date) : null;

    const [name, setName] = useState(schedule?.scheduleName ?? "");
    const [description, setDescription] = useState(schedule?.scheduleDescription ?? "");
    const [date, setDate] = useState(origDate ?? initialDate ?? dateKey(addDays(new Date(), 1)));
    const [time, setTime] = useState(origTime ?? "22:00");
    const [workerId, setWorkerId] = useState(() =>
        schedule ? String(schedule.workerId) : workers.length === 1 ? String(workers[0].id) : "");
    const [deviceIds, setDeviceIds] = useState(() => schedule?.devices?.map((d) => d.id) ?? []);
    const [deviceQuery, setDeviceQuery] = useState("");
    const [content, setContent] = useState(() => (schedule?.content ? normalizeContent(schedule.content) : emptyContent()));
    const [editorOpen, setEditorOpen] = useState(false);

    const [frequency, setFrequency] = useState(rec0?.frequency ?? "None");
    const [interval, setIntervalValue] = useState(String(rec0?.interval ?? 1));
    const [days, setDays] = useState(rec0?.days ?? []);
    const [endMode, setEndMode] = useState(rec0?.endDate ? "date" : "never");
    const [endDate, setEndDate] = useState(rec0?.endDate ? dateKey(rec0.endDate) : "");
    const [isActive, setIsActive] = useState(rec0?.isActive ?? true);
    const timeZoneId = rec0?.timeZoneId || browserTimeZone();

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [touched, setTouched] = useState(false);

    const rootRef = useRef(null);
    useLayoutEffect(() => {
        const ctx = gsap.context(() => {
            gsap.fromTo(".drawer-backdrop", { opacity: 0 }, { opacity: 1, duration: 0.25 });
            gsap.fromTo(".drawer-panel", { xPercent: 100 }, { xPercent: 0, duration: 0.4, ease: "power3.out" });
        }, rootRef);
        return () => ctx.revert();
    }, []);

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && !busy && !editorOpen && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [busy, editorOpen, onClose]);

    // Bearbeiten: ein unveränderter Start in der Vergangenheit ist erlaubt (laufende Serie)
    const when = date && time ? new Date(`${date}T${time}`) : null;
    const timingChanged = !editing || date !== origDate || time !== origTime;
    const inPast = when && when < new Date() && timingChanged;

    const startDayKey = when ? weekdayKeyOf(when) : null;
    const effectiveDays = startDayKey ? [...new Set([...days, startDayKey])] : days;
    const intervalNum = Number(interval);
    const end = endMode === "date" && endDate ? new Date(`${endDate}T23:59:59`) : null;

    const rule = frequency === "None" ? null : {
        frequency,
        interval: intervalNum,
        days: effectiveDays,
        dayOfMonth: when?.getDate() ?? null,
        endDate: end,
        timeZoneId,
        isActive,
    };

    const preview = rule && when && intervalNum >= 1
        ? occurrences({ date: when, recurring: { ...rule, isActive: true } }, when, FAR_FUTURE, 4)
        : [];

    const workerOptions = useMemo(() => {
        if (!schedule || workers.some((w) => w.id === schedule.workerId)) return workers;
        return [{ id: schedule.workerId, workerName: schedule.workerName, workerIp: "nicht mehr registriert", unavailable: true }, ...workers];
    }, [schedule, workers]);

    const filteredDevices = useMemo(() => {
        const q = deviceQuery.trim().toLowerCase();
        return devices.filter((d) => !q || d.deviceName?.toLowerCase().includes(q) || d.deviceOS?.toLowerCase().includes(q));
    }, [devices, deviceQuery]);

    const knownFiles = useMemo(() => (filesError ? null : new Set(files.map((f) => f.key))), [files, filesError]);
    const contentIssues = contentProblems(content, knownFiles);
    const selectedDevices = useMemo(() => devices.filter((d) => deviceIds.includes(d.id)), [devices, deviceIds]);
    const previewScreen = screenOptions(selectedDevices)[0];

    const problems = {
        name: !name.trim() ? "Bitte einen Namen angeben." : null,
        when: !when ? "Bitte Datum und Uhrzeit wählen." : inPast ? "Der Zeitpunkt liegt in der Vergangenheit." : null,
        interval: rule && !(Number.isInteger(intervalNum) && intervalNum >= 1 && intervalNum <= INTERVAL_MAX)
            ? `Intervall muss zwischen 1 und ${INTERVAL_MAX} liegen.` : null,
        end: rule && endMode === "date" && (!endDate || (when && end < when))
            ? "Das Enddatum muss am oder nach dem Start liegen." : null,
        worker: !workerId ? "Bitte einen Worker wählen." : null,
        devices: deviceIds.length === 0 ? "Mindestens ein Gerät auswählen." : null,
        content: contentIssues.count === 0 ? null
            : content.zones.every((z) => z.items.length === 0) ? "Bitte mindestens eine Datei auf dem Monitor platzieren."
            : contentIssues.global.length > 0 && contentIssues.count === contentIssues.global.length ? contentIssues.global[0]
            : `Der Inhalt hat noch ${contentIssues.count === 1 ? "ein Problem" : `${contentIssues.count} Probleme`} – im Editor prüfen.`,
    };
    const valid = !Object.values(problems).some(Boolean);

    function toggleDay(key) {
        if (key === startDayKey) return; // Starttag ist Pflicht
        setDays((ds) => (ds.includes(key) ? ds.filter((d) => d !== key) : [...ds, key]));
    }

    function toggleDevice(id) {
        setDeviceIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
    }

    function toggleAllVisible() {
        const visibleIds = filteredDevices.map((d) => d.id);
        const allSelected = visibleIds.every((id) => deviceIds.includes(id));
        setDeviceIds((ids) =>
            allSelected ? ids.filter((id) => !visibleIds.includes(id)) : [...new Set([...ids, ...visibleIds])]);
    }

    async function onSubmit(e) {
        e.preventDefault();
        setTouched(true);
        if (!valid) return;
        setBusy(true);
        setError(null);
        try {
            const body = {
                scheduleName: name.trim(),
                scheduleDescription: description.trim(),
                scheduleDate: toOffsetIso(date, time),
                workerId: Number(workerId),
                deviceIds,
                content: contentPayload(content),
                recurring: recurringPayload(rule, when),
            };
            if (editing) await schedulesService.updateSchedule(schedule.id, body);
            else await schedulesService.addSchedule(body);
            onSaved(body, editing);
        } catch (err) {
            setError(apiErrorText(err, editing ? "Zeitplan konnte nicht gespeichert werden." : "Zeitplan konnte nicht erstellt werden."));
            setBusy(false);
        }
    }

    const inputBase =
        "rounded-button border border-fg/10 bg-bg px-3 text-sm text-fg outline-none transition " +
        "placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15";
    const inputClass = `w-full py-2.5 ${inputBase}`;
    const showError = (key) => touched && problems[key] && (
        <p className="mt-1.5 text-xs text-danger">{problems[key]}</p>
    );

    return (
        <div ref={rootRef} className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={editing ? "Zeitplan bearbeiten" : "Neuer Zeitplan"}>
            <div className="drawer-backdrop absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={() => !busy && onClose()} />

            <form
                onSubmit={onSubmit}
                className="drawer-panel relative flex h-full w-full max-w-lg flex-col border-l border-fg/10 bg-bg shadow-2xl"
            >
                <header className="flex items-start justify-between gap-4 border-b border-fg/10 px-6 py-5">
                    <div>
                        <h2 className="text-lg font-semibold tracking-tight">{editing ? "Zeitplan bearbeiten" : "Neuer Zeitplan"}</h2>
                        <p className="mt-1 text-sm text-muted">
                            {editing ? schedule.scheduleName : "Lege fest, wann welcher Worker welche Geräte ansteuert."}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        aria-label="Schließen"
                        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
                    >
                        <XIcon />
                    </button>
                </header>

                <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">

                    {/* 1 Allgemein */}
                    <Section step="1" title="Allgemein">
                        <div>
                            <Label htmlFor="s-name" hint={`${name.length}/${NAME_MAX}`}>Name</Label>
                            <input
                                id="s-name"
                                autoFocus={!editing}
                                maxLength={NAME_MAX}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="z. B. Nachtlauf"
                                className={inputClass}
                            />
                            {showError("name")}
                        </div>
                        <div>
                            <Label htmlFor="s-desc" hint={`${description.length}/${DESC_MAX}`}>
                                Beschreibung <span className="font-normal text-muted">(optional)</span>
                            </Label>
                            <textarea
                                id="s-desc"
                                rows={2}
                                maxLength={DESC_MAX}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="z. B. Alle Büro-Geräte"
                                className={`${inputClass} resize-none`}
                            />
                        </div>
                    </Section>

                    {/* 2 Zeitpunkt */}
                    <Section step="2" title={rule ? "Start" : "Zeitpunkt"}>
                        {!editing && (
                            <div className="flex flex-wrap gap-2">
                                {presets().map((p) => (
                                    <Pill
                                        key={p.label}
                                        active={p.date === date && p.time === time}
                                        onClick={() => { setDate(p.date); setTime(p.time); }}
                                    >
                                        {p.label}
                                    </Pill>
                                ))}
                            </div>
                        )}
                        <div className="grid grid-cols-[1fr_8rem] gap-3">
                            <div>
                                <Label htmlFor="s-date">Datum</Label>
                                <input
                                    id="s-date"
                                    type="date"
                                    min={timingChanged ? dateKey(new Date()) : undefined}
                                    value={date}
                                    onChange={(e) => setDate(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                            <div>
                                <Label htmlFor="s-time">Uhrzeit</Label>
                                <input
                                    id="s-time"
                                    type="time"
                                    value={time}
                                    onChange={(e) => setTime(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                        </div>
                        {when && !inPast && !rule && (
                            <p className="text-xs text-muted">
                                Wird ausgeführt am{" "}
                                <span className="text-fg">
                                    {when.toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} Uhr
                                </span>
                            </p>
                        )}
                        {(touched || inPast) && problems.when && <p className="text-xs text-danger">{problems.when}</p>}
                    </Section>

                    {/* 3 Wiederholung */}
                    <Section step="3" title="Wiederholung">
                        <div className="grid grid-cols-5 gap-1 rounded-button bg-surface/70 p-1">
                            {["None", ...Object.keys(FREQUENCIES)].map((f) => (
                                <button
                                    key={f}
                                    type="button"
                                    onClick={() => setFrequency(f)}
                                    className={
                                        "cursor-pointer rounded-md px-1 py-1.5 text-xs font-medium transition-colors " +
                                        (frequency === f ? "bg-bg text-fg shadow-sm" : "text-muted hover:text-fg")
                                    }
                                >
                                    {f === "None" ? "Einmalig" : FREQUENCIES[f].label}
                                </button>
                            ))}
                        </div>

                        {rule && (
                            <div className="space-y-4 rounded-button border border-fg/10 p-4">
                                <div className="flex items-center gap-3 text-sm">
                                    <label htmlFor="s-interval" className="text-muted">Alle</label>
                                    <input
                                        id="s-interval"
                                        type="number"
                                        min={1}
                                        max={INTERVAL_MAX}
                                        value={interval}
                                        onChange={(e) => setIntervalValue(e.target.value)}
                                        className={`w-20 py-1.5 text-center ${inputBase}`}
                                    />
                                    <span>{FREQUENCIES[frequency].unit[intervalNum === 1 ? 0 : 1]}</span>
                                </div>
                                {showError("interval")}

                                {frequency === "Week" && (
                                    <div>
                                        <p className="mb-2 text-xs text-muted">An diesen Tagen</p>
                                        <div className="grid grid-cols-7 gap-1">
                                            {WEEKDAYS.map((w) => {
                                                const on = effectiveDays.includes(w.key);
                                                const locked = w.key === startDayKey;
                                                return (
                                                    <button
                                                        key={w.key}
                                                        type="button"
                                                        onClick={() => toggleDay(w.key)}
                                                        aria-pressed={on}
                                                        title={locked ? "Wochentag des Starts – immer dabei" : undefined}
                                                        className={
                                                            "h-9 rounded-button text-xs font-medium transition-colors " +
                                                            (on ? "bg-accent text-bg" : "border border-fg/10 text-muted hover:border-fg/25 hover:text-fg") +
                                                            (locked ? " cursor-default ring-2 ring-accent/30 ring-offset-1 ring-offset-bg" : " cursor-pointer")
                                                        }
                                                    >
                                                        {w.short}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <p className="mt-2 text-xs text-muted">Der Wochentag des Starts ist immer dabei.</p>
                                    </div>
                                )}

                                {frequency === "Month" && when && (
                                    <p className="text-sm">
                                        Am <span className="font-medium">{when.getDate()}.</span> jedes {intervalNum > 1 ? `${intervalNum}. ` : ""}Monats
                                        {when.getDate() > 28 && (
                                            <span className="mt-1 block text-xs text-muted">In kürzeren Monaten am letzten Tag des Monats.</span>
                                        )}
                                        <span className="mt-1 block text-xs text-muted">Der Tag ergibt sich aus dem Startdatum.</span>
                                    </p>
                                )}

                                <div>
                                    <p className="mb-2 text-xs text-muted">Endet</p>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Pill active={endMode === "never"} onClick={() => setEndMode("never")}>Nie</Pill>
                                        <Pill active={endMode === "date"} onClick={() => setEndMode("date")}>Am Datum</Pill>
                                        {endMode === "date" && (
                                            <input
                                                type="date"
                                                aria-label="Enddatum"
                                                min={date}
                                                value={endDate}
                                                onChange={(e) => setEndDate(e.target.value)}
                                                className={`py-1.5 ${inputBase}`}
                                            />
                                        )}
                                    </div>
                                    {showError("end")}
                                </div>

                                {editing && rec0 && (
                                    <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-fg/10 pt-4">
                                        <span>
                                            <span className="block text-sm font-medium">Serie aktiv</span>
                                            <span className="block text-xs text-muted">Pausierte Serien werden nicht ausgeführt.</span>
                                        </span>
                                        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="sr-only" />
                                        <Toggle on={isActive} />
                                    </label>
                                )}

                                {when && preview.length > 0 && (
                                    <div className="rounded-button bg-surface/60 p-3">
                                        <p className="text-xs font-medium">{describe(rule, when)}</p>
                                        <p className="mb-1.5 mt-2 text-[11px] uppercase tracking-wider text-muted">Nächste Termine</p>
                                        <ul className="space-y-0.5 text-xs tabular-nums text-muted">
                                            {preview.map((d) => (
                                                <li key={d.getTime()}>
                                                    {d.toLocaleString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                                                </li>
                                            ))}
                                        </ul>
                                        <p className="mt-2 text-[11px] text-muted">Zeitzone: {timeZoneId}</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </Section>

                    {/* 4 Worker */}
                    <Section step="4" title="Worker">
                        {workerOptions.length === 0 ? (
                            <Hint>Es gibt keinen registrierten Worker.</Hint>
                        ) : (
                            <div className="grid gap-2 sm:grid-cols-2">
                                {workerOptions.map((w) => {
                                    const active = String(w.id) === workerId;
                                    return (
                                        <label
                                            key={w.id}
                                            className={
                                                "flex cursor-pointer items-center gap-3 rounded-button border p-3 transition-colors " +
                                                (active ? "border-accent bg-accent/[0.06]" : "border-fg/10 hover:border-fg/25")
                                            }
                                        >
                                            <input
                                                type="radio"
                                                name="worker"
                                                value={w.id}
                                                checked={active}
                                                onChange={(e) => setWorkerId(e.target.value)}
                                                className="sr-only"
                                            />
                                            <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border ${active ? "border-accent" : "border-fg/25"}`}>
                                                {active && <span className="h-2 w-2 rounded-full bg-accent" />}
                                            </span>
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-medium">{w.workerName}</span>
                                                <span className={`block truncate text-xs ${w.unavailable ? "text-warning" : "font-mono text-muted"}`}>{w.workerIp || "–"}</span>
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                        {showError("worker")}
                    </Section>

                    {/* 5 Geräte */}
                    <Section
                        step="5"
                        title="Geräte"
                        aside={deviceIds.length > 0 && <span className="text-xs text-accent">{deviceIds.length} ausgewählt</span>}
                    >
                        {devicesError ? (
                            <Hint>{devicesError}</Hint>
                        ) : devices.length === 0 ? (
                            <Hint>Noch keine Geräte vorhanden. Lege zuerst unter „Geräte“ eines an.</Hint>
                        ) : (
                            <div className="overflow-hidden rounded-button border border-fg/10">
                                <div className="flex items-center gap-2 border-b border-fg/10 px-3 py-2">
                                    <input
                                        type="search"
                                        value={deviceQuery}
                                        onChange={(e) => setDeviceQuery(e.target.value)}
                                        placeholder="Geräte durchsuchen"
                                        className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-muted/70"
                                    />
                                    <button
                                        type="button"
                                        onClick={toggleAllVisible}
                                        className="shrink-0 cursor-pointer text-xs font-medium text-muted hover:text-fg"
                                    >
                                        {filteredDevices.length > 0 && filteredDevices.every((d) => deviceIds.includes(d.id)) ? "Keine" : "Alle"}
                                    </button>
                                </div>
                                <ul className="max-h-60 divide-y divide-fg/5 overflow-y-auto">
                                    {filteredDevices.map((d) => {
                                        const checked = deviceIds.includes(d.id);
                                        return (
                                            <li key={d.id}>
                                                <label className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors ${checked ? "bg-accent/[0.05]" : "hover:bg-fg/[0.02]"}`}>
                                                    <input type="checkbox" checked={checked} onChange={() => toggleDevice(d.id)} className="sr-only" />
                                                    <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors ${checked ? "border-accent bg-accent text-bg" : "border-fg/25"}`}>
                                                        {checked && (
                                                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
                                                        )}
                                                    </span>
                                                    <span className="min-w-0 flex-1 truncate text-sm">{d.deviceName}</span>
                                                    <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted">{d.deviceOS}</span>
                                                </label>
                                            </li>
                                        );
                                    })}
                                    {filteredDevices.length === 0 && (
                                        <li className="px-3 py-6 text-center text-sm text-muted">Keine Treffer</li>
                                    )}
                                </ul>
                            </div>
                        )}
                        {showError("devices")}
                    </Section>

                    {/* 6 Inhalt */}
                    <Section
                        step="6"
                        title="Inhalt"
                        aside={content.zones.some((z) => z.items.length > 0) && (
                            <span className={`text-xs ${contentIssues.count ? "text-danger" : "text-accent"}`}>
                                {contentIssues.count ? "unvollständig" : "bereit"}
                            </span>
                        )}
                    >
                        <button
                            type="button"
                            onClick={() => setEditorOpen(true)}
                            className="group block w-full cursor-pointer rounded-button border border-fg/10 p-3 text-left transition-colors hover:border-accent"
                        >
                            <ScreenPreview
                                content={content}
                                width={previewScreen.width}
                                height={previewScreen.height}
                                className={previewScreen.height > previewScreen.width ? "mx-auto w-32" : ""}
                            />
                            <span className="mt-3 flex items-center justify-between gap-3">
                                <span className="min-w-0 text-xs text-muted">{describeContent(content)}</span>
                                <span className="shrink-0 rounded-button bg-fg/[0.06] px-3 py-1.5 text-xs font-medium text-fg transition-colors group-hover:bg-accent group-hover:text-bg">
                                    Inhalt bearbeiten
                                </span>
                            </span>
                        </button>

                        <div>
                            <p className="mb-2 text-xs text-muted">Anzeigen</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <Pill active={content.endMode === "UntilNextSchedule"} onClick={() => setContent((c) => ({ ...c, endMode: "UntilNextSchedule" }))}>
                                    Bis zum nächsten Zeitplan
                                </Pill>
                                <Pill active={content.endMode === "UntilTime"} onClick={() => setContent((c) => ({ ...c, endMode: "UntilTime", endTime: c.endTime || "18:00" }))}>
                                    Bis Uhrzeit
                                </Pill>
                                {content.endMode === "UntilTime" && (
                                    <input
                                        type="time"
                                        aria-label="Anzeigen bis"
                                        value={content.endTime}
                                        onChange={(e) => setContent((c) => ({ ...c, endTime: e.target.value }))}
                                        className={`py-1.5 ${inputBase}`}
                                    />
                                )}
                            </div>
                            <p className="mt-2 text-xs text-muted">
                                {content.endMode === "UntilTime"
                                    ? <>Danach wird der Bildschirm geleert{content.endTime && content.endTime <= time ? " (am Folgetag)" : ""}{rule ? " – bei jeder Wiederholung erneut" : ""}. Zeitzone: {content.timeZoneId}</>
                                    : "Der Inhalt bleibt, bis für das Gerät der nächste Zeitplan startet."}
                            </p>
                        </div>
                        {showError("content")}
                    </Section>

                    {error && (
                        <div role="alert" className="rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                            {error}
                        </div>
                    )}
                </div>

                <footer className="flex items-center justify-end gap-2 border-t border-fg/10 px-6 py-4">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        className="cursor-pointer rounded-button px-4 py-2.5 text-sm font-medium text-muted hover:text-fg"
                    >
                        Abbrechen
                    </button>
                    <button
                        type="submit"
                        disabled={busy || (touched && !valid)}
                        className="cursor-pointer rounded-button bg-primary px-5 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {busy ? "Wird gespeichert…" : editing ? "Änderungen speichern" : "Zeitplan erstellen"}
                    </button>
                </footer>
            </form>

            {editorOpen && (
                <ContentEditor
                    content={content}
                    devices={selectedDevices}
                    files={files}
                    filesError={filesError}
                    onChange={setContent}
                    onClose={() => setEditorOpen(false)}
                />
            )}
        </div>
    );
}

function Section({ step, title, aside, children }) {
    return (
        <fieldset className="space-y-3">
            <legend className="mb-3 flex w-full items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-fg/[0.07] text-[11px] font-semibold text-muted">{step}</span>
                <span className="text-sm font-semibold">{title}</span>
                {aside && <span className="ml-auto">{aside}</span>}
            </legend>
            {children}
        </fieldset>
    );
}

function Label({ htmlFor, hint, children }) {
    return (
        <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-sm font-medium">
            <span>{children}</span>
            {hint && <span className="text-xs font-normal tabular-nums text-muted">{hint}</span>}
        </label>
    );
}

function Pill({ active, onClick, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={
                "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
                (active ? "border-accent bg-accent/10 text-accent" : "border-fg/10 text-muted hover:border-fg/25 hover:text-fg")
            }
        >
            {children}
        </button>
    );
}

function Toggle({ on }) {
    return (
        <span className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-fg/15"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-bg shadow transition-transform ${on ? "translate-x-5.5" : "translate-x-0.5"}`} />
        </span>
    );
}

function Hint({ children }) {
    return <p className="rounded-button bg-surface/60 px-3 py-2.5 text-sm text-muted">{children}</p>;
}

function XIcon() {
    return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>;
}
