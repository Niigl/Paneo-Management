// src/Pages/Schedules/CreateScheduleDrawer.jsx
// Seitenpanel zum Anlegen eines Zeitplans.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { schedulesService } from "../../Services/schedulesService";
import { addDays, apiErrorText, dateKey, toOffsetIso } from "./scheduleUtils";

const NAME_MAX = 100;
const DESC_MAX = 500;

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

export default function CreateScheduleDrawer({ workers, devices, devicesError, initialDate, onClose, onCreated }) {
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [date, setDate] = useState(initialDate ?? dateKey(addDays(new Date(), 1)));
    const [time, setTime] = useState("22:00");
    const [workerId, setWorkerId] = useState(() => (workers.length === 1 ? String(workers[0].id) : ""));
    const [deviceIds, setDeviceIds] = useState([]);
    const [deviceQuery, setDeviceQuery] = useState("");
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
        const onKey = (e) => e.key === "Escape" && !busy && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [busy, onClose]);

    const when = date && time ? new Date(`${date}T${time}`) : null;
    const inPast = when && when < new Date();

    const filteredDevices = useMemo(() => {
        const q = deviceQuery.trim().toLowerCase();
        return devices.filter((d) => !q || d.deviceName?.toLowerCase().includes(q) || d.deviceOS?.toLowerCase().includes(q));
    }, [devices, deviceQuery]);

    const problems = {
        name: !name.trim() ? "Bitte einen Namen angeben." : null,
        when: !when ? "Bitte Datum und Uhrzeit wählen." : inPast ? "Der Zeitpunkt liegt in der Vergangenheit." : null,
        worker: !workerId ? "Bitte einen Worker wählen." : null,
        devices: deviceIds.length === 0 ? "Mindestens ein Gerät auswählen." : null,
    };
    const valid = !Object.values(problems).some(Boolean);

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
            };
            await schedulesService.addSchedule(body);
            onCreated(body);
        } catch (err) {
            setError(apiErrorText(err, "Zeitplan konnte nicht erstellt werden."));
            setBusy(false);
        }
    }

    const inputClass =
        "w-full rounded-button border border-fg/10 bg-bg px-3 py-2.5 text-sm text-fg outline-none transition " +
        "placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15";
    const showError = (key) => touched && problems[key] && (
        <p className="mt-1.5 text-xs text-danger">{problems[key]}</p>
    );

    return (
        <div ref={rootRef} className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Neuer Zeitplan">
            <div className="drawer-backdrop absolute inset-0 bg-[#0d1b2a]/50 backdrop-blur-sm" onClick={() => !busy && onClose()} />

            <form
                onSubmit={onSubmit}
                className="drawer-panel relative flex h-full w-full max-w-lg flex-col border-l border-fg/10 bg-bg shadow-2xl"
            >
                <header className="flex items-start justify-between gap-4 border-b border-fg/10 px-6 py-5">
                    <div>
                        <h2 className="text-lg font-semibold tracking-tight">Neuer Zeitplan</h2>
                        <p className="mt-1 text-sm text-muted">Lege fest, wann welcher Worker welche Geräte ansteuert.</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={busy}
                        aria-label="Schließen"
                        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
                    >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                </header>

                <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">

                    {/* Allgemein */}
                    <Section step="1" title="Allgemein">
                        <div>
                            <Label htmlFor="s-name" hint={`${name.length}/${NAME_MAX}`}>Name</Label>
                            <input
                                id="s-name"
                                autoFocus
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

                    {/* Zeitpunkt */}
                    <Section step="2" title="Zeitpunkt">
                        <div className="flex flex-wrap gap-2">
                            {presets().map((p) => {
                                const active = p.date === date && p.time === time;
                                return (
                                    <button
                                        key={p.label}
                                        type="button"
                                        onClick={() => { setDate(p.date); setTime(p.time); }}
                                        className={
                                            "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
                                            (active ? "border-accent bg-accent/10 text-accent" : "border-fg/10 text-muted hover:border-fg/25 hover:text-fg")
                                        }
                                    >
                                        {p.label}
                                    </button>
                                );
                            })}
                        </div>
                        <div className="grid grid-cols-[1fr_8rem] gap-3">
                            <div>
                                <Label htmlFor="s-date">Datum</Label>
                                <input
                                    id="s-date"
                                    type="date"
                                    min={dateKey(new Date())}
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
                        {when && !inPast && (
                            <p className="text-xs text-muted">
                                Wird ausgeführt am{" "}
                                <span className="text-fg">
                                    {when.toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} Uhr
                                </span>
                            </p>
                        )}
                        {(touched || inPast) && problems.when && <p className="text-xs text-danger">{problems.when}</p>}
                    </Section>

                    {/* Worker */}
                    <Section step="3" title="Worker">
                        {workers.length === 0 ? (
                            <Hint>Es gibt keinen registrierten Worker. Erst nach der Freigabe und Registrierung kann ein Worker Zeitpläne ausführen.</Hint>
                        ) : (
                            <div className="grid gap-2 sm:grid-cols-2">
                                {workers.map((w) => {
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
                                                <span className="block truncate font-mono text-xs text-muted">{w.workerIp || "–"}</span>
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                        {showError("worker")}
                    </Section>

                    {/* Geräte */}
                    <Section
                        step="4"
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
                        {busy ? "Wird erstellt…" : "Zeitplan erstellen"}
                    </button>
                </footer>
            </form>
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

function Hint({ children }) {
    return <p className="rounded-button bg-surface/60 px-3 py-2.5 text-sm text-muted">{children}</p>;
}
