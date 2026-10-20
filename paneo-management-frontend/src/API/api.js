// src/api.js
// One client per API from apiConfig.js. The token is attached automatically.
//
// Usage:
//   import { apis, api } from "./api";
//   api.get("/api/products")              // DEFAULT_API
//   apis.reports.post("/api/run", { id }) // another API from apiConfig.js

import { getToken, clearSession } from "../Auth/Auth";
import { APIS, DEFAULT_API } from "../API/apiconfig";

function createClient(apiKey) {
    const { baseUrl } = APIS[apiKey];

    async function request(method, path, body) {
        const token = await getToken(apiKey);

        const res = await fetch(`${baseUrl}${path}`, {
            method,
            headers: {
                ...(body !== undefined && { "Content-Type": "application/json" }),
                ...(token && { Authorization: `Bearer ${token}` }),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        if (res.status === 401) {
            if (apiKey === DEFAULT_API) {
                // main login is gone or rejected: start over
                clearSession();
                window.location.href = "/login";
            }
            // other APIs: don't log the user out, the token is probably not accepted there
            throw new Error(`Unauthorized (API "${apiKey}")`);
        }

        if (!res.ok) {
            throw new Error((await res.text()) || `HTTP ${res.status}`);
        }

        return res.status === 204 ? null : res.json();
    }

    return {
        get: (path) => request("GET", path),
        post: (path, body) => request("POST", path, body),
        put: (path, body) => request("PUT", path, body),
        patch: (path, body) => request("PATCH", path, body),
        del: (path) => request("DELETE", path),
    };
}

export const apis = Object.fromEntries(Object.keys(APIS).map((key) => [key, createClient(key)]));

// Shortcut for the default API
export const api = apis[DEFAULT_API];