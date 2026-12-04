// src/utils/format.js
const rtf = new Intl.RelativeTimeFormat("de", { numeric: "auto" });

export function formatDateTime(value) {
    if (!value) return "–";
    return new Date(value).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

// "vor 5 Minuten", "in 3 Tagen", … – ältere/fernere Daten als Datum
export function relativeTime(value) {
    if (!value) return "–";
    const diff = (new Date(value).getTime() - Date.now()) / 1000;
    const abs = Math.abs(diff);
    if (abs < 60) return diff < 0 ? "gerade eben" : "gleich";
    if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
    if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
    return formatDateTime(value);
}

// Ganze Tage bis zu einem Zeitpunkt (negativ = vorbei)
export function daysUntil(value) {
    if (!value) return null;
    return Math.floor((new Date(value).getTime() - Date.now()) / 86400000);
}
