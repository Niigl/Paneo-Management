import { getToken } from "../src/Auth/auth";

const BASE = import.meta.env.VITE_API_URL;

async function request(method, path, body) {
    const token = await getToken();
    const res = await fetch(`${BASE}/api/v1${path}`, {
        method,
        headers: {
            ...(body && { "Content-Type": "application/json" }),
            ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) { window.location.href = "/login"; return; }
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
}