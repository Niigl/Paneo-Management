import { UserManager } from "oidc-client-ts";

const BASE = import.meta.env.VITE_API_URL;
const redirect_uri = `${window.location.origin}/auth/callback`;

const managers = {
    entra: new UserManager({
        authority: `https://login.microsoftonline.com/${import.meta.env.VITE_ENTRA_TENANT_ID}/v2.0`,
        client_id: import.meta.env.VITE_ENTRA_CLIENT_ID,
        redirect_uri,
        scope: `openid profile api://${import.meta.env.VITE_ENTRA_API_ID}/access_as_user`,
    }),
    keycloak: new UserManager({
        authority: import.meta.env.VITE_KEYCLOAK_AUTHORITY,
        client_id: import.meta.env.VITE_KEYCLOAK_CLIENT_ID,
        redirect_uri,
        scope: "openid profile",
    }),
};

// --- login ---
export async function loginLocal(username, password) {
    const res = await fetch(`${BASE}/api/v1/Auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
    });
    if (!res.ok) throw new Error("Invalid credentials");
    const { token } = await res.json(); // adjust to your response shape
    localStorage.setItem("local_token", token);
    localStorage.setItem("auth_provider", "local");
}
export function loginWith(provider) { // "entra" | "keycloak"
    sessionStorage.setItem("auth_provider", provider);
    localStorage.setItem("auth_provider", provider);
    return managers[provider].signinRedirect();
}

// called on /auth/callback
export async function finishLogin() {
    const provider = sessionStorage.getItem("auth_provider");
    await managers[provider].signinRedirectCallback();
}

// --- token for the API ---
export async function getToken() {
    const provider = localStorage.getItem("auth_provider");
    if (provider === "local") return localStorage.getItem("local_token");
    const user = await managers[provider]?.getUser();
    return user && !user.expired ? user.access_token : null;
}

export async function logout() {
    const provider = localStorage.getItem("auth_provider");
    localStorage.removeItem("local_token");
    localStorage.removeItem("auth_provider");
    if (provider && provider !== "local") await managers[provider].signoutRedirect();
}