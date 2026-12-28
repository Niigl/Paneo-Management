// src/Pages/Schedules/contentModel.js
// Inhalt eines Zeitplans: Bildschirm-Layout aus Bereichen (Zonen), jede Zone zeigt eine Datei
// oder eine Diashow (Bilder, Videos und PDFs gemischt). Positionen in Prozent des Displays.
import { browserTimeZone } from "./recurrence";

export const DEFAULT_DURATION = 10; // Sekunden pro Bild/PDF in der Diashow
export const MAX_ZONES = 16;
export const MAX_ITEMS = 200;

// Muss zu SchedulesController.IsDisplayable passen
const MEDIA = {
    image: ["png", "jpg", "jpeg", "gif", "webp", "bmp"],
    video: ["mp4", "webm", "mov", "mkv", "avi"],
    pdf: ["pdf"],
};

// "image" | "video" | "pdf" | null (kann am Display nicht gezeigt werden)
export function mediaKind(key) {
    const ext = key.includes(".") ? key.split(".").pop().toLowerCase() : "";
    return Object.keys(MEDIA).find((k) => MEDIA[k].includes(ext)) ?? null;
}

export const MEDIA_LABEL = { image: "Bild", video: "Video", pdf: "PDF" };

const r = (x, y, width, height) => ({ x, y, width, height });
const third = 100 / 3;

export const LAYOUTS = [
    { key: "full", label: "Vollbild", zones: [r(0, 0, 100, 100)] },
    { key: "cols-2", label: "2 nebeneinander", zones: [r(0, 0, 50, 100), r(50, 0, 50, 100)] },
    { key: "rows-2", label: "2 übereinander", zones: [r(0, 0, 100, 50), r(0, 50, 100, 50)] },
    { key: "cols-3", label: "3 nebeneinander", zones: [r(0, 0, third, 100), r(third, 0, third, 100), r(2 * third, 0, third, 100)] },
    { key: "grid-4", label: "2 × 2", zones: [r(0, 0, 50, 50), r(50, 0, 50, 50), r(0, 50, 50, 50), r(50, 50, 50, 50)] },
    { key: "main-side", label: "Groß + 2 rechts", zones: [r(0, 0, 2 * third, 100), r(2 * third, 0, third, 50), r(2 * third, 50, third, 50)] },
    { key: "main-bottom", label: "Groß + Leiste unten", zones: [r(0, 0, 100, 75), r(0, 75, 100, 25)] },
];

export const layoutOf = (key) => LAYOUTS.find((l) => l.key === key);

let seq = 0;
const uid = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newItem(fileKey) {
    return {
        id: uid(),
        fileKey,
        durationSeconds: mediaKind(fileKey) === "video" ? null : DEFAULT_DURATION,
        fit: "Contain",
        pdfPageSeconds: null,
    };
}

const newZone = (rect) => ({ id: uid(), ...rect, mode: "Single", items: [] });

export function emptyContent() {
    return {
        layout: "full",
        endMode: "UntilNextSchedule",
        endTime: "",
        timeZoneId: browserTimeZone(),
        zones: LAYOUTS[0].zones.map(newZone),
    };
}

// Server-Antwort -> Editor-Zustand (mit stabilen ids für React-Keys)
export function normalizeContent(c) {
    if (!c || !c.zones?.length) return emptyContent();
    return {
        layout: c.layout || "full",
        endMode: c.endMode || "UntilNextSchedule",
        endTime: c.endTime ? c.endTime.slice(0, 5) : "",
        timeZoneId: c.timeZoneId || browserTimeZone(),
        zones: c.zones.map((z) => ({
            id: uid(),
            x: z.x, y: z.y, width: z.width, height: z.height,
            mode: z.mode || "Single",
            items: (z.items ?? []).map((i) => ({
                id: uid(),
                fileKey: i.fileKey,
                durationSeconds: i.durationSeconds ?? null,
                fit: i.fit || "Contain",
                pdfPageSeconds: i.pdfPageSeconds ?? null,
            })),
        })),
    };
}

// Editor-Zustand -> ScheduleContentDTO
export function contentPayload(c) {
    return {
        layout: c.layout,
        endMode: c.endMode,
        endTime: c.endMode === "UntilTime" && c.endTime ? `${c.endTime}:00` : null,
        timeZoneId: c.timeZoneId || browserTimeZone(),
        zones: c.zones.map((z) => ({
            x: z.x, y: z.y, width: z.width, height: z.height,
            mode: z.mode,
            items: z.items.map((i) => ({
                fileKey: i.fileKey,
                durationSeconds: z.mode === "Slideshow" ? i.durationSeconds ?? null : null,
                fit: i.fit,
                pdfPageSeconds: mediaKind(i.fileKey) === "pdf" ? i.pdfPageSeconds ?? null : null,
            })),
        })),
    };
}

// Layout wechseln: Dateien bleiben erhalten. Zone n übernimmt die Dateien der alten Zone n,
// Dateien aus wegfallenden Zonen landen in der letzten neuen Zone.
export function applyLayout(content, layoutKey) {
    const layout = layoutOf(layoutKey);
    if (!layout) return content;
    const zones = layout.zones.map((rect, i) => {
        const old = content.zones[i];
        return old ? { ...old, ...rect } : newZone(rect);
    });
    const orphans = content.zones.slice(layout.zones.length).flatMap((z) => z.items);
    if (orphans.length) {
        const last = zones[zones.length - 1];
        const items = [...last.items, ...orphans].map((i) => ({
            ...i,
            durationSeconds: i.durationSeconds ?? (mediaKind(i.fileKey) === "video" ? null : DEFAULT_DURATION),
        }));
        zones[zones.length - 1] = { ...last, items, mode: items.length > 1 ? "Slideshow" : last.mode };
    }
    return { ...content, layout: layoutKey, zones };
}

// Datei zu einer Zone hinzufügen. Ab der zweiten Datei wird die Zone automatisch zur Diashow.
export function addToZone(zone, fileKey) {
    if (zone.items.length >= MAX_ITEMS) return zone;
    const items = [...zone.items, newItem(fileKey)];
    return { ...zone, items, mode: items.length > 1 ? "Slideshow" : zone.mode };
}

export const zoneLabel = (i) => `Bereich ${i + 1}`;

// Probleme je Zone (Index -> [Text]) und global; known = Set vorhandener Keys (oder null)
export function contentProblems(content, known) {
    const global = [];
    const zones = content.zones.map((z) => {
        const list = [];
        if (z.items.length === 0) list.push("Noch keine Datei zugeordnet.");
        if (z.mode === "Single" && z.items.length > 1) list.push("„Einzeln“ zeigt nur eine Datei – „Diashow“ wählen oder Dateien entfernen.");
        for (const i of z.items) {
            const kind = mediaKind(i.fileKey);
            if (!kind) list.push(`„${i.fileKey}“ kann nicht angezeigt werden.`);
            else if (known && !known.has(i.fileKey)) list.push(`„${i.fileKey}“ ist nicht mehr im Speicher.`);
            if (z.mode === "Slideshow" && kind !== "video" && !(i.durationSeconds >= 1 && i.durationSeconds <= 86400))
                list.push(`Anzeigedauer für „${i.fileKey}“ fehlt (1–86400 s).`);
            if (kind === "pdf" && i.pdfPageSeconds != null && !(i.pdfPageSeconds >= 1 && i.pdfPageSeconds <= 3600))
                list.push(`Seitenwechsel für „${i.fileKey}“ muss 1–3600 s sein.`);
        }
        return list;
    });
    if (content.endMode === "UntilTime" && !content.endTime) global.push("Bitte die Uhrzeit angeben, bis zu der der Inhalt läuft.");
    const count = global.length + zones.reduce((n, l) => n + l.length, 0);
    return { zones, global, count };
}

// "Vollbild · 3 Dateien · bis zum nächsten Zeitplan"
export function describeContent(c) {
    const files = new Set(c.zones.flatMap((z) => z.items.map((i) => i.fileKey))).size;
    const layout = layoutOf(c.layout)?.label ?? `${c.zones.length} Bereiche`;
    const until = c.endMode === "UntilTime" && c.endTime ? `bis ${c.endTime} Uhr` : "bis zum nächsten Zeitplan";
    return `${layout} · ${files === 1 ? "1 Datei" : `${files} Dateien`} · ${until}`;
}

// Gesamtdauer einer Diashow in Sekunden (Videos ohne Dauer zählen nicht) + ob Videos dabei sind
export function slideshowLength(zone) {
    let seconds = 0;
    let openEnded = false;
    for (const i of zone.items) {
        if (i.durationSeconds) seconds += i.durationSeconds;
        else openEnded = true;
    }
    return { seconds, openEnded };
}

export function formatSeconds(s) {
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    const rest = s % 60;
    if (m < 60) return rest ? `${m} min ${rest} s` : `${m} min`;
    const h = Math.floor(m / 60);
    return `${h} h ${m % 60} min`;
}

const GENERIC_SCREENS = [
    { id: "g:16:9", label: "Querformat 16:9", width: 1920, height: 1080 },
    { id: "g:9:16", label: "Hochformat 9:16", width: 1080, height: 1920 },
    { id: "g:4:3", label: "4:3", width: 1024, height: 768 },
];

// Displays der ausgewählten Geräte (+ allgemeine Formate) für die Vorschau
export function screenOptions(devices) {
    const fromDevices = devices.flatMap((d) =>
        (d.displays ?? [])
            .filter((x) => x.widthPx > 0 && x.heightPx > 0)
            .map((x) => ({
                id: `${d.id}:${x.connector}`,
                label: `${d.deviceName} · ${x.name || x.connector}`,
                detail: `${x.widthPx}×${x.heightPx}${x.diagonalInches ? ` · ${x.diagonalInches.toFixed(1)}″` : ""}`,
                width: x.widthPx,
                height: x.heightPx,
            })));
    return [...fromDevices, ...GENERIC_SCREENS.map((g) => ({ ...g, detail: `${g.width}×${g.height}`, generic: true }))];
}

// --- Freie Teilung --------------------------------------------------------------------------
// Eine Trennlinie ist eine gemeinsame Kante von Bereichen. Bereiche, die an derselben Linie liegen
// und sich entlang der Linie berühren, bilden eine durchgehende Linie und bewegen sich zusammen.

export const MIN_ZONE = 5; // Prozent: kleinste Breite/Höhe eines Bereichs
const EPS = 0.05;
const near = (a, b) => Math.abs(a - b) < EPS;

// -> [{ id, orientation: "v"|"h", pos, start, end, before: [idx], after: [idx], min, max }]
// "v": senkrechte Linie bei x = pos (before = links, after = rechts); "h": waagrecht bei y = pos.
export function findDividers(zones) {
    const result = [];
    for (const orientation of ["v", "h"]) {
        const P = orientation === "v" ? "x" : "y";
        const S = orientation === "v" ? "width" : "height";
        const Q = orientation === "v" ? "y" : "x";
        const T = orientation === "v" ? "height" : "width";

        const positions = [];
        for (const z of zones) {
            const edge = z[P] + z[S];
            if (edge < 100 - EPS && !positions.some((p) => near(p, edge))) positions.push(edge);
        }

        for (const pos of positions) {
            const members = [];
            zones.forEach((z, i) => {
                if (near(z[P] + z[S], pos)) members.push({ i, side: "before", a: z[Q], b: z[Q] + z[T] });
                else if (near(z[P], pos)) members.push({ i, side: "after", a: z[Q], b: z[Q] + z[T] });
            });

            // Zusammenhängende Abschnitte entlang der Linie (überlappen oder berühren sich)
            members.sort((m, n) => m.a - n.a);
            let group = null;
            const groups = [];
            for (const m of members) {
                if (group && m.a <= group.end + EPS) {
                    group.list.push(m);
                    group.end = Math.max(group.end, m.b);
                } else {
                    group = { start: m.a, end: m.b, list: [m] };
                    groups.push(group);
                }
            }

            for (const g of groups) {
                const before = g.list.filter((m) => m.side === "before").map((m) => m.i);
                const after = g.list.filter((m) => m.side === "after").map((m) => m.i);
                if (!before.length || !after.length) continue;
                const min = Math.max(...before.map((i) => zones[i][P] + MIN_ZONE));
                const max = Math.min(...after.map((i) => zones[i][P] + zones[i][S] - MIN_ZONE));
                result.push({
                    // stabil während des Ziehens: hängt nur an den getrennten Bereichen, nicht an der Position
                    id: `${orientation}:${before.join(",")}|${after.join(",")}`,
                    orientation, pos, start: g.start, end: g.end, before, after, min, max,
                });
            }
        }
    }
    return result;
}

// Linie auf newPos verschieben (begrenzt, auf 0,5 % gerastet). zones = Stand beim Drag-Start.
export function moveDivider(zones, divider, newPos) {
    const pos = Math.min(divider.max, Math.max(divider.min, Math.round(newPos * 2) / 2));
    const P = divider.orientation === "v" ? "x" : "y";
    const S = divider.orientation === "v" ? "width" : "height";
    return zones.map((z, i) => {
        if (divider.before.includes(i)) return { ...z, [S]: pos - z[P] };
        if (divider.after.includes(i)) return { ...z, [P]: pos, [S]: z[P] + z[S] - pos };
        return z;
    });
}

// Weicht die Aufteilung von der Vorlage ab?
export function isCustomized(content) {
    const layout = layoutOf(content.layout);
    if (!layout || layout.zones.length !== content.zones.length) return false;
    return content.zones.some((z, i) => {
        const t = layout.zones[i];
        return !near(z.x, t.x) || !near(z.y, t.y) || !near(z.width, t.width) || !near(z.height, t.height);
    });
}

export const formatPercent = (v) => `${Math.round(v * 10) / 10} %`.replace(".", ",");
