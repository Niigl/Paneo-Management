import { useCallback, useEffect, useMemo, useState } from "react";
import { deviceService } from "../../Services/devicesService";
import PageHeader from "../../Layout/PageHeader";

const DeviceOS = {
    raspberrypi: { label: "Raspberry", className: "bg-surface-subtle text-ink-body border-line" },
    custom: { label: "Custom", className: "bg-accent-warm text-accent-warm-strong border-transparent" },
};

const FILTERS = ["all", ...Object.keys(DeviceOS)];

export default function DeviceManagement() {
    const [devices, setDevices] = useState(null);
    const [error, setError] = useState(null);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("all");
    const [newName, setNewName] = useState("");
    const [newOS, setNewOS] = useState("custom");

    const loadDevices = useCallback(() => {
        return deviceService
            .collectDevices()
            .then(setDevices)
            .catch((e) => setError(e.message));
    }, []);

    useEffect(() => {
        loadDevices();
    }, [loadDevices]);

    async function handleAdd(e) {
        e.preventDefault();
        try {
            await deviceService.addManualDevice(newName.trim(), newOS);
            setNewName("");
            await loadDevices();
        } catch (err) {
            setError(err.message)
        }
    }

    async function handleDelete(device) {
        if (!window.confirm(`Gerät "${device.deviceName}" wirklich löschen?`)) return;
        try {
            await deviceService.deleteDevice(device.id);
            await loadDevices();
        } catch (err) {
            setError(err.message);
        }
    }

    const visible = useMemo(() => {
        if (!devices) return [];
        const q = search.trim().toLowerCase();
        return devices.filter((d) =>
            (filter === "all" || d.deviceOS?.toLowerCase() === filter) &&
            (!q || d.deviceName?.toLowerCase().includes(q) || String(d.id).includes(q)));
    }, [devices, search, filter]);

    function countOf(os) {
        if (!devices) return 0;
        return os === "all" ? devices.length : devices.filter((d) => d.deviceOS?.toLowerCase() === os).length;
    }

    return (
        <section>
            <PageHeader
                title="Device Management"
                description="Alle Geräte, die durch einen Worker oder manuell hinzugefügt wurden."
                actions={
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Name oder ID suchen"
                        aria-label="Geräte suchen"
                        className="w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint outline-none transition focus:border-primary focus:ring-4 focus:ring-primary-tint sm:w-72"
                    />
                }
            />

            <form onSubmit={handleAdd} className="mb-4 flex flex-wrap gap-2">
                <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Gerätename"
                    required
                    className="rounded-xl border border-line bg-surface px-4 py-2 text-sm text-ink outline-none focus:border-primary focus:ring-4 focus:ring-primary-tint"
                />
                <select
                    value={newOS}
                    onChange={(e) => setNewOS(e.target.value)}
                    className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:ring-4 focus:ring-primary-tint"
                >
                    <option value="custom">Custom</option>
                </select>
                <button
                    type="submit"
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary transition focus:outline-none focus:ring-4 focus:ring-primary-ring"
                >
                    Hinzufügen
                </button>
            </form>

            {/* OS filter */}
            <div className="mb-4 flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                    <button
                        key={f}
                        type="button"
                        onClick={() => setFilter(f)}
                        className={
                            "rounded-full border px-3 py-1 text-sm font-medium transition focus:outline-none focus:ring-4 focus:ring-primary-ring " +
                            (filter === f
                                ? "border-primary bg-primary text-on-primary"
                                : "border-line bg-surface text-ink-muted hover:text-ink")
                        }
                    >
                        {f === "all" ? "Alle" : DeviceOS[f].label}
                        <span className="ml-1.5 opacity-70">{countOf(f)}</span>
                    </button>
                ))}
            </div>

            {error && (
                <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>
            )}

            {!error && (
                <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
                    {!devices ? (
                        <p className="p-6 text-sm text-ink-muted">Loading...</p>
                    ) : visible.length === 0 ? (
                        <p className="p-6 text-sm text-ink-muted">Keine Geräte gefunden.</p>
                    ) : (
                        <ul className="divide-y divide-line">
                            {visible.map((d) => (
                                <DeviceRow key={d.id} device={d} onDelete={handleDelete} />
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
}

function DeviceRow({ device, onDelete }) {
    const os = DeviceOS[device.deviceOS?.toLowerCase()] ?? {
        label: device.deviceOS,
        className: "bg-surface-subtle text-ink-muted border-line",
    };

    return (
        <li className="flex items-center gap-4 px-4 py-3 transition hover:bg-surface-subtle sm:px-6">
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{device.deviceName || "–"}</p>
            </div>

            <span className="hidden max-w-56 truncate font-mono text-xs text-ink-faint lg:block" title={String(device.id)}>
                {device.id}
            </span>

            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${os.className}`}>
                {os.label}
            </span>

            <button
                type="button"
                onClick={() => onDelete(device)}
                aria-label={`Gerät ${device.deviceName} löschen`}
                className="shrink-0 rounded-lg px-2 py-1 text-sm text-danger transition hover:bg-danger-bg focus:outline-none focus:ring-4 focus:ring-primary-ring"
            >
                Löschen
            </button>
        </li>
    );
}