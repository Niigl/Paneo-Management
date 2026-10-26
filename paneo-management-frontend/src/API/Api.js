// src/API/Api.js
// One client per API from apiConfig.js. Authentication is the BFF session cookie,
// sent by the browser automatically.
//
// Usage:
//   import { apis, api } from "./API/Api";
//   api.get("/api/products")              // DEFAULT_API
//   apis.reports.post("/api/run", { id }) // another API from apiConfig.js

import { APIS, DEFAULT_API } from "../API/apiconfig";

function createClient(apiKey) {
    const { baseUrl } = APIS[apiKey];

    async function request(method, path, body) {
        const res = await fetch(`${baseUrl}${path}`, {
            method,
            credentials: "same-origin",
            headers: {
                // required by the backend for cookie-authenticated, state-changing requests (CSRF)
                "X-CSRF": "1",
                ...(body !== undefined && { "Content-Type": "application/json" }),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        if (res.status === 401) {
            // session is gone or expired: back to the login page
            window.location.href = "/login";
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
