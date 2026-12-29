// Root-Shell auf dem Gerät
import { useEffect, useRef, useState } from "react";
import { openDeviceSession } from "../../Services/deviceSession";
import { createTerminal, TERMINAL_BG } from "./xterm";
import { PanelHeader, SecondaryButton } from "./panelUi";

export default function TerminalPanel({ deviceId }) {
    const elementRef = useRef(null);
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState("connecting"); // connecting | open | closed

    useEffect(() => {
        const { term, dispose } = createTerminal(elementRef.current, { cursorBlink: true });
        const note = (text) => term.write(`\r\n\x1b[2m${text}\x1b[0m\r\n`);
        const session = openDeviceSession(deviceId, "terminal", {
            cols: term.cols,
            rows: term.rows,
            onOpen: () => session.resize({ cols: term.cols, rows: term.rows }),
            onData: (data) => {
                setState("open");
                term.write(data);
            },
            onControl: (m) => {
                if (m.type === "error") note(m.message);
                if (m.type === "exit") note(`Sitzung beendet (Exit ${m.code})`);
            },
            onClose: () => {
                setState("closed");
                note("Verbindung getrennt");
            },
        });
        term.onData(session.write);
        term.onResize(({ cols, rows }) => session.resize({ cols, rows }));
        term.focus();

        return () => {
            session.close();
            dispose();
        };
    }, [deviceId, attempt]);

    const label = { connecting: "Verbinde …", open: "Verbunden", closed: "Getrennt" }[state];

    return (
        <div className="flex h-full flex-col">
            <PanelHeader title="Terminal" subtitle={label}>
                <SecondaryButton
                    onClick={() => {
                        setState("connecting");
                        setAttempt((n) => n + 1);
                    }}
                >
                    Neu verbinden
                </SecondaryButton>
            </PanelHeader>
            <div className="min-h-0 flex-1 p-3" style={{ background: TERMINAL_BG }}>
                <div ref={elementRef} className="h-full w-full overflow-hidden" />
            </div>
        </div>
    );
}
