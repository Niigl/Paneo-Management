// src/Pages/System/systemHealth.js
// Die API (SystemController.GetHealth) liefert einen Text der Form
//   "OpenBao: 200 {…}, PostGreSQL: 200 {…}, Garage S3: 503 {…}, Name: Offline"
// Hier wird er in Einträge zerlegt und je Dienst ausgewertet.

// Länge eines JSON-Werts ab `start` ({…} oder […]), Strings werden beachtet
function matchBracket(text, start) {
    const open = text[start];
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (inString) {
            if (c === "\\") i++;
            else if (c === '"') inString = false;
        } else if (c === '"') inString = true;
        else if (c === open) depth++;
        else if (c === close && --depth === 0) return i + 1;
    }
    return text.length;
}

// Nächster Eintrags-Anfang ", Name: 200" / ", Name: Offline" ab `from`
const NEXT_ENTRY = /,\s*[A-Za-z][\w .-]*:\s*(?:\d{3}|Offline)\b/g;

// -> [{ name, statusCode, offline, body, raw }]
export function parseHealth(raw) {
    if (Array.isArray(raw)) return raw; // falls die API später strukturiert antwortet
    if (typeof raw !== "string") return [];

    const text = raw.trim().replace(/^"|"$/g, "");
    const out = [];
    let i = 0;

    while (i < text.length) {
        while (i < text.length && /[\s,]/.test(text[i])) i++;
        const colon = text.indexOf(":", i);
        if (colon === -1) break;

        const name = text.slice(i, colon).trim();
        let j = colon + 1;
        while (text[j] === " ") j++;

        if (text.startsWith("Offline", j)) {
            out.push({ name, statusCode: null, offline: true, body: null, raw: "" });
            i = j + "Offline".length;
            continue;
        }

        const code = /^\d{3}/.exec(text.slice(j));
        const statusCode = code ? Number(code[0]) : null;
        if (code) j += 3;
        while (text[j] === " ") j++;

        let end;
        if (text[j] === "{" || text[j] === "[") {
            end = matchBracket(text, j);
        } else {
            NEXT_ENTRY.lastIndex = j;
            const m = NEXT_ENTRY.exec(text);
            end = m ? m.index : text.length;
        }

        const bodyText = text.slice(j, end).trim();
        let body;
        try { body = bodyText ? JSON.parse(bodyText) : null; } catch { body = bodyText; }

        out.push({ name, statusCode, offline: false, body, raw: bodyText });
        i = end;
    }
    return out;
}

/* ---------- Auswertung je Dienst ---------- */

const HTTP_TEXT = {
    200: "OK", 204: "No Content", 429: "Standby", 472: "DR Secondary", 473: "Performance Standby",
    500: "Server Error", 501: "Not Initialized", 502: "Bad Gateway", 503: "Unavailable", 504: "Timeout",
};

export const httpText = (code) => HTTP_TEXT[code] ?? (code >= 200 && code < 300 ? "OK" : "");

const unixToDate = (s) => (typeof s === "number" ? new Date(s * 1000) : null);
const yesNo = (v) => (v == null ? "–" : v ? "Ja" : "Nein");
const ms = (v) => (typeof v === "number" ? `${v.toLocaleString("de-DE", { maximumFractionDigits: 1 })} ms` : "–");

// level: "ok" | "warn" | "down"
function openBao(e) {
    const b = typeof e.body === "object" && e.body ? e.body : {};
    let level = "ok";
    let summary = "Aktiv und unsealed";
    if (b.initialized === false || e.statusCode === 501) { level = "down"; summary = "Nicht initialisiert"; }
    else if (b.sealed || e.statusCode === 503) { level = "down"; summary = "Sealed (sealed)"; }
    else if (b.standby || [429, 473].includes(e.statusCode)) { level = "warn"; summary = "Standby-Knoten"; }
    else if (e.statusCode && e.statusCode >= 300) { level = "down"; summary = "Fehlerhafte Antwort"; }

    return {
        kind: "vault",
        role: "Secrets",
        level,
        summary,
        version: b.version,
        serverTime: unixToDate(b.server_time_utc),
        facts: [
            { label: "Initialisiert", value: yesNo(b.initialized), tone: b.initialized === false ? "danger" : undefined },
            { label: "Sealed", value: yesNo(b.sealed), tone: b.sealed ? "danger" : undefined },
            { label: "Standby", value: yesNo(b.standby) },
            { label: "Replikation", value: [b.replication_performance_mode, b.replication_dr_mode && `DR ${b.replication_dr_mode}`].filter(Boolean).join(" · ") || "–" },
            { label: "Cluster", value: b.cluster_name ?? "–" },
        ],
    };
}

function postgres(e) {
    const b = typeof e.body === "object" && e.body ? e.body : {};
    const status = String(b.status ?? "").toLowerCase();
    const level = e.statusCode >= 300 || status === "unhealthy" ? "down" : status === "degraded" ? "warn" : status === "healthy" ? "ok" : e.statusCode < 300 ? "ok" : "down";
    const checks = Array.isArray(b.checks) ? b.checks : [];

    return {
        kind: "database",
        role: "Datenbank",
        level,
        summary: b.status ? `Status: ${b.status}` : "Antwort erhalten",
        version: b.version,
        serverTime: unixToDate(b.server_time_utc),
        latencyMs: b.totalDurationMs,
        facts: [
            { label: "Gesamtdauer", value: ms(b.totalDurationMs) },
            { label: "Checks", value: checks.length ? `${checks.filter((c) => String(c.status).toLowerCase() === "healthy").length}/${checks.length} gesund` : "–" },
        ],
        checks: checks.map((c) => ({
            name: c.name,
            status: c.status,
            level: String(c.status).toLowerCase() === "healthy" ? "ok" : String(c.status).toLowerCase() === "degraded" ? "warn" : "down",
            durationMs: c.durationMs,
            tags: c.tags ?? [],
            error: c.error || c.description || null,
        })),
    };
}

function garage(e) {
    const b = typeof e.body === "object" && e.body ? e.body : { message: e.raw };
    const status = String(b.status ?? "").toLowerCase();
    const level = e.statusCode >= 300 || status === "unhealthy" ? "down" : status === "degraded" ? "warn" : "ok";
    // Garage hängt einen Hinweis auf /v2/GetClusterHealth an – nur die erste Zeile zeigen
    const message = String(b.message ?? "").split("\n")[0].trim();

    return {
        kind: "storage",
        role: "Objektspeicher (S3)",
        level,
        summary: message || (level === "ok" ? "Betriebsbereit" : "Nicht betriebsbereit"),
        facts: [
            { label: "Status", value: b.status ?? "–" },
        ],
        message,
    };
}

function generic(e) {
    const b = typeof e.body === "object" && e.body ? e.body : {};
    return {
        kind: "generic",
        role: "Dienst",
        level: e.statusCode && e.statusCode < 300 ? "ok" : "down",
        summary: typeof e.body === "string" ? e.body.slice(0, 120) : "Antwort erhalten",
        version: b.version,
        facts: Object.entries(b)
            .filter(([, v]) => ["string", "number", "boolean"].includes(typeof v))
            .slice(0, 6)
            .map(([k, v]) => ({ label: k, value: typeof v === "boolean" ? yesNo(v) : String(v) })),
    };
}

// Eintrag -> Anzeige-Modell
export function interpret(entry) {
    const key = entry.name.toLowerCase().replace(/[\s_-]/g, "");
    const base = { name: entry.name, statusCode: entry.statusCode, raw: entry.raw, body: entry.body };

    if (entry.offline) {
        const kind = key.includes("bao") || key.includes("vault") ? "vault" : key.includes("postgre") ? "database" : key.includes("garage") || key.includes("s3") ? "storage" : "generic";
        return { ...base, kind, role: "", level: "down", offline: true, summary: "Nicht erreichbar", facts: [] };
    }
    if (key.includes("bao") || key.includes("vault")) return { ...base, ...openBao(entry) };
    if (key.includes("postgre")) return { ...base, ...postgres(entry) };
    if (key.includes("garage") || key.includes("s3")) return { ...base, ...garage(entry) };
    return { ...base, ...generic(entry) };
}
