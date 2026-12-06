// src/Pages/DeviceManagement/DeviceManagement.jsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { deviceService } from "../../Services/devicesService";
import PageHeader from "../../Layout/PageHeader";
import { formatDateTime, relativeTime } from "../../utils/format";
import {
    Banner, CertInfo, CheckIcon, Dialog, Fingerprint, IconButton,
    RefreshIcon, SearchIcon, Svg, TrashIcon, XIcon,
} from "../../Components/AdminUi";
import { DEVICE_STATUS, deviceStatusOf, formatBytes, formatUptime } from "./deviceStatus";

// Neue Registrierungen sollen ohne Klick auftauchen
const AUTO_REFRESH_MS = 15_000;
// Device meldet seinen Status standardmäßig alle 30 s – danach gilt es als offline
const ONLINE_WINDOW_MS = 2 * 60 * 1000;

const FILTERS = ["all", ...Object.keys(DEVICE_STATUS)];

const errorText = (e, fallback) => e?.message || fallback;

// Manuelle Geräte haben LastConnection = 0001-01-01
const hasConnected = (d) => d.lastConnection && new Date(d.lastConnection).getFullYear() > 2000;
const isOnline = (d) =>
    d.status === "Registered" && hasConnected(d) && Date.now() - new Date(d.lastConnection).getTime() < ONLINE_WINDOW_MS;

export default function DeviceManagement() {
    const [devices, setDevices] = useState(null);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null); // { type: "success" | "error", text }
    const [busyId, setBusyId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState("all");
    const [query, setQuery] = useState("");
    const [dialog, setDialog] = useState(null); // { type: "approve" | "reject" | "revoke" | "delete" | "add", device? }
    const rootRef = useRef(null);

    const loadDevices = useCallback(() => {
        return deviceService
            .collectDevices()
            .then((data) => {
                setDevices(data);
                setError(null);
            })
            .catch((e) => setError(errorText(e, "Geräte konnten nicht geladen werden.")))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadDevices();
        const timer = setInterval(() => {
            if (document.visibilityState === "visible") loadDevices();
        }, AUTO_REFRESH_MS);
        return () => clearInterval(timer);
    }, [loadDevices]);

    function refresh() {
        setLoading(true);
        loadDevices();
    }

    const loaded = devices !== null;
    useLayoutEffect(() => {
        if (!loaded) return;
        const ctx = gsap.context(() => {
            gsap.fromTo(".device-reveal", { y: 16, opacity: 0 }, {
                y: 0, opacity: 1, duration: 0.5, ease: "power3.out", stagger: 0.06,
            });
        }, rootRef);
        return () => ctx.revert();
    }, [loaded]);

    async function runAction(key, action, successText) {
        setBusyId(key);
        setNotice(null);
        try {
            await action();
            setNotice({ type: "success", text: successText });
        } catch (e) {
            setNotice({ type: "error", text: errorText(e, "Aktion fehlgeschlagen.") });
        } finally {
            setDialog(null);
            await loadDevices(); // Status kann sich geändert haben (z. B. 409/410)
            setBusyId(null);
        }
    }

    const approve = (d) =>
        runAction(d.id, () => deviceService.approveDevice(d.requestId),
            `„${d.deviceName}“ wurde freigegeben. Das Gerät holt sich sein Zertifikat beim nächsten Poll.`);
    const reject = (d, reason) =>
        runAction(d.id, () => deviceService.rejectDevice(d.requestId, reason), `„${d.deviceName}“ wurde abgelehnt.`);
    const revoke = (d) =>
        runAction(d.id, () => deviceService.revokeDevice(d.id), `„${d.deviceName}“ wurde widerrufen.`);
    const remove = (d) =>
        runAction(d.id, () => deviceService.deleteDevice(d.id), `„${d.deviceName}“ wurde gelöscht.`);
    const add = (name, os) =>
        runAction("add", () => deviceService.addManualDevice(name, os), `„${name}“ wurde hinzugefügt.`);

    const counts = useMemo(() => {
        const c = { all: devices?.length ?? 0, online: 0 };
        for (const d of devices ?? []) {
            c[d.status] = (c[d.status] ?? 0) + 1;
            if (isOnline(d)) c.online++;
        }
        return c;
    }, [devices]);

    const pending = useMemo(() => (devices ?? []).filter((d) => d.status === "Pending"), [devices]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (devices ?? []).filter((d) =>
            (filter === "all" || d.status === filter) &&
            (!q || [d.deviceName, d.hostname, d.deviceIp, d.fingerprint, d.deviceOS, String(d.id)]
                .some((v) => v?.toLowerCase().includes(q))));
    }, [devices, filter, query]);

    return (
        <section ref={rootRef}>
            <PageHeader
                eyebrow="Verwaltung"
                title="Device Management"
                description="Alle Geräte, die sich über einen Worker registriert haben oder manuell hinzugefügt wurden."
                actions={
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={refresh}
                            disabled={loading}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 bg-bg px-4 py-2.5 text-sm font-medium transition-colors hover:border-fg/25 disabled:opacity-60"
                        >
                            <RefreshIcon className={loading ? "animate-spin" : ""} />
                            Aktualisieren
                        </button>
                        <button
                            type="button"
                            onClick={() => setDialog({ type: "add" })}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
                        >
                            <PlusIcon />
                            Manuell hinzufügen
                        </button>
                    </div>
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
                        <Stat label="Online" value={counts.online} dot="bg-success" />
                        <Stat label="Ausstehend" value={counts.Pending ?? 0} dot="bg-warning" highlight={pending.length > 0} />
                        <Stat
                            label="Abgelehnt / abgelaufen"
                            value={(counts.Rejected ?? 0) + (counts.Expired ?? 0) + (counts.Revoked ?? 0)}
                            dot="bg-muted"
                        />
                    </div>

                    {/* Offene Registrierungen */}
                    {pending.length > 0 && (
                        <div className="device-reveal">
                            <div className="mb-4 flex items-center gap-2">
                                <span className="relative flex h-2 w-2">
                                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning opacity-60" />
                                    <span className="relative inline-flex h-2 w-2 rounded-full bg-warning" />
                                </span>
                                <h2 className="text-base font-semibold tracking-tight">Wartet auf Freigabe</h2>
                                <span className="text-sm text-muted">({pending.length})</span>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                                {pending.map((d) => (
                                    <PendingCard
                                        key={d.id}
                                        device={d}
                                        busy={busyId === d.id}
                                        onApprove={() => setDialog({ type: "approve", device: d })}
                                        onReject={() => setDialog({ type: "reject", device: d })}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Alle Geräte */}
                    <div className="device-reveal overflow-hidden rounded-card border border-fg/10 bg-bg">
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
                                        {f === "all" ? "Alle" : deviceStatusOf(f).label}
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
                                    placeholder="Name, IP, OS oder Fingerprint"
                                    aria-label="Geräte suchen"
                                    className="w-full rounded-button border border-fg/10 bg-bg py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
                                />
                            </div>
                        </div>

                        {visible.length === 0 ? (
                            <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                                <span className="grid h-11 w-11 place-items-center rounded-full bg-surface text-muted">
                                    <DeviceIcon />
                                </span>
                                <p className="text-sm font-medium">
                                    {devices.length === 0 ? "Noch keine Geräte" : "Keine Treffer"}
                                </p>
                                <p className="max-w-sm text-sm text-muted">
                                    {devices.length === 0
                                        ? "Sobald sich ein Gerät über einen Worker meldet, erscheint seine Anfrage hier."
                                        : "Passe Filter oder Suche an."}
                                </p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="text-xs uppercase tracking-wider text-muted">
                                        <tr className="border-b border-fg/10">
                                            <th className="px-4 py-3 font-medium">Gerät</th>
                                            <th className="px-4 py-3 font-medium">Status</th>
                                            <th className="hidden px-4 py-3 font-medium lg:table-cell">System</th>
                                            <th className="hidden px-4 py-3 font-medium md:table-cell">Letzte Verbindung</th>
                                            <th className="hidden px-4 py-3 font-medium xl:table-cell">Zertifikat</th>
                                            <th className="px-4 py-3" />
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-fg/5">
                                        {visible.map((d) => (
                                            <DeviceRow
                                                key={d.id}
                                                device={d}
                                                busy={busyId === d.id}
                                                onApprove={() => setDialog({ type: "approve", device: d })}
                                                onReject={() => setDialog({ type: "reject", device: d })}
                                                onRevoke={() => setDialog({ type: "revoke", device: d })}
                                                onDelete={() => setDialog({ type: "delete", device: d })}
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
                <ConfirmDialog
                    title="Gerät freigeben?"
                    text="Prüfe, ob der Fingerprint mit dem im Log des Geräts übereinstimmt. Nach der Freigabe erhält das Gerät ein Zertifikat und verbindet sich per mTLS mit dem Worker."
                    device={dialog.device}
                    busy={busyId === dialog.device.id}
                    confirmLabel="Freigeben"
                    busyLabel="Wird freigegeben…"
                    onCancel={() => setDialog(null)}
                    onConfirm={() => approve(dialog.device)}
                />
            )}
            {dialog?.type === "reject" && (
                <RejectDialog
                    device={dialog.device}
                    busy={busyId === dialog.device.id}
                    onCancel={() => setDialog(null)}
                    onConfirm={(reason) => reject(dialog.device, reason)}
                />
            )}
            {dialog?.type === "revoke" && (
                <ConfirmDialog
                    title="Gerät widerrufen?"
                    text="Das Zertifikat wird gesperrt: Der Worker lehnt die nächste Verbindung des Geräts ab. Für eine erneute Nutzung muss sich das Gerät neu registrieren."
                    device={dialog.device}
                    busy={busyId === dialog.device.id}
                    confirmLabel="Widerrufen"
                    busyLabel="Wird widerrufen…"
                    danger
                    onCancel={() => setDialog(null)}
                    onConfirm={() => revoke(dialog.device)}
                />
            )}
            {dialog?.type === "delete" && (
                <ConfirmDialog
                    title="Gerät löschen?"
                    text="Das Gerät wird dauerhaft entfernt. Das kann nicht rückgängig gemacht werden."
                    device={dialog.device}
                    busy={busyId === dialog.device.id}
                    confirmLabel="Löschen"
                    busyLabel="Wird gelöscht…"
                    danger
                    onCancel={() => setDialog(null)}
                    onConfirm={() => remove(dialog.device)}
                />
            )}
            {dialog?.type === "add" && (
                <AddDialog
                    busy={busyId === "add"}
                    onCancel={() => setDialog(null)}
                    onConfirm={add}
                />
            )}
        </section>
    );
}

/* ---------- Bausteine ---------- */

function Stat({ label, value, dot, highlight }) {
    return (
        <div className={`device-reveal rounded-card border bg-bg p-5 ${highlight ? "border-warning/40" : "border-fg/10"}`}>
            <p className="flex items-center gap-2 text-sm text-muted">
                {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
                {label}
            </p>
            <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
        </div>
    );
}

function StatusPill({ device: d }) {
    const online = isOnline(d);
    const s = d.status === "Registered" && !online
        ? { dot: "bg-muted", pill: "bg-muted/15 text-muted" }
        : deviceStatusOf(d.status);
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.pill}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${online ? "animate-pulse" : ""}`} />
            {d.status === "Registered" ? (online ? "Online" : "Offline") : s.label}
        </span>
    );
}

function PendingCard({ device: d, busy, onApprove, onReject }) {
    return (
        <div className="flex flex-col gap-4 rounded-card border border-warning/30 bg-bg p-5">
            <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-button bg-warning/15 text-warning">
                    <DeviceIcon />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{d.deviceName}</p>
                    <p className="truncate font-mono text-xs text-muted">
                        {[d.hostname, d.deviceIp].filter(Boolean).join(" · ") || "–"}
                    </p>
                </div>
                <span className="shrink-0 text-xs text-muted" title={formatDateTime(d.createdAt)}>
                    {relativeTime(d.createdAt)}
                </span>
            </div>

            <div className="rounded-button bg-surface/60 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wider text-muted">Fingerprint</p>
                <div className="text-base tracking-widest"><Fingerprint value={d.fingerprint} /></div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <dt className="text-muted">System</dt>
                <dd className="truncate text-right" title={d.deviceOS}>{d.deviceOS || "–"}</dd>
                <dt className="text-muted">Agent</dt>
                <dd className="truncate text-right">{d.agentVersion || "–"}</dd>
                <dt className="text-muted">Worker</dt>
                <dd className="truncate text-right">{d.workerId != null ? `#${d.workerId}` : "–"}</dd>
            </dl>

            {d.expiresAt && (
                <p className="text-xs text-muted">Anfrage läuft {relativeTime(d.expiresAt)} ab</p>
            )}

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

function DeviceRow({ device: d, busy, onApprove, onReject, onRevoke, onDelete }) {
    const s = deviceStatusOf(d.status);
    const canRevoke = d.status === "Approved" || d.status === "Registered";
    return (
        <tr className="transition-colors hover:bg-fg/[0.02]">
            <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-button ${s.pill}`}>
                        <DeviceIcon />
                    </span>
                    <div className="min-w-0">
                        <p className="truncate font-medium">{d.deviceName || "–"}</p>
                        <p className="truncate font-mono text-xs text-muted">
                            #{d.id}{d.deviceIp ? ` · ${d.deviceIp}` : ""}
                        </p>
                    </div>
                </div>
            </td>
            <td className="px-4 py-3">
                <StatusPill device={d} />
                {d.status === "Rejected" && d.rejectReason && (
                    <p className="mt-1 max-w-48 truncate text-xs text-muted" title={d.rejectReason}>{d.rejectReason}</p>
                )}
            </td>
            <td className="hidden px-4 py-3 lg:table-cell">
                <p className="max-w-56 truncate" title={d.deviceOS}>{d.deviceOS || "–"}</p>
                <SystemInfo device={d} />
            </td>
            <td className="hidden px-4 py-3 text-muted md:table-cell" title={hasConnected(d) ? formatDateTime(d.lastConnection) : ""}>
                {hasConnected(d) ? relativeTime(d.lastConnection) : "Nie"}
            </td>
            <td className="hidden px-4 py-3 xl:table-cell"><CertInfo notAfter={d.certNotAfter} /></td>
            <td className="px-4 py-3 text-right">
                {d.status === "Pending" ? (
                    <div className="flex justify-end gap-1">
                        <IconButton label="Ablehnen" onClick={onReject} disabled={busy} danger><XIcon /></IconButton>
                        <IconButton label="Freigeben" onClick={onApprove} disabled={busy}><CheckIcon /></IconButton>
                    </div>
                ) : (
                    <div className="flex justify-end gap-1">
                        {canRevoke && (
                            <IconButton label="Widerrufen" onClick={onRevoke} disabled={busy} danger><BanIcon /></IconButton>
                        )}
                        <IconButton label="Löschen" onClick={onDelete} disabled={busy} danger><TrashIcon /></IconButton>
                    </div>
                )}
            </td>
        </tr>
    );
}

function SystemInfo({ device: d }) {
    if (d.cpuUsagePercent == null && d.memoryTotalBytes == null) return null;
    const memPct = d.memoryTotalBytes ? Math.round((d.memoryUsedBytes / d.memoryTotalBytes) * 100) : null;
    return (
        <p className="mt-0.5 text-xs tabular-nums text-muted">
            CPU {d.cpuUsagePercent != null ? `${Math.round(d.cpuUsagePercent)} %` : "–"}
            {" · "}
            <span title={`${formatBytes(d.memoryUsedBytes)} / ${formatBytes(d.memoryTotalBytes)}`}>
                RAM {memPct != null ? `${memPct} %` : "–"}
            </span>
            {" · "}
            Uptime {formatUptime(d.uptimeSeconds)}
        </p>
    );
}

function DeviceSummary({ device: d }) {
    const rows = [
        ["Name", d.deviceName],
        ["Hostname", d.hostname],
        ["IP", d.deviceIp],
        ["System", d.deviceOS],
        ["Fingerprint", d.fingerprint],
    ].filter(([, v]) => v);
    return (
        <dl className="mt-4 space-y-2 rounded-button bg-surface/60 p-3 text-sm">
            {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                    <dt className="shrink-0 text-muted">{k}</dt>
                    <dd className={`truncate ${k === "Fingerprint" || k === "IP" ? "font-mono text-xs" : ""}`} title={v}>{v}</dd>
                </div>
            ))}
        </dl>
    );
}

function ConfirmDialog({ title, text, device, busy, confirmLabel, busyLabel, danger, onCancel, onConfirm }) {
    return (
        <Dialog title={title} onCancel={onCancel}>
            <p className="mt-2 text-sm text-muted">{text}</p>
            <DeviceSummary device={device} />
            <div className="mt-6 flex justify-end gap-2">
                <button type="button" onClick={onCancel} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
                    Abbrechen
                </button>
                <button
                    type="button"
                    onClick={onConfirm}
                    disabled={busy}
                    autoFocus
                    className={
                        "cursor-pointer rounded-button px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60 " +
                        (danger ? "bg-danger text-white" : "bg-primary text-primary-fg")
                    }
                >
                    {busy ? busyLabel : confirmLabel}
                </button>
            </div>
        </Dialog>
    );
}

function RejectDialog({ device, busy, onCancel, onConfirm }) {
    const [reason, setReason] = useState("");
    const valid = reason.trim().length > 0;

    return (
        <Dialog title="Anfrage ablehnen?" onCancel={onCancel}>
            <p className="mt-2 text-sm text-muted">Das Gerät erhält kein Zertifikat. Bitte gib einen Grund an.</p>
            <DeviceSummary device={device} />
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
                    maxLength={500}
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

function AddDialog({ busy, onCancel, onConfirm }) {
    const [name, setName] = useState("");
    const [os, setOs] = useState("custom");
    const valid = name.trim().length > 0;
    const inputClass = "mt-1.5 w-full rounded-button border border-fg/10 bg-bg px-3 py-2 text-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15";

    return (
        <Dialog title="Gerät manuell hinzufügen" onCancel={onCancel}>
            <p className="mt-2 text-sm text-muted">
                Für Geräte ohne Agent. Geräte mit Agent registrieren sich selbst über einen Worker.
            </p>
            <form
                className="mt-4 space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (valid) onConfirm(name.trim(), os);
                }}
            >
                <div>
                    <label htmlFor="device-name" className="text-sm font-medium">Gerätename</label>
                    <input id="device-name" autoFocus maxLength={100} value={name}
                        onChange={(e) => setName(e.target.value)} className={inputClass} />
                </div>
                <div>
                    <label htmlFor="device-os" className="text-sm font-medium">Betriebssystem</label>
                    <select id="device-os" value={os} onChange={(e) => setOs(e.target.value)} className={inputClass}>
                        <option value="custom">Custom</option>
                        <option value="raspberrypi">Raspberry Pi</option>
                    </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={onCancel} className="cursor-pointer rounded-button px-4 py-2 text-sm font-medium text-muted hover:text-fg">
                        Abbrechen
                    </button>
                    <button
                        type="submit"
                        disabled={!valid || busy}
                        className="cursor-pointer rounded-button bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {busy ? "Wird hinzugefügt…" : "Hinzufügen"}
                    </button>
                </div>
            </form>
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

/* ---------- Icons ---------- */

function DeviceIcon() {
    return <Svg size={18}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Svg>;
}
function PlusIcon() {
    return <Svg><path d="M12 5v14M5 12h14" /></Svg>;
}
function BanIcon() {
    return <Svg><circle cx="12" cy="12" r="8" /><path d="m6.5 6.5 11 11" /></Svg>;
}
