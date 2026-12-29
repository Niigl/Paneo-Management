// src/Pages/System/System.jsx
// Status der Infrastruktur (OpenBao, PostgreSQL, Garage S3) aus /api/v1/System/health.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import PageHeader from "../../Layout/PageHeader";
import { systemService } from "../../Services/systemService";
import { httpText, interpret, parseHealth } from "./systemHealth";
import RegistrationCard from "./RegistrationCard";
import { useUser } from "../../Auth/UserContext";

const REFRESH_MS = 30000;
const HISTORY = 20;

const LEVEL = {
    ok: { label: "Ready", dot: "bg-success", text: "text-success", soft: "bg-success/12 text-success", ring: "border-fg/10" },
    warn: { label: "Restricted", dot: "bg-warning", text: "text-warning", soft: "bg-warning/15 text-warning", ring: "border-warning/40" },
    down: { label: "Degraded", dot: "bg-danger", text: "text-danger", soft: "bg-danger/12 text-danger", ring: "border-danger/40" },
};

const ROLE = {
    vault: "Secrets & Zertifikate",
    database: "Datenbank",
    storage: "Objektspeicher (S3)",
    generic: "Dienst",
};

function errorText(e) {
    const m = e?.message ?? "";
    if (/403/.test(m)) return "Keine Berechtigung – der Systemstatus ist nur für Administratoren sichtbar.";
    return m || "Systemstatus konnte nicht geladen werden.";
}

function since(date, now) {
    if (!date) return "–";
    const s = Math.max(0, Math.round((now - date) / 1000));
    if (s < 5) return "gerade eben";
    if (s < 60) return `vor ${s} Sek.`;
    const m = Math.round(s / 60);
    return m < 60 ? `vor ${m} Min.` : date.toLocaleTimeString("de-DE");
}

export default function System() {
    const isAdmin = useUser()?.roles?.includes("Admin");
    const [services, setServices] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [checkedAt, setCheckedAt] = useState(null);
    const [requestMs, setRequestMs] = useState(null);
    const [history, setHistory] = useState({}); // name -> [{ at, level, code }]
    const [auto, setAuto] = useState(true);
    const [now, setNow] = useState(() => Date.now());
    const rootRef = useRef(null);

    const load = useCallback(() => {
        const started = performance.now();
        return systemService
            .gethealth()
            .then((raw) => {
                const list = parseHealth(raw).map(interpret);
                const at = new Date();
                setServices(list);
                setError(null);
                setCheckedAt(at);
                setRequestMs(performance.now() - started);
                setHistory((h) => {
                    const next = { ...h };
                    for (const s of list) {
                        next[s.name] = [...(h[s.name] ?? []), { at, level: s.level, code: s.statusCode }].slice(-HISTORY);
                    }
                    return next;
                });
            })
            .catch((e) => setError(errorText(e)))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        if (!auto) return;
        const id = setInterval(load, REFRESH_MS);
        return () => clearInterval(id);
    }, [auto, load]);

    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 5000);
        return () => clearInterval(id);
    }, []);

    const loaded = services !== null;
    useLayoutEffect(() => {
        if (!loaded) return;
        const ctx = gsap.context(() => {
            gsap.fromTo(".sys-reveal", { y: 16, opacity: 0 }, {
                y: 0, opacity: 1, duration: 0.5, ease: "power3.out", stagger: 0.07,
            });
        }, rootRef);
        return () => ctx.revert();
    }, [loaded]);

    function refresh() {
        setLoading(true);
        load();
    }

    return (
        <section ref={rootRef}>
            <PageHeader
                eyebrow="Infrastruktur"
                title="System"
                description="Live-Status der Dienste, auf denen Paneo läuft."
                actions={
                    <>
                        <button
                            type="button"
                            onClick={() => setAuto((a) => !a)}
                            aria-pressed={auto}
                            title={`Automatisch alle ${REFRESH_MS / 1000} Sekunden prüfen`}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-button border border-fg/10 bg-bg px-3 py-2.5 text-sm text-muted transition-colors hover:border-fg/25 hover:text-fg"
                        >
                            <span className={`relative inline-flex h-4 w-7 rounded-full transition-colors ${auto ? "bg-accent" : "bg-fg/15"}`}>
                                <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-bg transition-transform ${auto ? "translate-x-3.5" : "translate-x-0.5"}`} />
                            </span>
                            Auto ({REFRESH_MS / 1000}s)
                        </button>
                        <button
                            type="button"
                            onClick={refresh}
                            disabled={loading}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                        >
                            <Svg className={loading ? "animate-spin" : ""}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></Svg>
                            Jetzt prüfen
                        </button>
                    </>
                }
            />

            {isAdmin && <RegistrationCard />}

            {error && (
                <div role="alert" className="mb-6 rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                    {error}{loaded && " Angezeigt wird der letzte erfolgreiche Stand."}
                </div>
            )}

            {!loaded ? (
                !error && <Skeleton />
            ) : services.length === 0 ? (
                <div className="rounded-card border border-fg/10 bg-bg px-6 py-16 text-center text-sm text-muted">
                    Die API hat keine Dienste gemeldet. Prüfe die Einträge unter <code className="font-mono">Health:*</code> in der Backend-Konfiguration.
                </div>
            ) : (
                <div className="space-y-6">
                    <Overview services={services} checkedAt={checkedAt} requestMs={requestMs} now={now} auto={auto} />
                    <div className="grid gap-4 lg:grid-cols-3">
                        {services.map((s) => (
                            <ServiceCard key={s.name} service={s} history={history[s.name] ?? []} />
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}

/* ---------- Übersicht ---------- */

function Overview({ services, checkedAt, requestMs, now, auto }) {
    const down = services.filter((s) => s.level === "down").length;
    const warn = services.filter((s) => s.level === "warn").length;
    const level = down ? "down" : warn ? "warn" : "ok";
    const title = down
        ? `${down} von ${services.length} ${services.length === 1 ? "System" : "Systemen"} nicht aktiv`
        : warn ? `${warn} ${warn === 1 ? "System" : "Systeme"} eingeschränkt`
            : "Alle Systeme betriebsbereit";
    const glow = { ok: "bg-[#34c47c]/20", warn: "bg-[#fdae4b]/20", down: "bg-[#ff5c7c]/25" }[level];
    const dot = { ok: "bg-[#34c47c]", warn: "bg-[#fdae4b]", down: "bg-[#ff5c7c]" }[level];

    return (
        <div className="sys-reveal relative overflow-hidden rounded-card border border-white/10 bg-[#0d1b2a] p-6 text-white sm:p-8">
            <div className={`pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full blur-3xl ${glow}`} />
            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-5">
                    <span className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                        <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-25 ${dot}`} />
                        <span className={`relative grid h-10 w-10 place-items-center rounded-full ${dot} text-[#0d1b2a]`}>
                            {level === "ok"
                                ? <Svg size={20} strokeWidth={2.5}><path d="m5 12 5 5 9-10" /></Svg>
                                : <Svg size={20} strokeWidth={2.5}><path d="M12 7v6M12 17h.01" /></Svg>}
                        </span>
                    </span>
                    <div>
                        <p className="text-xs uppercase tracking-wider text-white/60">Gesamtstatus</p>
                        <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {services.map((s) => (
                                <span key={s.name} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-white/80">
                                    <span className={`h-1.5 w-1.5 rounded-full ${{ ok: "bg-[#34c47c]", warn: "bg-[#fdae4b]", down: "bg-[#ff5c7c]" }[s.level]}`} />
                                    {s.name}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>

                <dl className="grid grid-cols-3 gap-6 text-sm lg:text-right">
                    <div>
                        <dt className="text-xs text-white/50">Dienste</dt>
                        <dd className="mt-1 text-xl font-semibold tabular-nums">
                            {services.length - down - warn}<span className="text-white/40">/{services.length}</span>
                        </dd>
                    </div>
                    <div>
                        <dt className="text-xs text-white/50">Antwortzeit</dt>
                        <dd className="mt-1 text-xl font-semibold tabular-nums">
                            {requestMs != null ? `${Math.round(requestMs)}` : "–"}<span className="text-sm text-white/40"> ms</span>
                        </dd>
                    </div>
                    <div>
                        <dt className="text-xs text-white/50">Geprüft</dt>
                        <dd className="mt-1 text-xl font-semibold" title={checkedAt?.toLocaleString("de-DE")}>{since(checkedAt, now)}</dd>
                        <dd className="text-[11px] text-white/40">{auto ? "Auto-Aktualisierung an" : "Auto-Aktualisierung aus"}</dd>
                    </div>
                </dl>
            </div>
        </div>
    );
}

/* ---------- Dienst-Karte ---------- */

function ServiceCard({ service: s, history }) {
    const [showRaw, setShowRaw] = useState(false);
    const lv = LEVEL[s.level];

    return (
        <article className={`sys-reveal flex flex-col rounded-card border bg-bg ${lv.ring}`}>
            <header className="flex items-start gap-3 p-5 pb-4">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-button ${lv.soft}`}>
                    <KindIcon kind={s.kind} />
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold tracking-tight">{s.name}</h3>
                    <p className="truncate text-xs text-muted">{s.role || ROLE[s.kind]}</p>
                </div>
                <StatusCode code={s.statusCode} offline={s.offline} />
            </header>

            <div className="px-5">
                <div className={`flex items-start gap-2.5 rounded-button px-3 py-2 text-sm ${lv.soft}`}>
                    <span className="relative mt-1.5 flex h-2 w-2 shrink-0">
                        {s.level !== "ok" && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${lv.dot}`} />}
                        <span className={`relative inline-flex h-2 w-2 rounded-full ${lv.dot}`} />
                    </span>
                    <span className="min-w-0">
                        <span className="block font-medium">{lv.label}</span>
                        <span className="block text-xs opacity-80">{s.summary}</span>
                    </span>
                </div>
            </div>

            <div className="flex-1 space-y-4 p-5">
                {s.offline ? (
                    <p className="text-sm text-muted">
                        Das Backend konnte den Dienst nicht erreichen (Verbindungsfehler). Prüfe, ob der Container läuft und die URL in der Konfiguration stimmt.
                    </p>
                ) : (
                    <>
                        {s.facts.length > 0 && (
                            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                                {s.facts.map((f) => (
                                    <div key={f.label} className="min-w-0">
                                        <dt className="text-xs text-muted">{f.label}</dt>
                                        <dd
                                            className={`mt-0.5 truncate ${f.mono ? "font-mono text-xs" : ""} ${f.tone === "danger" ? "text-danger" : ""}`}
                                            title={f.value}
                                        >
                                            {f.value}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        )}

                        {s.checks?.length > 0 && (
                            <div>
                                <p className="mb-2 text-xs text-muted">Health-Checks</p>
                                <ul className="space-y-2">
                                    {s.checks.map((c) => (
                                        <li key={c.name} className="rounded-button border border-fg/10 px-3 py-2">
                                            <div className="flex items-center gap-2 text-sm">
                                                <span className={`h-2 w-2 shrink-0 rounded-full ${LEVEL[c.level].dot}`} />
                                                <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                                                <span className="shrink-0 text-xs tabular-nums text-muted">
                                                    {typeof c.durationMs === "number" ? `${c.durationMs.toLocaleString("de-DE", { maximumFractionDigits: 1 })} ms` : ""}
                                                </span>
                                            </div>
                                            {c.tags.length > 0 && (
                                                <div className="mt-1.5 flex flex-wrap gap-1 pl-4">
                                                    {c.tags.map((t) => (
                                                        <span key={t} className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted">{t}</span>
                                                    ))}
                                                </div>
                                            )}
                                            {c.error && <p className="mt-1.5 pl-4 text-xs text-danger">{c.error}</p>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {s.message && s.kind === "storage" && (
                            <p className="rounded-button bg-surface/60 px-3 py-2 text-sm">{s.message}</p>
                        )}
                    </>
                )}
            </div>

            <footer className="space-y-3 border-t border-fg/10 p-5 pt-4">
                {(s.version || s.serverTime) && (
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        {s.version && <span>Version <span className="font-mono text-fg">{s.version}</span></span>}
                        {s.serverTime && (
                            <span title={s.serverTime.toLocaleString("de-DE")}>
                                Serverzeit <span className="tabular-nums text-fg">{s.serverTime.toLocaleTimeString("de-DE")}</span>
                            </span>
                        )}
                    </p>
                )}

                <History items={history} />

                {s.raw && (
                    <div>
                        <button
                            type="button"
                            onClick={() => setShowRaw((v) => !v)}
                            aria-expanded={showRaw}
                            className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-fg"
                        >
                            <Svg size={14} className={`transition-transform ${showRaw ? "rotate-90" : ""}`}><path d="m9 6 6 6-6 6" /></Svg>
                            Rohdaten
                        </button>
                        {showRaw && (
                            <pre className="mt-2 max-h-64 overflow-auto rounded-button bg-surface/70 p-3 font-mono text-[11px] leading-relaxed">
                                {typeof s.body === "object" && s.body ? JSON.stringify(s.body, null, 2) : s.raw}
                            </pre>
                        )}
                    </div>
                )}
            </footer>
        </article>
    );
}

function StatusCode({ code, offline }) {
    const tone = offline || code == null
        ? "border-fg/15 text-muted"
        : code < 300 ? "border-success/30 bg-success/10 text-success"
            : code < 500 ? "border-warning/30 bg-warning/10 text-warning"
                : "border-danger/30 bg-danger/10 text-danger";
    return (
        <span className={`shrink-0 rounded-button border px-2 py-1 text-right font-mono leading-none ${tone}`} title="HTTP-Statuscode des Health-Endpunkts">
            <span className="block text-sm font-semibold">{offline ? "—" : code ?? "?"}</span>
            <span className="mt-0.5 block text-[10px] opacity-80">{offline ? "Offline" : httpText(code)}</span>
        </span>
    );
}

function History({ items }) {
    const cells = Array.from({ length: HISTORY }, (_, i) => items[items.length - HISTORY + i] ?? null);
    return (
        <div>
            <div className="mb-1.5 flex justify-between text-[11px] text-muted">
                <span>Verlauf</span>
                <span>letzte {Math.min(items.length, HISTORY)} Prüfung{items.length === 1 ? "" : "en"}</span>
            </div>
            <div className="flex gap-0.5">
                {cells.map((c, i) => (
                    <span
                        key={i}
                        title={c ? `${c.at.toLocaleTimeString("de-DE")} · ${LEVEL[c.level].label}${c.code ? ` · ${c.code}` : ""}` : undefined}
                        className={`h-5 flex-1 rounded-sm ${c ? LEVEL[c.level].dot : "bg-fg/[0.07]"} ${c && c.level === "ok" ? "opacity-80" : ""}`}
                    />
                ))}
            </div>
        </div>
    );
}

function Skeleton() {
    return (
        <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Lädt">
            <div className="h-40 rounded-card bg-fg/[0.06]" />
            <div className="grid gap-4 lg:grid-cols-3">
                {[0, 1, 2].map((i) => <div key={i} className="h-96 rounded-card bg-fg/[0.06]" />)}
            </div>
        </div>
    );
}

/* ---------- Icons ---------- */

function Svg({ size = 16, strokeWidth = 1.75, className = "", children }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
            strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
            {children}
        </svg>
    );
}

function KindIcon({ kind }) {
    switch (kind) {
        case "vault":
            return <Svg size={20}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /><path d="M12 14v3" /></Svg>;
        case "database":
            return <Svg size={20}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></Svg>;
        case "storage":
            return <Svg size={20}><path d="M3 7l9-4 9 4-9 4-9-4Z" /><path d="M3 12l9 4 9-4" /><path d="M3 17l9 4 9-4" /></Svg>;
        default:
            return <Svg size={20}><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></Svg>;
    }
}
