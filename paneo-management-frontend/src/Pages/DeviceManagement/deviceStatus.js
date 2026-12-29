// src/Pages/DeviceManagement/deviceStatus.js
// Anzeige der Backend-DeviceStatus-Werte (Manual, Pending, Approved, Registered, Rejected, Expired, Revoked)
export const DEVICE_STATUS = {
    Pending: { label: "Ausstehend", dot: "bg-warning", pill: "bg-warning/15 text-warning" },
    Approved: { label: "Freigegeben", dot: "bg-accent", pill: "bg-accent/15 text-accent" },
    Registered: { label: "Verbunden", dot: "bg-success", pill: "bg-success/15 text-success" },
    Manual: { label: "Manuell", dot: "bg-fg/40", pill: "bg-fg/[0.07] text-fg" },
    Rejected: { label: "Abgelehnt", dot: "bg-danger", pill: "bg-danger/15 text-danger" },
    Expired: { label: "Abgelaufen", dot: "bg-muted", pill: "bg-muted/15 text-muted" },
    Revoked: { label: "Widerrufen", dot: "bg-muted", pill: "bg-muted/15 text-muted" },
};

export function deviceStatusOf(status) {
    return DEVICE_STATUS[status] ?? { label: status ?? "–", dot: "bg-muted", pill: "bg-muted/15 text-muted" };
}

// Bytes -> "3,2 GB"
export function formatBytes(bytes) {
    if (bytes == null) return "–";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let v = Number(bytes);
    let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v.toLocaleString("de-DE", { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`;
}

// Sekunden -> "3 T 4 h" / "5 h 12 min"
export function formatUptime(seconds) {
    if (seconds == null) return "–";
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d} T ${h} h`;
    if (h > 0) return `${h} h ${m} min`;
    return `${m} min`;
}

// Terminal, Updates und Services gibt es nur für verbundene Linux-Geräte (das Backend prüft dasselbe)
export const canManage = (d) =>
    d.status === "Registered" && d.deviceOS !== "custom" && !/^windows/i.test(d.deviceOS ?? "");
