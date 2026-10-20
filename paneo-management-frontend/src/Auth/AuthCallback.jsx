// src/AuthCallback.jsx
// Microsoft / Keycloak send the browser back here after login.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { finishLogin, clearSession } from "../Auth/Auth";

export default function AuthCallback() {
    const navigate = useNavigate();
    const started = useRef(false); // StrictMode runs effects twice in dev
    const [error, setError] = useState(null);

    useEffect(() => {
        if (started.current) return;
        started.current = true;

        finishLogin()
            .then((returnTo) => navigate(returnTo, { replace: true }))
            .catch((err) => {
                console.error(err);
                clearSession();
                setError(err.message);
            });
    }, [navigate]);

    if (error) {
        return (
            <div style={{ maxWidth: 480, margin: "80px auto" }}>
                <p>Sign-in failed: {error}</p>
                <button onClick={() => navigate("/login", { replace: true })}>Back to login</button>
            </div>
        );
    }
    return <p>Signing in...</p>;
}