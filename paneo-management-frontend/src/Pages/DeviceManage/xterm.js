// xterm.js mit automatischer Größe im übergebenen Element
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

export const TERMINAL_BG = "#0d1b2a";

export function createTerminal(element, options) {
    const term = new Terminal({
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 13,
        scrollback: 5000,
        theme: { background: TERMINAL_BG, foreground: "#e0e1dd" },
        ...options,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(element);

    // Ausgeblendete Reiter haben keine Größe
    const refit = () => element.clientWidth > 0 && fit.fit();
    refit();
    const observer = new ResizeObserver(refit);
    observer.observe(element);

    return {
        term,
        dispose: () => {
            observer.disconnect();
            term.dispose();
        },
    };
}
