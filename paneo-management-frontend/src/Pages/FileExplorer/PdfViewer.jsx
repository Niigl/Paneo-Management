// src/Pages/FileExplorer/PdfViewer.jsx
// PDF-Ansicht mit pdf.js. Die Datei wird per fetch geladen und auf <canvas> gezeichnet –
// der Storage-Endpunkt liefert PDFs bewusst als Download mit CSP-Sandbox aus, ein <iframe>
// würde daher nicht funktionieren. Skripte im PDF werden von pdf.js nicht ausgeführt.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ZOOM_STEPS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3];
const PAGE_GAP = 16;
const SIDE_PADDING = 32;

export default function PdfViewer({ url, downloadUrl, name }) {
    const [doc, setDoc] = useState(null);
    const [error, setError] = useState(null);
    const [progress, setProgress] = useState(null); // 0..1 oder null
    const [baseSize, setBaseSize] = useState(null); // Größe der 1. Seite bei Zoom 1
    const [zoom, setZoom] = useState("fit"); // "fit" | Zahl
    const [width, setWidth] = useState(0);
    const [current, setCurrent] = useState(1);
    const [pageInput, setPageInput] = useState("1");
    const scrollRef = useRef(null);
    const pageRefs = useRef([]);

    // Laden
    useEffect(() => {
        let cancelled = false;
        let task = null;
        const controller = new AbortController();

        (async () => {
            try {
                const res = await fetch(url, { credentials: "same-origin", signal: controller.signal });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const total = Number(res.headers.get("content-length")) || 0;

                // mit Fortschritt lesen
                const reader = res.body.getReader();
                const chunks = [];
                let loaded = 0;
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    chunks.push(value);
                    loaded += value.length;
                    if (total && !cancelled) setProgress(loaded / total);
                }
                const data = new Uint8Array(loaded);
                let offset = 0;
                for (const c of chunks) { data.set(c, offset); offset += c.length; }

                task = pdfjs.getDocument({ data, enableXfa: false });
                const pdf = await task.promise;
                const first = await pdf.getPage(1);
                const vp = first.getViewport({ scale: 1 });
                if (cancelled) return;
                setBaseSize({ width: vp.width, height: vp.height });
                setDoc(pdf);
            } catch (e) {
                if (cancelled || e?.name === "AbortError") return;
                setError(
                    e?.name === "PasswordException" ? "Das PDF ist passwortgeschützt und kann hier nicht angezeigt werden."
                        : e?.name === "InvalidPDFException" ? "Die Datei ist kein gültiges PDF."
                            : "Das PDF konnte nicht geladen werden.");
            }
        })();

        return () => {
            cancelled = true;
            controller.abort();
            task?.destroy();
        };
    }, [url]);

    // verfügbare Breite messen
    useLayoutEffect(() => {
        const el = scrollRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        ro.observe(el);
        return () => ro.disconnect();
    }, [doc]);

    const fitScale = baseSize && width ? Math.max(0.2, (width - SIDE_PADDING) / baseSize.width) : 1;
    const scale = zoom === "fit" ? fitScale : zoom;

    // aktuelle Seite aus der Scrollposition
    const onScroll = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        const mark = el.scrollTop + el.clientHeight / 3;
        let page = 1;
        pageRefs.current.forEach((p, i) => {
            if (p && p.offsetTop <= mark) page = i + 1;
        });
        setCurrent(page);
        setPageInput(String(page));
    }, []);

    const goTo = (n) => {
        if (!doc) return;
        const page = Math.min(Math.max(1, n), doc.numPages);
        pageRefs.current[page - 1]?.scrollIntoView({ block: "start" });
        setCurrent(page);
        setPageInput(String(page));
    };

    function zoomBy(dir) {
        const next = dir > 0
            ? ZOOM_STEPS.find((z) => z > scale + 0.001)
            : [...ZOOM_STEPS].reverse().find((z) => z < scale - 0.001);
        if (next) setZoom(next);
    }

    // Beim Zoomen auf der aktuellen Seite bleiben
    const currentRef = useRef(1);
    currentRef.current = current;
    useLayoutEffect(() => {
        if (currentRef.current > 1) pageRefs.current[currentRef.current - 1]?.scrollIntoView({ block: "start" });
    }, [scale]);

    // Tastatur: Bild auf/ab und +/- (Pfeiltasten bleiben dem Datei-Wechsel vorbehalten)
    useEffect(() => {
        function onKey(e) {
            if (e.target instanceof HTMLInputElement) return;
            if (e.key === "PageDown") { e.preventDefault(); goTo(current + 1); }
            else if (e.key === "PageUp") { e.preventDefault(); goTo(current - 1); }
            else if ((e.key === "+" || e.key === "=") && !e.ctrlKey) zoomBy(1);
            else if (e.key === "-" && !e.ctrlKey) zoomBy(-1);
        }
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    if (error) {
        return (
            <div className="flex h-fit max-w-md flex-col items-center gap-3 self-center rounded-card bg-bg p-6 text-center shadow-2xl">
                <p className="text-sm text-danger">{error}</p>
                {downloadUrl && (
                    <a href={downloadUrl} className="text-sm font-medium text-accent hover:underline">Stattdessen herunterladen</a>
                )}
            </div>
        );
    }

    return (
        <div className="flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-card bg-[#1f2329] shadow-2xl">
            {/* Werkzeugleiste */}
            <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2 text-sm text-white">
                <div className="flex items-center gap-1">
                    <ToolButton label="Vorherige Seite" onClick={() => goTo(current - 1)} disabled={!doc || current <= 1}>
                        <path d="m15 6-6 6 6 6" />
                    </ToolButton>
                    <form
                        onSubmit={(e) => { e.preventDefault(); goTo(Number(pageInput) || 1); }}
                        className="flex items-center gap-1.5 tabular-nums"
                    >
                        <input
                            aria-label="Seite"
                            value={pageInput}
                            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
                            onBlur={() => setPageInput(String(current))}
                            disabled={!doc}
                            className="w-10 rounded-md bg-white/10 px-1 py-1 text-center outline-none focus:ring-2 focus:ring-white/30"
                        />
                        <span className="text-white/60">/ {doc?.numPages ?? "–"}</span>
                    </form>
                    <ToolButton label="Nächste Seite" onClick={() => goTo(current + 1)} disabled={!doc || current >= (doc?.numPages ?? 1)}>
                        <path d="m9 6 6 6-6 6" />
                    </ToolButton>
                </div>

                <span className="mx-1 h-5 w-px bg-white/15" />

                <div className="flex items-center gap-1">
                    <ToolButton label="Verkleinern" onClick={() => zoomBy(-1)} disabled={!doc || scale <= ZOOM_STEPS[0] + 0.001}>
                        <path d="M5 12h14" />
                    </ToolButton>
                    <span className="w-12 text-center tabular-nums text-white/80">{Math.round(scale * 100)} %</span>
                    <ToolButton label="Vergrößern" onClick={() => zoomBy(1)} disabled={!doc || scale >= ZOOM_STEPS.at(-1) - 0.001}>
                        <path d="M12 5v14M5 12h14" />
                    </ToolButton>
                    <button
                        type="button"
                        onClick={() => setZoom("fit")}
                        disabled={!doc}
                        className={`ml-1 cursor-pointer rounded-md px-2 py-1 text-xs transition-colors disabled:opacity-40 ${zoom === "fit" ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
                    >
                        Breite
                    </button>
                    <button
                        type="button"
                        onClick={() => setZoom(1)}
                        disabled={!doc}
                        className={`cursor-pointer rounded-md px-2 py-1 text-xs transition-colors disabled:opacity-40 ${zoom === 1 ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
                    >
                        100 %
                    </button>
                </div>

                <span className="flex-1" />

                {downloadUrl && (
                    <a
                        href={downloadUrl}
                        download={name}
                        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                    >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 20h16" />
                        </svg>
                        Herunterladen
                    </a>
                )}
            </div>

            {/* Seiten */}
            <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-auto">
                {!doc ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-white/70">
                        <svg viewBox="0 0 24 24" width="28" height="28" className="animate-spin" fill="none" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                        </svg>
                        PDF wird geladen{progress != null ? ` … ${Math.round(progress * 100)} %` : " …"}
                    </div>
                ) : (
                    <div className="flex min-w-fit flex-col items-center px-4 py-4" style={{ gap: PAGE_GAP }}>
                        {Array.from({ length: doc.numPages }, (_, i) => (
                            <PdfPage
                                key={i}
                                ref={(el) => { pageRefs.current[i] = el; }}
                                doc={doc}
                                number={i + 1}
                                scale={scale}
                                fallbackSize={baseSize}
                                root={scrollRef}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

// Eine Seite; wird erst gezeichnet, wenn sie in die Nähe des sichtbaren Bereichs kommt
function PdfPage({ doc, number, scale, fallbackSize, root, ref }) {
    const wrapRef = useRef(null);
    const canvasRef = useRef(null);
    const [visible, setVisible] = useState(number <= 2);
    const [size, setSize] = useState(null); // Größe bei Zoom 1
    const [page, setPage] = useState(null);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el || visible) return;
        const io = new IntersectionObserver(
            ([entry]) => entry.isIntersecting && setVisible(true),
            { root: root.current, rootMargin: "600px 0px" });
        io.observe(el);
        return () => io.disconnect();
    }, [visible, root]);

    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        doc.getPage(number).then((p) => {
            if (cancelled) return;
            const vp = p.getViewport({ scale: 1 });
            setSize({ width: vp.width, height: vp.height });
            setPage(p);
        });
        return () => { cancelled = true; };
    }, [doc, number, visible]);

    useEffect(() => {
        if (!page || !canvasRef.current) return;
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const task = page.render({ canvas, viewport });
        task.promise.catch(() => { /* abgebrochen (Zoom/Unmount) */ });
        return () => task.cancel();
    }, [page, scale]);

    const s = size ?? fallbackSize;
    const w = Math.floor(s.width * scale);
    const h = Math.floor(s.height * scale);

    return (
        <div
            ref={(el) => { wrapRef.current = el; if (typeof ref === "function") ref(el); }}
            data-page={number}
            className="relative shrink-0 bg-white shadow-lg"
            style={{ width: w, height: h }}
        >
            {page ? (
                <canvas ref={canvasRef} style={{ width: w, height: h }} className="block" aria-label={`Seite ${number}`} />
            ) : (
                <div className="absolute inset-0 animate-pulse bg-neutral-200" />
            )}
            <span className="absolute bottom-1 right-2 rounded bg-black/40 px-1.5 py-0.5 text-[10px] tabular-nums text-white opacity-70">
                {number}
            </span>
        </div>
    );
}

function ToolButton({ label, onClick, disabled, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            title={label}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
        >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {children}
            </svg>
        </button>
    );
}
