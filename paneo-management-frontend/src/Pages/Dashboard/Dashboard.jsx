// src/Pages/Dashboard/Dashboard.jsx
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { gsap } from "gsap";
import { profileService } from "../../Services/profileService";
import { deviceService } from "../../Services/devicesService";
import { workerService } from "../../Services/workerService";
import { storageService } from "../../Services/storageService";
import { userManagementService } from "../../Services/userManagementService";
import { fileKind, formatSize } from "../FileExplorer/fileUtils";
import { relativeTime } from "../../utils/format";
import { WORKER_STATUS } from "../Worker/workerStatus";
import { useUser } from "../../Auth/UserContext";
import { hasRole } from "../../Auth/access";
import { useTranslation } from "react-i18next";

// Ergebnis eines Requests: { data } oder { error }
const settle = (promise) =>
    promise.then((data) => ({ data }), (e) => ({ error: e?.message ?? "Fehler" }));

function greeting() {
    const h = new Date().getHours();
    if (h < 11) return "Guten Morgen";
    if (h < 18) return "Guten Tag";
    return "Guten Abend";
}

export default function Dashboard() {
    const [state, setState] = useState(null);
    const rootRef = useRef(null);
    // Devices, workers, files and users are admin data: other roles neither load nor see them.
    const user = useUser();
    const isAdmin = hasRole(user, "Admin");

    useEffect(() => {
        const adminData = (load) => (isAdmin ? settle(load()) : Promise.resolve({ data: [] }));
        Promise.all([
            settle(profileService.me()),
            adminData(deviceService.collectDevices),
            adminData(workerService.collectWorkers),
            adminData(storageService.collectFiles),
            adminData(userManagementService.collectUsers),
        ]).then(([profile, devices, workers, files, users]) =>
            setState({ profile, devices, workers, files, users }));
    }, [isAdmin]);

    useLayoutEffect(() => {
        if (!state) return;
        const ctx = gsap.context(() => {
            gsap.fromTo(".dash-reveal", { y: 20, opacity: 0 }, {
                y: 0,
                opacity: 1,
                duration: 0.6,
                ease: "power3.out",
                stagger: 0.06,
            });
        }, rootRef);
        return () => ctx.revert();
    }, [state]);

    // Translation via i18n
    const { t } = useTranslation();

    const stats = useMemo(() => {
        if (!state) return null;
        const devices = state.devices.data ?? [];
        const workers = state.workers.data ?? [];
        const files = state.files.data ?? [];

        const byStatus = workers.reduce((acc, w) => {
            acc[w.status] = (acc[w.status] ?? 0) + 1;
            return acc;
        }, {});
        const byOS = devices.reduce((acc, d) => {
            const os = d.deviceOS?.toLowerCase() || "unbekannt";
            acc[os] = (acc[os] ?? 0) + 1;
            return acc;
        }, {});
        const byKind = files.reduce((acc, f) => {
            const k = fileKind(f.key);
            acc[k] = (acc[k] ?? 0) + 1;
            return acc;
        }, {});

        return {
            byStatus,
            byOS,
            byKind,
            pending: workers.filter((w) => w.status === "Pending"),
            activeWorkers: (byStatus.Registered ?? 0) + (byStatus.Approved ?? 0),
            totalSize: files.reduce((sum, f) => sum + (f.size ?? 0), 0),
            recentFiles: [...files]
                .sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified))
                .slice(0, 5),
        };
    }, [state]);

    if (!state) return <DashboardSkeleton />;

    const { profile, devices, workers, files, users } = state;
    const p = profile.data;
    const firstName = p?.fullName?.split(" ")[0];

    return (
        <section ref={rootRef} className="space-y-6">

            {/* Hero */}
            <div className="dash-reveal relative overflow-hidden rounded-card bg-[#0d1b2a] text-white">
                <img
                    src="/login-screen-image.jpg"
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover object-[50%_30%] opacity-35"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0d1b2a] via-[#0d1b2a]/85 to-[#0d1b2a]/30" />

                <div className="relative flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
                    <div className="space-y-3">
                        <p className="text-xs uppercase tracking-wider text-white/60">
                            {new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                        </p>
                        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                            {greeting()}{firstName ? `, ${firstName}` : ""}
                        </h1>
                        <p className="max-w-lg text-sm text-white/70">
                            {!isAdmin
                                ? "Schön, dass du da bist."
                                : stats.pending.length > 0
                                ? `${stats.pending.length} Worker-Anfrage${stats.pending.length === 1 ? " wartet" : "n warten"} auf deine Freigabe.`
                                : "Alles erledigt – es warten keine offenen Anfragen."}
                        </p>
                    </div>

                    {isAdmin && <div className="flex flex-wrap gap-2">
                        <Link
                            to="/files"
                            className="inline-flex items-center gap-2 rounded-button bg-white px-4 py-2.5 text-sm font-medium text-[#0d1b2a] transition hover:bg-white/90"
                        >
                            <UploadIcon /> Datei hochladen
                        </Link>
                        <Link
                            to="/devices"
                            className="inline-flex items-center gap-2 rounded-button border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20"
                        >
                            <PlusIcon /> Gerät hinzufügen
                        </Link>
                    </div>}
                    {!isAdmin && hasRole(user, "Scheduler") && (
                        <Link
                            to="/schedules"
                            className="inline-flex items-center gap-2 rounded-button bg-white px-4 py-2.5 text-sm font-medium text-[#0d1b2a] transition hover:bg-white/90"
                        >
                            Zu den Zeitplänen
                        </Link>
                    )}
                </div>
            </div>

            {profile.error && <Alert>{profile.error}</Alert>}

            {/* Kennzahlen */}
            {isAdmin && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    to="/devices"
                    label="Geräte"
                    icon={<DeviceIcon />}
                    result={devices}
                    value={devices.data?.length}
                    hint={Object.entries(stats.byOS).map(([os, n]) => `${n} ${os}`).join(" · ") || "Noch keine Geräte"}
                />
                <StatCard
                    to="/workers"
                    label="Aktive Worker"
                    icon={<ServerIcon />}
                    result={workers}
                    value={stats.activeWorkers}
                    hint={`${workers.data?.length ?? 0} gesamt`}
                    badge={stats.pending.length > 0 ? `${stats.pending.length} offen` : null}
                />
                <StatCard
                    to="/files"
                    label="Dateien"
                    icon={<FolderIcon />}
                    result={files}
                    value={files.data?.length}
                    hint={`${formatSize(stats.totalSize)} belegt`}
                />
                <StatCard
                    to="/users"
                    label="Benutzer"
                    icon={<UsersIcon />}
                    result={users}
                    value={users.data?.length}
                    hint={
                        users.data
                            ? [...new Set(users.data.map((u) => u.source))].join(" · ")
                            : ""
                    }
                />
            </div>}

            <div className="grid gap-6 lg:grid-cols-3">

                {/* Worker-Anfragen */}
                {isAdmin && <Card
                    className="lg:col-span-2"
                    title="Offene Worker-Anfragen"
                    action={<CardLink to="/workers">Alle Worker</CardLink>}
                >
                    {workers.error ? (
                        <Muted>{accessText(workers.error)}</Muted>
                    ) : (
                        <>
                            <StatusBar byStatus={stats.byStatus} total={workers.data.length} />
                            {stats.pending.length === 0 ? (
                                <EmptyState icon={<CheckIcon />} text="Keine offenen Anfragen" />
                            ) : (
                                <ul className="-mx-2 mt-4 divide-y divide-fg/5">
                                    {stats.pending.slice(0, 5).map((w) => (
                                        <li key={w.id} className="flex items-center gap-4 rounded-button px-2 py-3">
                                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-button bg-warning/15 text-warning">
                                                <ServerIcon />
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium">{w.workerName}</p>
                                                <p className="truncate font-mono text-xs text-muted">
                                                    {w.workerIp} · {w.fingerprint}
                                                </p>
                                            </div>
                                            <span className="hidden shrink-0 text-xs text-muted sm:block">
                                                {relativeTime(w.createdAt)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}
                </Card>}

                {/* Profil */}
                <Card title="Mein Profil">
                    {p ? (
                        <div className="space-y-5">
                            <div className="flex items-center gap-3">
                                <span className="grid h-12 w-12 place-items-center rounded-full bg-accent/15 text-sm font-semibold text-accent">
                                    {p.fullName?.split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase() || "?"}
                                </span>
                                <div className="min-w-0">
                                    <p className="truncate font-medium">{p.fullName || "–"}</p>
                                    <p className="truncate text-sm text-muted">{p.email || "–"}</p>
                                </div>
                            </div>
                            <dl className="space-y-3 border-t border-fg/10 pt-4 text-sm">
                                <Row label="User-ID" value={<span className="font-mono text-xs">{p.userId}</span>} />
                            </dl>
                        </div>
                    ) : (
                        <Muted>Profil konnte nicht geladen werden.</Muted>
                    )}
                </Card>

                {/* Zuletzt hochgeladen */}
                {isAdmin && <Card
                    className="lg:col-span-2"
                    title="Zuletzt hochgeladen"
                    action={<CardLink to="/files">Alle Dateien</CardLink>}
                >
                    {files.error ? (
                        <Muted>{accessText(files.error)}</Muted>
                    ) : stats.recentFiles.length === 0 ? (
                        <EmptyState icon={<FolderIcon />} text="Noch keine Dateien hochgeladen" />
                    ) : (
                        <ul className="-mx-2 divide-y divide-fg/5">
                            {stats.recentFiles.map((f) => (
                                <li key={f.key} className="flex items-center gap-4 px-2 py-3">
                                    <FileBadge name={f.key} />
                                    <p className="min-w-0 flex-1 truncate text-sm" title={f.key}>{f.key}</p>
                                    <span className="shrink-0 text-xs tabular-nums text-muted">{formatSize(f.size)}</span>
                                    <span className="hidden w-28 shrink-0 text-right text-xs text-muted sm:block">
                                        {relativeTime(f.lastModified)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>}

                {/* Speicher nach Typ */}
                {isAdmin && <Card title="Speicher nach Typ">
                    {files.error ? (
                        <Muted>{accessText(files.error)}</Muted>
                    ) : (
                        <Breakdown counts={stats.byKind} total={files.data.length} />
                    )}
                </Card>}
            </div>
        </section>
    );
}

/* ---------- Bausteine ---------- */

function accessText(error) {
    return /403/.test(error) ? "Kein Zugriff – nur für Administratoren." : error;
}

function Card({ title, action, children, className = "" }) {
    return (
        <div className={`dash-reveal rounded-card border border-fg/10 bg-bg p-6 ${className}`}>
            <div className="mb-5 flex items-center justify-between gap-4">
                <h2 className="text-base font-semibold tracking-tight">{title}</h2>
                {action}
            </div>
            {children}
        </div>
    );
}

function CardLink({ to, children }) {
    return (
        <Link to={to} className="group inline-flex items-center gap-1 text-xs font-medium text-muted transition hover:text-fg">
            {children}
            <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
        </Link>
    );
}

function StatCard({ to, label, icon, result, value, hint, badge }) {
    const denied = Boolean(result.error);
    return (
        <Link
            to={to}
            className="dash-reveal group relative flex flex-col gap-4 rounded-card border border-fg/10 bg-bg p-5 transition-[translate,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-fg/20 hover:shadow-lg hover:shadow-fg/5"
        >
            <div className="flex items-center justify-between">
                <span className="grid h-10 w-10 place-items-center rounded-button bg-surface text-fg">
                    {icon}
                </span>
                {badge && (
                    <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-medium text-warning">
                        {badge}
                    </span>
                )}
            </div>
            <div>
                <p className="text-sm text-muted">{label}</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
                    {denied ? "–" : value ?? 0}
                </p>
                <p className="mt-1 truncate text-xs capitalize text-muted">
                    {denied ? accessText(result.error) : hint || " "}
                </p>
            </div>
        </Link>
    );
}

function StatusBar({ byStatus, total }) {
    if (!total) return null;
    const entries = Object.keys(WORKER_STATUS).filter((s) => byStatus[s]);
    return (
        <div className="space-y-3">
            <div className="flex h-2 overflow-hidden rounded-full bg-surface">
                {entries.map((s) => (
                    <span
                        key={s}
                        className={WORKER_STATUS[s].dot}
                        style={{ width: `${(byStatus[s] / total) * 100}%` }}
                    />
                ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
                {entries.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5 text-xs text-muted">
                        <span className={`h-2 w-2 rounded-full ${WORKER_STATUS[s].dot}`} />
                        {WORKER_STATUS[s].label}
                        <span className="tabular-nums text-fg">{byStatus[s]}</span>
                    </span>
                ))}
            </div>
        </div>
    );
}

const KIND_LABEL = {
    image: "Bilder", video: "Videos", audio: "Audio", pdf: "PDF", doc: "Dokumente",
    sheet: "Tabellen", archive: "Archive", code: "Code", file: "Sonstige",
};

function Breakdown({ counts, total }) {
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return <EmptyState icon={<FolderIcon />} text="Keine Dateien" />;
    return (
        <ul className="space-y-4">
            {entries.map(([kind, n]) => (
                <li key={kind} className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                        <span>{KIND_LABEL[kind] ?? kind}</span>
                        <span className="tabular-nums text-muted">{n}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                        <span
                            className="block h-full rounded-full bg-accent"
                            style={{ width: `${(n / total) * 100}%` }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

const KIND_STYLE = {
    image: "bg-accent/15 text-accent",
    video: "bg-danger/15 text-danger",
    audio: "bg-success/15 text-success",
    pdf: "bg-danger/15 text-danger",
};

function FileBadge({ name }) {
    const kind = fileKind(name);
    const ext = name.includes(".") ? name.split(".").pop().toUpperCase().slice(0, 4) : "FILE";
    return (
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-button text-[10px] font-semibold ${KIND_STYLE[kind] ?? "bg-surface text-muted"}`}>
            {ext}
        </span>
    );
}

function Row({ label, value }) {
    return (
        <div className="flex items-baseline justify-between gap-4">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 truncate text-right">{value || "–"}</dd>
        </div>
    );
}

function EmptyState({ icon, text }) {
    return (
        <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-sm text-muted">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-surface">{icon}</span>
            {text}
        </div>
    );
}

function Muted({ children }) {
    return <p className="text-sm text-muted">{children}</p>;
}

function Alert({ children }) {
    return (
        <div role="alert" className="rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {children}
        </div>
    );
}

function DashboardSkeleton() {
    return (
        <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Lädt">
            <div className="h-44 rounded-card bg-fg/[0.06]" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-40 rounded-card bg-fg/[0.06]" />)}
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
                <div className="h-64 rounded-card bg-fg/[0.06] lg:col-span-2" />
                <div className="h-64 rounded-card bg-fg/[0.06]" />
            </div>
        </div>
    );
}

/* ---------- Icons ---------- */

function Icon({ children }) {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    );
}
function DeviceIcon() {
    return <Icon><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Icon>;
}
function ServerIcon() {
    return <Icon><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></Icon>;
}
function FolderIcon() {
    return <Icon><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></Icon>;
}
function UsersIcon() {
    return <Icon><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /><path d="M18 14a6.5 6.5 0 0 1 3.5 6" /></Icon>;
}
function UploadIcon() {
    return <Icon><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Icon>;
}
function PlusIcon() {
    return <Icon><path d="M12 5v14M5 12h14" /></Icon>;
}
function CheckIcon() {
    return <Icon><path d="m5 12 5 5 9-10" /></Icon>;
}
