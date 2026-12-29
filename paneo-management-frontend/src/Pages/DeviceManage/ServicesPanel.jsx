// systemctl status / start / stop / restart der im Agent hinterlegten Services
import { useCallback, useEffect, useRef, useState } from "react";
import { openDeviceSession } from "../../Services/deviceSession";
import { Banner } from "../../Components/AdminUi";
import { PanelHeader, SecondaryButton } from "./panelUi";
import { osText } from "./osText";

const STATES = {
    active: { label: "Aktiv", dot: "bg-success", text: "text-success" },
    failed: { label: "Fehler", dot: "bg-danger", text: "text-danger" },
    "not-found": { label: "Nicht installiert", dot: "bg-muted", text: "text-muted" },
};

// Welche Aktionen ein Service erlaubt, meldet der Agent
const ACTIONS = [
    { id: "start", label: "Starten", show: (s) => s.state !== "active" },
    { id: "stop", label: "Stoppen", show: (s) => s.state !== "inactive" && s.state !== "failed" },
    { id: "restart", label: "Neustarten", show: () => true },
];

export default function ServicesPanel({ deviceId }) {
    const sessionRef = useRef(null);
    const [os, setOs] = useState(null);
    const [services, setServices] = useState(null);
    const [selected, setSelected] = useState(null);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null);
    const [loading, setLoading] = useState(true);

    // Liste laden oder eine Aktion ausführen (dann kommt die neue Liste gleich mit)
    const open = useCallback((kind, params) => {
        let finished = false;
        let failed = false;
        sessionRef.current?.close();
        sessionRef.current = openDeviceSession(deviceId, kind, {
            params,
            onControl: (m) => {
                if (m.type === "os") setOs(m);
                else if (m.type === "services") {
                    finished = true;
                    setServices(m.items);
                    if (!failed) setError(null);
                } else if (m.type === "notice") {
                    finished = true;
                    setNotice(m.message);
                } else if (m.type === "error") {
                    finished = failed = true;
                    setError(m.message);
                }
            },
            onClose: () => {
                if (!finished) setError("Verbindung getrennt.");
                setLoading(false);
            },
        });
    }, [deviceId]);

    const load = useCallback(() => open("services"), [open]);

    function run(kind, params) {
        setLoading(true);
        setError(null);
        setNotice(null);
        open(kind, params);
    }

    useEffect(() => {
        load();
        return () => sessionRef.current?.close();
    }, [load]);

    const current = services?.find((s) => s.name === selected) ?? services?.[0];

    return (
        <div className="flex h-full flex-col">
            <PanelHeader title="Services" subtitle={[current?.name, osText(os)].filter(Boolean).join(" · ") || "systemctl status"}>
                <SecondaryButton disabled={loading} onClick={() => run("services")}>
                    {loading ? "Lädt …" : "Aktualisieren"}
                </SecondaryButton>
                {current && ACTIONS.filter((a) => current.actions?.includes(a.id) && a.show(current)).map((a) => (
                    <SecondaryButton
                        key={a.id}
                        disabled={loading}
                        title={`systemctl ${a.id} ${current.name}`}
                        onClick={() => run("service-action", { service: current.name, action: a.id })}
                    >
                        {a.label}
                    </SecondaryButton>
                ))}
            </PanelHeader>

            {error && <div className="px-4 pt-4 [&>div]:mb-0"><Banner type="error">{error}</Banner></div>}
            {notice && <div className="px-4 pt-4 [&>div]:mb-0"><Banner type="success">{notice}</Banner></div>}

            <ul className="flex flex-wrap gap-2 border-b border-fg/10 p-4">
                {services?.map((s) => {
                    const state = STATES[s.state] ?? { label: s.state, dot: "bg-warning", text: "text-warning" };
                    return (
                        <li key={s.name}>
                            <button
                                type="button"
                                onClick={() => setSelected(s.name)}
                                aria-pressed={current?.name === s.name}
                                className={
                                    "flex cursor-pointer items-center gap-2 rounded-button border px-3 py-1.5 text-sm transition-colors " +
                                    (current?.name === s.name ? "border-fg/30 bg-fg/[0.07]" : "border-fg/10 hover:bg-fg/[0.04]")
                                }
                            >
                                <span className={`h-2 w-2 shrink-0 rounded-full ${state.dot}`} />
                                {s.name}
                                <span className={`text-xs ${state.text}`}>{state.label}</span>
                            </button>
                        </li>
                    );
                })}
                {!services && !error && <li className="text-sm text-muted">Lade Services …</li>}
            </ul>

            <pre className="m-0 min-h-0 flex-1 overflow-auto bg-[#0d1b2a] p-4 text-xs leading-relaxed text-[#e0e1dd]">
                {current?.output}
            </pre>
        </div>
    );
}
