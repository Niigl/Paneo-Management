// src/Pages/Schedules/PdfPage.jsx
// Zeichnet eine PDF-Seite passend in ihren Container (für Editor-Vorschau).
// Dokumente werden pro URL zwischengespeichert, damit Seitenwechsel nicht neu laden.
import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const cache = new Map(); // url -> Promise<PDFDocumentProxy>

function loadPdf(url) {
    if (!cache.has(url)) {
        const p = fetch(url, { credentials: "same-origin" })
            .then((res) => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.arrayBuffer();
            })
            .then((data) => pdfjs.getDocument({ data: new Uint8Array(data), enableXfa: false }).promise);
        p.catch(() => cache.delete(url));
        cache.set(url, p);
    }
    return cache.get(url);
}

// page: 1-basiert, wird auf die Seitenzahl begrenzt (modulo). onPages(n) meldet die Seitenzahl.
export default function PdfPage({ url, page = 1, fit = "Contain", onPages, className = "" }) {
    const boxRef = useRef(null);
    const canvasRef = useRef(null);
    const [error, setError] = useState(false);
    const [size, setSize] = useState(null);

    useEffect(() => {
        const el = boxRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => {
            const { width, height } = e.contentRect;
            setSize((s) => (s && Math.abs(s.width - width) < 2 && Math.abs(s.height - height) < 2 ? s : { width, height }));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    useEffect(() => {
        if (!size || size.width < 4 || size.height < 4) return;
        let cancelled = false;
        let task = null;
        (async () => {
            try {
                const pdf = await loadPdf(url);
                if (cancelled) return;
                onPages?.(pdf.numPages);
                const n = ((page - 1) % pdf.numPages) + 1;
                const p = await pdf.getPage(n);
                if (cancelled) return;
                const base = p.getViewport({ scale: 1 });
                const sx = size.width / base.width;
                const sy = size.height / base.height;
                const scale = fit === "Cover" ? Math.max(sx, sy) : Math.min(sx, sy);
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const vp = p.getViewport({ scale: scale * dpr });
                const canvas = canvasRef.current;
                if (!canvas) return;
                canvas.width = Math.floor(vp.width);
                canvas.height = Math.floor(vp.height);
                if (fit === "Stretch") {
                    canvas.style.width = `${size.width}px`;
                    canvas.style.height = `${size.height}px`;
                } else {
                    canvas.style.width = `${vp.width / dpr}px`;
                    canvas.style.height = `${vp.height / dpr}px`;
                }
                task = p.render({ canvas, viewport: vp });
                await task.promise;
                if (!cancelled) setError(false);
            } catch (e) {
                if (!cancelled && e?.name !== "RenderingCancelledException") setError(true);
            }
        })();
        return () => {
            cancelled = true;
            task?.cancel();
        };
    }, [url, page, fit, size, onPages]);

    return (
        <div ref={boxRef} className={`relative grid h-full w-full place-items-center overflow-hidden ${className}`}>
            {error
                ? <span className="text-[10px] font-semibold text-warning">PDF</span>
                : <canvas ref={canvasRef} className="max-w-none bg-white" />}
        </div>
    );
}
