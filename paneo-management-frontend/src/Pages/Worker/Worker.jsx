import { useCallback, useEffect, useState } from "react";
import { workerService } from "../../Services/workerService";

const formatDate = (value) =>
    value ? new Date(value).toLocaleString("de-AT") : "–";

const getErrorMessage = (e, fallback) =>
    e?.response?.data?.title ??                                          // axios + ProblemDetails
    (typeof e?.response?.data === "string" ? e.response.data : null) ??  // axios + Text (z. B. 409/410)
    e?.error ??                                                          // eigenes Fehlerformat
    e?.message ??
    fallback;

export default function Worker() {
    const [workers, setWorkers] = useState(null);
    const [error, setError] = useState(null);
    const [actionError, setActionError] = useState(null);
    const [busyId, setBusyId] = useState(null);

    const loadWorker = useCallback(() => {
        return workerService
            .collectWorkers()
            .then((data) => {
                setWorkers(data);
                setError(null);
            })
            .catch((e) => setError(getErrorMessage(e, "Worker konnten nicht geladen werden")));
    }, []);

    useEffect(() => {
        loadWorker();
    }, [loadWorker]);

    const runAction = async (w, action) => {
        setBusyId(w.requestId);
        setActionError(null);
        try {
            await action();
        } catch (e) {
            setActionError(getErrorMessage(e, "Aktion fehlgeschlagen"));
        } finally {
            await loadWorker(); // Status kann sich geändert haben (z. B. 409/410)
            setBusyId(null);
        }
    };

    const handleApprove = (w) => {
        if (!window.confirm(`Worker "${w.workerName}" (${w.fingerprint}) freigeben?`)) return;
        runAction(w, () => workerService.acceptWorker(w.requestId));
    };

    const handleReject = (w) => {
        const reason = window.prompt(`Grund für die Ablehnung von "${w.workerName}":`);
        if (!reason || !reason.trim()) return; // Abbruch oder leer
        runAction(w, () => workerService.rejectWorker(w.requestId, reason.trim()));
    };

    if (error) return <p style={{ color: "crimson" }}>Fehler: {error}</p>;
    if (workers === null) return <p>Lade Worker…</p>;
    if (workers.length === 0) return <p>Keine Worker vorhanden.</p>;

    return (
        <div>
            <h2>Worker ({workers.length})</h2>
            <button onClick={loadWorker}>Aktualisieren</button>

            {actionError && (
                <p style={{ color: "crimson" }}>Fehler: {actionError}</p>
            )}

            <table border="1" cellPadding="6" style={{ borderCollapse: "collapse", marginTop: 12 }}>
                <thead>
                    <tr>
                        <th>Name</th>
                        <th>Status</th>
                        <th>IP</th>
                        <th>Fingerprint</th>
                        <th>Erstellt</th>
                        <th>Registriert</th>
                        <th>Letzte Verbindung</th>
                        <th>Zertifikat gültig bis</th>
                        <th>Aktionen</th>
                    </tr>
                </thead>
                <tbody>
                    {workers.map((w) => (
                        <tr key={w.id}>
                            <td>{w.workerName}</td>
                            <td>{w.status}</td>
                            <td>{w.workerIp}</td>
                            <td><code>{w.fingerprint}</code></td>
                            <td>{formatDate(w.createdAt)}</td>
                            <td>{formatDate(w.registeredAt)}</td>
                            <td>{formatDate(w.lastConnection)}</td>
                            <td>{formatDate(w.certNotAfter)}</td>
                            <td>
                                {w.status === "Pending" ? (
                                    <>
                                        <button
                                            disabled={busyId === w.requestId}
                                            onClick={() => handleApprove(w)}
                                        >
                                            Freigeben
                                        </button>{" "}
                                        <button
                                            disabled={busyId === w.requestId}
                                            onClick={() => handleReject(w)}
                                        >
                                            Ablehnen
                                        </button>
                                    </>
                                ) : (
                                    "–"
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}