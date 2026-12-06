import { api } from "../API/Api";

// Pfade können "/" enthalten (Ordner). Jedes Segment einzeln kodieren,
// damit die Slashes die Catch-all-Route ({*path}) im Backend erreichen.
const secretPath = (path) => path.split("/").map(encodeURIComponent).join("/");

export const vaultService = {
    // ["app/db", "app/s3", "certs/ca"] – alle Secret-Pfade im KV-v2-Mount (rekursiv)
    collectPaths: () => api.get("/api/v1/Vault/paths"),
    // { "app/db": { user: "…", password: "…" }, … } – ACHTUNG: liefert alle Werte auf einmal
    collectAll: () => api.get("/api/v1/Vault"),
    // { user: "…", password: "…" } – Daten eines Secrets
    getSecret: (path) => api.get(`/api/v1/Vault/${secretPath(path)}`),
    // Legt ein Secret an – ein bestehender Pfad wird komplett ersetzt (neue Version) -> 201
    createSecret: (path, data) => api.post("/api/v1/Vault", { path, data }),
    // Ersetzt alle Schlüssel eines bestehenden Secrets (neue Version) -> 204, 404 wenn es fehlt
    updateSecret: (path, data) => api.put(`/api/v1/Vault/${secretPath(path)}`, { data }),
    // Ergänzt/ändert nur die übergebenen Schlüssel, der Rest bleibt -> 204
    patchSecret: (path, data) => api.patch(`/api/v1/Vault/${secretPath(path)}`, { data }),
    // permanent = true: Secret mit allen Versionen entfernen; false: nur aktuelle Version löschen
    deleteSecret: (path, permanent = true) =>
        api.del(`/api/v1/Vault/${secretPath(path)}?permanent=${permanent}`),
};
