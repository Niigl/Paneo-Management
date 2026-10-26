// src/Login.jsx
import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { login, loginLocal } from "../../Auth/Auth";

export default function Login() {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    // ?error=... is set by the backend when the Keycloak/Entra login could not be started (config)
    // or failed / was cancelled at the identity provider (remote)
    const [error, setError] = useState(() => {
        switch (searchParams.get("error")) {
            case null: return null;
            case "config": return "Sign-in is not configured correctly. Please contact an administrator.";
            default: return "Sign-in failed. Please try again.";
        }
    });

    // Where the user wanted to go before being sent to /login
    const from = location.state?.from;
    const returnTo = from ? `${from.pathname}${from.search ?? ""}` : "/";

    async function onSubmit(e) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await loginLocal(email, password);
            navigate(returnTo, { replace: true });
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    }

    return (
        <div style={{ maxWidth: 360, margin: "80px auto", display: "grid", gap: 16 }}>
            <h1>Sign in</h1>

            <form onSubmit={onSubmit} style={{ display: "grid", gap: 8 }}>
                <input
                    type="email"
                    placeholder="Email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />
                <input
                    type="password"
                    placeholder="Password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                />
                <button type="submit" disabled={busy}>
                    Sign in
                </button>
            </form>

            {error && <p style={{ color: "crimson", margin: 0 }}>{error}</p>}

            <button type="button" onClick={() => login("keycloak", returnTo)}>
                Sign in with Keycloak
            </button>
            <button type="button" onClick={() => login("entra", returnTo)}>
                Sign in with Microsoft
            </button>
        </div>
    );
}
