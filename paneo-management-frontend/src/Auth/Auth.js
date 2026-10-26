// src/Auth/Auth.js
// Login via the backend (BFF). Keycloak and Entra run as OIDC flows in the backend,
// local users are checked against ASP.NET Identity. Every way ends in the same
// HttpOnly session cookie; nothing here stores or reads a token.

// Starts an OIDC login ("keycloak" | "entra"): full page navigation, the backend
// redirects to the identity provider and comes back to `returnTo` with the session cookie set.
export function login(provider, returnTo = "/") {
    window.location.href = `/auth/login/${provider}?returnUrl=${encodeURIComponent(returnTo)}`;
}

// Local user (email + password). Resolves on success, throws with the backend message otherwise.
export async function loginLocal(email, password) {
    const res = await fetch("/auth/login/local", {
        method: "POST",
        credentials: "same-origin",
        headers: {
            // required by the backend (login CSRF)
            "X-CSRF": "1",
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
    });
    if (res.ok) return;

    const data = await res.json().catch(() => null);
    throw new Error(data?.message ?? `HTTP ${res.status}`);
}

// Returns { name, roles, provider } of the logged-in user, or null if there is no session.
export async function getUser() {
    const res = await fetch("/auth/user", { credentials: "same-origin" });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

// Ends the cookie session and, for Keycloak/Entra, the identity provider session.
// Must be a real form POST (not fetch): the backend answers with a redirect.
export function logout() {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/auth/logout";
    document.body.appendChild(form);
    form.submit();
}
