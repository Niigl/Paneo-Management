// WebSocket zu einem Gerät (Backend -> Worker -> Agent).
// Binär = Terminal-Ein-/Ausgabe, Text = JSON-Steuernachricht ({ type: "resize" | "os" | "packages" | "exit" | … }).
const encoder = new TextEncoder();

export function openDeviceSession(deviceId, kind, { cols = 80, rows = 24, params, onOpen, onData, onControl, onClose }) {
    const url = new URL(`/api/v1/DeviceManager/${deviceId}/session`, window.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.search = new URLSearchParams({ kind, cols, rows, ...params }).toString();

    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    const send = (data) => socket.readyState === WebSocket.OPEN && socket.send(data);

    socket.onopen = () => onOpen?.();
    socket.onmessage = (e) => {
        if (typeof e.data !== "string") return onData?.(new Uint8Array(e.data));
        try {
            onControl?.(JSON.parse(e.data));
        } catch { /* keine gültige Steuernachricht */ }
    };
    socket.onclose = () => onClose?.();

    return {
        write: (text) => send(encoder.encode(text)),
        resize: (size) => send(JSON.stringify({ type: "resize", ...size })),
        // Ab hier keine Rückmeldungen mehr (z. B. beim Verlassen der Seite)
        close: () => {
            socket.onopen = socket.onmessage = socket.onclose = null;
            socket.close();
        },
    };
}
