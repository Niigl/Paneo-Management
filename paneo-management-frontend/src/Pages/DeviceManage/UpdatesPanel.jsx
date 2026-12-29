// Updates anzeigen (apt / dnf) und installieren. Die Befehle wählt der Agent passend zu seinem System.
import { useEffect, useRef, useState } from "react";
import { openDeviceSession } from "../../Services/deviceSession";
import { Banner } from "../../Components/AdminUi";
import { createTerminal, TERMINAL_BG } from "./xterm";
import { PanelHeader, PrimaryButton, SecondaryButton } from "./panelUi";
import { osText } from "./osText";

export default function UpdatesPanel({ deviceId }) {
    const elementRef = useRef(null);
    const termRef = useRef(null);
    const sessionRef = useRef(null);
    const [os, setOs] = useState(null);
    const [packages, setPackages] = useState(null);
    const [running, setRunning] = useState(null); // "updates" | "upgrade"
    const [result, setResult] = useState(null); // { type: "success" | "error", text }

    useEffect(() => {
        const { term, dispose } = createTerminal(elementRef.current, { convertEol: true, disableStdin: true });
        termRef.current = term;
        return () => {
            sessionRef.current?.close();
            dispose();
        };
    }, []);

    function run(kind) {
        const term = termRef.current;
        term.reset();
        setRunning(kind);
        setResult(null);
        let finished = false;
        const finish = (outcome) => {
            finished = true;
            setResult(outcome);
        };

        sessionRef.current?.close();
        sessionRef.current = openDeviceSession(deviceId, kind, {
            onData: (data) => term.write(data),
            onControl: (m) => {
                if (m.type === "os") setOs(m);
                else if (m.type === "packages") setPackages(m.items);
                else if (m.type === "error") finish({ type: "error", text: m.message });
                else if (m.type === "exit") {
                    if (m.code !== 0) finish({ type: "error", text: `Fehlgeschlagen (Exit ${m.code}), Details in der Ausgabe.` });
                    else if (kind === "upgrade") {
                        setPackages(null);
                        finish({ type: "success", text: "Upgrade abgeschlossen. Was zurückgehalten wurde, steht in der Ausgabe." });
                    } else finished = true;
                }
            },
            onClose: () => {
                if (!finished)
                    setResult({
                        type: "error",
                        text: kind === "upgrade"
                            ? "Verbindung getrennt. Das Upgrade läuft auf dem Gerät weiter."
                            : "Verbindung getrennt.",
                    });
                setRunning(null);
            },
        });
    }

    return (
        <div className="flex h-full flex-col">
            <PanelHeader title="Updates" subtitle={osText(os) ?? "Noch nicht geprüft"}>
                <SecondaryButton onClick={() => run("updates")} disabled={running !== null}>
                    {running === "updates" ? "Suche …" : "Nach Updates suchen"}
                </SecondaryButton>
                <PrimaryButton onClick={() => run("upgrade")} disabled={running !== null || !packages?.length}>
                    {running === "upgrade" ? "Installiere …" : "Alle installieren"}
                </PrimaryButton>
            </PanelHeader>

            {result && <div className="px-4 pt-4 [&>div]:mb-0"><Banner type={result.type}>{result.text}</Banner></div>}

            <div className="min-h-0 flex-1 overflow-auto">
                {packages?.length > 0 ? (
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-bg text-left text-[11px] uppercase tracking-wider text-muted">
                            <tr className="border-b border-fg/10">
                                <th className="px-4 py-2 font-medium">Paket ({packages.length})</th>
                                <th className="px-4 py-2 font-medium">Installiert</th>
                                <th className="px-4 py-2 font-medium">Verfügbar</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-fg/10">
                            {packages.map((p) => (
                                <tr key={p.name}>
                                    <td className="px-4 py-2 font-medium break-all">{p.name}</td>
                                    <td className="px-4 py-2 text-muted break-all">{p.current ?? "–"}</td>
                                    <td className="px-4 py-2 break-all">{p.available}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p className="p-4 text-sm text-muted">
                        {packages ? "Das System ist aktuell." : "„Nach Updates suchen“ liest die Paketquellen des Geräts neu ein."}
                    </p>
                )}
            </div>

            <div className="h-56 shrink-0 p-3" style={{ background: TERMINAL_BG }}>
                <div ref={elementRef} className="h-full w-full overflow-hidden" />
            </div>
        </div>
    );
}
