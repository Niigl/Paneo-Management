// src/Pages/Worker/Worker.jsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { workerService } from "../../Services/workerService";
import PageHeader from "../../Layout/PageHeader";
import { formatDateTime, relativeTime } from "../../utils/format";
import {
    Banner, CertInfo, CheckIcon, Dialog, Fingerprint, IconButton,
    RefreshIcon, SearchIcon, ServerIcon, TrashIcon, XIcon,
} from "../../Components/AdminUi";
import { WORKER_STATUS, statusOf } from "./workerStatus";

// Anfragen laufen im Backend 24 h nach dem Erstellen ab (WorkerController.Hello)
const REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

const FILTERS = ["all", ...Object.keys(WORKER_STATUS)];

const errorText = (e, fallback) => e?.message || fallback;

export default function Worker() {
    const [workers, setWorkers] = useState(null);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null); // { type: "success" | "error", text }
    const [busyId, setBusyId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState("all");
    const [query, setQuery] = useState("");
    const [dialog, setDialog] = useState(null); // { type: "approve" | "reject" | "delete", worker }
    const rootRef = useRef(null);

    const loadWorkers = useCallback(() => {
        return workerService
            .collectWorkers()
            .then((data) => {
                setWorkers(data);
                setError(null);
            })
            .catch((e) => setError(errorText(e, "Worker konnten nicht geladen werden.")))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadWorkers();
    }, [loadWorkers]);

    function refresh() {
        setLoading(true);
        loadWorkers();
    }

    const loaded = workers !== null;
    useLayoutEffect(() => {
        if (!loaded) return;
        const ctx = gsap.context(() => {
            gsap.fromTo(".worker-reveal", { y: 16, opacity: 0 }, {
                y: 0, opacity: 1, duration: 0.5, ease: "power3.out", stagger: 0.06,
            });
        }, rootRef);
        return () => ctx.revert();
    }, [loaded]);

    async function runAction(worker, action, successText) {
        setBusyId(worker.requestId);
        setNotice(null);
        try {
            const result = await action();
            // successText darf ein String sein oder eine Funktion, die die API-Antwort bekommt
            const text = typeof successText === "function" ? successText(result) : successText;
            setNotice({ type: "success", text });
            setDialog(null);
        } catch (e) {
            setNotice({ type: "error", text: errorText(e, "Aktion fehlgeschlagen.") });
            setDialog(null);
        } finally {
            await loadWorkers(); // Status kann sich geändert haben (z. B. 409/410)
            setBusyId(null);
        }
    }

    const approve = (w) =>
        runAction(w, () => workerService.acceptWorker(w.requestId), `„${w.workerName}“ wurde freigegeben.`);

    const reject = (w, reason) =>
        runAction(w, () => workerService.rejectWorker(w.requestId, reason), `„${w.workerName}“ wurde abgelehnt.`);

    const remove = (w) =>
        runAction(w, () => workerService.deleteWorker(w.id), (res) => {
            // Je nach api-Wrapper kommt das DTO direkt zurück oder steckt in res.data (axios)
            const data = res?.data ?? res ?? {};
            return `„${data.workerName ?? w.workerName}“ (Id ${data.id ?? w.id}) wurde gelöscht.`;
        });

    const counts = useMemo(() => {
        const c = { all: workers?.length ?? 0 };
        for (const w of workers ?? []) c[w.status] = (c[w.status] ?? 0) + 1;
        return c;
    }, [workers]);

    const pending = useMemo(() => (workers ?? []).filter((w) => w.status === "Pending"), [workers]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (workers ?? []).filter((w) =>
            (filter === "all" || w.status === filter) &&
            (!q || [w.workerName, w.workerIp, w.fingerprint].some((v) => v?.toLowerCase().includes(q))));
    }, [workers, filter, query]);

    return (
        <section ref={rootRef}>
            <PageHeader
                eyebrow="Verwaltung"
                title="Worker"
                description=""
                actions={
                    <button
                        type="button"
                        onClick={refresh}
                        disabled={loading}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 bg-bg px-4 py-2.5 text-sm font-medium transition-colors hover:border-fg/25 disabled:opacity-60"
                    >
                        <RefreshIcon className={loading ? "animate-spin" : ""} />
                        Aktualisieren
                    </button>
                }
            />

            {notice && (
                <Banner type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Banner>
            )}

            {error ? (
                <Banner type="error">{error}</Banner>
            ) : !loaded ? (
                <Skeleton />
            ) : (
                <div className="space-y-8">

                    {/* Kennzahlen */}
                    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                        <Stat label="Gesamt" value={counts.all} />
                        <Stat label="Registriert" value={counts.Registered ?? 0} dot="bg-success" />
                        <Stat label="Ausstehend" value={counts.Pending ?? 0} dot="bg-warning" highlight={pending.length > 0} />
                        <Stat
                            label="Abgelehnt / abgelaufen"
                            value={(counts.Rejected ?? 0) + (counts.Expired ?? 0) + (counts.Revoked ?? 0)}
                            dot="bg-muted"
                        />
                    </div>

                    {/* Offene Anfragen */}
                    {pending.length > 0 && (
                        <div className="worker-reveal">
                            <div className="mb-4 flex items-center gap-2">
                                <span className="relative flex h-2 w-2">
                                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning opacity-60" />
                                    <span className="relative inline-flex h-2 w-2 rounded-full bg-warning" />
                                </span>
                                <h2 className="text-base font-semibold tracking-tight">Wartet auf Freigabe</h2>
                                <span className="text-sm text-muted">({pending.length})</span>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                                {pending.map((w) => (
                                    <PendingCard
                                        key={w.requestId}
                                        worker={w}
                                        busy={busyId === w.requestId}
                                        onApprove={() => setDialog({ type: "approve", worker: w })}
                                        onReject={() => setDialog({ type: "reject", worker: w })}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Alle Worker */}
                    <div className="worker-reveal overflow-hidden rounded-card border border-fg/10 bg-bg">
                        <div className="flex flex-col gap-4 border-b border-fg/10 p-4 lg:flex-row lg:items-center lg:justify-between">
                            <div className="flex flex-wrap gap-1">
                                {FILTERS.filter((f) => f === "all" || counts[f]).map((f) => (
                                    <button
                                        key={f}
                                        type="button"
                                        onClick={() => setFilter(f)}
                                        className={
                                            "inline-flex cursor-pointer items-center gap-2 rounded-button px-3 py-1.5 text-sm transition-colors " +
                                            (filter === f ? "bg-fg/[0.07] font-medium text-fg" : "text-muted hover:text-fg")
                                        }
                                    >
                                        {f === "all" ? "Alle" : statusOf(f).label}
                                        <span className="tabular-nums text-xs text-muted">{counts[f] ?? 0}</span>
                                    </button>
                                ))}
                            </div>
                            <div className="relative lg:w-72">
                                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder="Name, IP oder Fingerprint"
                                    className="w-full rounded-button border border-fg/10 bg-bg py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
                                />
                            </div>
                        </div>

                        {visible.length === 0 ? (
                            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                                <span className="grid h-11 w-11 place-items-center rounded-full bg-surface text-muted">
                                    <ServerIcon />
                                </span>
                                <p className="text-sm font-medium">
                                    {workers.length === 0 ? "Noch keine Worker" : "Keine Treffer"}
                                </p>
                                <p className="max-w-sm text-sm text-muted">
                                    {workers.length === 0
                                        ? "Sobald sich ein Worker meldet, erscheint seine Anfrage hier."
                                        : "Passe Filter oder Suche an."}
                                </p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="text-xs uppercase tracking-wider text-muted">
                                        <tr className="border-b border-fg/10">
                                            <th className="px-4 py-3 font-medium">Worker</th>
                                            <th className="px-4 py-3 font-medium">Status</th>
                                            <th className="hidden px-4 py-3 font-medium xl:table-cell">Fingerprint</th>
                                            <th className="hidden px-4 py-3 font-medium md:table-cell">Letzte Verbindung</th>
                                            <th className="hidden px-4 py-3 font-medium lg:table-cell">Zertifikat</th>
                                            <th className="px-4 py-3" />
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-fg/5">
                                        {visible.map((w) => (
                                            <WorkerRow
                                                key={w.requestId}
                                                worker={w}
                                                busy={busyId === w.requestId}
                                                onApprove={() => setDialog({ type: "approve", worker: w })}
                                                onReject={() => setDialog({ type: "reject", worker: w })}
                                                onDelete={() => setDialog({ type: "delete", worker: w })}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {dialog?.type === "approve" && (
                <ApproveDialog
                    worker={dialog.worker}
                    busy={busyId === dialog.worker.requestId}
                    onCancel={() => setDialog(null)}
                    onConfirm={() => approve(dialog.worker)}
                />
            )}
            {dialog?.type === "reject" && (
                <RejectDialog
                    worker={dialog.worker}
                    busy={busyId === dialog.worker.requestId}
                    onCancel={() => setDialog(null)}
                    onConfirm={(reason) => reject(dialog.worker, reason)}
                />
            )}
            {dialog?.type === "delete" && (
                <DeleteDialog
                    worker={dialog.worker}
                    busy={busyId === dialog.worker.requestId}
                    onCancel={() => setDialog(null)}
                    onConfirm={() => remove(dialog.worker)}
                />
            )}
        </section>
    );
}

/* ---------- Bausteine ---------- */

function Stat({ label, value, dot, highlight }) {
    return (
        <div className={`worker-reveal rounded-card border bg-bg p-5 ${highlight ? "border-warning/40" : "border-fg/10"}`}>
            <p className="flex items-center gap-2 text-sm text-muted">
                {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
                {label}
            </p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
        </div>
    );
}

function StatusPill({ status }) {
    const s = statusOf(status);
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.pill}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
            {s.label}
        </span>
    );
}

function PendingCard({ worker: w, busy, onApprove, onReject }) {
    const expiresAt = new Date(new Date(w.createdAt).getTime() + REQUEST_TTL_MS);
    return (
        <div className="flex flex-col gap-4 rounded-card border border-warning/30 bg-bg p-5">
            <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-button bg-warning/15 text-warning">
                    <ServerIcon />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{w.workerName}</p>
                    <p className="truncate font-mono text-xs text-muted">{w.workerIp || "–"}</p>
                </div>
                <span className="shrink-0 text-xs text-muted" title={formatDateTime(w.createdAt)}>
                    {relativeTime(w.createdAt)}
                </span>
            </div>

            <div className="rounded-button bg-surface/60 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-muted">Fingerprint</p>
                <Fingerprint value={w.fingerprint} />
            </div>

            <p className="text-xs text-muted">
                Anfrage läuft {relativeTime(expiresAt)} ab
            </p>

            <div className="mt-auto grid grid-cols-2 gap-2">
                <button
                    type="button"
                    onClick={onReject}
                    disabled={busy}
                    className="cursor-pointer rounded-button border border-fg/10 px-3 py-2 text-sm font-medium text-fg transition-colors hover:border-danger/40 hover:bg-danger/10 hover:text-danger disabled:opacity-60"
                >
                    Ablehnen
                </button>
                <button
                    type="button"
                    onClick={onApprove}
                    disabled={busy}
                    className="cursor-pointer rounded-button bg-primary px-3 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                    Freigeben
                </button>
            </div>
        </div>
    );
}

function WorkerRow({ worker: w, busy, onApprove, onReject, onDelete }) {
    const s = statusOf(w.status);
    return (
        <tr className="transition-colors hover:bg-fg/[0.02]">
            <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-button ${s.pill}`}>
                        <ServerIcon />
                    </span>
                    <div className="min-w-0">
                        <p className="truncate font-medium">{w.workerName}</p>
                        <p className="truncate font-mono text-xs text-muted">{w.workerIp || "–"}</p>
                    </div>
                </div>
            </td>
            <td className="px-4 py-3"><StatusPill status={w.status} /></td>
            <td className="hidden max-w-56 px-4 py-3 xl:table-cell"><Fingerprint value={w.fingerprint} /></td>
            <td className="hidden px-4 py-3 text-muted md:table-cell" title={formatDateTime(w.lastConnection)}>
                {w.lastConnection ? relativeTime(w.lastConnection) : "Nie"}
            </td>
            <td className="hidden px-4 py-3 lg:table-cell"><CertInfo notAfter={w.certNotAfter} /></td>
            <td className="px-4 py-3 text-right">
                {w.status === "Pending" ? (
                    <div className="flex justify-end gap-1">
                        <IconButton label="Ablehnen" onClick={onReject} disabled={busy} danger><XIcon /></IconButton>
                        <IconButton label="Freigeben" onClick={onApprove} disabled={busy}><CheckIcon /></IconButton>
                    </div>
                ) : (
                    <div className="flex items-center justify-end gap-3">
                        <span className="text-xs text-muted" title={formatDateTime(w.createdAt)}>
                            seit {new Date(w.registeredAt ?? w.createdAt).toLocaleDateString("de-DE")}
                        </span>
                        <IconButton label="Löschen" onClick={onDelete} disabled={busy} danger><TrashIcon /></IconButton>
                    </div>
                )}
            </td>
        </tr>
    );
}

function WorkerSummary({ worker: w }) {
    return (
        <dl className="mt-4 space-y-2 rounded-button bg-surface/60 p-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted">Name</dt><dd className="truncate">{w.workerName}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">IP</dt><dd className="font-mono text-xs">{w.workerIp || "–"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="shrink-0 text-muted">Fingerprint</dt><dd className="truncate font-mono text-xs" title={w.fingerprint}>{w.fingerprint}</dd></div>
        </dl>
    );
}

function ApproveDialog({ worker, busy, onCancel, onConfirm }) {
    return (
        <Dialog title="Worker freigeben?" onCancel={onCancel}>
            <p className="mt-2 text-sm text-muted">
                Prüfe, ob der Fingerprint mit dem auf dem Gerät angezeigten übereinstimmt. Nach der Freigabe erhält der Worker ein Zertifikat.
            </p>
            <WorkerSummary worker={worker} />
            <div className="mt-6 flex justify-end gap-2">
                <button type="button" onClick={onCancel} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
                    Abbrechen
                </button>
                <button
                    type="button"
                    onClick={onConfirm}
                    disabled={busy}
                    autoFocus
                    className="cursor-pointer rounded-button bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                    {busy ? "Wird freigegeben…" : "Freigeben"}
                </button>
            </div>
        </Dialog>
    );
}

function RejectDialog({ worker, busy, onCancel, onConfirm }) {
    const [reason, setReason] = useState("");
    const valid = reason.trim().length > 0;

    return (
        <Dialog title="Anfrage ablehnen?" onCancel={onCancel}>
            <p className="mt-2 text-sm text-muted">Der Worker erhält kein Zertifikat. Bitte gib einen Grund an.</p>
            <WorkerSummary worker={worker} />
            <form
                className="mt-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (valid) onConfirm(reason.trim());
                }}
            >
                <label htmlFor="reject-reason" className="text-sm font-medium">Grund</label>
                <textarea
                    id="reject-reason"
                    autoFocus
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="z. B. Unbekanntes Gerät"
                    className="mt-1.5 w-full resize-none rounded-button border border-fg/10 bg-bg px-3 py-2 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
                />
                <div className="mt-6 flex justify-end gap-2">
                    <button type="button" onClick={onCancel} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
                        Abbrechen
                    </button>
                    <button
                        type="submit"
                        disabled={!valid || busy}
                        className="cursor-pointer rounded-button bg-danger px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {busy ? "Wird abgelehnt…" : "Ablehnen"}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}

function DeleteDialog({ worker, busy, onCancel, onConfirm }) {
    return (
        <Dialog title="Worker löschen?" onCancel={onCancel}>
            <p className="mt-2 text-sm text-muted">
                Der Worker wird dauerhaft entfernt. Das kann nicht rückgängig gemacht werden.
            </p>
            <WorkerSummary worker={worker} />
            <div className="mt-6 flex justify-end gap-2">
                <button type="button" onClick={onCancel} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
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
        </Dialog>
    );
}

function Skeleton() {
    return (
        <div className="animate-pulse space-y-8" aria-busy="true" aria-label="Lädt">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-card bg-fg/[0.06]" />)}
            </div>
            <div className="h-80 rounded-card bg-fg/[0.06]" />
        </div>
    );
}
