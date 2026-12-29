// src/Pages/DeviceManage/DeviceManage.jsx
// Unterseite eines Linux-Geräts: Terminal, Updates, Services
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { deviceService } from "../../Services/devicesService";
import PageHeader from "../../Layout/PageHeader";
import { Banner } from "../../Components/AdminUi";
import { canManage } from "../DeviceManagement/deviceStatus";
import TerminalPanel from "./TerminalPanel";
import UpdatesPanel from "./UpdatesPanel";
import ServicesPanel from "./ServicesPanel";

const TABS = [
    { id: "terminal", label: "Terminal", Panel: TerminalPanel },
    { id: "updates", label: "Updates", Panel: UpdatesPanel },
    { id: "services", label: "Services", Panel: ServicesPanel },
];

export default function DeviceManage() {
    const { id } = useParams();
    // Neues Gerät = neue Seite, keine Sitzungen mitnehmen
    return <DevicePage key={id} id={Number(id)} />;
}

function DevicePage({ id }) {
    const [device, setDevice] = useState(undefined); // undefined = lädt, null = nicht gefunden
    const [error, setError] = useState(null);
    const [tab, setTab] = useState("terminal");
    // Einmal geöffnete Reiter bleiben bestehen, damit Terminal und Upgrade weiterlaufen
    const [opened, setOpened] = useState(["terminal"]);

    useEffect(() => {
        deviceService
            .collectDevices()
            .then((list) => setDevice(list.find((d) => d.id === id) ?? null))
            .catch((e) => setError(e?.message || "Gerät konnte nicht geladen werden."));
    }, [id]);

    function select(next) {
        setTab(next);
        setOpened((list) => (list.includes(next) ? list : [...list, next]));
    }

    return (
        <>
            <PageHeader
                eyebrow={<Link to="/devices" className="hover:text-fg">← Geräte</Link>}
                title={device?.deviceName ?? "Gerät"}
                description={device && [device.deviceOS, device.hostname, device.deviceIp].filter(Boolean).join(" · ")}
            />

            {error && <Banner type="error">{error}</Banner>}
            {device === null && <Banner type="error">Gerät nicht gefunden.</Banner>}
            {device && !canManage(device) && (
                <Banner type="error">Die Verwaltung gibt es nur für verbundene Linux-Geräte.</Banner>
            )}

            {device && canManage(device) && (
                <div className="flex h-[70vh] min-h-[32rem] flex-col overflow-hidden rounded-card border border-fg/10 bg-bg sm:flex-row">
                    <nav className="flex shrink-0 gap-1 border-b border-fg/10 p-3 sm:w-48 sm:flex-col sm:border-r sm:border-b-0">
                        {TABS.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => select(t.id)}
                                aria-current={tab === t.id ? "page" : undefined}
                                className={
                                    "cursor-pointer rounded-button px-3 py-2 text-left text-sm font-medium transition-colors " +
                                    (tab === t.id ? "bg-fg/[0.07] text-fg" : "text-muted hover:bg-fg/[0.04] hover:text-fg")
                                }
                            >
                                {t.label}
                            </button>
                        ))}
                    </nav>

                    <div className="min-h-0 min-w-0 flex-1">
                        {TABS.filter((t) => opened.includes(t.id)).map(({ id: tabId, Panel }) => (
                            <section key={tabId} className={tab === tabId ? "h-full" : "hidden"}>
                                <Panel deviceId={id} />
                            </section>
                        ))}
                    </div>
                </div>
            )}
        </>
    );
}
