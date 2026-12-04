// src/Pages/Worker/workerStatus.js
// Anzeige der Backend-WorkerStatus-Werte (Pending, Approved, Registered, Rejected, Expired, Revoked)
export const WORKER_STATUS = {
    Pending: { label: "Ausstehend", dot: "bg-warning", pill: "bg-warning/15 text-warning" },
    Approved: { label: "Freigegeben", dot: "bg-accent", pill: "bg-accent/15 text-accent" },
    Registered: { label: "Registriert", dot: "bg-success", pill: "bg-success/15 text-success" },
    Rejected: { label: "Abgelehnt", dot: "bg-danger", pill: "bg-danger/15 text-danger" },
    Expired: { label: "Abgelaufen", dot: "bg-muted", pill: "bg-muted/15 text-muted" },
    Revoked: { label: "Widerrufen", dot: "bg-muted", pill: "bg-muted/15 text-muted" },
};

export function statusOf(status) {
    return WORKER_STATUS[status] ?? { label: status ?? "–", dot: "bg-muted", pill: "bg-muted/15 text-muted" };
}
