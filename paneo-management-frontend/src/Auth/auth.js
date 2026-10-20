// src/auth.js
// Handles login for: local JWT, Microsoft Entra, Keycloak.
// Which APIs and providers exist is configured in apiConfig.js.
// Tokens live in sessionStorage (cleared when the tab closes).

import { UserManager, WebStorageStateStore } from "oidc-client-ts";
import { APIS, DEFAULT_API, PROVIDERS } from "../API/apiconfig";

const storage = window.sessionStorage;

const PROVIDER_KEY = "auth_provider"; // "local" | "entra" | "keycloak"
const LOCAL_TOKEN_KEY = "local_token";
const PENDING_API_KEY = "auth_pending_api"; // which API a redirect login is for

const redirect_uri = `${window.location.origin}/auth/callback`;
const post_logout_redirect_uri = `${window.location.origin}/login`;

// ---------- OIDC managers (Entra: one per API, Keycloak: one) ----------

const managers = {};

function managerKey(provider, apiKey) {
    return provider === "entra" ? `entra:${apiKey}` : provider;
}

function getManager(provider, apiKey = DEFAULT_API) {
    const key = managerKey(provider, apiKey);
    if (managers[key]) return managers[key];

    const common = {
        redirect_uri,
        post_logout_redirect_uri,
        automaticSilentRenew: true, // renews via refresh token when available
        // separate storage slot per manager so tokens for different APIs don't collide
        userStore: new WebStorageStateStore({ store: storage, prefix: `oidc.${key}.` }),
    };

    if (provider === "entra") {
        const api = APIS[apiKey];
        if (!api?.entraScope) throw new Error(`API "${apiKey}" has no entraScope in apiConfig.js`);
        managers[key] = new UserManager({
            ...common,
            authority: `https://login.microsoftonline.com/${PROVIDERS.entra.tenantId}/v2.0`,
            client_id: PROVIDERS.entra.clientId,
            // offline_access allows refresh tokens (needed for renewing)
            scope: `openid profile offline_access ${api.entraScope}`,
        });
    } else if (provider === "keycloak") {
        managers[key] = new UserManager({
            ...common,
            authority: PROVIDERS.keycloak.authority,
            client_id: PROVIDERS.keycloak.clientId,
            scope: "openid profile",
        });
    } else {
        throw new Error(`Unknown provider: ${provider}`);
    }
    return managers[key];
}

export function getProvider() {
    return storage.getItem(PROVIDER_KEY);
}

// ---------- Local JWT ----------

function isJwtExpired(token) {
    try {
        const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const payload = JSON.parse(atob(base64));
        return payload.exp ? payload.exp * 1000 < Date.now() : false;
    } catch {
        return true; // not a readable JWT
    }
}

export async function loginLocal(username, password) {
    const base = APIS[DEFAULT_API].baseUrl;
    const res = await fetch(`${base}${PROVIDERS.local.loginPath}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
    });
    if (!res.ok) throw new Error("Invalid username or password");

    const data = await res.json();
    const token = data.token ?? data.accessToken ?? data.access_token; // adjust to your response
    if (!token) throw new Error("Login response did not contain a token");

    storage.setItem(LOCAL_TOKEN_KEY, token);
    storage.setItem(PROVIDER_KEY, "local");
}

// ---------- Entra / Keycloak (OIDC redirect) ----------

export function loginWith(provider, returnTo = "/", apiKey = DEFAULT_API) {
    storage.setItem(PROVIDER_KEY, provider);
    storage.setItem(PENDING_API_KEY, apiKey);
    return getManager(provider, apiKey).signinRedirect({ state: { returnTo } });
}

// Called on /auth/callback. Returns the path to go back to.
export async function finishLogin() {
    const provider = getProvider();
    if (!provider || provider === "local") throw new Error("No login in progress");
    const apiKey = storage.getItem(PENDING_API_KEY) ?? DEFAULT_API;
    const user = await getManager(provider, apiKey).signinRedirectCallback();
    storage.removeItem(PENDING_API_KEY);
    return user.state?.returnTo ?? "/";
}

// ---------- Used by api.js and the route guard ----------

// Returns a valid access token for the given API, or null (= not logged in).
// Throws if the API does not accept the provider the user logged in with.
export async function getToken(apiKey = DEFAULT_API) {
    const api = APIS[apiKey];
    if (!api) throw new Error(`Unknown API "${apiKey}". Add it in apiConfig.js`);

    const provider = getProvider();
    if (!provider) return null;

    if (!api.providers.includes(provider)) {
        throw new Error(`API "${apiKey}" does not accept ${provider} logins`);
    }

    if (provider === "local") {
        const token = storage.getItem(LOCAL_TOKEN_KEY);
        return token && !isJwtExpired(token) ? token : null;
    }

    const user = await getManager(provider, apiKey).getUser();
    if (user && !user.expired) return user.access_token;

    // Entra, secondary API, no token yet: if the user is logged in for the
    // default API, fetch a token for this API (redirect, SSO, comes back here).
    if (provider === "entra" && apiKey !== DEFAULT_API) {
        const main = await getManager("entra", DEFAULT_API).getUser();
        if (main && !main.expired) {
            await loginWith("entra", window.location.pathname + window.location.search, apiKey);
            return new Promise(() => { }); // page is navigating away
        }
    }
    return null;
}

export function clearSession() {
    storage.removeItem(LOCAL_TOKEN_KEY);
    storage.removeItem(PROVIDER_KEY);
    storage.removeItem(PENDING_API_KEY);
}

export async function logout() {
    const provider = getProvider();
    clearSession();

    if (!provider || provider === "local") {
        window.location.href = "/login";
        return;
    }

    if (provider === "entra") {
        // remove stored tokens of secondary APIs, keep the default one for the sign-out call
        const keep = `oidc.${managerKey("entra", DEFAULT_API)}.`;
        for (const k of Object.keys(storage)) {
            if (k.startsWith("oidc.entra:") && !k.startsWith(keep)) storage.removeItem(k);
        }
    }
    // Ends the session at Microsoft / Keycloak and comes back to /login
    await getManager(provider, DEFAULT_API).signoutRedirect();
}