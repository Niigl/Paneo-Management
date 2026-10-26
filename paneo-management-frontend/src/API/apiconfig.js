// src/apiConfig.js
// The one file you edit to add or change APIs.
//
// key:     the name you use in code, e.g. apis.main.get("/api/products")
// baseUrl: where the API runs. "" = same origin; in dev the Vite proxy forwards
//          to VITE_API_URL (see vite.config.js). The BFF session cookie is only
//          sent to the same origin, so APIs behind the BFF must stay relative.
export const APIS = {
    main: {
        baseUrl: "",
    },
};

// The API used as the target of the plain `api` export.
export const DEFAULT_API = "main";
