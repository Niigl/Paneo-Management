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

    const inputClass =
        "w-full rounded-xl border border-line bg-surface-subtle px-4 py-2.5 text-ink " +
        "placeholder:text-ink-faint outline-none transition " +
        "focus:border-primary focus:bg-surface focus:ring-4 focus:ring-primary-tint";

    const providerBtnClass =
        "flex w-full items-center justify-center gap-3 rounded-xl border border-line bg-surface " +
        "px-4 py-2.5 font-medium text-ink-body shadow-sm transition " +
        "hover:bg-surface-subtle hover:shadow focus:outline-none focus:ring-4 focus:ring-line " +
        "disabled:cursor-not-allowed disabled:opacity-60";

    const primaryBtnClass =
        "flex w-full items-center justify-center gap-3 rounded-xl bg-primary px-4 py-2.5 " +
        "font-semibold text-on-primary shadow-sm transition hover:bg-primary-hover " +
        "focus:outline-none focus:ring-4 focus:ring-primary-ring " +
        "disabled:cursor-not-allowed disabled:opacity-60";

    return (
        <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
            {/* Linke Seite: Login */}
            <div className="flex items-center justify-center bg-surface px-6 py-12">
                <div className="w-full max-w-sm">
                    <h1 className="text-3xl font-bold tracking-tight text-ink">
                        Willkommen zurück
                    </h1>
                    <p className="mt-2 text-sm text-ink-muted">
                        Melde dich an, um Paneo Management zu öffnen.
                    </p>

                    {/* Animierter Bereich: Formular, Trenner, Provider-Buttons */}
                    <div ref={contentRef}>
                        <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4">
                            <div>
                                <label htmlFor="email" className="sr-only">Email</label>
                                <input
                                    id="email"
                                    type="email"
                                    placeholder="Email"
                                    autoComplete="username"
                                    required
                                    value={email}
                                    className={inputClass}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>

                            <div>
                                <label htmlFor="password" className="sr-only">Password</label>
                                <input
                                    id="password"
                                    type="password"
                                    placeholder="Password"
                                    autoComplete="current-password"
                                    required
                                    value={password}
                                    className={inputClass}
                                    onChange={(e) => setPassword(e.target.value)}
                                />
                            </div>

                            {error && (
                                <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">
                                    {error}
                                </p>
                            )}

                            <button
                                id="login-jwt"
                                type="submit"
                                disabled={busy}
                                className={primaryBtnClass}
                            >
                                <img src="/login.svg" alt="" width="22" height="22" className="brightness-0 invert" />
                                {busy ? "Anmelden …" : "Sign in"}
                            </button>
                        </form>

                        {/* Trenner */}
                        <div className="my-6 flex items-center gap-4 text-xs uppercase tracking-wider text-ink-muted">
                            <span className="h-px flex-1 bg-line" />
                            oder
                            <span className="h-px flex-1 bg-line" />
                        </div>

                        {/* Provider-Buttons */}
                        <div className="flex flex-col gap-3">
                            <button
                                id="login-keycloak"
                                type="button"
                                className={providerBtnClass}
                                onClick={() => login("keycloak", returnTo)}
                            >
                                <img src="/keycloak.svg" alt="" width="22" height="22" />
                                Sign in with Keycloak
                            </button>

                            <button
                                id="login-entra"
                                type="button"
                                className={providerBtnClass}
                                onClick={() => login("entra", returnTo)}
                            >
                                <img src="/microsoft.svg" alt="" width="22" height="22" />
                                Sign in with Microsoft
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Rechte Seite: Bild (auf kleinen Bildschirmen ausgeblendet) */}
            <div className="relative hidden overflow-hidden md:block">
                <img
                    src="/login-screen-image.jpg"
                    alt="A Daily Planner on a white Table"
                    className="absolute inset-0 h-full w-full object-cover"
                />
            </div>

            <span className="absolute left-5 bottom-5 text-ink-muted">Version v26.10.1 - Niklas Herrmann</span>
        </div>
    );
}