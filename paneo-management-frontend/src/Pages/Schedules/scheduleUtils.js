// src/Pages/Schedules/scheduleUtils.js

const pad = (n) => String(n).padStart(2, "0");

// "ordner/datei.mp4" -> "datei.mp4"
export const baseName = (key) => key.split("/").pop();

// Backend liefert UTC; fehlt die Zeitzone im String, als UTC interpretieren
export function parseServerDate(value) {
    if (!value) return null;
    return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
}

// Date -> "2026-12-07T22:00:00+01:00" (lokale Zeit mit Offset)
export function isoWithOffset(d) {
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? "+" : "-";
    const abs = Math.abs(off);
    return `${dateKey(d)}T${timeOf(d)}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// "2026-12-07" + "22:00" (lokale Zeit) -> "2026-12-07T22:00:00+01:00"
export function toOffsetIso(date, time) {
    return isoWithOffset(new Date(`${date}T${time}`));
}

// Date -> "YYYY-MM-DD" in lokaler Zeit
export function dateKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function timeOf(d) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}

export function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}

// "Heute", "Morgen", "Gestern" oder "Montag, 7. Dezember"
export function dayLabel(d) {
    const diff = Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000);
    if (diff === 0) return "Heute";
    if (diff === 1) return "Morgen";
    if (diff === -1) return "Gestern";
    return d.toLocaleDateString("de-DE", {
        weekday: "long", day: "numeric", month: "long",
        year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
    });
}

// "in 2 Std. 14 Min." – für die nächste Ausführung
export function countdown(target, now = Date.now()) {
    const ms = target - now;
    if (ms <= 0) return "jetzt";
    const min = Math.floor(ms / 60000);
    const d = Math.floor(min / 1440);
    const h = Math.floor((min % 1440) / 60);
    const m = min % 60;
    if (d > 0) return `in ${d} T. ${h} Std.`;
    if (h > 0) return `in ${h} Std. ${m} Min.`;
    return `in ${m} Min.`;
}

// Fehlertext aus api.js-Fehlern (Text oder ProblemDetails-JSON)
export function apiErrorText(e, fallback) {
    const raw = e?.message;
    if (!raw) return fallback;
    try {
        const pd = JSON.parse(raw);
        if (pd?.errors) return Object.values(pd.errors).flat().join(" ");
        return pd?.title || pd?.message || raw;
    } catch {
        return /^HTTP 403$/.test(raw) ? "Keine Berechtigung (Rolle Scheduler oder Admin nötig)." : raw;
    }
}
