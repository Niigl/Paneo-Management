// src/Login.jsx
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { loginLocal, loginWith } from "../../Auth/Auth";
import { PROVIDERS } from "../../API/apiconfig";

export default function Login() {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    const navigate = useNavigate();
    const location = useLocation();
    // Where the user wanted to go before being sent to /login
    const returnTo = location.state?.from?.pathname ?? "/";

    async function submitLocal(e) {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            await loginLocal(username, password);
            navigate(returnTo, { replace: true });
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function submitOidc(provider) {
        setError(null);
        try {
            await loginWith(provider, returnTo); // redirects away from the app
        } catch (err) {
            setError(err.message);
        }
    }

    return (
        <div style={{ maxWidth: 360, margin: "80px auto", display: "grid", gap: 16 }}>
            <h1>Sign in</h1>

            {PROVIDERS.local.enabled && (
                <form onSubmit={submitLocal} style={{ display: "grid", gap: 8 }}>
                    <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username"
                        autoComplete="username"
                        required
                    />
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        autoComplete="current-password"
                        required
                    />
                    <button type="submit" disabled={busy}>
                        {busy ? "Signing in..." : "Sign in"}
                    </button>
                </form>
            )}

            {PROVIDERS.local.enabled && (PROVIDERS.entra.enabled || PROVIDERS.keycloak.enabled) && <hr />}

            {PROVIDERS.entra.enabled && (
                <button type="button" onClick={() => submitOidc("entra")}>
                    Sign in with Microsoft
                </button>
            )}
            {PROVIDERS.keycloak.enabled && (
                <button type="button" onClick={() => submitOidc("keycloak")}>
                    Sign in with Keycloak
                </button>
            )}

            {error && <p style={{ color: "crimson" }}>{error}</p>}
        </div>
    );
}