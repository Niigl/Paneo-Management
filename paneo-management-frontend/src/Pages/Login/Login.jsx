// src/Pages/Login/Login.jsx
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { getProviders, login, loginLocal } from "../../Auth/Auth";
import { gsap } from "gsap";
import { authService } from "../../Services/authService";
import { errorMessage } from "../../utils/account";
import "./Login.css";
import { useTranslation } from "react-i18next";

function MailIcon(props) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" {...props}>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 7 9 6 9-6" />
        </svg>
    );
}

function LockIcon(props) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" {...props}>
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
    );
}

function EyeIcon({ off, ...props }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" {...props}>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {off && <path d="M3 3l18 18" />}
        </svg>
    );
}

function Spinner(props) {
    return (
        <svg viewBox="0 0 24 24" fill="none" {...props}>
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
    );
}

export default function Login() {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(() => {
        switch (searchParams.get("error")) {
            case null: return null;
            case "config": return "Sign-in is not configured correctly. Please contact an administrator.";
            default: return "Sign-in failed. Please try again.";
        }
    });

    // Translation via i18n
    const { t } = useTranslation();

    // Where the user wanted to go before being sent to /login
    const from = location.state?.from;
    const returnTo = from ? `${from.pathname}${from.search ?? ""}` : "/";

    const rootRef = useRef(null);

    const [canRegister, setCanRegister] = useState(false);
    const [registering, setRegistering] = useState(false);
    const [fullName, setFullName] = useState("");
    const [confirm, setConfirm] = useState("");

    const [providers, setProviders] = useState([]);

    useEffect(() => {
        getProviders().then(setProviders).catch(() => setProviders([]));
        authService.registration()
            .then((r) => setCanRegister(r.enabled))
            .catch(() => setCanRegister(false));
    }, []);

    function switchMode() {
        setRegistering((v) => !v);
        setError(null);
        setPassword("");
        setConfirm("");
    }

    async function onSubmit(e) {
        e.preventDefault();
        if (registering && password !== confirm) {
            setError("The passwords do not match.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            if (registering) await authService.register(fullName, email, password);
            await loginLocal(email, password);
            navigate(returnTo, { replace: true });
        } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    }

    useLayoutEffect(() => {
        const ctx = gsap.context(() => {
            gsap.from(".login-hero-img", {
                scale: 1.08,
                duration: 1.6,
                ease: "power2.out",
            });
            gsap.from(".login-hero-text > *", {
                y: 24,
                opacity: 0,
                duration: 0.8,
                ease: "power3.out",
                stagger: 0.12,
                delay: 0.3,
            });
            gsap.from(".login-stagger > *", {
                y: 24,
                opacity: 0,
                duration: 0.6,
                ease: "power3.out",
                stagger: 0.08,
                delay: 0.1,
            });
        }, rootRef);

        return () => ctx.revert();
    }, []);

    const inputClass =
        "w-full rounded-button border border-fg/10 bg-bg py-3 pl-11 pr-4 text-sm text-fg " +
        "placeholder:text-muted/70 outline-none transition " +
        "focus:border-accent focus:ring-4 focus:ring-accent/15";

    const providerClass =
        "flex w-full items-center justify-center gap-3 rounded-button border border-fg/10 bg-bg " +
        "px-4 py-3 text-sm font-medium text-fg transition cursor-pointer " +
        "hover:border-fg/25 hover:bg-surface/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15";

    return (
        <div ref={rootRef} className="grid min-h-screen w-full bg-bg text-fg lg:grid-cols-[1.1fr_1fr]">

            {/* Hero / Bildseite */}
            <aside className="relative hidden overflow-hidden lg:block">
                <img
                    src="/login-screen-image.jpg"
                    alt=""
                    className="login-hero-img absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d1b2a]/90 via-[#0d1b2a]/40 to-[#0d1b2a]/10" />

                <div className="relative flex h-full flex-col justify-between p-12 text-white">
                    <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-button bg-white/90 backdrop-blur">
                            <img src="/paneo-logo.png" alt="" className="h-6 w-6" />
                        </span>
                        <span className="text-lg font-semibold tracking-tight">OpenPaneo</span>
                    </div>

                    <div className="login-hero-text max-w-md space-y-4">
                        <h2 className="text-4xl font-semibold leading-tight tracking-tight">
                            {t("login.loginHeadTitle")}
                        </h2>
                    </div>
                </div>
            </aside>

            {/* Formularseite */}
            <main className="login-backdrop relative flex items-center justify-center px-6 py-12 sm:px-10">
                <div className="login-stagger relative w-full max-w-sm">

                    <div className="mb-8 flex items-center gap-3 lg:hidden">
                        <span className="grid h-10 w-10 place-items-center rounded-button bg-surface">
                            <img src="/paneo-logo.png" alt="" className="h-6 w-6 dark:invert" />
                        </span>
                        <span className="text-lg font-semibold tracking-tight">OpenPaneo</span>
                    </div>

                    <header className="mb-8">
                        <h1 className="text-3xl font-semibold tracking-tight">{registering ? t("login.createAccountTitle") : t("login.welcomeBackTitle")}</h1>
                        <p className="mt-2 text-sm text-muted">
                            {registering ? t("login.createTitle") : t("login.signInTitle")}
                        </p>
                    </header>

                    {providers.length > 0 && (
                        <>
                            <div className="space-y-3">
                                {providers.includes("keycloak") && (
                                    <button
                                        id="login-keycloak"
                                        type="button"
                                        className={providerClass}
                                        onClick={() => login("keycloak", returnTo)}
                                    >
                                        <img src="/keycloak.svg" alt="" width="20" height="20" />
                                        {t("login.signInOidc")} KeyCloak
                                    </button>
                                )}

                                {providers.includes("entra") && (
                                    <button
                                        id="login-entra"
                                        type="button"
                                        className={providerClass}
                                        onClick={() => login("entra", returnTo)}
                                    >
                                        <img src="/microsoft.png" alt="" width="21" height="21" />
                                        {t("login.signInOidc")} Microsoft
                                    </button>
                                )}
                            </div>

                            <div className="my-7 flex items-center gap-4 text-xs uppercase tracking-wider text-muted">
                                <span className="h-px flex-1 bg-fg/10" />
                                {t("login.emailSeparator")}
                                <span className="h-px flex-1 bg-fg/10" />
                            </div>
                        </>
                    )}

                    <form onSubmit={onSubmit} className="space-y-4">
                        {registering && (
                            <div className="space-y-1.5">
                                <label htmlFor="fullName" className="text-sm font-medium">{t("login.name")}</label>
                                <input
                                    id="fullName"
                                    type="text"
                                    autoComplete="name"
                                    required
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    className={`${inputClass} !pl-4`}
                                />
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <label htmlFor="email" className="text-sm font-medium">{t("login.email")}</label>
                            <div className="relative">
                                <MailIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                                <input
                                    id="email"
                                    type="email"
                                    placeholder={t("login.emailExample")}
                                    autoComplete="username"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className={inputClass}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="password" className="text-sm font-medium">{t("login.password")}</label>
                            <div className="relative">
                                <LockIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                                <input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    placeholder="••••••••"
                                    autoComplete={registering ? "new-password" : "current-password"}
                                    required
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className={`${inputClass} pr-11`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted transition hover:text-fg"
                                >
                                    <EyeIcon off={showPassword} className="h-4 w-4" />
                                </button>
                            </div>
                        </div>

                        {registering && (
                            <div className="space-y-1.5">
                                <label htmlFor="confirm" className="text-sm font-medium">{t("login.passwordRepeat")}</label>
                                <input
                                    id="confirm"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="new-password"
                                    required
                                    value={confirm}
                                    onChange={(e) => setConfirm(e.target.value)}
                                    className={`${inputClass} !pl-4`}
                                />
                                <p className="text-xs text-muted">
                                    {t("login.passwordSecurity")}
                                </p>
                            </div>
                        )}

                        {error && (
                            <div
                                role="alert"
                                className="rounded-button border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
                            >
                                {error}
                            </div>
                        )}

                        <button
                            id="login-jwt"
                            type="submit"
                            disabled={busy}
                            className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-button bg-primary px-4 py-3 text-sm font-medium text-primary-fg transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {busy ? (
                                <>
                                    <Spinner className="h-4 w-4 animate-spin" />
                                    {registering ? t("login.creatingAccount") : t("login.signingAccount")}
                                </>
                            ) : (
                                <>
                                        {registering ? t("login.createAccountBtn") : t("login.loginAccountBtn")}
                                    <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
                                </>
                            )}
                        </button>
                    </form>

                    {(canRegister || registering) && (
                        <p className="mt-6 text-center text-sm text-muted">
                            {registering ? t("login.Account") : t("login.noAccount")}{" "}
                            <button type="button" onClick={switchMode} className="cursor-pointer font-medium text-fg underline underline-offset-2">
                                {registering ? t("login.loginAccount") : t("login.createAccount")}
                            </button>
                        </p>
                    )}

                    <p className="mt-10 text-center text-xs text-muted">
                        © 2026 OpenPaneo
                    </p>
                </div>
            </main>
        </div>
    );
}
