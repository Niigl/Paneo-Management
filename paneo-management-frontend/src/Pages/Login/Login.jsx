// src/Login.jsx
import { useState, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { login, loginLocal } from "../../Auth/Auth";
import { gsap } from "gsap";

export default function Login() {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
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

    // Wrapper um Formular, Trenner und Provider-Buttons
    const contentRef = useRef(null);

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

    useLayoutEffect(() => {
        const ctx = gsap.context(() => {
            gsap.from(contentRef.current.children, {
                y: 40,
                opacity: 0,
                duration: 0.7,
                ease: "power3.out",
                stagger: 0.15,
                delay: 0.1,
            });
        }, contentRef);

        return () => ctx.revert();
    }, []);

    return (
        <div>
            <h1 className="text-fg font-mono text-4xl">
                Paneo
            </h1>

            <div ref={contentRef}>
                <form onSubmit={onSubmit}>
                    <div>
                        <label htmlFor="email">Email</label>
                        <input
                            id="email"
                            type="email"
                            placeholder="Email"
                            autoComplete="username"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>

                    <div>
                        <label htmlFor="password">Password</label>
                        <input
                            id="password"
                            type="password"
                            placeholder="Password"
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>

                    {error && (
                        <p role="alert">
                            {error}
                        </p>
                    )}

                    <button
                        id="login-jwt"
                        type="submit"
                        disabled={busy}
                    >
                        <img src="/login.svg" alt="" width="22" height="22" />
                        {busy ? "Anmelden …" : "Sign in"}
                    </button>
                </form>

                {/* Trenner */}
                <div>
                    <span />
                    oder
                    <span />
                </div>

                {/* Provider-Buttons */}
                <div>
                    <button
                        id="login-keycloak"
                        type="button"
                        onClick={() => login("keycloak", returnTo)}
                    >
                        <img src="/keycloak.svg" alt="" width="22" height="22" />
                        Sign in with Keycloak
                    </button>

                    <button
                        id="login-entra"
                        type="button"
                        onClick={() => login("entra", returnTo)}
                    >
                        <img src="/microsoft.svg" alt="" width="22" height="22" />
                        Sign in with Microsoft
                    </button>
                </div>
            </div>
        </div>
    );
}