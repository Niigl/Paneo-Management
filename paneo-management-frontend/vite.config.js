import { defineConfig, loadEnv } from 'vite';
import plugin from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import process from 'node:process';
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), '');

    // BFF: the browser only talks to this dev server. Everything the backend owns is
    // proxied, so the session cookie is first-party and no token ever reaches JS.
    const backend = {
        target: env.VITE_API_URL,
        secure: false, // ASP.NET dev certificate
        xfwd: true,    // X-Forwarded-Host/Proto -> backend builds redirect_uri for this origin
    };

    return {
        plugins: [plugin(), tailwindcss(), basicSsl()],
        server: {
            port: 59862,
            host: true, // auch über die IP erreichbar, nicht nur localhost
            proxy: {
                // ws: Terminal / Geräteverwaltung läuft über WebSockets
                '/api': { ...backend, ws: true },
                '/auth': backend,
                '/signin-oidc': backend,
                '/signout-callback-oidc': backend,
                '/signout-oidc': backend,
            },
        },
    };
});
