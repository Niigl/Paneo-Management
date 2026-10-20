// src/apiConfig.js
// The one file you edit to add or change APIs and login providers.

// ---------------------------------------------------------------
// 1) LOGIN PROVIDERS
//    Set enabled: false to hide a provider on the login page.
//    None of these values are secrets. Never put a client secret here.
// ---------------------------------------------------------------
export const PROVIDERS = {
    local: {
        enabled: true,
        // Login endpoint of the DEFAULT_API below (path only)
        loginPath: "/api/auth/login",
    },
    entra: {
        enabled: true,
        tenantId: import.meta.env.VITE_ENTRA_TENANT_ID,
        clientId: import.meta.env.VITE_ENTRA_CLIENT_ID, // the SPA app registration
    },
    keycloak: {
        enabled: true,
        authority: import.meta.env.VITE_KEYCLOAK_AUTHORITY, // https://host/realms/myrealm
        clientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID, // public client, PKCE
    },
};

// ---------------------------------------------------------------
// 2) APIS YOU CALL
//    key:        the name you use in code, e.g. apis.main.get("/api/products")
//    baseUrl:    where the API runs
//    providers:  which logins this API accepts. If the user logged in with
//                another provider, the call fails with a clear message
//                instead of sending a token the API would reject.
//    entraScope: scope of THIS API in Entra (makes the token's "aud" = this API).
//                Only needed if "entra" is in providers.
//
//    Notes:
//    - local and keycloak: one token is used for all APIs. For Keycloak your
//      APIs must accept it (audience mapper, see earlier answer).
//    - entra: one token per API. The DEFAULT_API token is requested at login,
//      other APIs get theirs on first use (short redirect, no password prompt
//      if the Microsoft session is still active).
// ---------------------------------------------------------------
export const APIS = {
    main: {
        baseUrl: import.meta.env.VITE_API_URL,
        providers: ["local", "entra", "keycloak"],
        entraScope: `api://${import.meta.env.VITE_ENTRA_API_ID}/access_as_user`,
    },

    // Example of a second API (remove the comment slashes and fill in):
    // reports: {
    //   baseUrl: "https://localhost:7002",
    //   providers: ["entra", "keycloak"],
    //   entraScope: "api://00000000-0000-0000-0000-000000000000/access_as_user",
    // },
};

// The API used for the login itself and as the target of the plain `api` export.
export const DEFAULT_API = "main";