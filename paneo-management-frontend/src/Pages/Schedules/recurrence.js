// src/Pages/Schedules/recurrence.js
// Wiederholungen: Texte, Termin-Vorschau und Request-Body.
// Hinweis: Die API liefert kein NextRunAt – die Termine werden hier in der
// lokalen Zeitzone des Browsers aus Start + Regel berechnet.
import { isoWithOffset, parseServerDate, timeOf } from "./scheduleUtils";
import { contentPayload } from "./contentModel";

export const FREQUENCIES = {
    Hour: { label: "Stündlich", unit: ["Stunde", "Stunden"] },
    Day: { label: "Täglich", unit: ["Tag", "Tage"] },
    Week: { label: "Wöchentlich", unit: ["Woche", "Wochen"] },
    Month: { label: "Monatlich", unit: ["Monat", "Monate"] },
};

// Reihenfolge Montag..Sonntag, Bits wie im Backend-Enum WeekDays
export const WEEKDAYS = [
    { key: "Monday", short: "Mo", bit: 1 },
    { key: "Tuesday", short: "Di", bit: 2 },
    { key: "Wednesday", short: "Mi", bit: 4 },
    { key: "Thursday", short: "Do", bit: 8 },
    { key: "Friday", short: "Fr", bit: 16 },
    { key: "Saturday", short: "Sa", bit: 32 },
    { key: "Sunday", short: "So", bit: 64 },
];

export function browserTimeZone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Vienna";
}

// Montag = 0 … Sonntag = 6
export const weekdayIndex = (d) => (d.getDay() + 6) % 7;
export const weekdayKeyOf = (d) => WEEKDAYS[weekdayIndex(d)].key;

// "Monday, Wednesday" | 5 | "None" -> ["Monday", "Wednesday"]
export function parseDays(value) {
    if (value == null) return [];
    if (typeof value === "number") return WEEKDAYS.filter((w) => value & w.bit).map((w) => w.key);
    const parts = String(value).split(",").map((p) => p.trim());
    return WEEKDAYS.filter((w) => parts.includes(w.key)).map((w) => w.key);
}

// ["Wednesday", "Monday"] -> "Monday, Wednesday"
export function formatDays(keys) {
    const sorted = WEEKDAYS.filter((w) => keys.includes(w.key)).map((w) => w.key);
    return sorted.length ? sorted.join(", ") : "None";
}

// Antwort der API -> einheitliches Objekt
export function normalizeRecurring(r) {
    if (!r) return null;
    return {
        frequency: r.frequency,
        interval: r.interval || 1,
        days: parseDays(r.daysOfWeek),
        dayOfMonth: r.dayOfMonth ?? null,
        endDate: parseServerDate(r.endDate),
        timeZoneId: r.timeZoneId,
        isActive: r.isActive !== false,
    };
}

// "Alle 2 Wochen am Mo, Mi um 22:00"
export function describe(rec, start) {
    if (!rec) return "Einmalig";
    const f = FREQUENCIES[rec.frequency];
    if (!f) return rec.frequency;
    const every = rec.interval > 1 ? `Alle ${rec.interval} ${f.unit[1]}` : f.label;
    const time = start ? ` um ${timeOf(start)}` : "";

    switch (rec.frequency) {
        case "Hour":
            return start ? `${every} ab ${timeOf(start)}` : every;
        case "Week": {
            const days = WEEKDAYS.filter((w) => rec.days.includes(w.key)).map((w) => w.short).join(", ");
            return `${every}${days ? ` am ${days}` : ""}${time}`;
        }
        case "Month":
            return `${every} am ${rec.dayOfMonth ?? start?.getDate()}.${time}`;
        default:
            return `${every}${time}`;
    }
}

const MAX_ITERATIONS = 20000;

// Alle Termine eines Zeitplans im Bereich [from, to], höchstens `max`.
// schedule: { date, recurring (normalisiert) }
export function occurrences(schedule, from, to, max = 500) {
    const start = schedule.date;
    const rec = schedule.recurring;
    const out = [];
    if (!start) return out;

    if (!rec) {
        if (start >= from && start <= to) out.push(start);
        return out;
    }

    const end = rec.endDate && rec.endDate < to ? rec.endDate : to;
    const lower = from > start ? from : start;
    const interval = Math.max(1, rec.interval || 1);
    const push = (d) => {
        if (d >= lower && d <= end) out.push(d);
        return d > end || out.length >= max;
    };

    if (rec.frequency === "Hour") {
        const step = interval * 3600000;
        let k = Math.max(0, Math.floor((lower - start) / step));
        for (let i = 0; i < MAX_ITERATIONS; i++, k++) {
            if (push(new Date(start.getTime() + k * step))) break;
        }
        return out;
    }

    if (rec.frequency === "Day") {
        let k = Math.max(0, Math.floor((lower - start) / (interval * 86400000)) - 1);
        for (let i = 0; i < MAX_ITERATIONS; i++, k++) {
            const d = new Date(start);
            d.setDate(d.getDate() + k * interval);
            if (push(d)) break;
        }
        return out;
    }

    if (rec.frequency === "Week") {
        const dayIdx = WEEKDAYS.map((w, i) => (rec.days.includes(w.key) ? i : -1)).filter((i) => i >= 0);
        if (!dayIdx.length) dayIdx.push(weekdayIndex(start));
        const weekStart = new Date(start);
        weekStart.setDate(weekStart.getDate() - weekdayIndex(start));
        let k = Math.max(0, Math.floor((lower - weekStart) / (interval * 7 * 86400000)) - 1);
        for (let i = 0; i < MAX_ITERATIONS; i++, k++) {
            let stop = false;
            for (const idx of dayIdx) {
                const d = new Date(weekStart);
                d.setDate(d.getDate() + k * interval * 7 + idx);
                if (d < start) continue;
                if (push(d)) { stop = true; break; }
            }
            if (stop) break;
        }
        return out;
    }

    if (rec.frequency === "Month") {
        const dom = rec.dayOfMonth ?? start.getDate();
        const monthsBetween = (lower.getFullYear() - start.getFullYear()) * 12 + lower.getMonth() - start.getMonth();
        let k = Math.max(0, Math.floor(monthsBetween / interval) - 1);
        for (let i = 0; i < MAX_ITERATIONS; i++, k++) {
            const y = start.getFullYear();
            const m = start.getMonth() + k * interval;
            const daysInMonth = new Date(y, m + 1, 0).getDate();
            const d = new Date(y, m, Math.min(dom, daysInMonth), start.getHours(), start.getMinutes(), start.getSeconds());
            if (push(d)) break;
        }
        return out;
    }

    return out;
}

// Nächster Termin ab `now` – null wenn vorbei, beendet oder pausiert
export function nextOccurrence(schedule, now) {
    if (schedule.recurring && !schedule.recurring.isActive) return null;
    return occurrences(schedule, new Date(now), new Date(8640000000000000), 1)[0] ?? null;
}

// Einmalige Zeitpläne, deren Inhalt gerade angezeigt wird (gleiche Regeln wie am Gerät):
// gestartet, noch nicht per Uhrzeit beendet und auf keinem seiner Geräte von einem späteren
// Termin abgelöst -> Set der IDs
export function onScreenIds(schedules, now) {
    const current = new Date(now);
    const replaced = (s, device) => schedules.some((o) => o.id !== s.id
        && (!o.recurring || o.recurring.isActive)
        && o.devices?.some((d) => d.id === device.id)
        && occurrences(o, new Date(s.date.getTime() + 1), current, 1).length > 0);

    const ended = (s) => {
        const { endMode, endTime } = s.content ?? {};
        if (endMode !== "UntilTime" || !endTime) return false;
        const [hours, minutes] = endTime.split(":").map(Number);
        const end = new Date(s.date);
        end.setHours(hours, minutes, 0, 0);
        if (end <= s.date) end.setDate(end.getDate() + 1);
        return current >= end;
    };

    return new Set(schedules
        .filter((s) => !s.recurring && s.date <= current && !ended(s) && s.devices?.some((d) => !replaced(s, d)))
        .map((s) => s.id));
}

// Serie ist durch (Enddatum vorbei bzw. kein weiterer Termin)
export function isFinished(schedule, now) {
    if (!schedule.recurring) return schedule.date < now;
    const r = schedule.recurring;
    return Boolean(r.endDate) && !occurrences({ ...schedule, recurring: { ...r, isActive: true } }, new Date(now), r.endDate, 1).length;
}

// Normalisierte Regel -> RecurringDTO. Wochentag bzw. Monatstag des Starts
// werden erzwungen, weil das Backend sonst ablehnt.
export function recurringPayload(rec, start) {
    if (!rec) return null;
    return {
        frequency: rec.frequency,
        interval: Math.max(1, Number(rec.interval) || 1),
        daysOfWeek: rec.frequency === "Week" ? formatDays([...new Set([...rec.days, weekdayKeyOf(start)])]) : "None",
        dayOfMonth: rec.frequency === "Month" ? start.getDate() : null,
        endDate: rec.endDate ? isoWithOffset(rec.endDate) : null,
        timeZoneId: rec.timeZoneId || browserTimeZone(),
        isActive: rec.isActive !== false,
    };
}

// Vorhandener Zeitplan -> Body für updateSchedule (z. B. zum Pausieren)
export function schedulePayload(schedule, recurringOverrides) {
    const rec = schedule.recurring && { ...schedule.recurring, ...recurringOverrides };
    return {
        scheduleName: schedule.scheduleName,
        scheduleDescription: schedule.scheduleDescription ?? "",
        scheduleDate: isoWithOffset(schedule.date),
        workerId: schedule.workerId,
        deviceIds: (schedule.devices ?? []).map((d) => d.id),
        content: contentPayload(schedule.content), // mitschicken, sonst wäre der Inhalt ungültig
        recurring: recurringPayload(rec, schedule.date),
    };
}
